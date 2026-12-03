import { RefreshCw } from 'lucide-react'
import { useOutletContext } from 'react-router-dom'
import { isRecord, useMocks } from '@/api/client'
import { getServerStatus, type useServerHealth } from '@/api/server-health'
import { PageContent } from '@/components/page-content'
import { RequestState } from '@/components/request-state'
import { StatusLabel } from '@/components/server-status'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const checks = [
  ['gateway', 'Gateway'],
  ['config', 'Configuration'],
  ['state_db', 'State database'],
  ['session_store', 'Session store'],
  ['model', 'Model configuration'],
  ['disk', 'Disk space'],
  ['background_queues', 'Background work'],
] as const

type CheckId = (typeof checks)[number][0]

const checkStatuses = {
  ok: { label: 'OK', tone: 'healthy' },
  degraded: { label: 'Degraded', tone: 'warning' },
  retrying: { label: 'Retrying', tone: 'warning' },
  unavailable: { label: 'Unavailable', tone: 'danger' },
} as const

const number = new Intl.NumberFormat('en', { maximumFractionDigits: 1 })
const time = new Intl.DateTimeFormat(undefined, {
  hour: 'numeric',
  minute: '2-digit',
  second: '2-digit',
})

function metric(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined
}

function checkMetrics(id: CheckId, check: Record<string, unknown>, gatewayState?: string) {
  if (id === 'gateway') {
    const state = typeof check.state === 'string' ? check.state : gatewayState
    const connected = metric(check.connected_platforms)
    const total = metric(check.platforms)
    return [
      ['State', state],
      [
        'Connected platforms',
        connected !== undefined && total !== undefined ? `${connected} / ${total}` : undefined,
      ],
    ]
  }
  if (id === 'disk') {
    const used = metric(check.used_percent)
    const free = metric(check.free_bytes)
    return [
      ['Used', used !== undefined ? `${number.format(used)}%` : undefined],
      ['Available', free !== undefined ? `${number.format(free / 1024 ** 3)} GiB` : undefined],
    ]
  }
  if (id === 'background_queues') {
    return [
      ['Active API runs', metric(check.active_api_runs)],
      ['Pending process completions', metric(check.process_completions)],
      ['Active delegations', metric(check.active_delegations)],
    ]
  }
  return []
}

function DiagnosticCheck({
  id,
  title,
  value,
  gatewayState,
}: {
  id: CheckId
  title: string
  value: unknown
  gatewayState?: string
}) {
  const check = isRecord(value) ? value : {}
  const status =
    typeof check.status === 'string' && Object.hasOwn(checkStatuses, check.status)
      ? checkStatuses[check.status as keyof typeof checkStatuses]
      : {
          label: typeof check.status === 'string' ? check.status : 'Not reported',
          tone: 'neutral' as const,
        }
  const details = checkMetrics(id, check, gatewayState).filter(([, value]) => value !== undefined)
  return (
    <section className="min-w-0 rounded-2xl border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">{title}</h2>
        <div className="text-xs text-muted-foreground">
          <StatusLabel {...status} />
        </div>
      </div>
      {typeof check.detail === 'string' && (
        <p className="mt-2 text-sm text-muted-foreground [overflow-wrap:anywhere]">
          {check.detail}
        </p>
      )}
      {details.length > 0 && (
        <dl className="mt-3 flex flex-col gap-1.5 text-sm">
          {details.map(([label, value]) => (
            <div key={label} className="flex flex-wrap justify-between gap-x-3">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="min-w-0 font-medium tabular-nums [overflow-wrap:anywhere]">{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  )
}

export function DiagnosticsPage() {
  const query = useOutletContext<ReturnType<typeof useServerHealth>>()
  const { data } = query
  const status = getServerStatus(data, query.error)

  return (
    <PageContent
      title="Server diagnostics"
      description="Readiness checks for the connected Hermes gateway."
      className="max-w-[920px]"
      action={
        <Button
          type="button"
          variant="outline"
          className="rounded-full"
          disabled={query.isFetching}
          onClick={() => void query.refetch()}
        >
          <RefreshCw
            aria-hidden="true"
            className={cn(query.isFetching && 'motion-safe:animate-spin')}
          />
          Refresh
        </Button>
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-sidebar px-4 py-3">
        <div role="status" className="text-sm font-medium">
          <StatusLabel {...status} />
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {data?.version && <span>Hermes {data.version}</span>}
          {useMocks ? (
            <span>Sample checks</span>
          ) : (
            query.dataUpdatedAt > 0 && (
              <span>
                {query.isError ? 'Last successful check' : 'Last checked'}{' '}
                <time dateTime={new Date(query.dataUpdatedAt).toISOString()}>
                  {time.format(query.dataUpdatedAt)}
                </time>
              </span>
            )
          )}
        </div>
      </div>
      <RequestState loading={query.isPending} error={query.error} />
      {data?.checks && (
        <div className="grid gap-3 sm:grid-cols-2">
          {checks.map(([id, title]) => (
            <DiagnosticCheck
              key={id}
              id={id}
              title={title}
              value={data.checks?.[id]}
              gatewayState={data.gatewayState}
            />
          ))}
        </div>
      )}
      {data && !data.checks && (
        <p className="rounded-2xl border p-4 text-sm text-muted-foreground">
          Hermes responded, but this server did not provide detailed readiness checks.
        </p>
      )}
    </PageContent>
  )
}
