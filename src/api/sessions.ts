import { useQuery } from '@tanstack/react-query'
import { isRecord, json, request, useMocks } from './client'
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
}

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

const sessionPath = (id: string): `/api/sessions/${string}` =>
  ('/api/sessions/' + encodeURIComponent(id)) as `/api/sessions/${string}`

export async function listSessions(signal?: AbortSignal) {
  const sessions = new Map<string, HermesSession>()
  const limit = 50
  for (let offset = 0; ; offset += limit) {
    const page = await request<{ data: HermesSession[]; has_more?: boolean }>(
      `/api/sessions?limit=${limit}&offset=${offset}`,
      { signal },
    )
    const before = sessions.size
    for (const session of page.data) sessions.set(session.id, session)
    if (sessions.size === before || !(page.has_more ?? page.data.length === limit)) break
  }
  return [...sessions.values()]
}

export function useSessions() {
  return useQuery({
    queryKey: sessionKeys.list,
    queryFn: ({ signal }) => listSessions(signal),
    enabled: !useMocks,
  })
}

export function useSession(id: string) {
  return useQuery({
    queryKey: sessionKeys.detail(id),
    queryFn: ({ signal }) =>
      request<{ session: HermesSession }>(sessionPath(id), { signal }).then(
        ({ session }) => session,
      ),
    enabled: !useMocks && Boolean(id),
  })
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
          if (message.role === 'user') return [{ id, role: 'user', text, attachments: [] }]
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
