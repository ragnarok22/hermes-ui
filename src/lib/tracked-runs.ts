import type { ModelSelection } from '../api/models.ts'
import type { ReasoningMode } from './chat-copy.ts'

const runPrefix = 'active-run'
const openingPrefix = 'opening-chat'
// Leave a margin before Hermes can expire this admission and accept the key again.
const replayWindow = 23 * 60 * 60 * 1_000
const opaqueId = /^[a-z0-9-]{1,64}$/
const fallback = new Map<string, string | undefined>()
const scopedKey = (prefix: string, id: string, profile?: string) =>
  profile ? `hermes-ui:profile:${profile}:${prefix}:${id}` : `hermes-ui:${prefix}:${id}`

export type ConversationSource = 'chat' | 'tasks'
export type OpeningChat = { id: string; created: boolean }
export type TurnAnchor = { before?: string | null; openingTurn?: boolean }
export type PendingAdmission = TurnAnchor & {
  kind: 'admission'
  key: string
  createdAt: number
  fingerprint?: string
  replayBlocked?: boolean
  previewIds?: (string | null)[]
  model?: ModelSelection
  mode?: ReasoningMode
}
export type TrackedRun = TurnAnchor & { kind: 'run'; runId: string }

function read(key: string, tab = false) {
  if (fallback.has(key)) return fallback.get(key)
  try {
    return (tab ? sessionStorage : localStorage).getItem(key) || undefined
  } catch {
    return undefined
  }
}

function write(key: string, value?: string, tab = false) {
  try {
    const storage = tab ? sessionStorage : localStorage
    if (value === undefined) storage.removeItem(key)
    else storage.setItem(key, value)
    fallback.delete(key)
  } catch {
    fallback.set(key, value)
  }
}

export function runTracking(
  sessionId: string,
  profile?: string,
): PendingAdmission | TrackedRun | undefined {
  const raw = read(scopedKey(runPrefix, sessionId, profile))
  if (!raw) return
  if (!raw.startsWith('{')) return { kind: 'run', runId: raw } // Previous UI versions.
  try {
    const entry = JSON.parse(raw) as PendingAdmission | TrackedRun
    if (entry.before !== undefined && entry.before !== null && typeof entry.before !== 'string')
      return
    if (entry.kind === 'run' && typeof entry.runId === 'string' && entry.runId) return entry
    if (
      entry.kind === 'admission' &&
      typeof entry.key === 'string' &&
      opaqueId.test(entry.key) &&
      Number.isFinite(entry.createdAt) &&
      (entry.replayBlocked === undefined || typeof entry.replayBlocked === 'boolean') &&
      (entry.fingerprint === undefined || /^[a-f0-9]{64}$/.test(entry.fingerprint)) &&
      (entry.previewIds === undefined ||
        (Array.isArray(entry.previewIds) &&
          entry.previewIds.length <= 5 &&
          entry.previewIds.every(
            (id) => id === null || (typeof id === 'string' && opaqueId.test(id)),
          ))) &&
      (entry.model === undefined ||
        (entry.model &&
          typeof entry.model.model === 'string' &&
          typeof entry.model.provider === 'string')) &&
      (entry.mode === undefined || ['auto', 'quick', 'reason'].includes(entry.mode))
    )
      return entry
  } catch {
    return undefined
  }
}

export function rememberAdmission(
  sessionId: string,
  admission: PendingAdmission,
  profile?: string,
) {
  write(scopedKey(runPrefix, sessionId, profile), JSON.stringify(admission))
}

export function trackRun(
  sessionId: string,
  runId: string,
  { before, openingTurn }: TurnAnchor,
  profile?: string,
) {
  const entry: TrackedRun = { kind: 'run', runId, before, openingTurn }
  write(scopedKey(runPrefix, sessionId, profile), JSON.stringify(entry))
}

export function forgetRun(sessionId: string, identity: string, profile?: string) {
  const current = runTracking(sessionId, profile)
  if (current && (current.kind === 'admission' ? current.key : current.runId) === identity)
    write(scopedKey(runPrefix, sessionId, profile))
}

export function openingChat(source: ConversationSource, profile?: string): OpeningChat | undefined {
  const raw = read(scopedKey(openingPrefix, source, profile), true)
  if (!raw) return
  try {
    const entry = JSON.parse(raw) as OpeningChat
    if (typeof entry.id === 'string' && entry.id && typeof entry.created === 'boolean') return entry
  } catch {
    return undefined
  }
}

export function rememberOpeningChat(
  source: ConversationSource,
  entry?: OpeningChat,
  profile?: string,
) {
  write(scopedKey(openingPrefix, source, profile), entry && JSON.stringify(entry), true)
}

export function canReplayAdmission(
  { createdAt, fingerprint, replayBlocked }: PendingAdmission,
  now = Date.now(),
) {
  return Boolean(
    fingerprint && !replayBlocked && now >= createdAt && now - createdAt < replayWindow,
  )
}

export async function admissionFingerprint(key: string, body: unknown) {
  if (!crypto.subtle) return
  const data = new TextEncoder().encode(JSON.stringify([key, body]))
  const digest = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}
