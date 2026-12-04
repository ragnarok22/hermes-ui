import {
  queryOptions,
  useInfiniteQuery,
  useQuery,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query'
import {
  nextTranscriptOffset,
  transcriptPagePath,
  type TranscriptPage,
} from '../../shared/chat-transcript.ts'
import { ApiError, json, request } from './client.ts'
import { useProfile } from './profile-context.ts'
import type { MessageSearchTarget } from '../../shared/chat-search.ts'
import { matchesChatMessage, readChatHistory, type WireMessage } from '../lib/chat-history.ts'

export type HermesSession = {
  id: string
  source: string
  title?: string | null
  model?: string | null
  preview?: string | null
  started_at: number
  last_active?: number | null
  estimated_cost_usd?: number | null
  pinned?: boolean
}

type SessionPage = { data: HermesSession[]; has_more?: boolean; offset?: number }

export const sessionKeys = {
  list: ['hermes', 'sessions'] as const,
  detail: (id: string) => ['hermes', 'session', id] as const,
  messages: (id: string) => ['hermes', 'messages', id] as const,
}

const olderSessionsKey = [...sessionKeys.list, 'older'] as const
const pageSize = 50
// Overlap the windows so modest changes in server ordering between reads don't skip rows.
const pageStep = 45

const sessionPath = (id: string): `/api/sessions/${string}` =>
  ('/api/sessions/' + encodeURIComponent(id)) as `/api/sessions/${string}`

function listSessions(offset: number, signal: AbortSignal, profile?: string) {
  return request<SessionPage>(`/api/sessions?limit=${pageSize}&offset=${offset}`, {
    signal,
    profile,
  })
}

export function sessionPageHasMore(page: SessionPage) {
  // Hermes can backfill pinned rows, and some versions count only unpinned rows in has_more.
  return (
    page.data.length > 0 &&
    (page.has_more ||
      (page.data.length >= pageSize &&
        (page.has_more === undefined || page.data.some(({ pinned }) => pinned))))
  )
}

export function useSessions() {
  const profile = useProfile()?.id
  return useQuery({
    queryKey: sessionKeys.list,
    queryFn: ({ signal }) => listSessions(0, signal, profile),
    staleTime: 30_000,
  })
}

export function useOlderSessions() {
  const profile = useProfile()?.id
  return useInfiniteQuery({
    queryKey: olderSessionsKey,
    queryFn: ({ pageParam, signal }) => listSessions(pageParam, signal, profile),
    // Both views share the pages, but only an explicit browse or search should fetch them.
    enabled: false,
    initialPageParam: pageStep,
    getNextPageParam: (page, pages, offset) => {
      if (!sessionPageHasMore(page) || (page.offset !== undefined && page.offset !== offset)) return
      const previous = pages.at(-2)
      if (previous) {
        const seen = new Set(previous.data.map(({ id }) => id))
        if (page.data.every(({ id }) => seen.has(id))) return
      }
      return offset + pageStep
    },
  })
}

function sessionQuery(id: string, profile?: string) {
  return queryOptions({
    queryKey: sessionKeys.detail(id),
    queryFn: ({ signal }) => getSession(id, signal, profile),
  })
}

export function getSession(id: string, signal?: AbortSignal, profile?: string) {
  return request<{ session: HermesSession }>(sessionPath(id), { signal, profile }).then(
    ({ session }) => session,
  )
}

export function useSession(id: string) {
  const profile = useProfile()?.id
  return useQuery({ ...sessionQuery(id, profile), enabled: Boolean(id) })
}

function updateSessionList(query: QueryClient, session: HermesSession, insert = false) {
  function updatePage(page: SessionPage, prepend = false) {
    const index = page.data.findIndex(({ id }) => id === session.id)
    if (index === -1 && !prepend) return page
    const data = [...page.data]
    if (index === -1) data.unshift(session)
    // The gateway's detail and PATCH may omit list-only fields like preview and last_active.
    else data[index] = { ...data[index], ...session }
    return { ...page, data }
  }

  query.setQueryData<SessionPage>(sessionKeys.list, (page) => page && updatePage(page, insert))
  if (insert) return
  query.setQueryData<InfiniteData<SessionPage, number>>(
    olderSessionsKey,
    (cached) => cached && { ...cached, pages: cached.pages.map((page) => updatePage(page)) },
  )
}

function refreshSessionHead(query: QueryClient) {
  return query.invalidateQueries({ queryKey: sessionKeys.list, exact: true })
}

export async function cacheCreatedSession(query: QueryClient, session: HermesSession) {
  query.setQueryData(sessionKeys.detail(session.id), session)
  await query.cancelQueries({ queryKey: sessionKeys.list, exact: true })
  updateSessionList(query, session, true)
  await refreshSessionHead(query)
}

export async function cacheRenamedSession(query: QueryClient, session: HermesSession) {
  stopOpeningTitle(query, session.id)
  await Promise.all([
    query.cancelQueries({ queryKey: sessionKeys.list }),
    query.cancelQueries({ queryKey: sessionKeys.detail(session.id), exact: true }),
  ])
  query.setQueryData<HermesSession>(sessionKeys.detail(session.id), (current) => ({
    ...current,
    ...session,
  }))
  updateSessionList(query, session)
  await refreshSessionHead(query)
}

export async function resetSessionHistory(query: QueryClient, deletedId: string) {
  stopOpeningTitle(query, deletedId)
  await Promise.all([
    query.cancelQueries({ queryKey: sessionKeys.list, exact: true }),
    query.resetQueries({ queryKey: olderSessionsKey, exact: true }),
  ])
  query.setQueryData<SessionPage>(sessionKeys.list, (page) =>
    page ? { ...page, data: page.data.filter(({ id }) => id !== deletedId) } : page,
  )
  await refreshSessionHead(query)
}

async function refreshSessionDetail(
  query: QueryClient,
  id: string,
  signal?: AbortSignal,
  profile?: string,
) {
  const session = await query
    .fetchQuery({
      ...sessionQuery(id, profile),
      staleTime: 0,
      retry: false,
      queryFn: ({ signal: querySignal }) =>
        getSession(
          id,
          AbortSignal.any([querySignal, AbortSignal.timeout(8_000), ...(signal ? [signal] : [])]),
          profile,
        ),
    })
    .catch(() => undefined)
  if (session && !signal?.aborted) updateSessionList(query, session)
  return session
}

async function refreshRunDetail(
  query: QueryClient,
  id: string,
  signal?: AbortSignal,
  profile?: string,
) {
  if (signal?.aborted) return
  const session = await refreshSessionDetail(query, id, signal, profile)
  if (signal?.aborted) return
  const head = query.getQueryData<SessionPage>(sessionKeys.list)
  if (
    session?.last_active == null ||
    session.preview === undefined ||
    !head?.data.some((row) => row.id === session.id)
  ) {
    // If detail omits list fields or the chat wasn't in the head, check the authoritative first page.
    await refreshSessionHead(query)
  }
}

type TitlePoll = {
  finish: (completed: boolean) => Promise<void>
  cancel: () => void
}

const titlePolls = new WeakMap<QueryClient, Map<string, TitlePoll>>()

export function stopOpeningTitle(query: QueryClient, id: string) {
  titlePolls.get(query)?.get(id)?.cancel()
}

export function watchOpeningTitle(
  query: QueryClient,
  id: string,
  parent?: AbortSignal,
  profile?: string,
) {
  const polls = titlePolls.get(query) ?? new Map<string, TitlePoll>()
  titlePolls.set(query, polls)
  const existing = polls.get(id)
  if (existing) return existing

  const controller = new AbortController()
  const signal = parent ? AbortSignal.any([parent, controller.signal]) : controller.signal
  let completed: boolean | undefined
  let wake: (() => void) | undefined
  function wait(ms?: number) {
    if (signal.aborted) return Promise.resolve()
    return new Promise<void>((resolve) => {
      const timer = ms === undefined ? undefined : setTimeout(end, ms)
      function end() {
        clearTimeout(timer)
        signal.removeEventListener('abort', end)
        wake = undefined
        resolve()
      }
      wake = end
      signal.addEventListener('abort', end, { once: true })
    })
  }

  async function pollTitle() {
    for (const ms of [1_000, 2_000, 4_000, 8_000, 15_000, 30_000]) {
      if (completed !== undefined || signal.aborted) break
      await wait(ms)
      if (completed !== undefined || signal.aborted) break
      await refreshSessionDetail(query, id, signal, profile)
    }
    if (completed === undefined && !signal.aborted) await wait()
    await refreshRunDetail(query, id, signal, profile)
    if (!completed) return
    // Hermes may replace the initial title after the first reply has ended.
    for (const ms of [2_000, 5_000, 15_000]) {
      if (signal.aborted) return
      await wait(ms)
      if (signal.aborted || !query.getQueryState(sessionKeys.detail(id))) return
      await refreshSessionDetail(query, id, signal, profile)
    }
  }

  const settled = pollTitle().finally(() => polls.delete(id))
  const poll = {
    finish(isCompleted: boolean) {
      if (completed === undefined) {
        completed = isCompleted
        wake?.()
      }
      return settled
    },
    cancel: () => controller.abort(),
  }
  polls.set(id, poll)
  return poll
}

export function refreshSessionAfterRun(
  query: QueryClient,
  id: string,
  openingTurn = false,
  profile?: string,
) {
  if (openingTurn) return watchOpeningTitle(query, id, undefined, profile).finish(true)
  return refreshRunDetail(query, id, undefined, profile)
}

export function readSessionMessages(query: QueryClient, id: string, profile?: string) {
  return query.fetchQuery({ ...messagesQuery(id, profile), staleTime: 0, retry: false })
}

function messagesQuery(id: string, profile?: string) {
  return queryOptions({
    queryKey: sessionKeys.messages(id),
    queryFn: ({ signal }) =>
      request<{ data: WireMessage[] }>(`${sessionPath(id)}/messages?inline_images=false`, {
        profile,
        signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
      }).then(({ data }) => readChatHistory(data)),
  })
}

export function useMessages(id: string) {
  const profile = useProfile()?.id
  return useQuery({ ...messagesQuery(id, profile), enabled: Boolean(id) })
}

export function useMessageContext(id: string, target?: MessageSearchTarget) {
  const profile = useProfile()?.id
  return useQuery({
    queryKey: ['hermes', 'message-context', id, target?.id, target?.offset],
    enabled: Boolean(target),
    staleTime: Infinity,
    queryFn: async ({ signal }) => {
      if (!target) return []
      const read = (offset: number) =>
        request<TranscriptPage>(transcriptPagePath(id, offset), {
          profile,
          signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
        })
      const aroundTarget = (page: TranscriptPage) => {
        const messages = readChatHistory(page.data)
        const index = messages.findIndex((message) => matchesChatMessage(message, target.id))
        if (index !== -1) return messages.slice(Math.max(0, index - 8), index + 9)
      }
      const hinted = target.offset ? await read(target.offset) : undefined
      if (hinted) {
        const match = aroundTarget(hinted)
        if (match) return match
      }
      // If the result has moved, start at the beginning of the display transcript.
      let offset: number | undefined = 0
      while (offset !== undefined) {
        const page = offset === target.offset && hinted ? hinted : await read(offset)
        const match = aroundTarget(page)
        if (match) return match
        offset = nextTranscriptOffset(page, offset)
      }
      return []
    },
  })
}

export async function createSession(id?: string, signal?: AbortSignal, profile?: string) {
  // An explicit title is treated as user-authored and prevents Hermes from auto-titling.
  try {
    const response = await request<{ session: HermesSession }>('/api/sessions', {
      ...json('POST', { id }),
      profile,
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15_000)]) : undefined,
    })
    if (!response?.session?.id || (id && response.session.id !== id))
      throw new Error('Hermes returned an invalid chat receipt.')
    return response.session
  } catch (error) {
    if (
      !id ||
      !(error instanceof ApiError) ||
      error.status !== 409 ||
      error.code !== 'session_exists'
    )
      throw error
    const timeout = AbortSignal.timeout(8_000)
    const session = await getSession(
      id,
      signal ? AbortSignal.any([signal, timeout]) : timeout,
      profile,
    )
    if (session?.id !== id) throw new Error('Hermes returned an invalid chat receipt.')
    return session
  }
}

export function renameSession(id: string, title: string, profile?: string) {
  return request<{ session: HermesSession }>(sessionPath(id), {
    ...json('PATCH', { title }),
    profile,
  })
}

export function deleteSession(id: string, profile?: string) {
  return request<unknown>(sessionPath(id), { method: 'DELETE', profile })
}
