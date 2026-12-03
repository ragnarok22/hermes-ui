import { CircleAlert, Lock, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMemory, type MemoryStore } from '@/api/memory'
import { CopyControl } from '@/components/copy-control'
import { PageContent, SearchField } from '@/components/page-content'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const stores = {
  user: {
    title: 'Sobre ti',
    description: 'Tu perfil, tus preferencias y cómo te gusta trabajar.',
  },
  memory: {
    title: 'Notas de Hermes',
    description: 'Lo que Hermes ha aprendido de tu entorno y tus tareas, como servidores, rutas y decisiones.',
  },
}

const number = new Intl.NumberFormat('es-ES')
const relativeTime = new Intl.RelativeTimeFormat('es', { numeric: 'always', style: 'short' })

function readTime(readAt: string, now: number) {
  const minutes = Math.floor((now - Date.parse(readAt)) / 60_000)
  if (minutes < 1) return 'Actualizado ahora'
  if (minutes < 60) return `Actualizado ${relativeTime.format(-minutes, 'minute')}`
  if (minutes < 1440) return `Actualizado ${relativeTime.format(-Math.floor(minutes / 60), 'hour')}`
  return `Actualizado ${relativeTime.format(-Math.floor(minutes / 1440), 'day')}`
}

function MemoryBlock({ store, query }: { store: MemoryStore; query: string }) {
  const { id, file, used, limit, entries } = store
  const { title, description } = stores[id]
  const percent = limit > 0 ? Math.min(100, Math.round(used / limit * 100)) : used > 0 ? 100 : 0
  const nearFull = percent >= 85
  const needle = query.trim().toLocaleLowerCase()
  const shown = entries.map((text, index) => ({ text, index })).filter(({ text }) => text.toLocaleLowerCase().includes(needle))
  const usage = `${number.format(used)} / ${number.format(limit)} caracteres`

  return (
    <section aria-labelledby={`memory-${id}`} className="overflow-hidden rounded-2xl border">
      <div className="flex flex-col gap-2.5 border-b bg-sidebar px-[18px] py-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
            <h2 id={`memory-${id}`} className="text-[17px] font-semibold">{title}</h2>
            <code className="font-mono text-xs text-muted-foreground">{file}</code>
          </div>
          <span className="text-[13px] text-muted-foreground">{usage} · {percent} %</span>
        </div>
        <p className="text-[13px] leading-normal text-muted-foreground">{description}</p>
        <div role="progressbar" aria-label={`Espacio usado en ${title}`} aria-valuemin={0} aria-valuemax={100}
          aria-valuenow={percent} aria-valuetext={usage} className="h-1.5 overflow-hidden rounded-full bg-border">
          <div className={cn('h-full rounded-full transition-[width]', nearFull ? 'bg-amber-700 dark:bg-amber-400' : 'bg-primary')}
            style={{ width: `${percent}%` }} />
        </div>
        {nearFull && <p className="flex gap-1.5 text-[13px] leading-normal text-amber-700 dark:text-amber-400">
          <CircleAlert aria-hidden="true" size={16} className="mt-0.5 shrink-0" />
          {used >= limit ? 'Se alcanzó el límite de este bloque.' : 'Este bloque está casi lleno.'}
        </p>}
      </div>

      {shown.length > 0 ? <ul className="divide-y">
        {shown.map(({ text, index }) => <li key={index} className="flex items-start gap-3 px-[18px] py-3.5 hover:bg-sidebar">
          <p className="min-w-0 flex-1 whitespace-pre-line leading-[1.55] [overflow-wrap:anywhere]">{text}</p>
          <CopyControl label="Copiar entrada" text={text} />
        </li>)}
      </ul> : <p className="px-[18px] py-[22px] text-center text-sm text-muted-foreground [overflow-wrap:anywhere]">
        {needle ? `Nada coincide con «${query.trim()}».` : 'Todavía no hay nada guardado.'}
      </p>}
    </section>
  )
}

export function MemoryPage() {
  const memory = useMemory()
  const [query, setQuery] = useState('')
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  return (
    <PageContent className="max-w-[820px]" title="Memoria"
      description="Lo que Hermes recuerda entre conversaciones."
      action={<span className="flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] text-muted-foreground">
        <Lock size={14} strokeWidth={1.8} aria-hidden="true" />Solo lectura
      </span>}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
          {memory.data && <>
            <span>Perfil <span className="font-medium text-foreground">{memory.data.profile}</span></span>
            <span aria-hidden="true">·</span>
            <time dateTime={memory.data.readAt}>{readTime(memory.data.readAt, now)}</time>
          </>}
          <Button type="button" variant="outline" size="sm" className="rounded-full" disabled={memory.isFetching}
            onClick={() => { void memory.refetch() }}>
            <RefreshCw aria-hidden="true" className={cn(memory.isFetching && 'motion-safe:animate-spin')} />Actualizar
          </Button>
        </div>
        <SearchField label="Buscar en la memoria" placeholder="Buscar" query={query} onChange={setQuery} />
      </div>

      {memory.error && <div role="alert" className="flex items-start gap-2 rounded-2xl border border-destructive px-[18px] py-3.5 text-sm text-destructive">
        <CircleAlert aria-hidden="true" size={16} className="mt-0.5 shrink-0" />{memory.error.message}
      </div>}
      {memory.isPending && <div role="status" aria-label="Cargando memoria" className="grid gap-4 motion-safe:animate-pulse">
        <div className="h-48 rounded-2xl bg-muted" /><div className="h-48 rounded-2xl bg-muted" />
      </div>}

      {memory.data && <>
        <div className="grid gap-4">
          {memory.data.stores.map((store) => <MemoryBlock key={store.id} store={store} query={query} />)}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3.5 rounded-2xl border px-[18px] py-4">
          <div className="flex flex-[1_1_320px] flex-col gap-1">
            <p className="text-sm font-medium">¿Algo está mal o sobra?</p>
            <p className="text-[13px] leading-normal text-muted-foreground">
              Pídele a Hermes que lo corrija en el chat. Los cambios se aplican al iniciar un chat nuevo.
            </p>
          </div>
          <Button asChild className="h-10 rounded-full px-4"><Link to="/">Pedir un cambio</Link></Button>
        </div>
      </>}
    </PageContent>
  )
}
