import { useQueryClient } from '@tanstack/react-query'
import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { useStore } from 'zustand'
import { createStore } from 'zustand/vanilla'
import { ApiError, isRecord } from '@/api/client'
import { jobsKey } from '@/api/jobs'
import {
  cacheCreatedSession,
  createSession,
  refreshSessionAfterRun,
  sessionKeys,
} from '@/api/sessions'
import {
  getRun,
  resolveUnknownRun,
  respondToApproval,
  respondToClarification,
  runEventsPath,
  startRun,
  stopRun,
  unknownRunIdentity,
  type ApprovalChoice,
  type ControlIdentity,
  type RunStatus,
  type UnknownRunIdentity,
} from '@/api/runs'
import { readSse } from '@/api/sse'
import type { ModelSelection } from '@/api/models'
import type { RunPrompt } from '@/lib/chat-attachments'
import { createId } from '@/lib/id'
import { forgetRun, trackedRun, trackRun } from '@/lib/tracked-runs'
import type { Attachment, Message, ToolCall } from '@/mockup-data'

const validChoices = new Set<ApprovalChoice>(['once', 'session', 'always', 'deny'])
const terminalStatuses = new Set(['completed', 'failed', 'interrupted', 'cancelled'])

export type RunControl = ControlIdentity & { key: string } & (
    | { kind: 'approval'; command: string; choices: ApprovalChoice[] }
    | { kind: 'clarify'; question: string }
  )

type LiveTool = ToolCall & { id: string; failed?: boolean }
export type RunReview = { canResolve: boolean; pending?: boolean; error?: string }

export type LiveTurn = {
  key: string
  text?: string
  attachments?: Attachment[]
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
  checking?: boolean
  review?: RunReview
  reviewed?: boolean
  before: Set<string>
}

type ActiveRun = {
  key: string
  id?: string
  cursor?: string
  reconnectable?: boolean
  review?: { identity?: UnknownRunIdentity; pending?: boolean }
  stopRequested: boolean
  controller: AbortController
}

function controlFrom(kind: string, value: Record<string, unknown>): RunControl | undefined {
  const requestId = value.prompt_id ?? value.request_id
  const identity = {
    request_id: typeof requestId === 'string' ? requestId : undefined,
    execution_generation:
      typeof value.execution_generation === 'number' ? value.execution_generation : undefined,
  }
  const key = identity.request_id ?? kind
  if (kind === 'approval') {
    const choices = Array.isArray(value.choices)
      ? value.choices.filter((choice): choice is ApprovalChoice => validChoices.has(choice))
      : (['once', 'deny'] as const)
    const command = value.command ?? value.description
    return {
      ...identity,
      key,
      kind,
      command: typeof command === 'string' ? command : 'Hermes is requesting approval.',
      choices: [...choices],
    }
  }
  if (
    kind === 'clarify' &&
    typeof value.question === 'string' &&
    identity.request_id &&
    identity.execution_generation !== undefined
  ) {
    return { ...identity, key, kind, question: value.question }
  }
}

function addControl(controls: RunControl[], control: RunControl) {
  return [...controls.filter((existing) => existing.key !== control.key), control]
}

function updateTool(tools: LiveTool[], event: Record<string, unknown>, name: string, type: string) {
  const isChild = type.startsWith('subagent.')
  const key = isChild
    ? (event.child_session_id ??
      (event.delegation_id !== undefined && event.task_index !== undefined
        ? JSON.stringify([event.delegation_id, event.task_index])
        : undefined))
    : event.tool_call_id
  const started = type.endsWith('.started') || type.endsWith('.start')
  const previous =
    key === undefined
      ? started
        ? undefined
        : tools.findLast((tool) => tool.label === name)
      : tools.find((tool) => tool.id === String(key))
  const kind = name === 'terminal' ? 'terminal' : /file|patch/.test(name) ? 'file' : 'web'
  const detail = [event.preview, event.summary, event.task, previous?.output].find(
    (value) => typeof value === 'string' && value.length > 0,
  )
  const next: LiveTool = {
    id: previous?.id ?? (key === undefined ? createId() : String(key)),
    kind,
    label: name,
    output: typeof detail === 'string' ? detail : '',
    failed:
      type === 'tool.failed' ||
      event.error === true ||
      ['error', 'failed', 'failure'].includes(String(event.status)),
  }
  return previous ? tools.map((tool) => (tool.id === previous.id ? next : tool)) : [...tools, next]
}

