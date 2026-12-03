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
  if (error)
    return (
      <div role="alert" className="flex flex-wrap items-center gap-2 py-3 text-sm text-destructive">
        <span>{error.message}</span>
        {retry && (
          <Button size="sm" variant="outline" onClick={retry}>
            Retry
          </Button>
        )}
      </div>
    )
  return empty ? <p className="py-4 text-sm text-muted-foreground">{empty}</p> : null
}
