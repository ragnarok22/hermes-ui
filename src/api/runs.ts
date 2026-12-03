import type { ReasoningMode } from '@/lib/chat-copy'
import { json, request } from './client'
import type { ModelSelection } from './models'

export type RunStatus = {
  run_id: string
  status: string
  admission_id?: string
  execution_generation?: number
  output?: string
  error?: string
  pending_controls?: Record<string, unknown>[]
}

export type UnknownRunIdentity = {
  admission_id: string
  execution_generation: number
}

export type ControlIdentity = {
  request_id?: string
  execution_generation?: number
}

export type ApprovalChoice = 'once' | 'session' | 'always' | 'deny'

const runPath = (id: string): `/v1/runs/${string}` =>
  ('/v1/runs/' + encodeURIComponent(id)) as `/v1/runs/${string}`

const chatFormattingInstructions =
  'When using headings, lists, tables, or code blocks in chat replies, use valid GitHub Flavored Markdown. ' +
  'Include a header separator row in tables and use triple backticks around multiline code. ' +
  'If the user asks for a specific output format, such as raw JSON or plain text, follow that format.'

export function startRun(
  sessionId: string,
  input: RunInput,
  idempotencyKey: string,
  model?: ModelSelection,
  signal?: AbortSignal,
  mode?: ReasoningMode,
) {
  const effort = mode === 'quick' ? 'low' : mode === 'reason' ? 'high' : undefined
  const modelOptions = effort ? { model_options: { reasoning_effort: effort } } : undefined
  return request<RunStatus>('/v1/runs', {
    ...json(
      'POST',
      {
        session_id: sessionId,
        input,
        instructions: chatFormattingInstructions,
        ...model,
        ...modelOptions,
      },
      { 'Idempotency-Key': idempotencyKey },
    ),
    signal,
  })
}

export function runEventsPath(runId: string) {
  return `${runPath(runId)}/events` as const
}

export function getRun(runId: string, signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(8_000)
  return request<RunStatus>(runPath(runId), {
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  })
}

export function unknownRunIdentity(run: RunStatus): UnknownRunIdentity | undefined {
  const { admission_id, execution_generation } = run
  if (
    run.status === 'unknown' &&
    typeof admission_id === 'string' &&
    admission_id &&
    typeof execution_generation === 'number' &&
    Number.isSafeInteger(execution_generation) &&
    execution_generation >= 0
  ) {
    return { admission_id, execution_generation }
  }
}

export function resolveUnknownRun(
  runId: string,
  identity: UnknownRunIdentity,
  signal: AbortSignal,
) {
  return request<{ run_id: string; outcome: string }>(`${runPath(runId)}/resolve-unknown`, {
    ...json('POST', {
      admission_id: identity.admission_id,
      execution_generation: identity.execution_generation,
    }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
  })
}

export function stopRun(runId: string) {
  return request<unknown>(`${runPath(runId)}/stop`, { method: 'POST' })
}

export function respondToApproval(
  runId: string,
  identity: ControlIdentity,
  choice: ApprovalChoice,
) {
  return request<unknown>(`${runPath(runId)}/approval`, json('POST', { ...identity, choice }))
}

export function respondToClarification(runId: string, identity: ControlIdentity, answer: string) {
  return request<unknown>(`${runPath(runId)}/clarify`, json('POST', { ...identity, answer }))
}
import type { RunInput } from '@/lib/chat-attachments'
