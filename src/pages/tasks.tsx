import { Clock, MoreHorizontal } from 'lucide-react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMocks } from '@/api/client'
import { controlJob, deleteJob, jobsKey, updateJob, useJobs, type HermesJob } from '@/api/jobs'
import { PageContent } from '@/components/page-content'
import { RequestState } from '@/components/request-state'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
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
  const [name, setName] = useState(job.name)
  const [dialog, setDialog] = useState<'rename' | 'delete'>()
  const query = useQueryClient()
  const action = useMutation({
    mutationFn: (choice: 'rename' | 'delete' | 'pause' | 'resume' | 'run') => {
      if (choice === 'rename') return updateJob(job.id, name.trim())
      if (choice === 'delete') return deleteJob(job.id)
      return controlJob(job.id, choice)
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
  function open(choice: 'rename' | 'delete') {
    action.reset()
    setName(job.name)
    setDialog(choice)
  }
  return (
    <>
      <TaskRow
        job={view}
        running={action.isPending || job.state === 'running'}
        onToggle={(enabled) => action.mutate(enabled ? 'resume' : 'pause')}
        onRun={() => action.mutate('run')}
        actions={
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="icon-sm" variant="ghost" aria-label={'Actions for ' + job.name}>
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => open('rename')}>Rename</DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onSelect={() => open('delete')}>
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        }
      />
      {action.error && !dialog && (
        <li className="px-4">
          <RequestState error={action.error} />
        </li>
      )}
      <Dialog
        open={Boolean(dialog)}
        onOpenChange={(open) => {
          if (!open && !action.isPending) setDialog(undefined)
        }}
      >
        <DialogContent>
          <DialogTitle>{dialog === 'rename' ? 'Rename task' : 'Delete task'}</DialogTitle>
          <DialogDescription>
            {dialog === 'rename' ? 'Enter a new name.' : 'Hermes will stop running this task.'}
          </DialogDescription>
          <form
            className="grid gap-3"
            onSubmit={(event) => {
              event.preventDefault()
              if (dialog) action.mutate(dialog)
            }}
          >
            {dialog === 'rename' && (
              <input
                className="rounded-lg border px-3 py-2"
                aria-label="Task name"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            )}
            <RequestState error={action.error} />
            <Button
              className="justify-self-end rounded-full"
              type="submit"
              variant={dialog === 'delete' ? 'destructive' : 'default'}
              disabled={action.isPending || (dialog === 'rename' && !name.trim())}
            >
              {dialog === 'rename' ? 'Save' : 'Delete'}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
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
  const create = useMutation({
    mutationFn: (text: string) => openConversation(text),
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
          if (!draft.trim() || create.isPending) return
          if (useMocks) {
            add(draft.trim())
            setDraft('')
          } else create.mutate(draft)
        }}
        className="flex items-center gap-2.5 rounded-[28px] border py-2 pl-[18px] pr-2 shadow-[0_2px_10px_rgba(0,0,0,0.04)] focus-within:border-ring"
      >
        <Clock className="size-[18px] shrink-0 text-muted-foreground" />
        <input
          aria-label="New task"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={jobPlaceholder}
          className="min-w-0 flex-1 bg-transparent placeholder:text-muted-foreground/75 focus-visible:outline-none"
        />
        <Button
          size="lg"
          className="h-10 rounded-full px-[18px]"
          type="submit"
          disabled={!draft.trim() || create.isPending}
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
          empty={jobs.data?.length === 0 ? 'No scheduled tasks yet.' : undefined}
        />
      )}
      {(useMocks ? demo.length : jobs.data?.length) ? (
        <ul className="divide-y divide-border overflow-hidden rounded-2xl border">
          {useMocks
            ? demo.map((job) => <DemoTaskRow key={job.id} job={job} />)
            : jobs.data?.map((job) => <LiveTaskRow key={job.id} job={job} />)}
        </ul>
      ) : null}
      <p className="text-[13px] text-muted-foreground">
        {useMocks
          ? 'Schedules and runs are simulated in demo mode.'
          : 'Hermes receives your request in chat and schedules the task there.'}
      </p>
    </PageContent>
  )
}
