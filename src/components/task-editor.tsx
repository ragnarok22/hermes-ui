import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useProfile } from '@/api/profile-context'
import { ChevronRight, CircleHelp } from 'lucide-react'
import { useId, useRef, useState, type RefObject } from 'react'
import {
  jobsKey,
  needsJobDashboard,
  saveJob,
  useJobDeliveryTargets,
  type HermesJob,
  type JobFields,
} from '@/api/jobs'
import { modelKey, useModels } from '@/api/models'
import { useSkills } from '@/api/skills'
import { RequestState } from '@/components/request-state'
import { TaskPicker } from '@/components/task-picker'
import { TaskSkills } from '@/components/task-skills'
import { TaskTimezone } from '@/components/task-timezone'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'

const fieldClass =
  'min-h-10 w-full min-w-0 rounded-lg border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring'
const localTimezone = new Intl.DateTimeFormat().resolvedOptions().timeZone

function readFields(job?: HermesJob): JobFields {
  const schedule = job?.schedule
  return {
    name: job?.name ?? '',
    schedule:
      typeof schedule === 'string'
        ? schedule
        : (schedule?.run_at ??
          schedule?.display ??
          schedule?.expr ??
          (schedule?.minutes != null
            ? `every ${schedule.minutes}m`
            : (job?.schedule_display ?? ''))),
    prompt: job?.prompt?.trim() ?? '',
    timezone: job ? (job.timezone ?? null) : localTimezone,
    skills: job?.skills ?? (job?.skill ? [job.skill] : []),
    deliver: job?.deliver || 'local',
    no_agent: Boolean(job?.no_agent),
    script: job?.script ?? null,
    model: job?.model ?? null,
    provider: job?.provider ?? null,
  }
}

function FieldHelp({ label, children }: { label: string; children: string }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label={label}
          className="size-6 text-muted-foreground"
        >
          <CircleHelp aria-hidden="true" className="size-3.5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" aria-label={label} className="w-60 text-xs leading-relaxed">
        {children}
      </PopoverContent>
    </Popover>
  )
}

function prepareTaskEdit(draft: JobFields, initial: JobFields, editing: boolean) {
  const scriptOnly = Boolean(draft.no_agent)
  const name = draft.name.trim()
  const schedule = draft.schedule.trim()
  const deliver = draft.deliver.trim() || 'local'
  const script = draft.script?.trim() || null
  const skills = draft.skills
  const fields: Partial<JobFields> = {
    name,
    schedule,
    deliver,
    timezone: draft.timezone?.trim() || null,
    prompt: draft.prompt.trim(),
    skills,
  }
  if (scriptOnly) {
    fields.no_agent = true
    fields.script = script
  } else {
    if (initial.no_agent) {
      fields.no_agent = false
      fields.script = null
    }
    if (editing || draft.model) {
      fields.model = draft.model
      fields.provider = draft.provider
    }
  }
  const changes = editing
    ? Object.fromEntries(
        Object.entries(fields).filter(
          ([key, value]) =>
            JSON.stringify(value) !== JSON.stringify(initial[key as keyof JobFields]),
        ),
      )
    : fields
  const needsScript = scriptOnly && !script && (!initial.no_agent || 'script' in changes)
  const needsPrompt =
    !scriptOnly &&
    !fields.prompt &&
    !skills.length &&
    (!editing ||
      initial.no_agent ||
      (!initial.script && ('prompt' in changes || 'skills' in changes)))
  const invalidScriptDelivery =
    scriptOnly &&
    (!initial.no_agent || 'deliver' in changes) &&
    deliver.split(',').some((target) => {
      const [destination] = target.trim().toLowerCase().split(':')
      return destination === 'inbox' || destination === 'bot-chat'
    })
  const valid =
    Boolean(name && schedule && Object.keys(changes).length) &&
    !(needsScript || needsPrompt || invalidScriptDelivery)
  return { changes, deliver, invalidScriptDelivery, valid }
}

type TaskModelSelection = { model: string | null; provider: string | null }
type TaskModelOption = TaskModelSelection & { value: string; label: string; detail?: string }

