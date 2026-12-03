import {
  queryOptions,
  useInfiniteQuery,
  useQuery,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query'
import { isRecord, json, request, useMocks } from './client'
import { readAttachmentHistory } from '@/lib/chat-attachments'
import type { Message } from '@/mockup-data'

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

type WireMessage = {
  id: number | string
  role: string
  content: unknown
  tool_calls?: unknown
  display_kind?: string
}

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

function listSessions(offset: number, signal: AbortSignal) {
  return request<SessionPage>(`/api/sessions?limit=${pageSize}&offset=${offset}`, { signal })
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
  return useQuery({
    queryKey: sessionKeys.list,
    queryFn: ({ signal }) => listSessions(0, signal),
    staleTime: 30_000,
    enabled: !useMocks,
  })
}

export function useOlderSessions() {
  return useInfiniteQuery({
    queryKey: olderSessionsKey,
    queryFn: ({ pageParam, signal }) => listSessions(pageParam, signal),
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

function sessionQuery(id: string) {
  return queryOptions({
    queryKey: sessionKeys.detail(id),
    queryFn: ({ signal }) =>
      request<{ session: HermesSession }>(sessionPath(id), { signal }).then(
        ({ session }) => session,
      ),
  })
}

export function useSession(id: string) {
  return useQuery({ ...sessionQuery(id), enabled: !useMocks && Boolean(id) })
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
  await Promise.all([
    query.cancelQueries({ queryKey: sessionKeys.list, exact: true }),
    query.resetQueries({ queryKey: olderSessionsKey, exact: true }),
  ])
  query.setQueryData<SessionPage>(sessionKeys.list, (page) =>
    page ? { ...page, data: page.data.filter(({ id }) => id !== deletedId) } : page,
  )
  await refreshSessionHead(query)
}

export async function refreshSessionAfterRun(query: QueryClient, id: string) {
  const options = sessionQuery(id)
  const detail = { queryKey: options.queryKey, exact: true }
  await query.cancelQueries(detail)
  await query.invalidateQueries({ ...detail, refetchType: 'none' })
  const session = await query.fetchQuery(options).catch(() => undefined)
  if (session) {
    updateSessionList(query, session)
    const head = query.getQueryData<SessionPage>(sessionKeys.list)
    if (
      session.last_active != null &&
      session.preview !== undefined &&
      head?.data.some((row) => row.id === session.id)
    ) {
      return
    }
  }
  // If detail omits list fields or the chat wasn't in the head, check the authoritative first page.
  await refreshSessionHead(query)
}

export function useMessages(id: string) {
  return useQuery({
    queryKey: sessionKeys.messages(id),
    queryFn: ({ signal }) =>
      request<{ data: WireMessage[] }>(`${sessionPath(id)}/messages?inline_images=false`, {
        signal,
      }).then(({ data }) =>
        data.flatMap((message): Message[] => {
          if (message.display_kind === 'hidden') return []
          const text =
            typeof message.content === 'string'
              ? message.content
              : Array.isArray(message.content)
                ? message.content
                    .flatMap((part: unknown) =>
                      isRecord(part) && part.type === 'text' && typeof part.text === 'string'
                        ? [part.text]
                        : [],
                    )
                    .join('\n')
                : ''
          if (!text) return []
          const id = String(message.id)
          if (message.role === 'user') return [{ id, role: 'user', ...readAttachmentHistory(text) }]
          if (
            message.role === 'assistant' &&
            (!Array.isArray(message.tool_calls) || message.tool_calls.length === 0)
          )
            return [{ id, role: 'assistant', text }]
          return []
        }),
      ),
    enabled: !useMocks && Boolean(id),
  })
}

export async function createSession(title: string) {
  const { session } = await request<{ session: HermesSession }>(
    '/api/sessions',
    json('POST', { title }),
  )
  return session
}

export function renameSession(id: string, title: string) {
  return request<{ session: HermesSession }>(sessionPath(id), json('PATCH', { title }))
}

export function deleteSession(id: string) {
  return request<unknown>(sessionPath(id), { method: 'DELETE' })
}
