import { Clock } from 'lucide-react'
import { useState } from 'react'
import { PageContent } from '@/components/page-content'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { mockupData, type Job } from '@/mockup-data'
import { useDemo } from '@/stores/demo-store'

const statusColor = { success: 'bg-success', failed: 'bg-destructive', idle: 'bg-input' }

function TaskRow({ job }: { job: Job }) {
  const running = useDemo((state) => Boolean(state.runningJobs[job.id]))
  const toggle = useDemo((state) => state.toggleJob)
  const run = useDemo((state) => state.runJob)
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 px-[18px] py-4 hover:bg-sidebar">
      <div className="min-w-0 flex-[1_1_245px]">
        <h2 className="text-[15px] font-medium [overflow-wrap:anywhere]">{job.name}</h2>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
          {job.schedule}<code className="rounded-md bg-muted px-1.5 text-xs text-foreground">{job.cron}</code>
        </div>
      </div>
      <div className="flex min-w-40 flex-[0_1_190px] flex-col gap-1 text-[13px] text-muted-foreground">
        <p>Próxima <span className="text-foreground">{job.enabled ? job.next : 'En pausa'}</span></p>
        <p className="flex items-center gap-1.5" aria-live="polite">
          <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', running ? 'bg-info motion-safe:animate-pulse' : statusColor[job.status])} />
          {running ? 'Ejecutando simulación…' : job.last}
        </p>
      </div>
      <div className="flex items-center gap-3">
        <Button variant="outline" size="lg" className="rounded-full font-normal" disabled={running} aria-label={'Ejecutar ahora: ' + job.name} onClick={() => run(job.id)}>Ejecutar ahora</Button>
        <Switch aria-label={'Activar ' + job.name} checked={job.enabled} onCheckedChange={(enabled) => toggle(job.id, enabled)} />
      </div>
    </li>
  )
}

export function TasksPage() {
  const jobs = useDemo((state) => state.jobs)
  const add = useDemo((state) => state.addJob)
  const [draft, setDraft] = useState('')

  return (
    <PageContent className="max-w-[880px]" title="Tareas programadas"
      description="Describe lo que quieres que Hermes haga y cuándo debe hacerlo.">
      <form onSubmit={(event) => {
        event.preventDefault()
        if (!draft.trim()) return
        add(draft.trim())
        setDraft('')
      }} className="flex items-center gap-2.5 rounded-[28px] border py-2 pl-[18px] pr-2 shadow-[0_2px_10px_rgba(0,0,0,0.04)] focus-within:border-ring">
        <Clock className="size-[18px] shrink-0 text-muted-foreground" />
        <input aria-label="Nueva tarea" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder={mockupData.jobPlaceholder}
          className="min-w-0 flex-1 bg-transparent placeholder:text-muted-foreground/75 focus-visible:outline-none" />
        <Button size="lg" className="h-10 rounded-full px-[18px]" type="submit" disabled={!draft.trim()}>Crear</Button>
      </form>
      <ul className="divide-y divide-border overflow-hidden rounded-2xl border">
        {jobs.map((job) => <TaskRow key={job.id} job={job} />)}
      </ul>
      <p className="text-[13px] text-muted-foreground">Las ejecuciones y los horarios de esta vista son de prueba.</p>
    </PageContent>
  )
}
