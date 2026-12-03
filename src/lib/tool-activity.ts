import type { ToolCall } from './chat-types.ts'
import { createId } from './id.ts'

const toolStarts = new Set(['tool.started', 'tool.start', 'subagent.start'])
const toolEnds = new Set(['tool.completed', 'tool.complete', 'tool.failed', 'subagent.complete'])
const failedStatuses = new Set(['error', 'failed', 'failure', 'timeout'])
const deniedStatuses = new Set(['blocked', 'denied'])

function firstText(...values: unknown[]) {
  return values.find((value): value is string => typeof value === 'string' && value.trim() !== '')
}

function resultFields(preview?: string): Record<string, unknown> | undefined {
  if (!preview?.trimStart().startsWith('{')) return
  try {
    return JSON.parse(preview)
  } catch {
    // Hermes can truncate structured previews in the middle of the JSON.
  }
}

export function toolKind(name: string): ToolCall['kind'] {
  if (name === 'terminal' || name === 'execute_code') return 'terminal'
  if (/file|patch/.test(name)) return 'file'
  if (/^(web|browser)_/.test(name)) return 'web'
  return 'tool'
}

function callId(key: unknown, group: 'tool' | 'subagent') {
  if (typeof key === 'number' || (typeof key === 'string' && key !== '')) return `${group}:${key}`
}

function isInterrupted(status: unknown) {
  return status === 'interrupted' || status === 'cancelled'
}

function reportedStatus(value: unknown) {
  const status = typeof value === 'string' ? value : ''
  if (deniedStatuses.has(status)) return 'denied'
  if (isInterrupted(status)) return 'interrupted'
  if (failedStatuses.has(status)) return 'failed'
}

function resultStatus(output?: string, eventError?: unknown): ToolCall['status'] {
  const result = resultFields(output)
  const status = reportedStatus(result?.status)
  const error = firstText(result?.error, eventError, output)
  if (status === 'denied' || /^BLOCKED:/i.test(error?.trimStart() ?? '')) return 'denied'
  if (status === 'interrupted') return status
  if (
    status === 'failed' ||
    firstText(result?.error, eventError) ||
    eventError === true ||
    result?.success === false ||
    (typeof result?.exit_code === 'number' && result.exit_code !== 0)
  )
    return 'failed'
  return 'completed'
}

function outcome(event: Record<string, unknown>, output?: string): ToolCall['status'] {
  const reported = reportedStatus(event.status)
  if (reported === 'denied' || reported === 'interrupted') return reported

  const status = resultStatus(output, event.error)
  if (status === 'denied') return status
  return reported === 'failed' || event.event === 'tool.failed' ? 'failed' : status
}

export function storedToolStatus(output: string): ToolCall['status'] {
  return resultStatus(output)
}

export function toolInputTitle(input: string | undefined) {
  const result = resultFields(input)
  return firstText(result?.command, result?.path, result?.query, result?.url, result?.goal, input)
    ?.trim()
    .split(/\r?\n/, 1)[0]
}

export function updateTools(tools: ToolCall[], event: Record<string, unknown>): ToolCall[] {
  const type = event.event
  if (typeof type !== 'string') return tools
  const started = toolStarts.has(type)
  if (!started && !toolEnds.has(type)) return tools

  const child = type.startsWith('subagent.')
  const name = child ? 'Subagent' : firstText(event.tool, event.tool_name)
  const id = child
    ? (callId(event.child_session_id, 'subagent') ??
      (event.delegation_id != null && event.task_index != null
        ? callId(JSON.stringify([event.delegation_id, event.task_index]), 'subagent')
        : undefined))
    : callId(event.tool_call_id, 'tool')
  // Older gateways omit call IDs. Consume starts in order without reopening completed rows.
  const index = id
    ? tools.findIndex((tool) => tool.id === id)
    : started
      ? -1
      : tools.findIndex((tool) => tool.label === (name ?? 'Tool') && tool.status === 'running')
  const previous = tools[index]
  const label = name ?? previous?.label ?? 'Tool'
  const output = started
    ? previous?.output
    : firstText(event.preview, event.summary, event.error, previous?.output)
  const tool: ToolCall = {
    id: previous?.id ?? id ?? createId(),
    kind: child ? 'subagent' : toolKind(label),
    label,
    input: started
      ? firstText(event.preview, event.goal, event.task, previous?.input)
      : previous?.input,
    output,
    status: started
      ? (previous?.status ?? 'running')
      : previous?.status === 'denied'
        ? 'denied'
        : outcome(event, output),
  }
  if (index === -1) return [...tools, tool]
  return tools.with(index, tool)
}

export function approvalToolId(tools: ToolCall[], command: string) {
  // Approval events do not always carry a tool ID. Only associate a unique, exact preview.
  const matches = tools.filter(
    (tool) =>
      tool.label === 'terminal' &&
      tool.status === 'running' &&
      tool.input?.trim() === command.trim(),
  )
  if (matches.length === 1) return matches[0].id
}

export function denyTool(tools: ToolCall[], id: string | undefined) {
  // An unkeyed start must stay eligible to consume its legacy completion event.
  const index = id?.startsWith('tool:') ? tools.findIndex((tool) => tool.id === id) : -1
  if (index === -1 || tools[index].status === 'denied') return tools
  return tools.with(index, { ...tools[index], status: 'denied' })
}

export function settleTools(tools: ToolCall[], runStatus: string): ToolCall[] {
  if (!tools.some((tool) => tool.status === 'running')) return tools
  const status = isInterrupted(runStatus) ? 'interrupted' : 'unconfirmed'
  return tools.map((tool) => (tool.status === 'running' ? { ...tool, status } : tool))
}

const jsFrame = /^\s*at .+(?::\d+:\d+\)?|\(<anonymous>\))$/
const pythonFrame = /^\s*File "[^"]+", line \d+/
const pythonError = /^[\w.]+(?:Error|Exception)(?::|$)/

export function describeToolError(output: string) {
  const result = resultFields(output)
  const message = firstText(result?.error, result?.output, output)?.trim() ?? ''
  for (const text of [result?.stack, result?.error, result?.output, output]) {
    if (typeof text !== 'string') continue
    const lines = text.trim().split(/\r?\n/)
    const lastPythonFrame = lines.findLastIndex((line) => pythonFrame.test(line))
    if (lastPythonFrame !== -1 && lines.includes('Traceback (most recent call last):')) {
      const errorIndex = lines.findIndex(
        (line, index) => index > lastPythonFrame && pythonError.test(line),
      )
      if (errorIndex !== -1) {
        return {
          title: lines[errorIndex],
          trace: {
            message: lines.slice(errorIndex).join('\n'),
            frames: lines.slice(0, errorIndex),
          },
        }
      }
      return { title: lines[0], trace: { message: lines[0], frames: lines.slice(1) } }
    }
    const firstFrame = lines.findIndex((line) => jsFrame.test(line))
    if (firstFrame !== -1) {
      const summary = lines.slice(0, firstFrame).join('\n') || firstText(result?.error) || ''
      return {
        title: summary.split('\n', 1)[0],
        trace: { message: summary, frames: lines.slice(firstFrame) },
      }
    }
  }
  return { title: message.split(/\r?\n/, 1)[0] }
}
