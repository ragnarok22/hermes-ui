import { useQueryClient } from '@tanstack/react-query'
import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { ApiError, isRecord } from '@/api/client'
import { jobsKey } from '@/api/jobs'
import { createSession, sessionKeys } from '@/api/sessions'
import { getRun, respondToApproval, respondToClarification, runEventsPath, startRun, stopRun, type ApprovalChoice, type ControlIdentity } from '@/api/runs'
import { readSse } from '@/api/sse'
import type { ModelSelection } from '@/api/models'
import type { ReasoningMode } from '@/lib/chat-copy'
import { createId } from '@/lib/id'
import type { Message, ToolCall } from '@/mockup-data'

const validChoices = new Set<ApprovalChoice>(['once', 'session', 'always', 'deny'])
const terminalStatuses = new Set(['completed', 'failed', 'interrupted', 'cancelled'])

export type RunControl = ControlIdentity & { key: string } & (
  | { kind: 'approval'; command: string; choices: ApprovalChoice[] }
  | { kind: 'clarify'; question: string }
)

type LiveTool = ToolCall & { id: string; failed?: boolean }
type LiveTurn = {
  key: string
  text: string
  output: string
  tools: LiveTool[]
  controls: RunControl[]
  running: boolean
  stopping: boolean
  accepted: boolean
  startedAt: number
  elapsed?: number
  error?: string
  disconnected?: boolean
  admissionUncertain?: boolean
  before: Set<string>
}

type ActiveRun = {
  key: string
  id?: string
  cursor?: string
  reconnectable?: boolean
  stopRequested: boolean
  controller: AbortController
}

function controlFrom(kind: string, value: Record<string, unknown>): RunControl | undefined {
  const requestId = value.prompt_id ?? value.request_id
  const identity = {
    request_id: typeof requestId === 'string' ? requestId : undefined,
    execution_generation: typeof value.execution_generation === 'number' ? value.execution_generation : undefined,
  }
  const key = identity.request_id ?? kind
  if (kind === 'approval') {
    const choices = Array.isArray(value.choices)
      ? value.choices.filter((choice): choice is ApprovalChoice => validChoices.has(choice))
      : (['once', 'deny'] as const)
    const command = value.command ?? value.description
    return { ...identity, key, kind, command: typeof command === 'string' ? command : 'Hermes is requesting approval.', choices: [...choices] }
  }
  if (kind === 'clarify' && typeof value.question === 'string' && identity.request_id && identity.execution_generation !== undefined) {
    return { ...identity, key, kind, question: value.question }
  }
}

function addControl(controls: RunControl[], control: RunControl) {
  return [...controls.filter((existing) => existing.key !== control.key), control]
}

function updateTool(tools: LiveTool[], event: Record<string, unknown>, name: string, type: string) {
  const isChild = type.startsWith('subagent.')
  const key = isChild
    ? event.child_session_id ?? (event.delegation_id !== undefined && event.task_index !== undefined ? JSON.stringify([event.delegation_id, event.task_index]) : undefined)
    : event.tool_call_id
  const started = type.endsWith('.started') || type.endsWith('.start')
  const previous = key === undefined
    ? (started ? undefined : tools.findLast((tool) => tool.label === name))
    : tools.find((tool) => tool.id === String(key))
  const kind = name === 'terminal' ? 'terminal' : /file|patch/.test(name) ? 'file' : 'web'
  const detail = [event.preview, event.summary, event.task, previous?.output].find((value) => typeof value === 'string' && value.length > 0)
  const next: LiveTool = {
    id: previous?.id ?? (key === undefined ? createId() : String(key)),
    kind,
    label: name,
    output: typeof detail === 'string' ? detail : '',
    failed: type === 'tool.failed' || event.error === true || ['error', 'failed', 'failure'].includes(String(event.status)),
  }
  return previous ? tools.map((tool) => tool.id === previous.id ? next : tool) : [...tools, next]
}

