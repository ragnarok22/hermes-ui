import { ArrowUp, ArrowUpRight, RefreshCw } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Link, useLocation, useOutletContext } from 'react-router-dom'
import { isRecord } from '@/api/client'
import { useProfilePath } from '@/api/profile-context'
import { getServerStatus } from '@/api/server-health'
import { uiVersion, type Release } from '@/api/updates'
import type { AppLayoutContext } from '@/components/app-layout'
import { PageContent } from '@/components/page-content'
import { RequestState } from '@/components/request-state'
import { StatusLabel } from '@/components/server-status'
import { Button } from '@/components/ui/button'
import { isUpdateAvailable } from '@/lib/update-status'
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
  const path = useProfilePath()
  const check = isRecord(value) ? value : {}
  const status =
    typeof check.status === 'string' && Object.hasOwn(checkStatuses, check.status)
      ? checkStatuses[check.status as keyof typeof checkStatuses]
      : {
          label: typeof check.status === 'string' ? check.status : 'Not reported',
          tone: 'neutral' as const,
        }
  const details = checkMetrics(id, check, gatewayState).filter(([, value]) => value !== undefined)
  const cleanupDraft =
    id === 'disk' && check.status === 'degraded'
      ? [
          'The connected Hermes gateway reports degraded disk space.',
          ...details.map(([label, value]) => `${label}: ${value}`),
          '',
          'Inspect the affected filesystem using only read-only checks. Do not delete, move, or modify anything, or run any cleanup commands.',
          'Rank cleanup recommendations by estimated space recovered. For each, explain what can be removed, why it is a candidate, how much space it could free, what it could affect, and how I can remove it manually.',
          'If you cannot inspect the affected filesystem, tell me which read-only diagnostic commands to run on the gateway host and ask for their output before recommending specific paths.',
        ].join('\n')
      : undefined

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
      {cleanupDraft && (
        <Button asChild variant="outline" size="sm" className="mt-3 rounded-full">
          <Link to={path('/')} state={{ draft: cleanupDraft }}>
            Get cleanup recommendations
          </Link>
        </Button>
      )}
    </section>
  )
}

type VersionName = 'Hermes Agent' | 'Hermes UI'

function VersionUpdateActions({
  name,
  installed,
  update,
}: {
  name: VersionName
  installed?: string
  update: Release
}) {
  const path = useProfilePath()
  const updateDraft =
    name === 'Hermes UI' && installed
      ? [
          `Please update my Hermes UI installation from ${installed} to ${update.version}.`,
          `Release notes: ${update.url}`,
          '',
          'Identify how Hermes UI is installed before making changes. Update only Hermes UI, preserve its configuration and data, and verify the running version after restarting the service.',
          'If you cannot identify the installation or access its host, ask for the missing details or give me the steps to run myself.',
        ].join('\n')
      : undefined

  return (
    <div className="flex flex-col items-end gap-1.5">
      {updateDraft && (
        <Button asChild className="rounded-full px-3">
          <Link to={path('/')} state={{ draft: updateDraft }} aria-label="Update Hermes UI">
            <ArrowUp aria-hidden="true" />
            Update
          </Link>
        </Button>
      )}
      <a
        href={update.url}
        target="_blank"
        rel="noreferrer"
        aria-label={`View ${name} release notes for ${update.version}`}
        className="inline-flex items-center gap-1 rounded-sm text-xs font-medium text-muted-foreground underline underline-offset-2 hover:text-foreground"
      >
        Release notes <ArrowUpRight aria-hidden="true" className="size-3.5" />
      </a>
    </div>
  )
}

function VersionDetails({
  name,
  installed,
  release,
  checking,
}: {
  name: VersionName
  installed?: string
  release?: Release | null
  checking: boolean
}) {
  const available = isUpdateAvailable(installed, release?.version)
  const update = available ? release : undefined
  const upToDate = available === false
  const tone = update ? 'warning' : upToDate ? 'healthy' : 'neutral'

  let label = 'Could not check for updates'
  if (update) label = `Update available · ${update.version}`
  else if (upToDate) label = 'Up to date'
  else if (checking) label = 'Checking…'

  const status = (
    <div
      role="status"
      className={cn('flex min-w-0 text-muted-foreground', update ? 'text-xs' : 'text-sm')}
    >
      <StatusLabel label={label} tone={tone} wrap={Boolean(update)} />
    </div>
  )

  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-3">
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
          <h3 className="text-sm font-medium">{name}</h3>
          <p className="min-w-0 text-xs text-muted-foreground tabular-nums [overflow-wrap:anywhere]">
            {installed && <span className="sr-only">Installed: </span>}
            {installed || 'Version not reported'}
          </p>
        </div>
        {update && status}
      </div>
      {update ? <VersionUpdateActions name={name} installed={installed} update={update} /> : status}
    </li>
  )
}

function VersionsAndUpdates({ health, updates }: AppLayoutContext) {
  const releases = updates.isError ? undefined : updates.data
  const updatesSection = useRef<HTMLElement>(null)
  const { hash, key } = useLocation()

  useEffect(() => {
    if (hash === '#updates') updatesSection.current?.focus()
  }, [hash, key])

  return (
    <section
      id="updates"
      ref={updatesSection}
      tabIndex={-1}
      aria-labelledby="updates-title"
      className="scroll-mt-4 rounded-2xl border"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
        <div>
          <h2 id="updates-title" className="text-sm font-semibold">
            Versions and updates
          </h2>
          {releases && (
            <p role="status" className="text-xs text-muted-foreground">
              Last checked{' '}
              <time dateTime={new Date(releases.checkedAt).toISOString()}>
                {time.format(releases.checkedAt)}
              </time>
            </p>
          )}
        </div>
        <Button
          type="button"
          variant="outline"
          className="rounded-full"
          disabled={updates.isFetching || updates.isPaused}
          onClick={() => {
            void updates.refetch()
            void health.refetch({ cancelRefetch: false })
          }}
        >
          <RefreshCw
            aria-hidden="true"
            className={cn(updates.isFetching && 'motion-safe:animate-spin')}
          />
          {updates.isFetching ? 'Checking…' : 'Check for updates'}
        </Button>
      </div>
      <ul role="list" className="divide-y">
        <VersionDetails
          name="Hermes Agent"
          installed={health.data?.version}
          release={health.isError ? undefined : releases?.hermesAgent}
          checking={health.isLoading || updates.isLoading}
        />
        <VersionDetails
          name="Hermes UI"
          installed={uiVersion}
          release={releases?.hermesUi}
          checking={updates.isLoading}
        />
      </ul>
    </section>
  )
}

export function DiagnosticsPage() {
  const { health: query, updates } = useOutletContext<AppLayoutContext>()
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
      <VersionsAndUpdates health={query} updates={updates} />
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-sidebar px-4 py-3">
        <div role="status" className="text-sm font-medium">
          <StatusLabel {...status} />
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {query.dataUpdatedAt > 0 && (
            <span>
              {query.isError ? 'Last successful check' : 'Last checked'}{' '}
              <time dateTime={new Date(query.dataUpdatedAt).toISOString()}>
                {time.format(query.dataUpdatedAt)}
              </time>
            </span>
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
