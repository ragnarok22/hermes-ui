import { useQueryClient } from '@tanstack/react-query'
import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { useStore } from 'zustand'
import { createStore } from 'zustand/vanilla'
import { ApiError, isRecord } from '@/api/client'
import { useProfile } from '@/api/profile-context'
import { jobsKey } from '@/api/jobs'
import {
  cacheCreatedSession,
  createSession,
  getSession,
  readSessionMessages,
  refreshSessionAfterRun,
  sessionKeys,
  stopOpeningTitle,
  watchOpeningTitle,
} from '@/api/sessions'
import {
  getRun,
  isAdmissionUncertain,
  resolveUnknownRun,
  respondToApproval,
  respondToClarification,
  runEventsPath,
  runRequestBody,
  startRun,
  stopRun,
  unknownRunIdentity,
  withOriginalPreviews,
  type ApprovalChoice,
  type ControlIdentity,
  type RunStatus,
  type UnknownRunIdentity,
} from '@/api/runs'
import { readSse } from '@/api/sse'
import type { ModelSelection } from '@/api/models'
import type { RunPrompt } from '@/lib/chat-attachments'
import { chatPreview } from '@/lib/chat-copy'
import { mergeChatActivity } from '@/lib/chat-history'
import type { AssistantMessage, Attachment, Message, ToolCall, UserMessage } from '@/lib/chat-types'
import { createId } from '@/lib/id'
import { approvalToolId, denyTool, settleTools, updateTools } from '@/lib/tool-activity'
import {
  admissionFingerprint,
  canReplayAdmission,
  forgetRun,
  openingChat,
  rememberAdmission,
  rememberOpeningChat,
  runTracking,
  trackRun,
  type ConversationSource,
  type PendingAdmission,
  type TurnAnchor,
} from '@/lib/tracked-runs'

const validChoices = new Set<ApprovalChoice>(['once', 'session', 'always', 'deny'])
const terminalStatuses = new Set(['completed', 'failed', 'interrupted', 'cancelled'])
const maxLiveOutput = 512_000
const maxToolPreview = 16_000
const maxLiveTools = 100
const maxLiveThoughts = 20
const maxFinishedOverlays = 16

export type RunControl = ControlIdentity & { key: string } & (
    | { kind: 'approval'; command: string; choices: ApprovalChoice[]; toolId?: string }
    | { kind: 'clarify'; question: string }
  )

export type RunReview = { canResolve: boolean; pending?: boolean; error?: string }

export type LiveTurn = TurnAnchor & {
  key: string
  text?: string
  attachments?: Attachment[]
  openingPreview?: string
  output: string
  outputTruncated?: boolean
  tools: ToolCall[]
  thoughts?: string[]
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
  finishedAt?: number
}

type ActiveRun = TurnAnchor & {
  key: string
  id?: string
  cursor?: string
  titlePoll?: ReturnType<typeof watchOpeningTitle>
  reconnectable?: boolean
  review?: { identity?: UnknownRunIdentity; pending?: boolean }
  stopRequested: boolean
  discarded?: boolean
  controller: AbortController
}

function sameUserMessage(message: UserMessage, turn: LiveTurn) {
  return (
    message.text === (turn.text ?? '') &&
    message.attachments.length === (turn.attachments?.length ?? 0) &&
    message.attachments.every(({ name }, index) => name === turn.attachments?.[index]?.name)
  )
}

export function savedTurnMessages(messages: Message[], turn: LiveTurn) {
  if (turn.before === undefined) return {}
  const anchor = turn.before === null ? -1 : messages.findLastIndex(({ id }) => id === turn.before)
  if (anchor === -1 && turn.before !== null) return {}
  // Match replies only within the new turn, before the following user's message.
  let index = anchor + 1
  while (index < messages.length && messages[index].role !== 'user') index++
  const user = messages[index]
  if (user?.role !== 'user' || (turn.text !== undefined && !sameUserMessage(user, turn))) return {}
  let assistant: AssistantMessage | undefined
  for (let i = index + 1; i < messages.length; i++) {
    const message = messages[i]
    if (message.role === 'user') break
    if (
      turn.outputTruncated
        ? message.text.startsWith(turn.output)
        : message.text === turn.output || (turn.finishedAt !== undefined && !turn.output)
    )
      assistant = message
  }
  return { user, assistant }
}

