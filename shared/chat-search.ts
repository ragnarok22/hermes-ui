export const chatSearchMaxLength = 200

export type ChatSearchCursor = {
  sessionOffset: number
  sessionIndex?: number
  sessionId?: string
  messageOffset: number
  windowKey?: string
}
export type ChatSearchSnippet = { before: string; match: string; after: string }
export type ChatSearchResult = {
  sessionId: string
  title: string
  snippet: ChatSearchSnippet
} & (
  | { kind: 'title' | 'preview' }
  | { kind: 'user' | 'assistant' | 'progress'; messageId: string; messageOffset: number }
)

export type ChatSearchPage = {
  results: ChatSearchResult[]
  next?: ChatSearchCursor
  partial?: boolean
}

export type MessageSearchTarget = { id: string; offset: number }

export function messageSearchHash(id: string, offset: number) {
  return '#' + new URLSearchParams({ message: id, offset: String(offset) })
}

export function readMessageSearchHash(hash: string): MessageSearchTarget | undefined {
  const params = new URLSearchParams(hash.slice(1))
  const id = params.get('message')
  const offset = Number(params.get('offset'))
  if (id) return { id, offset: Number.isSafeInteger(offset) && offset >= 0 ? offset : 0 }
}
