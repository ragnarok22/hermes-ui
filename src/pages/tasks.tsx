import { ArrowUp, CalendarClock, Clock } from 'lucide-react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMocks } from '@/api/client'
import { controlJob, deleteJob, jobsKey, updateJob, useJobs, type HermesJob } from '@/api/jobs'
import { PageContent } from '@/components/page-content'
import { RenameDeleteActions, type RenameDeleteAction } from '@/components/rename-delete-actions'
import { RequestState } from '@/components/request-state'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { useRuns } from '@/hooks/use-hermes-runs'
import { jobPlaceholder } from '@/lib/chat-copy'
import { cn } from '@/lib/utils'
import type { Job } from '@/mockup-data'
import { useDemo } from '@/stores/demo-store'

const statusColor = { success: 'bg-success', failed: 'bg-destructive', idle: 'bg-input' }

function TaskRow({
  job,
  running,
  onToggle,
  onRun,
  actions,
}: {
  job: Job
  running: boolean
  onToggle: (enabled: boolean) => void
  onRun: () => void
  actions?: React.ReactNode
}) {
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 px-[18px] py-4 hover:bg-sidebar">
      <div className="min-w-0 flex-[1_1_245px]">
        <h2 className="text-[15px] font-medium [overflow-wrap:anywhere]">{job.name}</h2>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
          {job.schedule}
          {job.cron && (
            <code className="rounded-md bg-muted px-1.5 text-xs text-foreground">{job.cron}</code>
          )}
        </div>
      </div>
      <div className="flex min-w-40 flex-[0_1_190px] flex-col gap-1 text-[13px] text-muted-foreground">
        <p>
          Next <span className="text-foreground">{job.enabled ? job.next : 'Paused'}</span>
        </p>
        <p className="flex min-w-0 items-start gap-1.5 [overflow-wrap:anywhere]" aria-live="polite">
          <span
            aria-hidden="true"
            className={cn(
              'mt-1 size-2 shrink-0 rounded-full',
              running ? 'bg-info motion-safe:animate-pulse' : statusColor[job.status],
            )}
          />
          {running ? 'Processing…' : job.last}
        </p>
      </div>
      <div className="flex items-center gap-3">
        <Button
          variant="outline"
          size="lg"
          className="rounded-full font-normal"
          disabled={running}
          aria-label={'Run now: ' + job.name}
          onClick={onRun}
        >
          Run now
        </Button>
        <Switch
          aria-label={'Enable ' + job.name}
          checked={job.enabled}
          disabled={running}
          onCheckedChange={onToggle}
        />
        {actions}
      </div>
    </li>
  )
}

function DemoTaskRow({ job }: { job: Job }) {
  const running = useDemo((state) => Boolean(state.runningJobs[job.id]))
  const toggle = useDemo((state) => state.toggleJob)
  const run = useDemo((state) => state.runJob)
  return (
    <TaskRow
      job={job}
      running={running}
      onToggle={(enabled) => toggle(job.id, enabled)}
      onRun={() => run(job.id)}
    />
  )
}

const formatter = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' })

function timestamp(value?: string | null) {
  const date = value ? new Date(value) : undefined
  return date && !Number.isNaN(date.getTime()) ? formatter.format(date) : undefined
}

function LiveTaskRow({ job }: { job: HermesJob }) {
  const [dialog, setDialog] = useState<RenameDeleteAction['type']>()
  const query = useQueryClient()
  const action = useMutation({
    mutationFn: (choice: RenameDeleteAction | { type: 'pause' | 'resume' | 'run' }) => {
      if (choice.type === 'rename') return updateJob(job.id, choice.name)
      if (choice.type === 'delete') return deleteJob(job.id)
      return controlJob(job.id, choice.type)
    },
    onSuccess: () => {
      setDialog(undefined)
      void query.invalidateQueries({ queryKey: jobsKey })
    },
  })
  const failed = job.last_status === 'error' || job.last_status === 'delivery_failed'
  const last = timestamp(job.last_run_at)
  const result =
    job.last_status === 'ok'
      ? 'Succeeded'
      : job.last_status === 'delivery_failed'
        ? 'Delivery failed'
        : job.last_status === 'error'
          ? 'Error'
          : job.last_status === 'cancelled'
            ? 'Canceled'
            : undefined
  const view: Job = {
    id: job.id,
    name: job.name,
    schedule: job.schedule_display ?? job.schedule?.display ?? '',
    cron: job.schedule?.expr ?? '',
    next: timestamp(job.next_run_at) ?? 'No upcoming run',
    last: [result, last, job.last_error].filter(Boolean).join(' · ') || 'No runs yet',
    enabled: job.enabled,
    status: failed ? 'failed' : job.last_status === 'ok' ? 'success' : 'idle',
  }
  return (
    <>
      <TaskRow
        job={view}
        running={action.isPending || job.state === 'running'}
        onToggle={(enabled) => action.mutate({ type: enabled ? 'resume' : 'pause' })}
        onRun={() => action.mutate({ type: 'run' })}
        actions={
          <RenameDeleteActions
            kind="task"
            name={job.name}
            action={dialog}
            onActionChange={(nextAction) => {
              if (nextAction) action.reset()
              setDialog(nextAction)
            }}
            onSubmit={action.mutate}
            isPending={action.isPending}
            error={<RequestState error={action.error} />}
          />
        }
      />
      {action.error && !dialog && (
        <li className="px-4">
          <RequestState error={action.error} />
        </li>
      )}
    </>
  )
}