function applyEvent(turn: LiveTurn, event: Record<string, unknown>) {
  const type = event.event
  if (type === 'message.delta' && typeof event.delta === 'string') return { ...turn, output: turn.output + event.delta }
  if (type === 'message.interim' && !event.already_streamed && typeof event.text === 'string') {
    return { ...turn, output: turn.output + event.text + '\n\n' }
  }
  if (type === 'approval.request' || type === 'clarify.request') {
    const control = controlFrom(type.split('.')[0], event)
    return control ? { ...turn, controls: addControl(turn.controls, control) } : turn
  }
  if (type === 'approval.settled' || type === 'approval.responded' || type === 'clarify.settled') {
    const key = event.prompt_id ?? event.request_id ?? type.split('.')[0]
    return { ...turn, controls: turn.controls.filter((control) => control.key !== key) }
  }
  if (typeof type === 'string' && (type.startsWith('tool.') || type.startsWith('subagent.'))) {
    const name = type.startsWith('subagent.') ? 'Subagent' : typeof event.tool === 'string' ? event.tool : 'Tool'
    return { ...turn, tools: updateTool(turn.tools, event, name, type) }
  }
  return turn
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Could not complete the request.'
}

function delay(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort)
      resolve()
    }, ms)
    function abort() {
      clearTimeout(timer)
      reject(signal.reason)
    }
    if (signal.aborted) abort()
    else signal.addEventListener('abort', abort, { once: true })
  })
}

