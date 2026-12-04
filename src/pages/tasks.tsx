import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useProfile, useProfilePath } from '@/api/profile-context'
import { ArrowUp, CalendarClock, CircleAlert, Clock, Plus, Send, Terminal } from 'lucide-react'
import { useActionState, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { controlJob, deleteJob, jobsKey, useJobs, type HermesJob } from '@/api/jobs'
import { OpeningChatRecovery } from '@/components/chat/opening-chat-recovery'
import { PageContent } from '@/components/page-content'
import { RenameDeleteActions, type RenameDeleteAction } from '@/components/rename-delete-actions'
import { RequestState } from '@/components/request-state'
import { TaskEditor } from '@/components/task-editor'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { useRuns } from '@/hooks/use-hermes-runs'
import { jobPlaceholder } from '@/lib/chat-copy'
import { openingChat, rememberOpeningChat } from '@/lib/tracked-runs'
import { cn } from '@/lib/utils'

const lastRunLabels: Partial<Record<string, string>> = {
  ok: 'Succeeded',
  error: 'Execution failed',
  blocked_config: 'Configuration blocked',
  delivery_failed: 'Delivery failed',
  delivery_queued: 'Delivery queued',
  cancelled: 'Canceled',
}
const failureStatuses = new Set(['error', 'blocked_config', 'delivery_failed'])
const repeatedFailure = 3
const dateFormat = { dateStyle: 'medium', timeStyle: 'short' } as const
const localFormatter = new Intl.DateTimeFormat('en-GB', dateFormat)

function timestamp(value?: string | null, zone?: string | null) {
  if (!value) return
  const date = new Date(value)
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

function TaskError({ job }: { job: HermesJob }) {
  const deliveryError = job.last_status === 'delivery_failed'
  const current = deliveryError ? job.last_delivery_error || job.last_error : job.last_error
  const detail = current || job.last_failure?.detail
  if (!detail) return null
  const at = timestamp(current ? job.last_run_at : job.last_failure?.at, job.timezone)
  return (
    <details className="mt-3 rounded-lg border bg-background px-3 py-2 text-xs text-muted-foreground">
      <summary className="cursor-pointer font-medium">
        {current && deliveryError ? 'Last delivery error' : 'Last execution error'}
        {at ? ` · ${at}` : ''}
      </summary>
      <p className="mt-2 whitespace-pre-wrap [overflow-wrap:anywhere]">{detail}</p>
    </details>
  )
}

function TaskSchedule({ job }: { job: HermesJob }) {
  const timing = typeof job.schedule === 'string' ? { display: job.schedule } : job.schedule
  const schedule = job.schedule_display || timing?.display || timing?.expr

  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted-foreground">
      {schedule}
      {timing?.expr && timing.expr !== schedule && (
        <code className="rounded-md bg-muted px-1.5 text-xs text-foreground">{timing.expr}</code>
      )}
      {job.timezone && <span className="rounded-md bg-muted px-1.5 text-xs">{job.timezone}</span>}
    </div>
  )
}

function TaskSummary({ job }: { job: HermesJob }) {
  const skills = job.skills ?? (job.skill ? [job.skill] : [])

  return (
    <div className="min-w-0 flex-[1_1_245px]">
      <h3 className="text-[15px] font-medium [overflow-wrap:anywhere]">{job.name}</h3>
      <TaskSchedule job={job} />
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">
        {job.deliver && (
          <span className="inline-flex min-w-0 items-start gap-1.5">
            <Send aria-hidden="true" className="mt-0.5 size-3 shrink-0" />
            {job.deliver === 'local' ? 'Local only' : job.deliver}
          </span>
        )}
        {job.no_agent ? (
          <span className="inline-flex min-w-0 items-start gap-1.5">
            <Terminal aria-hidden="true" className="mt-0.5 size-3 shrink-0" />
            {job.script || 'Script only'}
          </span>
        ) : (
          <>
            {skills.length > 0 && (
              <span title={skills.join(', ')}>
                {skills.length} {skills.length === 1 ? 'skill' : 'skills'}
              </span>
            )}
            {job.model && (
              <span>
                Pinned: {job.model}
                {job.provider ? ` · ${job.provider}` : ''}
              </span>
            )}
          </>
        )}
      </div>
    </div>
  )
}

function TaskRunStatus({ job, running }: { job: HermesJob; running: boolean }) {
  const next = timestamp(job.next_run_at, job.timezone)
  const last = timestamp(job.last_run_at, job.timezone)
  const status = job.last_status ?? ''
  const result = lastRunLabels[status]
  const failed = failureStatuses.has(status)
  const streak = job.failure_streak ?? 0
  const statusDot = failed ? 'bg-destructive' : status === 'ok' ? 'bg-success' : 'bg-input'

  return (
    <div className="flex min-w-40 flex-[0_1_185px] flex-col items-start gap-1.5 text-[13px] text-muted-foreground">
      <p>
        {job.state === 'completed' ? (
          'Schedule complete'
        ) : job.enabled ? (
          <>
            Next <span className="text-foreground">{next ?? '—'}</span>
          </>
        ) : (
          'Paused'
        )}
      </p>
      <p className="flex min-w-0 items-start gap-1.5" aria-live="polite">
        <span
          aria-hidden="true"
          className={cn(
            'mt-1.5 size-2 shrink-0 rounded-full',
            running ? 'bg-info motion-safe:animate-pulse' : statusDot,
          )}
        />
        {running ? 'Running…' : [result, last].filter(Boolean).join(' · ') || 'No runs yet'}
      </p>
      {streak > 0 && (
        <span
          className={cn(
            'rounded-md bg-muted px-1.5 py-0.5 text-xs',
            streak >= repeatedFailure && 'bg-destructive/10 font-medium text-destructive',
          )}
        >
          {streak} {streak === 1 ? 'failure' : 'failures'} in a row
        </span>
      )}
    </div>
  )
}

function ScheduledTaskRow({
  job,
  onEdit,
}: {
  job: HermesJob
  onEdit: (trigger: HTMLButtonElement | null) => void
}) {
  const profile = useProfile()?.id
  const [dialog, setDialog] = useState<RenameDeleteAction['type']>()
  const query = useQueryClient()
  const action = useMutation({
    mutationFn: (choice: 'pause' | 'resume' | 'run' | 'delete') =>
      choice === 'delete' ? deleteJob(job.id, profile) : controlJob(job.id, choice, profile),
    onSuccess: () => {
      setDialog(undefined)
      void query.invalidateQueries({ queryKey: jobsKey })
    },
  })
  const running = job.state === 'running' || Boolean(job.live_execution)
  const busy = action.isPending || running

  return (
    <li className="px-[18px] py-4 hover:bg-sidebar">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
        <TaskSummary job={job} />
        <TaskRunStatus job={job} running={running} />
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="lg"
            className="rounded-full font-normal"
            disabled={busy}
            aria-label={'Run now: ' + job.name}
            onClick={() => action.mutate('run')}
          >
            Run now
          </Button>
          <Switch
            aria-label={'Enable ' + job.name}
            checked={job.enabled}
            disabled={busy}
            onCheckedChange={(enabled) => action.mutate(enabled ? 'resume' : 'pause')}
          />
          <RenameDeleteActions
            kind="task"
            name={job.name}
            action={dialog}
            onActionChange={(nextAction) => {
              if (nextAction) action.reset()
              setDialog(nextAction)
            }}
            onEdit={onEdit}
            onSubmit={() => action.mutate('delete')}
            isPending={action.isPending}
            error={<RequestState error={action.error} />}
          />
        </div>
      </div>
      <TaskError job={job} />
      {!dialog && <RequestState error={action.error} />}
    </li>
  )
}

export function TasksPage() {
  const storageScope = useProfile()?.storageScope
  const path = useProfilePath()
  const jobs = useJobs()
  const { openConversation } = useRuns()
  const navigate = useNavigate()
  const [draft, setDraft] = useState('')
  const [editor, setEditor] = useState<{ job?: HermesJob; trigger: HTMLButtonElement | null }>()
  const [opening, setOpening] = useState(() => openingChat('tasks', storageScope))
  const [dismissedError, setDismissedError] = useState<Error | null>(null)
  const taskInput = useRef<HTMLInputElement>(null)
  const hasDraft = Boolean(draft.trim())
  const listedJobs = jobs.data ?? []
  const hasJobs = listedJobs.length > 0
  const showEmpty = !hasJobs && jobs.isSuccess
  const needsAttention = listedJobs.filter(
    (job) => (job.failure_streak ?? 0) >= repeatedFailure,
  ).length
  const [askError, ask, asking] = useActionState<Error | null, FormData>(async (_, form) => {
    const text = form.get('prompt')
    if (typeof text !== 'string' || !text.trim()) return null
    try {
      // The run controller updates chat history on creation and the task list when the run ends.
      const id = await openConversation({ text, attachments: [] }, undefined, 'tasks')
      setOpening(undefined)
      void navigate(path('/c/' + encodeURIComponent(id)))
      return null
    } catch (error) {
      setOpening(openingChat('tasks', storageScope))
      return error instanceof Error ? error : new Error('Could not create the chat.')
    }
  }, null)
  const error = askError === dismissedError ? null : askError

  return (
    <PageContent
      className="max-w-[880px]"
      title="Scheduled tasks"
      description="Set up recurring work and see how your latest runs went."
      action={
        <Button
          size="lg"
          className="rounded-full"
          onClick={(event) => setEditor({ trigger: event.currentTarget })}
        >
          <Plus aria-hidden="true" />
          New task
        </Button>
      }
    >
      <form
        action={ask}
        onSubmit={(event) => {
          if (!hasDraft || asking) event.preventDefault()
        }}
        className="flex items-center gap-2.5 rounded-[28px] border py-2 pl-[18px] pr-2 shadow-[0_2px_10px_rgba(0,0,0,0.04)] focus-within:border-ring"
      >
        <Clock aria-hidden="true" className="size-[18px] shrink-0 text-muted-foreground" />
        <input
          ref={taskInput}
          name="prompt"
          aria-label="Describe a task for Hermes"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Describe a task…"
          className="min-w-0 flex-1 bg-transparent placeholder:text-muted-foreground/75 focus-visible:outline-none"
        />
        <Button
          size="lg"
          className="h-10 rounded-full px-[18px]"
          type="submit"
          disabled={!hasDraft || asking}
        >
          Ask Hermes
        </Button>
      </form>
      <RequestState error={asking ? null : error} />
      {!asking && (
        <OpeningChatRecovery
          opening={opening}
          failed={Boolean(error)}
          onReset={() => {
            rememberOpeningChat('tasks', undefined, storageScope)
            setOpening(undefined)
            setDismissedError(askError)
          }}
        />
      )}
      <RequestState loading={jobs.isLoading} error={jobs.error} retry={() => void jobs.refetch()} />
      {needsAttention > 0 && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm"
        >
          <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-destructive" />
          <p>
            <span className="font-medium">
              {needsAttention} {needsAttention === 1 ? 'task has' : 'tasks have'} failed repeatedly.
            </span>{' '}
            <span className="text-muted-foreground">Open the last error for details.</span>
          </p>
        </div>
      )}
      {hasJobs && (
        <section className="overflow-hidden rounded-2xl border" aria-labelledby="task-list-heading">
          <div className="flex items-center justify-between gap-2 border-b bg-sidebar/60 px-[18px] py-3">
            <h2 id="task-list-heading" className="text-sm font-medium">
              Tasks
            </h2>
            <span className="text-xs tabular-nums text-muted-foreground">
              {listedJobs.filter(({ enabled }) => enabled).length} active
            </span>
          </div>
          <ul className="divide-y divide-border">
            {listedJobs.map((job) => (
              <ScheduledTaskRow
                key={job.id}
                job={job}
                onEdit={(trigger) => setEditor({ job, trigger })}
              />
            ))}
          </ul>
        </section>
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
      {editor && (
        <TaskEditor
          job={editor.job}
          trigger={editor.trigger}
          onClose={() => setEditor(undefined)}
        />
      )}
    </PageContent>
  )
}