function applyEvent(turn: LiveTurn, event: Record<string, unknown>) {
  const type = event.event
  if (type === 'message.delta' && typeof event.delta === 'string')
    return { ...turn, output: turn.output + event.delta }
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
    const name = type.startsWith('subagent.')
      ? 'Subagent'
      : typeof event.tool === 'string'
        ? event.tool
        : 'Tool'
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
  const [turnStore] = useState(() => createStore<Partial<Record<string, LiveTurn>>>(() => ({})))
  const active = useRef(new Map<string, ActiveRun>())
  const uncertain = useRef(
    new Map<string, { key: string; prompt: RunPrompt; model?: ModelSelection }>(),
  )

  useEffect(() => {
    const runs = active.current
    return () => {
      for (const run of runs.values()) run.controller.abort()
      runs.clear()
    }
  }, [])

  function update(id: string, run: ActiveRun, change: (turn: LiveTurn) => LiveTurn) {
    turnStore.setState((current) => {
      const turn = current[id]
      return turn?.key === run.key ? { ...current, [id]: change(turn) } : current
    }, true)
  }

  function setTurn(id: string, turn: LiveTurn) {
    turnStore.setState((current) => ({ ...current, [id]: turn }), true)
  }

  function finish(id: string, run: ActiveRun, status: string, output?: string, error?: string) {
    update(id, run, (turn) => ({
      ...turn,
      running: false,
      stopping: false,
      controls: [],
      output: output || turn.output,
      checking: false,
      disconnected: false,
      review: undefined,
      reviewed: status === 'reviewed',
      elapsed: (Date.now() - turn.startedAt) / 1000,
      error:
        error ??
        (status === 'failed'
          ? 'Hermes could not complete the response.'
          : status === 'interrupted'
            ? 'The run was interrupted.'
            : undefined),
    }))
    if (active.current.get(id) === run) {
      active.current.delete(id)
      if (run.id) forgetRun(id, run.id)
    }
    void refreshSessionAfterRun(query, id)
    void query.invalidateQueries({ queryKey: sessionKeys.messages(id) })
    void query.invalidateQueries({ queryKey: jobsKey })
  }

  function observeStatus(id: string, run: ActiveRun, status: RunStatus) {
    if (terminalStatuses.has(status.status)) {
      finish(id, run, status.status, status.output, status.error)
      return true
    }
    if (status.status === 'unknown') {
      const identity = status.run_id === run.id ? unknownRunIdentity(status) : undefined
      run.review = { identity }
      run.reconnectable = !identity
      run.stopRequested = false
      update(id, run, (turn) => ({
        ...turn,
        checking: false,
        running: false,
        stopping: false,
        disconnected: false,
        controls: [],
        output: status.output || turn.output,
        error: undefined,
        review: { canResolve: Boolean(identity) },
      }))
      void query.invalidateQueries({ queryKey: sessionKeys.messages(id) })
      return true
    }
    run.review = undefined
    const controls = status.pending_controls?.flatMap((value) => {
      const control = controlFrom(String(value.kind), value)
      return control ? [control] : []
    })
    update(id, run, (turn) => ({
      ...turn,
      running: true,
      checking: false,
      review: undefined,
      controls: controls ?? turn.controls,
    }))
    return false
  }

  function pauseTracking(id: string, run: ActiveRun, error: string, running = false) {
    run.reconnectable = true
    update(id, run, (turn) => ({
      ...turn,
      running,
      checking: false,
      disconnected: true,
      error,
      controls: [],
    }))
  }

  async function stream(id: string, run: ActiveRun, runId: string, pollFirst = false) {
    const signal = run.controller.signal
    let attempts = 0
    while (!signal.aborted && !run.review) {
      if (pollFirst || attempts > 0) {
        let missing = false
        try {
          const status = await getRun(runId, signal)
          if (signal.aborted || observeStatus(id, run, status)) return
        } catch (error) {
          if (signal.aborted) return
          if (error instanceof ApiError) {
            missing = error.status === 404
            if (error.status === 401 || error.status === 403) {
              pauseTracking(id, run, error.message)
              return
            }
          }
        }
        if (attempts > 6) {
          if (missing)
            finish(
              id,
              run,
              'unavailable',
              undefined,
              'Hermes no longer reports this run. Check the result before repeating your request.',
            )
          else
            pauseTracking(
              id,
              run,
              'Connection to the run was lost. Check its status before repeating your request.',
              true,
            )
          return
        }
        if (attempts > 0)
          await delay(Math.min(500 * 2 ** (attempts - 1), 8000), signal).catch(() => undefined)
        if (signal.aborted) return
      }
      try {
        for await (const frame of readSse(runEventsPath(runId), signal, run.cursor)) {
          if (
            frame.id !== undefined &&
            run.cursor !== undefined &&
            Number(frame.id) <= Number(run.cursor)
          )
            continue
          if (frame.id !== undefined) run.cursor = frame.id
          let payload: unknown
          try {
            payload = JSON.parse(frame.data)
          } catch {
            continue
          }
          if (!isRecord(payload)) continue
          const event = {
            ...payload,
            event: typeof payload.event === 'string' ? payload.event : frame.event,
          }
          if (event.event.startsWith('run.')) {
            const status = event.event.slice(4)
            if (status === 'unknown') break
            if (terminalStatuses.has(status)) {
              finish(
                id,
                run,
                status,
                typeof payload.output === 'string' ? payload.output : undefined,
                typeof payload.error === 'string' ? payload.error : undefined,
              )
              return
            }
          }
          if (event.event === 'replay.truncated') {
            // Status provides the final answer even if the retained event window has gaps.
            update(id, run, (turn) => ({ ...turn, output: '', tools: [], controls: [] }))
          } else {
            update(id, run, (turn) => ({
              ...applyEvent(turn, event),
              checking: false,
              running: true,
              elapsed: (Date.now() - turn.startedAt) / 1000,
            }))
          }
        }
      } catch (error) {
        if (signal.aborted) return
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
          pauseTracking(id, run, error.message)
          return
        }
      }
      attempts += 1
    }
  }

  async function stop(id: string) {
    const run = active.current.get(id)
    if (!run || run.stopRequested || run.review) return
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

  async function send(id: string, prompt: RunPrompt, model?: ModelSelection) {
    if (active.current.has(id)) return false
    if (restore(id)) return false
    const { text, attachments, mode, input = text } = prompt
    const prior = uncertain.current.get(id)
    const priorInput = prior?.prompt.input ?? prior?.prompt.text
    const sameRequest =
      prior &&
      prior.model?.model === model?.model &&
      prior.model?.provider === model?.provider &&
      prior.prompt.mode === mode &&
      (input === priorInput ||
        (Array.isArray(input) &&
          Array.isArray(priorInput) &&
          JSON.stringify(input) === JSON.stringify(priorInput)))
    const run: ActiveRun = {
      key: sameRequest ? prior.key : createId(),
      stopRequested: false,
      controller: new AbortController(),
    }
    const signal = run.controller.signal
    active.current.set(id, run)
    const before = new Set(
      query.getQueryData<Message[]>(sessionKeys.messages(id))?.map(({ id }) => id),
    )
    setTurn(id, {
      key: run.key,
      text,
      attachments,
      output: '',
      tools: [],
      controls: [],
      running: true,
      stopping: false,
      accepted: false,
      startedAt: Date.now(),
      before,
    })
    try {
      let started: RunStatus
      for (let retry = 0; ; retry++) {
        try {
          started = await startRun(id, input, run.key, model, signal, mode)
          break
        } catch (error) {
          if (!(error instanceof ApiError) || !error.retryable || retry >= 2) throw error
          await delay(500 * 2 ** retry, signal)
        }
      }
      run.id = started.run_id
      trackRun(id, run.id)
      uncertain.current.delete(id)
      update(id, run, (turn) => ({ ...turn, accepted: true }))
      if (started.status === 'unknown') {
        void stream(id, run, run.id, true)
        return true
      }
      if (run.stopRequested) {
        run.stopRequested = false
        void stop(id)
      }
      void stream(id, run, run.id)
      return true
    } catch (error) {
      if (!signal.aborted) {
        const retryable = error instanceof ApiError && error.retryable
        if (retryable) uncertain.current.set(id, { key: run.key, prompt, model })
        else uncertain.current.delete(id)
        finish(id, run, 'failed', undefined, errorMessage(error))
        if (retryable) update(id, run, (turn) => ({ ...turn, admissionUncertain: true }))
      }
      return false
    }
  }

  function restore(id: string) {
    if (active.current.has(id)) return false
    const runId = trackedRun(id)
    if (!runId) return false
    const run: ActiveRun = {
      key: createId(),
      id: runId,
      stopRequested: false,
      controller: new AbortController(),
    }
    active.current.set(id, run)
    setTurn(id, {
      key: run.key,
      output: '',
      tools: [],
      controls: [],
      running: false,
      stopping: false,
      accepted: true,
      checking: true,
      startedAt: Date.now(),
      before: new Set(),
    })
    void stream(id, run, runId, true)
    return true
  }

  async function markReviewed(id: string) {
    const run = active.current.get(id)
    const review = run?.review
    if (!run?.id || !review?.identity || review.pending) return
    const signal = run.controller.signal
    review.pending = true
    update(id, run, (turn) => ({ ...turn, review: { canResolve: true, pending: true } }))
    try {
      const receipt = await resolveUnknownRun(run.id, review.identity, signal)
      if (signal.aborted) return
      if (receipt.run_id !== run.id || receipt.outcome !== 'interrupted')
        throw new Error('Hermes did not confirm the review.')
      finish(id, run, 'reviewed')
    } catch (error) {
      if (signal.aborted) return
      if (error instanceof ApiError && error.status === 409) {
        try {
          const current = await getRun(run.id, signal)
          if (signal.aborted) return
          if (!observeStatus(id, run, current)) void stream(id, run, run.id)
          if (run.review)
            update(id, run, (turn) => ({
              ...turn,
              review: {
                canResolve: Boolean(run.review?.identity),
                error: 'Hermes rejected the review. Check the result again before confirming.',
              },
            }))
          return
        } catch {
          if (signal.aborted) return
        }
      }
      update(id, run, (turn) => ({
        ...turn,
        review: { canResolve: true, error: errorMessage(error) },
      }))
    } finally {
      review.pending = false
    }
  }

  async function createConversation({ text, attachments }: RunPrompt) {
    const title = (text.trim() || attachments[0]?.name || 'New chat')
      .replace(/\s+/g, ' ')
      .slice(0, 55)
    const session = await createSession(title)
    void cacheCreatedSession(query, session)
    query.setQueryData(sessionKeys.messages(session.id), [])
    return session.id
  }

  async function openConversation(prompt: RunPrompt, model?: ModelSelection) {
    const id = await createConversation(prompt)
    void send(id, prompt, model)
    return id
  }

  async function respond(id: string, control: RunControl, value: string) {
    const run = active.current.get(id)
    if (!run?.id || run.review) return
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
      update(id, run, (turn) => ({
        ...turn,
        error: undefined,
        controls: turn.controls.filter(({ key }) => key !== control.key),
      }))
    } catch (error) {
      update(id, run, (turn) => ({ ...turn, error: errorMessage(error) }))
    }
  }

  function reconnect(id: string) {
    const run = active.current.get(id)
    if (!run?.id || !run.reconnectable) return
    run.reconnectable = false
    run.review = undefined
    update(id, run, (turn) => ({
      ...turn,
      checking: true,
      running: false,
      review: undefined,
      disconnected: false,
      error: undefined,
    }))
    void stream(id, run, run.id, true)
  }

  function retryAdmission(id: string) {
    const pending = uncertain.current.get(id)
    if (pending) void send(id, pending.prompt, pending.model)
  }

  return {
    turnStore,
    createConversation,
    openConversation,
    send,
    stop,
    respond,
    reconnect,
    retryAdmission,
    restore,
    markReviewed,
  }
}

export const RunsContext = createContext<ReturnType<typeof useRunController> | null>(null)

export function useRuns() {
  const context = useContext(RunsContext)
  if (!context) throw new Error('Hermes runs require a provider.')
  return context
}

export function useRunState<T>(select: (turns: Partial<Record<string, LiveTurn>>) => T) {
  return useStore(useRuns().turnStore, select)
}