function TaskModelPicker({
  model,
  provider,
  container,
  onSelect,
}: TaskModelSelection & {
  container: RefObject<HTMLElement | null>
  onSelect: (selection: TaskModelSelection) => void
}) {
  const models = useModels()
  const current = model ? modelKey({ provider: provider ?? '', model }) : ''
  const options: TaskModelOption[] = [
    { value: '', label: 'Hermes default', model: null, provider: null },
    ...(models.data?.providers ?? []).flatMap(({ slug, name, models }) =>
      models.map((model) => ({
        value: modelKey({ provider: slug, model }),
        label: model,
        detail: name,
        model,
        provider: slug,
      })),
    ),
  ]
  if (model && !options.some(({ value }) => value === current)) {
    options.push({
      value: current,
      label: model,
      detail: provider ?? undefined,
      model,
      provider,
    })
  }

  return (
    <TaskPicker
      label="Model"
      container={container}
      value={current}
      options={options}
      onSelect={(value) => {
        const option = options.find((option) => option.value === value)
        if (option) onSelect({ model: option.model, provider: option.provider })
      }}
    />
  )
}

function TaskAdvancedSettings({
  available,
  initial,
  draft,
  container,
  onScriptModeChange,
  onModelSelect,
}: {
  available: boolean
  initial: JobFields
  draft: JobFields
  container: RefObject<HTMLElement | null>
  onScriptModeChange: (enabled: boolean) => void
  onModelSelect: (selection: TaskModelSelection) => void
}) {
  const scriptModeId = useId()
  if (!available && !draft.model) return null

  return (
    <details
      className="group border-t pt-2"
      open={Boolean(initial.no_agent || initial.model) || undefined}
    >
      <summary className="flex w-fit cursor-pointer list-none items-center gap-1 rounded-md py-1.5 text-sm text-muted-foreground focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        <ChevronRight aria-hidden="true" className="size-4 group-open:rotate-90" />
        Advanced
      </summary>
      <div className="mt-2 grid gap-3">
        {available && (
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-1">
              <label htmlFor={scriptModeId} className="font-medium">
                Script only
              </label>
              <FieldHelp label="Script-only tasks">
                Use a file from this profile’s scripts directory. No model is called.
              </FieldHelp>
            </div>
            <Switch
              id={scriptModeId}
              checked={Boolean(draft.no_agent)}
              onCheckedChange={onScriptModeChange}
            />
          </div>
        )}
        {!draft.no_agent && (
          <div className="grid min-w-0 gap-1.5 font-medium">
            <span>Model</span>
            {available ? (
              <TaskModelPicker
                container={container}
                model={draft.model ?? null}
                provider={draft.provider ?? null}
                onSelect={onModelSelect}
              />
            ) : (
              <p className="font-normal wrap-anywhere text-muted-foreground">{draft.model}</p>
            )}
          </div>
        )}
      </div>
    </details>
  )
}

