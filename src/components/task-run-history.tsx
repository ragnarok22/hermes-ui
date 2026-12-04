import { ChevronRight, History } from 'lucide-react'
import { useId, useState } from 'react'
import { ApiError } from '@/api/client'
import { useJobRuns, type HermesJob, type HermesJobRun } from '@/api/jobs'
import { useMessages } from '@/api/sessions'
import { RequestState } from '@/components/request-state'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import {
  historyRunStatus,
  taskFailureStatuses,
  taskRunLabel,
  taskTimestamp,
} from '@/lib/task-run-status'
import { cn } from '@/lib/utils'

const historyRunLabels = {
  running: 'Running…',
  unconfirmed: 'Outcome unconfirmed',
  agent: 'Agent run',
  saved: 'Saved run',
}

function LatestResult({ job }: { job: HermesJob }) {
  if (!job.last_run_at) return null
  const result = taskRunLabel(job.last_status) ?? 'Outcome unavailable'
  const executionError = job.last_status === 'delivery_failed' ? null : job.last_error
  const deliveryError =
    job.last_delivery_error || (job.last_status === 'delivery_failed' ? job.last_error : null)

  return (
    <section className="rounded-xl border bg-sidebar/60 px-3.5 py-3">
      <h3 className="text-xs font-medium text-muted-foreground">Latest reported result</h3>
      <p className="mt-1.5 flex flex-wrap items-baseline gap-x-2 text-sm">
        <span
          className={cn(
            'font-medium',
            taskFailureStatuses.has(job.last_status ?? '') && 'text-destructive',
          )}
        >
          {result}
        </span>
        <span className="text-xs tabular-nums text-muted-foreground">
          {taskTimestamp(job.last_run_at, job.timezone)}
        </span>
      </p>
      {executionError && (
        <p className="mt-2 whitespace-pre-wrap [overflow-wrap:anywhere]">
          <span className="font-medium">
            {job.last_status === 'blocked_config' ? 'Configuration: ' : 'Execution: '}
          </span>
          {executionError}
        </p>
      )}
      {deliveryError && (
        <p className="mt-2 whitespace-pre-wrap [overflow-wrap:anywhere]">
          <span className="font-medium">Delivery: </span>
          {deliveryError}
        </p>
      )}
    </section>
  )
}

function AgentRunOutput({ id, unconfirmed }: { id: string; unconfirmed: boolean }) {
  const messages = useMessages(id)
  const output = messages.data?.findLast(({ role, text }) => role === 'assistant' && text.trim())
  return (
    <>
      {unconfirmed && (
        <p className="text-sm text-muted-foreground">
          Hermes did not record how this run ended. Any saved output may be incomplete.
        </p>
      )}
      <RequestState
        loading={messages.isLoading}
        error={messages.error}
        retry={() => void messages.refetch()}
        empty={messages.isSuccess && !output ? 'No agent output was recorded.' : undefined}
      />
      {output && (
        <RunOutput label={unconfirmed ? 'Recorded output' : 'Agent output'} text={output.text} />
      )}
    </>
  )
}

function RunOutput({ label, text }: { label: string; text: string }) {
  return (
    <div className="rounded-lg bg-muted/60 px-3 py-2.5">
      <p className="mb-1 text-xs font-medium text-muted-foreground">{label}</p>
      <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{text}</p>
    </div>
  )
}

function HistoryRun({
  run,
  timezone,
  group,
}: {
  run: HermesJobRun
  timezone?: string | null
  group: string
}) {
  const [expanded, setExpanded] = useState(false)
  const status = historyRunStatus(run)

  return (
    <li>
      <details
        name={group}
        className="group"
        onToggle={(event) => setExpanded(event.currentTarget.open)}
      >
        <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-3 hover:bg-sidebar focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
          <ChevronRight
            aria-hidden="true"
            className="size-4 shrink-0 text-muted-foreground group-open:rotate-90"
          />
          <span className="grow font-medium tabular-nums">
            {taskTimestamp(run.started_at, timezone) ?? 'Time unavailable'}
          </span>
          <span className="text-xs text-muted-foreground">{historyRunLabels[status]}</span>
        </summary>
        {expanded && (
          <div className="grid gap-2 px-3 pt-1 pb-3">
            {run.title && run.title !== run.preview && (
              <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{run.title}</p>
            )}
            {status === 'running' ? (
              <p className="text-muted-foreground">Output appears when the run ends.</p>
            ) : status === 'saved' ? (
              <RunOutput label="Recorded preview" text={run.preview || 'No preview available.'} />
            ) : (
              <AgentRunOutput id={run.id} unconfirmed={status === 'unconfirmed'} />
            )}
          </div>
        )}
      </details>
    </li>
  )
}

function HistoryContent({ job }: { job: HermesJob }) {
  const runs = useJobRuns(job.id)
  const group = useId()
  const error = runs.error
  const unavailable = error instanceof ApiError && [404, 405, 501].includes(error.status)
  const unconfigured =
    error instanceof ApiError &&
    error.status === 503 &&
    error.message === 'The Dashboard connection is not configured.'

  return (
    <div className="min-w-0 space-y-4 overflow-y-auto px-4 pt-1 pb-4 sm:px-5 sm:pb-5">
      <LatestResult job={job} />
      {unconfigured ? (
        <p className="text-sm text-muted-foreground">
          Connect the Hermes Dashboard for this profile to see past runs.
        </p>
      ) : unavailable ? (
        <p className="text-sm text-muted-foreground">
          Run history is unavailable for this task on the connected Dashboard.
        </p>
      ) : (
        <RequestState
          loading={runs.isLoading}
          error={error}
          retry={() => void runs.refetch()}
          empty={runs.data?.length === 0 ? 'No run history has been recorded yet.' : undefined}
        />
      )}
      {Boolean(runs.data?.length) && (
        <div>
          <h3 className="font-medium">Recent runs</h3>
          <p className="mt-1 mb-2 text-xs text-muted-foreground">
            Delivery status is available for the latest result only.
          </p>
          <ol className="divide-y overflow-hidden rounded-xl border">
            {runs.data?.map((run) => (
              <HistoryRun
                key={`${run.id}:${run.started_at}`}
                run={run}
                timezone={job.timezone}
                group={group}
              />
            ))}
          </ol>
        </div>
      )}
    </div>
  )
}

export function TaskRunHistory({ job }: { job: HermesJob }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="rounded-full font-normal"
          aria-label={`Run history: ${job.name}`}
        >
          <History aria-hidden="true" />
          History
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)] gap-2 overflow-hidden p-0 sm:max-w-xl">
        <div className="border-b px-4 pt-4 pr-12 pb-3 sm:px-5 sm:pt-5 sm:pr-12">
          <DialogTitle>Run history</DialogTitle>
          <DialogDescription className="mt-1.5 [overflow-wrap:anywhere]">
            {job.name}
          </DialogDescription>
        </div>
        <HistoryContent job={job} />
      </DialogContent>
    </Dialog>
  )
}
