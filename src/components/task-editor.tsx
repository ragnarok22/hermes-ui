import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useId, useState } from 'react'
import { jobsKey, saveJob, useJobDeliveryTargets, type HermesJob, type JobFields } from '@/api/jobs'
import { modelKey, useModels } from '@/api/models'
import { useSkills } from '@/api/skills'
import { RequestState } from '@/components/request-state'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'

const fieldClass =
  'min-h-10 w-full min-w-0 rounded-lg border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring'
const hintClass = 'text-xs font-normal leading-relaxed text-muted-foreground'
const zones = Intl.supportedValuesOf('timeZone')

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
    timezone: job?.timezone ?? null,
    skills: job?.skills ?? (job?.skill ? [job.skill] : []),
    deliver: job?.deliver || 'local',
    no_agent: Boolean(job?.no_agent),
    script: job?.script ?? null,
    model: job?.model ?? null,
    provider: job?.provider ?? null,
  }
}

function skillsFromText(text: string) {
  return [
    ...new Set(
      text
        .split(',')
        .map((skill) => skill.trim())
        .filter(Boolean),
    ),
  ]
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
  const [draft, setDraft] = useState(initial)
  const [skillText, setSkillText] = useState(() => initial.skills.join(', '))
  const timezoneList = useId()
  const targetsList = useId()
  const scheduleHint = useId()
  const deliveryHint = useId()
  const targets = useJobDeliveryTargets()
  const advanced = targets.data !== undefined
  const scriptOnly = Boolean(draft.no_agent)
  const installed = useSkills(!scriptOnly)
  const models = useModels(advanced && !scriptOnly)
  const query = useQueryClient()
  const submit = useMutation({
    mutationFn: (fields: Partial<JobFields>) => saveJob(fields, job?.id),
    onSuccess: () => {
      void query.invalidateQueries({ queryKey: jobsKey })
      onClose()
    },
  })

  function set<K extends keyof JobFields>(field: K, value: JobFields[K]) {
    setDraft((current) => ({ ...current, [field]: value }))
  }

  const name = draft.name.trim()
  const schedule = draft.schedule.trim()
  const deliver = draft.deliver.trim() || 'local'
  const script = draft.script?.trim() || null
  const skills = skillsFromText(skillText)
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
    if (job || draft.model) {
      fields.model = draft.model
      fields.provider = draft.provider
    }
  }
  const changes = job
    ? Object.fromEntries(
        Object.entries(fields).filter(
          ([key, value]) =>
            JSON.stringify(value) !== JSON.stringify(initial[key as keyof JobFields]),
        ),
      )
    : fields
  const needsDashboard = ['no_agent', 'script', 'model', 'provider'].some((key) =>
    Object.hasOwn(changes, key),
  )
  const needsScript = scriptOnly && !script && (!initial.no_agent || 'script' in changes)
  const needsPrompt =
    !scriptOnly &&
    !fields.prompt &&
    !skills.length &&
    (!job || initial.no_agent || (!initial.script && ('prompt' in changes || 'skills' in changes)))
  const invalidScriptDelivery =
    scriptOnly &&
    (!initial.no_agent || 'deliver' in changes) &&
    deliver.split(',').some((target) => {
      const [destination] = target.trim().toLowerCase().split(':')
      return destination === 'inbox' || destination === 'bot-chat'
    })
  const canSave =
    Boolean(name && schedule && Object.keys(changes).length) &&
    !(submit.isPending || needsScript || needsPrompt || invalidScriptDelivery) &&
    (!needsDashboard || advanced)

  const selectedModel = draft.model
  const currentModel = selectedModel
    ? modelKey({ provider: draft.provider ?? '', model: selectedModel })
    : ''
  const providers = (models.data?.providers ?? []).filter(({ models }) => models.length)
  const missingModel =
    selectedModel &&
    !providers.some(({ slug, models }) => draft.provider === slug && models.includes(selectedModel))

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !submit.isPending) onClose()
      }}
    >
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] gap-5 overflow-y-auto p-5 sm:max-w-xl sm:p-6"
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          trigger?.focus()
        }}
      >
        <header className="space-y-2 pr-7">
          <DialogTitle className="text-xl font-semibold">
            {job ? 'Edit task' : 'New task'}
          </DialogTitle>
          <DialogDescription>
            Set when Hermes runs, what it does, and where the result goes.
          </DialogDescription>
        </header>
        <form
          className="grid gap-5"
          onSubmit={(event) => {
            event.preventDefault()
            if (canSave) submit.mutate(changes)
          }}
        >
          <fieldset disabled={submit.isPending} className="grid min-w-0 gap-4">
            <label className="grid gap-1.5 font-medium">
              Task name
              <input
                className={fieldClass}
                required
                maxLength={200}
                placeholder="Morning briefing"
                value={draft.name}
                onChange={(event) => set('name', event.target.value)}
              />
            </label>
            <div className="grid items-start gap-4 sm:grid-cols-2">
              <label className="grid gap-1.5 font-medium">
                Schedule
                <input
                  className={fieldClass}
                  required
                  aria-describedby={scheduleHint}
                  placeholder="weekdays at 9am"
                  value={draft.schedule}
                  onChange={(event) => set('schedule', event.target.value)}
                />
                <span id={scheduleHint} className={hintClass}>
                  Try “weekdays at 9am”, “in 30m”, or a cron expression.
                </span>
              </label>
              <label className="grid gap-1.5 font-medium">
                Time zone
                <input
                  className={fieldClass}
                  list={timezoneList}
                  placeholder="Inherit profile time zone"
                  value={draft.timezone ?? ''}
                  onChange={(event) => set('timezone', event.target.value)}
                />
                <datalist id={timezoneList}>
                  <option value="UTC" />
                  {zones.map((zone) => (
                    <option key={zone} value={zone} />
                  ))}
                </datalist>
                <span className={hintClass}>
                  For clock-based schedules. For example, Europe/Madrid.
                </span>
              </label>
            </div>
            <div className="grid gap-4 border-y py-4">
              {advanced && (
                <label className="flex items-center gap-2.5 font-medium">
                  <input
                    className="size-4 accent-primary"
                    type="checkbox"
                    checked={scriptOnly}
                    onChange={(event) => set('no_agent', event.target.checked)}
                  />
                  Run a script only
                </label>
              )}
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
                  <span className={hintClass}>
                    Enter a file already in this Hermes profile’s scripts directory. Hermes sends
                    its output without calling a model.
                  </span>
                </label>
              ) : (
                <>
                  <label className="grid gap-1.5 font-medium">
                    Instructions
                    <textarea
                      className={cn(fieldClass, 'min-h-20 resize-y')}
                      maxLength={5000}
                      placeholder="Summarize anything that needs my attention."
                      value={draft.prompt}
                      onChange={(event) => set('prompt', event.target.value)}
                    />
                    <span className={hintClass}>
                      Provide instructions or attach at least one skill.
                    </span>
                  </label>
                  <div className="grid gap-1.5">
                    <label className="grid gap-1.5 font-medium">
                      Skills
                      <input
                        className={fieldClass}
                        placeholder="skill-one, skill-two"
                        value={skillText}
                        onChange={(event) => setSkillText(event.target.value)}
                      />
                      <span className={hintClass}>
                        Separate skill names with commas. Hermes loads them in that order.
                      </span>
                    </label>
                    {Boolean(installed.data?.length) && (
                      <select
                        aria-label="Add an installed skill"
                        className={cn(fieldClass, 'w-fit max-w-full')}
                        value=""
                        onChange={(event) =>
                          setSkillText([...skills, event.target.value].join(', '))
                        }
                      >
                        <option value="" disabled>
                          Add an installed skill
                        </option>
                        {installed.data
                          ?.filter(({ name }) => !skills.includes(name))
                          .map(({ name }) => (
                            <option key={name} value={name}>
                              {name}
                            </option>
                          ))}
                      </select>
                    )}
                  </div>
                  {advanced ? (
                    <label className="grid gap-1.5 font-medium">
                      Model
                      <select
                        className={fieldClass}
                        value={currentModel}
                        onChange={(event) => {
                          const [provider, model] = JSON.parse(
                            event.target.value || '[null,null]',
                          ) as [string | null, string | null]
                          setDraft((current) => ({ ...current, model, provider }))
                        }}
                      >
                        <option value="">Use Hermes default</option>
                        {missingModel && (
                          <option value={currentModel}>
                            {draft.model}
                            {draft.provider ? ` · ${draft.provider}` : ''}
                          </option>
                        )}
                        {providers.map(({ slug, name, models }) => (
                          <optgroup key={slug} label={name}>
                            {models.map((model) => (
                              <option key={model} value={modelKey({ provider: slug, model })}>
                                {model}
                              </option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                      <span className={hintClass}>
                        {models.isLoading
                          ? 'Loading available models…'
                          : models.isError
                            ? 'Could not load the model catalog.'
                            : 'Choose a model to pin it to this task.'}
                      </span>
                    </label>
                  ) : (
                    job?.model && (
                      <p className="text-sm [overflow-wrap:anywhere]">
                        <span className="font-medium">Pinned model:</span> {job.model}
                        {job.provider ? ` · ${job.provider}` : ''}
                      </p>
                    )
                  )}
                </>
              )}
              {!advanced && (
                <p role="status" className={hintClass}>
                  {targets.isLoading
                    ? 'Checking for Dashboard features…'
                    : 'Connect the Hermes Dashboard to configure scripts and model pins.'}
                </p>
              )}
            </div>
            <label className="grid gap-1.5 font-medium">
              Deliver to
              <input
                className={fieldClass}
                list={targetsList}
                aria-describedby={deliveryHint}
                placeholder="local"
                value={draft.deliver}
                onChange={(event) => set('deliver', event.target.value)}
              />
              <datalist id={targetsList}>
                <option value="local">Local (save only)</option>
                <option value="all">All configured channels</option>
                {targets.data
                  ?.filter(
                    ({ id, home_target_set }) =>
                      id !== 'local' &&
                      home_target_set &&
                      (!scriptOnly || !id.startsWith('bot-chat')),
                  )
                  .map(({ id, name }) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
              </datalist>
              <span
                id={deliveryHint}
                className={cn(hintClass, invalidScriptDelivery && 'text-destructive')}
              >
                {invalidScriptDelivery
                  ? 'Choose Local or a messaging channel for a script-only task.'
                  : 'Use “local” to save only, or enter a configured channel, such as telegram:123456. Separate multiple destinations with commas.'}
              </span>
            </label>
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
      </DialogContent>
    </Dialog>
  )
}
