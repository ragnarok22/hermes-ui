import { TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { RunReview } from '@/hooks/use-hermes-runs'

export function RunReviewNotice({
  review,
  onReview,
  onCheck,
}: {
  review: RunReview
  onReview: () => void
  onCheck: () => void
}) {
  return (
    <section className="flex items-start gap-3 rounded-2xl border border-amber-600/40 bg-amber-500/5 p-4">
      <TriangleAlert
        aria-hidden="true"
        size={18}
        className="mt-0.5 shrink-0 text-amber-700 dark:text-amber-400"
      />
      <div className="min-w-0 space-y-3">
        <div role="alert">
          <h2 className="text-sm font-semibold">Run outcome unknown</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Hermes could not confirm whether this run finished. Check what happened before repeating
            any action. Marking the run as reviewed lets any work already queued in this chat
            continue.
          </p>
        </div>
        {!review.canResolve && (
          <p className="text-sm text-muted-foreground">
            Hermes has not provided the run details required to mark it as reviewed.
          </p>
        )}
        {review.error && (
          <p role="alert" className="text-sm text-destructive">
            {review.error}
          </p>
        )}
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={review.pending}
          onClick={review.canResolve ? onReview : onCheck}
        >
          {review.canResolve
            ? review.pending
              ? 'Marking as reviewed…'
              : 'Mark as reviewed'
            : 'Check run status'}
        </Button>
      </div>
    </section>
  )
}
