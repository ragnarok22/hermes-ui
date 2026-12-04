export const chatSearchMaxLength = 200

export type ChatSearchCursor = {
  sessionOffset: number
  sessionIndex?: number
  messageOffset: number
  previousWindow?: string
}
export type ChatSearchSnippet = { before: string; match: string; after: string }
export type ChatSearchResult = {
  sessionId: string
  title: string
  snippet: ChatSearchSnippet
} & (
  | { kind: 'title' | 'preview' }
  | { kind: 'user' | 'assistant'; messageId: string; messageOffset: number }
)

export type ChatSearchPage = { results: ChatSearchResult[]; next?: ChatSearchCursor }

export function messageSearchHash(id: string, offset: number) {
  return '#' + new URLSearchParams({ message: id, offset: String(offset) })
}
