import type { ReasoningMode } from '@/lib/chat-copy'
import { json, request } from './client'
import type { ModelSelection } from './models'

export type RunStatus = {
  run_id: string
  status: string
  output?: string
  error?: string
  pending_controls?: Record<string, unknown>[]
}

export type ControlIdentity = {
  request_id?: string
  execution_generation?: number
}

export type ApprovalChoice = 'once' | 'session' | 'always' | 'deny'

const runPath = (id: string): `/v1/runs/${string}` => '/v1/runs/' + encodeURIComponent(id) as `/v1/runs/${string}`

export function startRun(sessionId: string, input: string, idempotencyKey: string, model?: ModelSelection, signal?: AbortSignal, mode?: ReasoningMode) {
  const effort = mode === 'quick' ? 'low' : mode === 'reason' ? 'high' : undefined
  const modelOptions = effort ? { model_options: { reasoning_effort: effort } } : undefined
  return request<RunStatus>('/v1/runs', {
    ...json('POST', { session_id: sessionId, input, ...model, ...modelOptions }, { 'Idempotency-Key': idempotencyKey }),
    signal,
  })
}

export function runEventsPath(runId: string) {
  return `${runPath(runId)}/events` as const
}

export function getRun(runId: string, signal?: AbortSignal) {
  return request<RunStatus>(runPath(runId), { signal })
}

export function stopRun(runId: string) {
  return request<unknown>(`${runPath(runId)}/stop`, { method: 'POST' })
}

export function respondToApproval(runId: string, identity: ControlIdentity, choice: ApprovalChoice) {
  return request<unknown>(`${runPath(runId)}/approval`, json('POST', { ...identity, choice }))
}

export function respondToClarification(runId: string, identity: ControlIdentity, answer: string) {
  return request<unknown>(`${runPath(runId)}/clarify`, json('POST', { ...identity, answer }))
}