export function TaskEditor({
  job,
  onClose,
  trigger,
}: {
  job?: HermesJob
  onClose: () => void
  trigger: HTMLButtonElement | null
}) {
  const [initial] = useState(() => readFields(job))
  const profile = useProfile()?.id
  const [draft, setDraft] = useState(initial)
  const dialogRef = useRef<HTMLDivElement>(null)
  const scheduleId = useId()
  const targets = useJobDeliveryTargets()
  const advanced = targets.data !== undefined
  const scriptOnly = Boolean(draft.no_agent)
  const installed = useSkills(!scriptOnly)
  const query = useQueryClient()
  const submit = useMutation({
    mutationFn: (fields: Partial<JobFields>) => saveJob(fields, job?.id, profile),
    onSuccess: () => {
      void query.invalidateQueries({ queryKey: jobsKey })
      onClose()
    },
  })

  function set<K extends keyof JobFields>(field: K, value: JobFields[K]) {
    setDraft((current) => ({ ...current, [field]: value }))
  }

  const { changes, deliver, invalidScriptDelivery, valid } = prepareTaskEdit(
    draft,
    initial,
    Boolean(job),
  )
  const canSave = valid && !submit.isPending && (advanced || !needsJobDashboard(changes))
  const deliveryOptions = [
    { value: 'local', label: 'Local only' },
    ...(targets.data ?? [])
      .filter(
        ({ id, home_target_set }) =>
          id !== 'local' && home_target_set === true && (!scriptOnly || !id.startsWith('bot-chat')),
      )
      .map(({ id, name }) => ({ value: id, label: name })),
  ]

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !submit.isPending) onClose()
      }}
    >
      <DialogContent
        ref={dialogRef}
        className="block p-0 sm:max-w-lg"
        onEscapeKeyDown={(event) => {
          // A Base UI popup isn't in Radix's dismissable layer stack.
          if (dialogRef.current?.querySelector('[data-slot="combobox-content"][data-open]')) {
            event.preventDefault()
          }
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          trigger?.focus()
        }}
      >
        <div className="grid max-h-[calc(100dvh-2rem)] gap-4 overflow-y-auto p-5 sm:p-6">
          <header className="pr-7">
            <DialogTitle className="text-xl font-semibold">
              {job ? 'Edit task' : 'New task'}
            </DialogTitle>
            <DialogDescription className="sr-only">
              Set when Hermes runs, what it does, and where the result goes.
            </DialogDescription>
          </header>
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault()
              if (canSave) submit.mutate(changes)
            }}
          >
            <fieldset disabled={submit.isPending} className="grid min-w-0 gap-4">
              <label className="grid gap-1.5 font-medium">
                Name
                <input
                  className={fieldClass}
                  required
                  maxLength={200}
                  placeholder="Morning briefing"
                  value={draft.name}
                  onChange={(event) => set('name', event.target.value)}
                />
              </label>
              <div className="grid items-end gap-3 sm:grid-cols-2">
                <div className="grid min-w-0 gap-1 font-medium">
                  <div className="flex items-center gap-1">
                    <label htmlFor={scheduleId}>Schedule</label>
                    <FieldHelp label="Schedule examples">
                      Try “weekdays at 9am”, “in 30m”, or a cron expression.
                    </FieldHelp>
                  </div>
                  <input
                    id={scheduleId}
                    className={fieldClass}
                    required
                    placeholder="weekdays at 9am"
                    value={draft.schedule}
                    onChange={(event) => set('schedule', event.target.value)}
                  />
                </div>
                <div className="grid min-w-0 gap-1.5 font-medium">
                  <span>Time zone</span>
                  <TaskTimezone
                    value={draft.timezone}
                    onSelect={(zone) => set('timezone', zone)}
                    container={dialogRef}
                  />
                </div>
              </div>
              {scriptOnly ? (
                <label className="grid gap-1.5 font-medium">
                  Script file
                  <input
                    className={fieldClass}
                    required={!initial.no_agent}
                    readOnly={!advanced}
                    placeholder="report.sh"
                    value={draft.script ?? ''}
                    onChange={(event) => set('script', event.target.value)}
                  />
                </label>
              ) : (
                <label className="grid gap-1.5 font-medium">
                  Instructions
                  <textarea
                    className={cn(fieldClass, 'min-h-20 resize-y')}
                    maxLength={5000}
                    placeholder="What should Hermes do?"
                    value={draft.prompt}
                    onChange={(event) => set('prompt', event.target.value)}
                  />
                </label>
              )}
              <div className={cn('grid items-start gap-3', !scriptOnly && 'sm:grid-cols-2')}>
                {!scriptOnly && (
                  <div className="grid min-w-0 gap-1.5">
                    <span className="flex min-h-6 items-center font-medium">Skills</span>
                    <TaskSkills
                      container={dialogRef}
                      value={draft.skills}
                      installed={(installed.data ?? []).map(({ name }) => name)}
                      onChange={(selection) => set('skills', selection)}
                    />
                  </div>
                )}
                <div className="grid min-w-0 gap-1.5 font-medium">
                  <div className="flex min-h-6 items-center gap-1">
                    <span>Deliver to</span>
                    {!advanced && !targets.isLoading && (
                      <FieldHelp label="Delivery options">
                        Connect the Hermes Dashboard to choose a configured channel.
                      </FieldHelp>
                    )}
                  </div>
                  <TaskPicker
                    label="Deliver to"
                    container={dialogRef}
                    value={deliver}
                    options={deliveryOptions}
                    onSelect={(target) => set('deliver', target)}
                  />
                  {invalidScriptDelivery && (
                    <p role="alert" className="text-xs font-normal text-destructive">
                      Choose Local only or a messaging channel.
                    </p>
                  )}
                </div>
              </div>
              <TaskAdvancedSettings
                available={advanced}
                initial={initial}
                draft={draft}
                container={dialogRef}
                onScriptModeChange={(enabled) => set('no_agent', enabled)}
                onModelSelect={(selection) => setDraft((current) => ({ ...current, ...selection }))}
              />
            </fieldset>
            <RequestState error={submit.error} />
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                className="rounded-full"
                disabled={submit.isPending}
                onClick={onClose}
              >
                Cancel
              </Button>
              <Button type="submit" className="rounded-full" disabled={!canSave}>
                {job ? 'Save changes' : 'Create task'}
              </Button>
            </div>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  )
}
