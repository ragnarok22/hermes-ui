import { useInfiniteQuery } from '@tanstack/react-query'
import { MessageSquare, Search } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { json, request } from '@/api/client'
import { useProfile, useProfilePath } from '@/api/profile-context'
import { RequestState } from '@/components/request-state'
import { Button } from '@/components/ui/button'
import {
  messageSearchHash,
  type ChatSearchCursor,
  type ChatSearchPage,
} from '../../shared/chat-search.ts'

const initialCursor: ChatSearchCursor = { sessionOffset: 0, messageOffset: 0 }
const matchLabels = {
  user: 'You',
  assistant: 'Hermes',
  progress: 'Progress update',
  title: 'Chat title',
  preview: 'Chat preview',
}

function Searching() {
  return (
    <p role="status" className="flex items-center gap-2 px-2.5 py-3 text-sm text-muted-foreground">
      <Search aria-hidden="true" className="size-4 motion-safe:animate-pulse" />
      Searching chat history…
    </p>
  )
}

export function ChatSearchResults({
  query,
  onSelect,
}: {
  query: string
  onSelect: (jump?: boolean) => void
}) {
  const [debounced, setDebounced] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query), 350)
    return () => clearTimeout(timer)
  }, [query])

  return query === debounced ? <SearchMatches query={query} onSelect={onSelect} /> : <Searching />
}

function SearchMatches({ query, onSelect }: { query: string; onSelect: (jump?: boolean) => void }) {
  const profile = useProfile()?.id
  const path = useProfilePath()
  const { data, error, isFetching, hasNextPage, fetchNextPage, refetch } = useInfiniteQuery({
    queryKey: ['hermes', 'chat-search', query],
    queryFn: ({ signal, pageParam }) =>
      request<ChatSearchPage>('/search/chats', {
        ...json('POST', { query, cursor: pageParam }),
        profile,
        signal,
      }),
    initialPageParam: initialCursor,
    getNextPageParam: (page) => page.next,
    gcTime: 0,
    staleTime: Infinity,
    retry: false,
  })
  const lastPage = data?.pages.at(-1)
  const { results, lastPageHasNewResults, partial } = useMemo(() => {
    const results = new Map<string, ChatSearchPage['results'][number]>()
    let lastPageHasNewResults = false
    let partial = false
    for (const page of data?.pages ?? []) {
      const previousSize = results.size
      for (const result of page.results) {
        const key = JSON.stringify([
          result.sessionId,
          'messageId' in result ? result.messageId : null,
        ])
        results.set(key, result)
      }
      lastPageHasNewResults = results.size > previousSize
      partial ||= Boolean(page.partial)
    }
    return { results, lastPageHasNewResults, partial }
  }, [data])
  useEffect(() => {
    // Empty batches and batches repeated after a listing change can both
    // precede new hits in older chats.
    if (hasNextPage && !lastPageHasNewResults && !isFetching && !error)
      void fetchNextPage({ cancelRefetch: false })
  }, [lastPage, lastPageHasNewResults, hasNextPage, isFetching, error, fetchNextPage])
  const fetchMore = () => void fetchNextPage({ cancelRefetch: false })
  const searching = isFetching || (hasNextPage && !lastPageHasNewResults && !error)

  return (
    <div className="max-h-[45dvh] min-w-0 overflow-y-auto overscroll-contain">
      {partial && (
        <p role="status" className="px-2.5 py-2 text-xs text-muted-foreground">
          Some chats couldn’t be searched. Results may be incomplete.
        </p>
      )}
      {results.size > 0 && (
        <ul aria-label="Search results" className="space-y-0.5">
          {[...results].map(([key, result]) => {
            const destination = path('/c/' + encodeURIComponent(result.sessionId))
            const hash =
              'messageId' in result ? messageSearchHash(result.messageId, result.messageOffset) : ''
            const { before, match, after } = result.snippet
            return (
              <li key={key}>
                <Link
                  to={destination + hash}
                  onClick={(event) => {
                    if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey)
                      onSelect(Boolean(hash))
                  }}
                  className="flex min-w-0 items-start gap-2.5 rounded-lg px-2.5 py-2 hover:bg-accent focus-visible:-outline-offset-2"
                >
                  <MessageSquare
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                  />
                  <span className="grid min-w-0 gap-0.5">
                    <span className="truncate font-medium">{result.title}</span>
                    <span className="line-clamp-3 text-xs/relaxed text-muted-foreground wrap-anywhere">
                      <span className="font-medium">{matchLabels[result.kind]} · </span>
                      {before}
                      <mark className="rounded-sm bg-info/15 font-semibold text-foreground">
                        {match}
                      </mark>
                      {after}
                    </span>
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
      {searching ? (
        <Searching />
      ) : (
        <RequestState
          error={error}
          retry={data ? fetchMore : () => void refetch()}
          empty={
            results.size === 0
              ? partial
                ? 'No matches in the chats that could be searched.'
                : 'No chats found.'
              : undefined
          }
        />
      )}
      {hasNextPage && !searching && !error && (
        <Button variant="ghost" size="sm" onClick={fetchMore}>
          Show more results
        </Button>
      )}
    </div>
  )
}