export function useRunController() {
  const query = useQueryClient()
  const [turns, setTurns] = useState<Record<string, LiveTurn>>({})
  const active = useRef(new Map<string, ActiveRun>())
  const uncertain = useRef(new Map<string, { key: string; input: string; model?: ModelSelection; mode?: ReasoningMode }>())

  useEffect(() => {
    const runs = active.current
    return () => {
      for (const run of runs.values()) run.controller.abort()
      runs.clear()
    }
  }, [])

  function update(id: string, run: ActiveRun, change: (turn: LiveTurn) => LiveTurn) {
    setTurns((current) => current[id]?.key === run.key ? { ...current, [id]: change(current[id]) } : current)
  }

  async function finish(id: string, run: ActiveRun, status: string, output?: string, error?: string) {
    update(id, run, (turn) => ({
      ...turn, running: false, stopping: false, controls: [], output: output || turn.output,
      elapsed: (Date.now() - turn.startedAt) / 1000,
      error: error ?? (status === 'failed' ? 'Hermes could not complete the response.' : status === 'interrupted' ? 'The run was interrupted.' : undefined),
    }))
    if (active.current.get(id) === run) active.current.delete(id)
    void query.invalidateQueries({ queryKey: sessionKeys.detail(id) })
    void query.invalidateQueries({ queryKey: sessionKeys.messages(id) })
    void query.invalidateQueries({ queryKey: sessionKeys.list })
    void query.invalidateQueries({ queryKey: jobsKey })
  }

  async function stream(id: string, run: ActiveRun, runId: string) {
    const signal = run.controller.signal
    let attempts = 0
    while (!signal.aborted) {
      try {
        for await (const frame of readSse(runEventsPath(runId), signal, run.cursor)) {
          if (frame.id !== undefined && run.cursor !== undefined && Number(frame.id) <= Number(run.cursor)) continue
          if (frame.id !== undefined) run.cursor = frame.id
          let payload: unknown
          try { payload = JSON.parse(frame.data) } catch { continue }
          if (!isRecord(payload)) continue
          const event = { ...payload, event: typeof payload.event === 'string' ? payload.event : frame.event }
          if (event.event.startsWith('run.')) {
            const status = event.event.slice(4)
            if (terminalStatuses.has(status)) {
              await finish(id, run, status, typeof payload.output === 'string' ? payload.output : undefined, typeof payload.error === 'string' ? payload.error : undefined)
              return
            }
          }
          if (event.event === 'replay.truncated') {
            // Status provides the final answer even if the retained event window has gaps.
            update(id, run, (turn) => ({ ...turn, output: '', tools: [], controls: [] }))
          } else {
            update(id, run, (turn) => ({ ...applyEvent(turn, event), elapsed: (Date.now() - turn.startedAt) / 1000 }))
          }
        }
      } catch (error) {
        if (signal.aborted) return
        if (error instanceof ApiError && error.status === 401) {
          await finish(id, run, 'failed', undefined, error.message)
          return
        }
      }
      if (signal.aborted) return

      try {
        const status = await getRun(runId, signal)
        if (terminalStatuses.has(status.status)) {
          await finish(id, run, status.status, status.output, status.error)
          return
        }
        if (status.pending_controls) {
          const controls = status.pending_controls.flatMap((value) => {
            const control = controlFrom(String(value.kind), value)
            return control ? [control] : []
          })
          update(id, run, (turn) => ({ ...turn, controls }))
        }
      } catch (error) {
        if (signal.aborted) return
        if (error instanceof ApiError && error.status === 401) {
          await finish(id, run, 'failed', undefined, error.message)
          return
        }
      }
      if (++attempts > 6) {
        run.reconnectable = true
        update(id, run, (turn) => ({ ...turn, disconnected: true, error: 'Connection to the run was lost. Reconnect or stop the run.' }))
        return
      }
      await delay(Math.min(500 * 2 ** (attempts - 1), 8000), signal).catch(() => undefined)
    }
  }

  async function stop(id: string) {
    const run = active.current.get(id)
    if (!run || run.stopRequested) return
    run.stopRequested = true
    update(id, run, (turn) => ({ ...turn, stopping: true, error: undefined }))
    if (!run.id) return
    try {
      await stopRun(run.id)
    } catch (error) {
      run.stopRequested = false
      update(id, run, (turn) => ({ ...turn, stopping: false, error: errorMessage(error) }))
    }
  }

  async function send(id: string, text: string, model?: ModelSelection, mode?: ReasoningMode) {
    if (active.current.has(id)) return false
    const prior = uncertain.current.get(id)
    const sameRequest = prior?.input === text && prior.model?.model === model?.model && prior.model?.provider === model?.provider && prior.mode === mode
    const run: ActiveRun = { key: sameRequest ? prior.key : createId(), stopRequested: false, controller: new AbortController() }
    const signal = run.controller.signal
    active.current.set(id, run)
    const before = new Set(query.getQueryData<Message[]>(sessionKeys.messages(id))?.map(({ id }) => id))
    setTurns((current) => ({
      ...current,
      [id]: { key: run.key, text, output: '', tools: [], controls: [], running: true, stopping: false, accepted: false, startedAt: Date.now(), before },
    }))
    try {
      for (let retry = 0; ; retry++) {
        try {
          run.id = (await startRun(id, text, run.key, model, signal, mode)).run_id
          break
        } catch (error) {
          if (!(error instanceof ApiError) || !error.retryable || retry >= 2) throw error
          await delay(500 * 2 ** retry, signal)
        }
      }
      uncertain.current.delete(id)
      update(id, run, (turn) => ({ ...turn, accepted: true }))
      if (run.stopRequested) {
        run.stopRequested = false
        void stop(id)
      }
      void stream(id, run, run.id)
      return true
    } catch (error) {
      if (!signal.aborted) {
        const retryable = error instanceof ApiError && error.retryable
        if (retryable) uncertain.current.set(id, { key: run.key, input: text, model, mode })
        else uncertain.current.delete(id)
        await finish(id, run, 'failed', undefined, errorMessage(error))
        if (retryable) update(id, run, (turn) => ({ ...turn, admissionUncertain: true }))
      }
      return false
    }
  }

  async function openConversation(text: string, model?: ModelSelection, mode?: ReasoningMode) {
    const title = text.trim().replace(/\s+/g, ' ').slice(0, 55)
    const session = await createSession(title)
    query.setQueryData(sessionKeys.detail(session.id), session)
    query.setQueryData(sessionKeys.messages(session.id), [])
    void query.invalidateQueries({ queryKey: sessionKeys.list })
    void send(session.id, text, model, mode)
    return session.id
  }

  async function respond(id: string, control: RunControl, value: string) {
    const run = active.current.get(id)
    if (!run?.id) return
    const { request_id, execution_generation } = control
    const identity = { request_id, execution_generation }
    try {
      if (control.kind === 'approval') {
        const choice = value as ApprovalChoice
        if (!control.choices.includes(choice)) return
        await respondToApproval(run.id, identity, choice)
      } else {
        await respondToClarification(run.id, identity, value)
      }
      update(id, run, (turn) => ({ ...turn, error: undefined, controls: turn.controls.filter(({ key }) => key !== control.key) }))
    } catch (error) {
      update(id, run, (turn) => ({ ...turn, error: errorMessage(error) }))
    }
  }

  function reconnect(id: string) {
    const run = active.current.get(id)
    if (!run?.id || !run.reconnectable) return
    run.reconnectable = false
    update(id, run, (turn) => ({ ...turn, disconnected: false, error: undefined }))
    void stream(id, run, run.id)
  }

  function retryAdmission(id: string) {
    const pending = uncertain.current.get(id)
    if (pending) void send(id, pending.input, pending.model, pending.mode)
  }

  return { turns, openConversation, send, stop, respond, reconnect, retryAdmission }
}

export const RunsContext = createContext<ReturnType<typeof useRunController> | null>(null)

export function useRuns() {
  const context = useContext(RunsContext)
  if (!context) throw new Error('Hermes runs require a provider.')
  return context
}
