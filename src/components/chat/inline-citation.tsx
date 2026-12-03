import { Popover } from '@base-ui/react/popover'
import { Button } from '@/components/ui/button'
import type { CitationSource } from '@/lib/chat-types'

function hostname(url: string) {
  return new URL(url).hostname.replace(/^www\./, '')
}

export function InlineCitation({
  sources,
  unavailable,
}: {
  sources: CitationSource[]
  unavailable: number
}) {
  if (!sources.length) {
    return (
      <span className="ms-1 inline-block rounded-full bg-muted px-1.5 text-[0.6875rem] leading-5 font-medium whitespace-nowrap text-muted-foreground">
        {unavailable === 1 ? 'Source unavailable' : 'Sources unavailable'}
      </span>
    )
  }

  const total = sources.length + unavailable
  const label = total === 1 ? hostname(sources[0].url) : `${total} sources`

  return (
    <Popover.Root>
      <Popover.Trigger
        openOnHover
        delay={150}
        closeDelay={150}
        aria-label={`View citation: ${label}`}
        render={<Button variant="secondary" size="xs" className="ms-1 h-5 rounded-full px-1.5" />}
      >
        {label}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner align="start" sideOffset={4} className="isolate z-50">
          <Popover.Popup className="flex max-h-(--available-height) w-64 max-w-(--available-width) flex-col gap-1.5 overflow-y-auto rounded-lg bg-popover p-2.5 text-sm text-popover-foreground shadow-md ring-1 ring-foreground/10 outline-none">
            <Popover.Title className="px-1.5 text-xs font-medium text-muted-foreground">
              {total === 1 ? 'Source' : 'Sources'}
            </Popover.Title>
            <ul className="space-y-0.5">
              {sources.map(({ id, title, url }) => {
                const host = hostname(url)
                return (
                  <li key={id}>
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block rounded-md px-1.5 py-1 [overflow-wrap:anywhere] hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <span className="block font-medium">{title || host}</span>
                      {title && title !== host && (
                        <span className="block text-xs text-muted-foreground">{host}</span>
                      )}
                      <span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  </li>
                )
              })}
            </ul>
            {unavailable > 0 && (
              <p className="px-1.5 text-xs text-muted-foreground">
                {unavailable} {unavailable === 1 ? 'source' : 'sources'} unavailable
              </p>
            )}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
