const lastRunLabels: Partial<Record<string, string>> = {
  ok: 'Succeeded',
  error: 'Execution failed',
  blocked_config: 'Configuration blocked',
  delivery_failed: 'Delivery failed',
  delivery_queued: 'Delivery queued',
  cancelled: 'Canceled',
}
export const taskFailureStatuses = new Set(['error', 'blocked_config', 'delivery_failed'])
const dateFormat = { dateStyle: 'medium', timeStyle: 'short' } as const
const localFormatter = new Intl.DateTimeFormat('en-GB', dateFormat)

export function taskRunLabel(status?: string | null) {
  return status && Object.hasOwn(lastRunLabels, status) ? lastRunLabels[status] : undefined
}

export function historyRunStatus(run: HermesJobRun) {
  if (run.source === 'cron_output') return 'saved'
  if (run.scheduler_owned ?? (run.is_active && run.ended_at == null)) return 'running'
  return run.ended_at == null ? 'unconfirmed' : 'agent'
}

export function taskTimestamp(value?: string | number | null, zone?: string | null) {
  if (value == null || value === '') return
  const date = new Date(typeof value === 'number' ? value * 1000 : value)
  if (Number.isNaN(date.getTime())) return
  if (zone) {
    try {
      return new Intl.DateTimeFormat('en-GB', { ...dateFormat, timeZone: zone }).format(date)
    } catch {
      // Older or hand-edited tasks can carry a timezone the browser doesn't recognize.
    }
  }
  return localFormatter.format(date)
}
import type { HermesJobRun } from '../api/jobs.ts'