export function TasksPage() {
  const demo = useDemo((state) => state.jobs)
  const add = useDemo((state) => state.addJob)
  const jobs = useJobs()
  const { openConversation } = useRuns()
  const navigate = useNavigate()
  const [draft, setDraft] = useState('')
  const taskInput = useRef<HTMLInputElement>(null)
  const hasDraft = Boolean(draft.trim())
  const hasJobs = (useMocks ? demo.length : (jobs.data?.length ?? 0)) > 0
  const showEmpty = !hasJobs && (useMocks || jobs.isSuccess)
  const create = useMutation({
    mutationFn: (text: string) => openConversation({ text, attachments: [] }),
    onSuccess: (id) => void navigate('/c/' + encodeURIComponent(id)),
  })

  return (
    <PageContent
      className="max-w-[880px]"
      title="Scheduled tasks"
      description="Tell Hermes what to do and when to run it."
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (!hasDraft || create.isPending) return
          if (useMocks) {
            add(draft.trim())
            setDraft('')
          } else create.mutate(draft)
        }}
        className="flex items-center gap-2.5 rounded-[28px] border py-2 pl-[18px] pr-2 shadow-[0_2px_10px_rgba(0,0,0,0.04)] focus-within:border-ring"
      >
        <Clock aria-hidden="true" className="size-[18px] shrink-0 text-muted-foreground" />
        <input
          ref={taskInput}
          aria-label="New task"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Describe a task…"
          className="min-w-0 flex-1 bg-transparent placeholder:text-muted-foreground/75 focus-visible:outline-none"
        />
        <Button
          size="lg"
          className="h-10 rounded-full px-[18px]"
          type="submit"
          disabled={!hasDraft || create.isPending}
        >
          Create
        </Button>
      </form>
      <RequestState error={create.error} />
      {!useMocks && (
        <RequestState
          loading={jobs.isLoading}
          error={jobs.error}
          retry={() => {
            void jobs.refetch()
          }}
        />
      )}
      {hasJobs && (
        <ul className="divide-y divide-border overflow-hidden rounded-2xl border">
          {useMocks
            ? demo.map((job) => <DemoTaskRow key={job.id} job={job} />)
            : jobs.data?.map((job) => <LiveTaskRow key={job.id} job={job} />)}
        </ul>
      )}
      {showEmpty && (
        <section
          aria-labelledby="tasks-empty-title"
          className="flex flex-col items-center rounded-2xl border border-dashed bg-sidebar/60 px-5 py-10 text-center sm:py-14"
        >
          <div className="mb-4 grid size-12 place-items-center rounded-xl border bg-background shadow-xs">
            <CalendarClock aria-hidden="true" className="size-5 text-info" />
          </div>
          <h2 id="tasks-empty-title" className="text-lg font-semibold tracking-tight">
            No scheduled tasks yet
          </h2>
          <p className="mt-1.5 max-w-xs text-sm leading-relaxed text-muted-foreground">
            Start with a reminder, a regular check, or a recurring report.
          </p>
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="mt-5 rounded-full px-3.5"
            onClick={() => {
              if (!hasDraft) setDraft(jobPlaceholder)
              taskInput.current?.focus()
            }}
          >
            <ArrowUp aria-hidden="true" />
            {hasDraft ? 'Continue editing' : 'Try an example'}
          </Button>
        </section>
      )}
      {useMocks && (
        <p className="text-[13px] text-muted-foreground">
          Schedules and runs are simulated in demo mode.
        </p>
      )}
    </PageContent>
  )
}
