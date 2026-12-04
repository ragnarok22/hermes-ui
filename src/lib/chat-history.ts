import { contentText, messageToolCalls, type WireMessage } from '../../shared/chat-transcript.ts'
import { isRecord } from '../api/client.ts'
import { readAttachmentHistory } from './chat-attachments.ts'
import type { ChatActivity, CitationSource, Message, ToolCall } from './chat-types.ts'
import { readCitationSource } from './citations.ts'
import { storedToolStatus, toolKind } from './tool-activity.ts'

export type { WireMessage } from '../../shared/chat-transcript.ts'

const previewLimit = 16_000

function preview(text: string) {
  return text.length > previewLimit ? `${text.slice(0, previewLimit)}\n…` : text || undefined
}

function wireCallId(value: unknown) {
  const id = typeof value === 'string' ? value.split('|', 1)[0].trim() : value
  if (typeof id === 'number' || (typeof id === 'string' && id !== '')) return `tool:${id}`
}

export function readChatHistory(rows: WireMessage[]): Message[] {
  const messages: Message[] = []
  let tools: ToolCall[] = []
  let thoughts: string[] = []
  let updates: string[] = []
  let updateIds: string[] = []
  let activityId: string | undefined
  // Provider call IDs can repeat in later steps, and a turn can have several batches of calls.
  const toolIds = new Set<string>()
  const pending = new Map<string, number>()
  const pendingAliases = new Map<number, string[]>()

  function flush(id = activityId, text = '', sources?: CitationSource[]) {
    if (id === undefined) return
    const activity =
      activityId === undefined
        ? undefined
        : { running: false, tools, thoughts, updates, ...(updateIds.length ? { updateIds } : {}) }
    messages.push({
      id,
      role: 'assistant',
      text,
      activity,
      ...(sources?.length ? { sources } : {}),
    })
    tools = []
    thoughts = []
    updates = []
    updateIds = []
    activityId = undefined
    toolIds.clear()
    pending.clear()
    pendingAliases.clear()
  }

  for (const row of rows) {
    if (row.display_kind === 'hidden') continue
    const id = String(row.id)
    const text = contentText(row.content)
    if (row.role === 'user') {
      flush()
      if (text) messages.push({ id, role: 'user', ...readAttachmentHistory(text) })
      continue
    }
    if (row.role === 'tool') {
      const callId = wireCallId(row.tool_call_id)
      const index =
        callId === undefined
          ? tools.findIndex((tool) => tool.status === 'unconfirmed' && tool.label === row.tool_name)
          : (pending.get(callId) ?? -1)
      const aliases = pendingAliases.get(index)
      if (aliases) {
        // An overlapping call may already have reused one of these aliases.
        for (const alias of aliases) if (pending.get(alias) === index) pending.delete(alias)
        pendingAliases.delete(index)
      }
      const previous = tools[index]
      if (!previous && !row.tool_name && !callId) continue
      activityId ??= `activity:${id}`
      const output = text || (isRecord(row.content) ? JSON.stringify(row.content) : '')
      const label = previous?.label ?? row.tool_name ?? 'Tool'
      const tool: ToolCall = {
        id: previous?.id ?? (callId && !toolIds.has(callId) ? callId : `result:${id}`),
        label,
        kind: toolKind(label),
        status: storedToolStatus(output),
        input: previous?.input,
        output: preview(output),
      }
      if (index === -1) {
        toolIds.add(tool.id)
        tools.push(tool)
      } else tools[index] = tool
      continue
    }
    if (row.role !== 'assistant') continue

    const thought = typeof row.reasoning_content === 'string' ? row.reasoning_content.trim() : ''
    const reasoning = thought || (typeof row.reasoning === 'string' ? row.reasoning.trim() : '')
    if (reasoning && thoughts.at(-1) !== reasoning) {
      activityId ??= `activity:${id}`
      thoughts.push(reasoning)
    }
    const calls = messageToolCalls(row.tool_calls)
    for (const { position, call, name, args } of calls) {
      activityId ??= `activity:${id}`
      const aliases = [
        wireCallId(call.call_id),
        wireCallId(call.id),
        wireCallId(call.response_item_id),
      ].filter((value) => value !== undefined)
      const callId = aliases[0]
      const input = typeof args === 'string' ? args : (JSON.stringify(args) ?? '')
      const toolId = callId && !toolIds.has(callId) ? callId : `call:${id}:${position}`
      if (aliases.length) pendingAliases.set(tools.length, aliases)
      for (const alias of aliases) pending.set(alias, tools.length)
      toolIds.add(toolId)
      tools.push({
        id: toolId,
        kind: toolKind(name),
        label: name,
        input: preview(input),
        status: 'unconfirmed',
      })
    }
    if (text && calls.length) {
      updates.push(text)
      updateIds.push(id)
    } else if (text) {
      const sources = Array.isArray(row.content)
        ? row.content.flatMap((part: unknown) => {
            const source = isRecord(part) ? readCitationSource(part) : undefined
            return source ? [source] : []
          })
        : undefined
      flush(id, text, sources)
    }
  }
  flush()
  return messages
}

export function matchesChatMessage(message: Message, id: string) {
  return (
    message.id === id || (message.role === 'assistant' && message.activity?.updateIds?.includes(id))
  )
}

export function mergeChatActivity(
  stored: ChatActivity | undefined,
  live: ChatActivity | undefined,
) {
  if (!stored || !live) return live ?? stored
  const remaining = new Set(live.tools)
  const tools = stored.tools.map((tool): ToolCall => {
    const match =
      live.tools.find((item) => remaining.has(item) && item.id === tool.id) ??
      live.tools.find(
        (item) => remaining.has(item) && !item.id.startsWith('tool:') && item.label === tool.label,
      )
    if (!match) return tool
    remaining.delete(match)
    const input = tool.input ?? match.input
    const output = tool.output ?? match.output
    const status =
      tool.status === 'unconfirmed' ||
      match.status === 'denied' ||
      (tool.status === 'completed' && match.status === 'failed')
        ? match.status
        : tool.status
    return input === tool.input && output === tool.output && status === tool.status
      ? tool
      : { ...tool, input, output, status }
  })
  const thoughts = stored.thoughts ?? []
  let liveThoughts = live.thoughts ?? []
  if (thoughts.length && liveThoughts.length) {
    const storedThoughts = new Set(thoughts)
    liveThoughts = liveThoughts.filter((thought) => !storedThoughts.has(thought))
  }
  return {
    ...live,
    tools: [...tools, ...remaining],
    thoughts: [...thoughts, ...liveThoughts],
    updates: stored.updates,
    updateIds: stored.updateIds,
  }
}