function historyRepresentsTurn(turn: LiveTurn, messages: Message[]) {
  if (turn.finishedAt === undefined || !turn.accepted) return false
  const { user, assistant } = savedTurnMessages(messages, turn)
  if (!user || !assistant) return false
  if (!turn.tools.length && !turn.thoughts?.length) return true
  const activity = assistant.activity
  if (!activity) return false
  const merged = mergeChatActivity(activity, {
    running: false,
    tools: turn.tools,
    thoughts: turn.thoughts,
  })
  // The merge preserves the saved tools when the live trace adds nothing to them.
  return (
    merged?.tools.length === activity.tools.length &&
    activity.tools.every((tool, index) => tool === merged.tools[index]) &&
    (merged.thoughts?.length ?? 0) === (activity.thoughts?.length ?? 0)
  )
}

function reconcileTurn(turn: LiveTurn, messages?: Message[]) {
  if (!messages || !historyRepresentsTurn(turn, messages)) return turn
  if (!turn.error && !turn.reviewed) return undefined
  return {
    key: turn.key,
    accepted: false,
    running: false,
    stopping: false,
    startedAt: turn.startedAt,
    finishedAt: turn.finishedAt,
    error: turn.error,
    reviewed: turn.reviewed,
    output: '',
    tools: [],
    controls: [],
  }
}

function addOutput(turn: LiveTurn, text: string) {
  if (turn.outputTruncated) return turn
  const remaining = maxLiveOutput - turn.output.length
  return {
    ...turn,
    output: turn.output + text.slice(0, remaining),
    outputTruncated: text.length > remaining,
  }
}

