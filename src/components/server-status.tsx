import type { ServerStatus } from '@/api/server-health'
import { cn } from '@/lib/utils'

const dots = {
  healthy: 'bg-success',
  warning: 'bg-amber-700 dark:bg-amber-400',
  danger: 'bg-destructive',
  neutral: 'bg-muted-foreground',
}

export function StatusLabel({ label, tone, wrap }: ServerStatus & { wrap?: boolean }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <span
        aria-hidden="true"
        className={cn('size-2 shrink-0 rounded-full', dots[tone], wrap && 'mt-1 self-start')}
      />
      <span className={wrap ? '[overflow-wrap:anywhere]' : 'truncate'}>{label}</span>
    </span>
  )
}
