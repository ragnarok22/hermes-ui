import type { RunInput, RunPrompt } from '../lib/chat-attachments.ts'
import type { ReasoningMode } from '../lib/chat-copy.ts'
import { ApiError, json, request } from './client.ts'
import type { ModelSelection } from './models.ts'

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

export function runRequestBody(
  sessionId: string,
  input: RunInput,
  model?: ModelSelection,
  mode?: ReasoningMode,
) {
  const effort = mode === 'quick' ? 'low' : mode === 'reason' ? 'high' : undefined
  return {
    session_id: sessionId,
    input,
    instructions: chatFormattingInstructions,
    model: model?.model,
    provider: model?.provider,
    model_options: effort ? { reasoning_effort: effort } : undefined,
  }
}

export function withOriginalPreviews(prompt: RunPrompt, previewIds: (string | null)[]) {
  const { input, attachments, text } = prompt
  const content = Array.isArray(input) ? input[0].content : undefined
  const intro = content?.[0]
  if (!content || intro?.type !== 'text' || previewIds.length !== attachments.length) return prompt
  const heading = (files: RunPrompt['attachments']) =>
    `${text ? `${text}\n\n` : ''}[Hermes UI attachments: ${JSON.stringify(
      files.map(({ name, previewId }) => (previewId ? { name, previewId } : name)),
    )}]`
  if (intro.text !== heading(attachments)) return prompt
  const restored = attachments.map((attachment, index) => ({
    ...attachment,
    previewId: previewIds[index] ?? undefined,
  }))
  return {
    ...prompt,
    attachments: restored,
    input: [
      { role: 'user', content: [{ ...intro, text: heading(restored) }, ...content.slice(1)] },
    ],
  } satisfies RunPrompt
}

export async function startRun(
  body: ReturnType<typeof runRequestBody>,
  idempotencyKey: string,
  signal: AbortSignal,
  profile?: string,
) {
  const started = await request<RunStatus>('/v1/runs', {
    ...json('POST', body, { 'Idempotency-Key': idempotencyKey }),
    profile,
    signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
  })
  if (
    typeof started?.run_id !== 'string' ||
    !started.run_id.trim() ||
    typeof started.status !== 'string' ||
    !started.status
  )
    throw new Error('Hermes returned an invalid run receipt.')
  return started
}

export function isAdmissionUncertain(error: unknown) {
  return (
    !(error instanceof ApiError) ||
    error.status === 0 ||
    error.status === 408 ||
    error.status >= 500 ||
    error.code === 'idempotency_key_conflict'
  )
}

export function runEventsPath(runId: string) {
  return `${runPath(runId)}/events` as const
}

export function getRun(runId: string, signal?: AbortSignal, profile?: string) {
  const timeout = AbortSignal.timeout(8_000)
  return request<RunStatus>(runPath(runId), {
    profile,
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
  profile?: string,
) {
  return request<{ run_id: string; outcome: string }>(`${runPath(runId)}/resolve-unknown`, {
    ...json('POST', {
      admission_id: identity.admission_id,
      execution_generation: identity.execution_generation,
    }),
    profile,
    signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
  })
}

export function stopRun(runId: string, profile?: string) {
  return request<unknown>(`${runPath(runId)}/stop`, { method: 'POST', profile })
}

export function respondToApproval(
  runId: string,
  identity: ControlIdentity,
  choice: ApprovalChoice,
  profile?: string,
) {
  return request<unknown>(`${runPath(runId)}/approval`, {
    ...json('POST', { ...identity, choice }),
    profile,
  })
}

export function respondToClarification(
  runId: string,
  identity: ControlIdentity,
  answer: string,
  profile?: string,
) {
  return request<unknown>(`${runPath(runId)}/clarify`, {
    ...json('POST', { ...identity, answer }),
    profile,
  })
}