function controlFrom(
  kind: string,
  value: Record<string, unknown>,
  tools: ToolCall[],
): RunControl | undefined {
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
      toolId: typeof value.command === 'string' ? approvalToolId(tools, value.command) : undefined,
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

function applyEvent(turn: LiveTurn, event: Record<string, unknown>) {
  const type = event.event
  if (type === 'message.delta' && typeof event.delta === 'string')
    return addOutput(turn, event.delta)
  if (type === 'message.interim' && !event.already_streamed && typeof event.text === 'string') {
    return addOutput(turn, event.text + '\n\n')
  }
  if (type === 'reasoning.available' && typeof event.text === 'string') {
    const thought = event.text.trim().slice(0, maxToolPreview)
    if (thought && turn.thoughts?.at(-1) !== thought) {
      return { ...turn, thoughts: [...(turn.thoughts ?? []), thought].slice(-maxLiveThoughts) }
    }
  }
  if (type === 'approval.request' || type === 'clarify.request') {
    const control = controlFrom(type.split('.')[0], event, turn.tools)
    return control ? { ...turn, controls: addControl(turn.controls, control) } : turn
  }
  if (type === 'approval.settled' || type === 'approval.responded' || type === 'clarify.settled') {
    const key = event.prompt_id ?? event.request_id ?? type.split('.')[0]
    const control = turn.controls.find((control) => control.key === key)
    return {
      ...turn,
      tools:
        control?.kind === 'approval' && event.choice === 'deny'
          ? denyTool(turn.tools, control.toolId)
          : turn.tools,
      controls: turn.controls.filter((control) => control.key !== key),
    }
  }
  const tools = updateTools(turn.tools, event)
  if (tools === turn.tools) return turn
  return {
    ...turn,
    tools: tools.slice(-maxLiveTools).map((tool) =>
      (tool.input?.length ?? 0) > maxToolPreview || (tool.output?.length ?? 0) > maxToolPreview
        ? {
            ...tool,
            input: tool.input?.slice(0, maxToolPreview),
            output: tool.output?.slice(0, maxToolPreview),
          }
        : tool,
    ),
  }
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Could not complete the request.'
}

export function admissionHelp(pending: PendingAdmission) {
  if (!canReplayAdmission(pending))
    return 'The send could not be confirmed and can no longer be retried safely. Check this conversation before sending the request elsewhere.'
  return 'The send could not be confirmed. To retry, enter the same message and attach the same files in the original order. The original model and reasoning settings will be used.'
}

async function withSendLock<T>(key: string, send: () => Promise<T>) {
  if (typeof navigator === 'undefined' || !navigator.locks) return send()
  return navigator.locks.request('hermes-ui:send:' + key, { ifAvailable: true }, (lock) => {
    if (!lock) throw new Error('Another tab is already sending this message.')
    return send()
  })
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
  const workspace = useProfile()
  const profile = workspace?.id
  const storageScope = workspace?.storageScope
  const [turnStore] = useState(() => createStore<Partial<Record<string, LiveTurn>>>(() => ({})))
  const active = useRef(new Map<string, ActiveRun>())
  const opening = useRef(new Set<ConversationSource>())
  const lifetime = useRef<AbortController>(null)

  useEffect(() => {
    const runs = active.current
    const scope = (lifetime.current ??= new AbortController())
    const unsubscribe = query.getQueryCache().subscribe((event) => {
      const [app, resource, id] = event.query.queryKey
      if (app !== 'hermes' || typeof id !== 'string') return
      if (resource === 'messages' && event.type === 'updated')
        reconcileHistory(id, event.query.state.data as Message[] | undefined)
      if (resource === 'session' && event.type === 'removed') stopOpeningTitle(query, id)
    })
    return () => {
      unsubscribe()
      scope.abort()
      lifetime.current = null
      for (const run of runs.values()) run.controller.abort()
      runs.clear()
    }

    function reconcileHistory(id: string, messages: Message[] | undefined) {
      if (!messages) return
      turnStore.setState((current) => {
        const turn = current[id]
        if (!turn) return current
        const reconciled = reconcileTurn(turn, messages)
        if (turn === reconciled) return current
        const next = { ...current }
        if (reconciled) next[id] = reconciled
        else delete next[id]
        return next
      }, true)
    }
  }, [query, turnStore])

  function scopeSignal() {
    return (lifetime.current ??= new AbortController()).signal
  }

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
    if (active.current.get(id) !== run) return
    active.current.delete(id)
    if (run.id) forgetRun(id, run.id, storageScope)
    const now = Date.now()
    const messages = query.getQueryData<Message[]>(sessionKeys.messages(id))
    turnStore.setState((current) => {
      const turn = current[id]
      if (turn?.key !== run.key) return current
      const settled: LiveTurn = {
        ...(output ? addOutput({ ...turn, output: '', outputTruncated: false }, output) : turn),
        running: false,
        stopping: false,
        controls: [],
        tools: settleTools(turn.tools, status),
        checking: false,
        disconnected: false,
        review: undefined,
        reviewed: status === 'reviewed',
        finishedAt: now,
        elapsed: (now - turn.startedAt) / 1000,
        error:
          error ??
          (status === 'failed'
            ? 'Hermes could not complete the response.'
            : status === 'interrupted'
              ? 'The run was interrupted.'
              : undefined),
      }
      const next = { ...current, [id]: reconcileTurn(settled, messages) }
      if (!next[id]) delete next[id]
      const overlays = Object.entries(next)
        .flatMap(([key, item]) =>
          item?.finishedAt !== undefined && !item.error ? [{ key, at: item.finishedAt }] : [],
        )
        .sort((first, second) => first.at - second.at)
      for (const { key } of overlays.slice(0, Math.max(0, overlays.length - maxFinishedOverlays)))
        delete next[key]
      return next
    }, true)
    if (run.titlePoll) void run.titlePoll.finish(status === 'completed')
    else void refreshSessionAfterRun(query, id, false, profile)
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
        ...(status.output
          ? addOutput({ ...turn, output: '', outputTruncated: false }, status.output)
          : {}),
        error: undefined,
        review: { canResolve: Boolean(identity) },
      }))
      void query.invalidateQueries({ queryKey: sessionKeys.messages(id) })
      return true
    }
    run.review = undefined
    update(id, run, (turn) => {
      const controls = status.pending_controls?.flatMap((value) => {
        const control = controlFrom(String(value.kind), value, turn.tools)
        return control ? [control] : []
      })
      return {
        ...turn,
        running: true,
        checking: false,
        review: undefined,
        controls: controls ?? turn.controls,
      }
    })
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
          const status = await getRun(runId, signal, profile)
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
          pauseTracking(
            id,
            run,
            missing
              ? 'Hermes no longer reports this run. Check the result before repeating your request.'
              : 'Connection to the run was lost. Check its status before repeating your request.',
            !missing,
          )
          return
        }
        if (attempts > 0)
          await delay(Math.min(500 * 2 ** (attempts - 1), 8000), signal).catch(() => undefined)
        if (signal.aborted) return
      }
      try {
        for await (const frame of readSse(runEventsPath(runId), signal, run.cursor, profile)) {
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
            update(id, run, (turn) => ({
              ...turn,
              output: '',
              outputTruncated: false,
              tools: [],
              thoughts: undefined,
              controls: [],
            }))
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
    if (!run?.id || run.stopRequested || run.review || run.reconnectable) return
    run.stopRequested = true
    update(id, run, (turn) => ({ ...turn, stopping: true, error: undefined }))
    try {
      await stopRun(run.id, profile)
    } catch (error) {
      run.stopRequested = false
      update(id, run, (turn) => ({ ...turn, stopping: false, error: errorMessage(error) }))
    }
  }

  async function send(id: string, prompt: RunPrompt, model?: ModelSelection) {
    return withSendLock(storageScope ? `${storageScope}:${id}` : id, () => admit(id, prompt, model))
  }

  function showUncertain(id: string, pending: PendingAdmission, error?: string) {
    setTurn(id, {
      key: pending.key,
      before: pending.before,
      output: '',
      tools: [],
      controls: [],
      running: false,
      stopping: false,
      accepted: false,
      startedAt: pending.createdAt,
      admissionUncertain: true,
      error: error ?? admissionHelp(pending),
    })
  }

  async function admit(id: string, prompt: RunPrompt, model?: ModelSelection) {
    if (active.current.has(id) || restore(id)) return false
    const tracked = runTracking(id, storageScope)
    const prior = tracked?.kind === 'admission' ? tracked : undefined
    if (prior && !canReplayAdmission(prior)) {
      showUncertain(id, prior)
      return false
    }
    if (prior?.previewIds) prompt = withOriginalPreviews(prompt, prior.previewIds)
    const { text, attachments, input = text } = prompt
    const chosenModel = prior ? prior.model : model
    const mode = prior ? prior.mode : prompt.mode
    const body = runRequestBody(id, input, chosenModel, mode)
    const earlierTurn = turnStore.getState()[id]
    const messages = query.getQueryData<Message[]>(sessionKeys.messages(id))
    const run: ActiveRun = {
      key: prior?.key ?? createId(),
      before: prior ? prior.before : messages ? (messages.at(-1)?.id ?? null) : undefined,
      openingTurn: prior ? prior.openingTurn : messages?.length === 0,
      stopRequested: false,
      controller: new AbortController(),
    }
    const signal = run.controller.signal
    active.current.set(id, run)
    setTurn(id, {
      key: run.key,
      output: '',
      tools: [],
      controls: [],
      running: false,
      stopping: false,
      accepted: false,
      checking: true,
      startedAt: Date.now(),
      before: run.before,
    })
    let pending = prior
    let started: RunStatus | undefined
    try {
      if (!prior && earlierTurn?.accepted && earlierTurn.finishedAt !== undefined) {
        // A just-finished reply can still be catching up in the history cache.
        const recent = await readSessionMessages(query, id, profile).catch(() => undefined)
        run.before = recent ? (recent.at(-1)?.id ?? null) : undefined
        update(id, run, (turn) => ({ ...turn, before: run.before }))
      }
      const fingerprint = await admissionFingerprint(run.key, body)
      if (signal.aborted) return false
      if (prior) {
        if (fingerprint !== prior.fingerprint || !canReplayAdmission(prior)) {
          showUncertain(
            id,
            prior,
            !canReplayAdmission(prior)
              ? admissionHelp(prior)
              : 'This does not match the pending send. Enter the original message and reattach the original files to retry.',
          )
          return false
        }
        // Verify that the original conversation still exists before replaying.
        const session = await getSession(
          id,
          AbortSignal.any([signal, AbortSignal.timeout(8_000)]),
          profile,
        )
        if (session?.id !== id || !canReplayAdmission(prior)) {
          showUncertain(
            id,
            prior,
            'Could not verify this chat for a safe retry. Open it to check the result.',
          )
          return false
        }
      } else {
        pending = {
          kind: 'admission',
          key: run.key,
          createdAt: Date.now(),
          fingerprint,
          before: run.before,
          openingTurn: run.openingTurn,
          model: chosenModel && { provider: chosenModel.provider, model: chosenModel.model },
          mode,
          previewIds: attachments.some(({ previewId }) => previewId)
            ? attachments.map(({ previewId }) => previewId ?? null)
            : undefined,
        }
        rememberAdmission(id, pending, storageScope)
      }
      started = await startRun(body, run.key, signal, profile)
    } catch (error) {
      if (!signal.aborted) {
        // A rejection of a retry cannot disprove the original admission.
        if (pending && (prior || isAdmissionUncertain(error))) {
          if (error instanceof ApiError && error.code === 'idempotency_key_conflict') {
            pending = { ...pending, replayBlocked: true }
            rememberAdmission(id, pending, storageScope)
          }
          showUncertain(id, pending)
        } else {
          if (pending) forgetRun(id, run.key, storageScope)
          update(id, run, (turn) => ({ ...turn, checking: false, error: errorMessage(error) }))
        }
      }
      return false
    } finally {
      if (!started && active.current.get(id) === run) active.current.delete(id)
    }
    if (run.discarded) return false
    run.id = started.run_id
    trackRun(id, run.id, run, storageScope)
    prompt.onAccepted?.(attachments)
    if (signal.aborted) return true
    update(id, run, (turn) => ({
      ...turn,
      accepted: true,
      text,
      attachments,
      openingPreview: run.openingTurn ? chatPreview(prompt) : undefined,
      checking: started.status === 'unknown',
      running: started.status !== 'unknown',
    }))
    if (run.openingTurn) run.titlePoll = watchOpeningTitle(query, id, scopeSignal(), profile)
    void stream(
      id,
      run,
      run.id,
      started.status === 'unknown' || terminalStatuses.has(started.status),
    )
    return true
  }

  function restore(id: string) {
    if (active.current.has(id)) return false
    const tracked = runTracking(id, storageScope)
    if (!tracked) return false
    if (tracked.kind === 'admission') {
      if (!turnStore.getState()[id]?.admissionUncertain) showUncertain(id, tracked)
      return false
    }
    const run: ActiveRun = {
      key: createId(),
      id: tracked.runId,
      before: tracked.before,
      openingTurn: tracked.openingTurn,
      stopRequested: false,
      controller: new AbortController(),
    }
    if (run.openingTurn) run.titlePoll = watchOpeningTitle(query, id, scopeSignal(), profile)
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
      before: run.before,
    })
    void stream(id, run, tracked.runId, true)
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
      const receipt = await resolveUnknownRun(run.id, review.identity, signal, profile)
      if (signal.aborted) return
      if (receipt.run_id !== run.id || receipt.outcome !== 'interrupted')
        throw new Error('Hermes did not confirm the review.')
      finish(id, run, 'reviewed')
    } catch (error) {
      if (signal.aborted) return
      if (error instanceof ApiError && error.status === 409) {
        try {
          const current = await getRun(run.id, signal, profile)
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

  async function openConversation(
    prompt: RunPrompt,
    model?: ModelSelection,
    source: ConversationSource = 'chat',
  ) {
    if (opening.current.has(source)) throw new Error('A message is already being sent.')
    const previous = openingChat(source, storageScope)
    const entry = previous ?? { id: `api_${createId()}`, created: false }
    const { id } = entry
    opening.current.add(source)
    rememberOpeningChat(source, entry, storageScope)
    const signal = scopeSignal()
    try {
      return await withSendLock(storageScope ? `${storageScope}:${id}` : id, async () => {
        if (signal.aborted) throw signal.reason
        if (!entry.created) {
          try {
            const session = await createSession(id, signal, profile)
            if (openingChat(source, storageScope)?.id !== id)
              throw new Error('This chat was closed.')
            void cacheCreatedSession(query, session)
            rememberOpeningChat(source, { id, created: true }, storageScope)
          } catch (error) {
            if (error instanceof ApiError && !isAdmissionUncertain(error))
              rememberOpeningChat(source, undefined, storageScope)
            throw error
          }
        }
        const tracked = runTracking(id, storageScope)
        if (!tracked) {
          if (previous) {
            try {
              if ((await readSessionMessages(query, id, profile)).length)
                throw new Error('This chat already has a message. Open it to check the result.')
            } catch (error) {
              if (error instanceof ApiError && error.status === 404)
                rememberOpeningChat(source, undefined, storageScope)
              throw error
            }
          }
          if (!previous) query.setQueryData(sessionKeys.messages(id), [])
        }
        if (signal.aborted) throw signal.reason
        if (openingChat(source, storageScope)?.id !== id) throw new Error('This chat was closed.')
        if (!(await admit(id, prompt, model)))
          throw new Error(
            turnStore.getState()[id]?.error ??
              'This chat already has a run. Open it to check the result.',
          )
        rememberOpeningChat(source, undefined, storageScope)
        signal.throwIfAborted()
        return id
      })
    } finally {
      opening.current.delete(source)
    }
  }

  async function respond(id: string, control: RunControl, value: string) {
    const run = active.current.get(id)
    if (
      !run?.id ||
      run.review ||
      run.reconnectable ||
      !turnStore.getState()[id]?.controls.includes(control)
    )
      return
    const { request_id, execution_generation } = control
    const identity = { request_id, execution_generation }
    try {
      if (control.kind === 'approval') {
        const choice = value as ApprovalChoice
        if (!control.choices.includes(choice)) return
        await respondToApproval(run.id, identity, choice, profile)
      } else {
        await respondToClarification(run.id, identity, value, profile)
      }
      update(id, run, (turn) => ({
        ...turn,
        error: undefined,
        tools:
          control.kind === 'approval' && value === 'deny'
            ? denyTool(turn.tools, control.toolId)
            : turn.tools,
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

  function discardConversation(id: string) {
    const run = active.current.get(id)
    if (run) {
      run.discarded = true
      run.controller.abort()
      active.current.delete(id)
    }
    const tracked = runTracking(id, storageScope)
    if (tracked) forgetRun(id, tracked.kind === 'run' ? tracked.runId : tracked.key, storageScope)
    for (const source of ['chat', 'tasks'] as const) {
      if (openingChat(source, storageScope)?.id === id)
        rememberOpeningChat(source, undefined, storageScope)
    }
    stopOpeningTitle(query, id)
    turnStore.setState((current) => {
      if (!current[id]) return current
      const next = { ...current }
      delete next[id]
      return next
    }, true)
  }

  return {
    turnStore,
    openConversation,
    discardConversation,
    send,
    stop,
    respond,
    reconnect,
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
