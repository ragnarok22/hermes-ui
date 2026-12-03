import { CircleAlert, RefreshCw, Unplug } from 'lucide-react'
import { ApiError } from '@/api/client'
import { Button } from '@/components/ui/button'

export function RequestState({
  loading,
  error,
  retry,
  empty,
}: {
  loading?: boolean
  error?: Error | null
  retry?: () => void
  empty?: string
}) {
  if (loading)
    return (
      <div aria-label="Loading" role="status" className="grid gap-2 py-3 motion-safe:animate-pulse">
        <div className="h-4 w-2/3 rounded bg-muted" />
        <div className="h-4 w-1/2 rounded bg-muted" />
      </div>
    )
  if (error) {
    const unreachable =
      error instanceof ApiError &&
      error.status === 502 &&
      error.message === 'Hermes is unreachable.'
    const Icon = unreachable ? Unplug : CircleAlert

    return (
      <div className="my-2 flex items-start gap-2.5 rounded-xl border border-destructive/25 bg-destructive/5 p-3">
        <span
          aria-hidden="true"
          className="grid size-7 shrink-0 place-items-center rounded-lg bg-destructive/10 text-destructive"
        >
          <Icon size={16} strokeWidth={1.8} />
        </span>
        <div className="flex min-h-7 min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-2.5">
          <div role="alert" className="min-w-0 grow basis-48 [overflow-wrap:anywhere]">
            <p className="text-sm/5 font-semibold text-foreground">
              {unreachable ? 'Can’t reach Hermes' : error.message}
            </p>
            {unreachable && (
              <p className="mt-0.5 text-xs/normal text-muted-foreground">
                Make sure the Hermes server is running.
              </p>
            )}
          </div>
          {retry && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 rounded-full px-3 pointer-coarse:min-h-11"
              onClick={retry}
            >
              <RefreshCw aria-hidden="true" />
              Try again
            </Button>
          )}
        </div>
      </div>
    )
  }
  return empty ? <p className="py-4 text-sm text-muted-foreground">{empty}</p> : null
}
