import { Pencil, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useMocks } from '@/api/client'
import { PageContent, SearchField } from '@/components/page-content'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { mockupData, type Memory, type MemoryCategory } from '@/mockup-data'
import { useDemo } from '@/stores/demo-store'

const categories = {
  all: 'Todo',
  you: 'Sobre ti',
  servers: 'Servidores',
  preferences: 'Preferencias',
  projects: 'Proyectos',
}

type Filter = keyof typeof categories

function MemoryRow({ memory, onRemove }: { memory: Memory; onRemove: () => void }) {
  const edit = useDemo((state) => state.editMemory)
  const [draft, setDraft] = useState<string>()

  return (
    <li className="flex items-start gap-2 px-4 py-3.5 hover:bg-sidebar">
      <div className="min-w-0 flex-1">
        {draft === undefined ? <p className="leading-normal [overflow-wrap:anywhere]">{memory.text}</p> : (
          <form className="flex flex-col gap-2" onSubmit={(event) => {
            event.preventDefault()
            if (!draft.trim()) return
            edit(memory.id, draft.trim())
            setDraft(undefined)
          }}>
            <input autoFocus value={draft} aria-label="Editar recuerdo" onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => { if (event.key === 'Escape') setDraft(undefined) }}
              className="w-full rounded-[10px] border bg-background px-2.5 py-2" />
            <div className="flex flex-wrap gap-1.5">
              <Button type="submit" className="rounded-full" disabled={!draft.trim()}>Guardar</Button>
              <Button type="button" variant="outline" className="rounded-full" onClick={() => setDraft(undefined)}>Cancelar</Button>
            </div>
          </form>
        )}
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span className="rounded-md bg-muted px-2 py-0.5 text-foreground">{categories[memory.category]}</span>{memory.source}
        </div>
      </div>
      <div className="flex shrink-0 gap-0.5">
        {draft === undefined && <Button variant="ghost" size="icon" className="text-muted-foreground" aria-label="Editar recuerdo" onClick={() => setDraft(memory.text)}><Pencil /></Button>}
        <Button variant="ghost" size="icon" className="text-muted-foreground" aria-label="Borrar recuerdo" onClick={onRemove}><Trash2 /></Button>
      </div>
    </li>
  )
}

export function MemoryPage() {
  return useMocks ? <DemoMemoryPage /> : <PageContent className="max-w-[820px]" title="Memoria"
    description="Lo que Hermes recuerda entre conversaciones.">
    <p className="rounded-2xl border p-4 text-sm text-muted-foreground">La conexión con la memoria de Hermes está pendiente.</p>
  </PageContent>
}

function DemoMemoryPage() {
  const memories = useDemo((state) => state.memories)
  const enabled = useDemo((state) => state.memoryEnabled)
  const setEnabled = useDemo((state) => state.setMemoryEnabled)
  const add = useDemo((state) => state.addMemory)
  const remove = useDemo((state) => state.removeMemory)
  const restore = useDemo((state) => state.restoreMemory)
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const [draft, setDraft] = useState('')
  const [deleted, setDeleted] = useState<{ memory: Memory; index: number }>()
  const used = Math.min(100, Math.round(memories.length / mockupData.memoryCapacity * 100))
  const needle = query.trim().toLocaleLowerCase()
  const shown = memories.filter(({ category, text }) => (filter === 'all' || filter === category) && text.toLocaleLowerCase().includes(needle))

  useEffect(() => {
    if (!deleted) return
    const timer = window.setTimeout(() => setDeleted(undefined), 6500)
    return () => window.clearTimeout(timer)
  }, [deleted])

  return (
    <PageContent className="max-w-[820px]" title="Memoria"
      description="Lo que Hermes recuerda entre conversaciones. Puedes corregirlo, borrarlo o añadir un recuerdo."
      action={<label className="flex h-10 items-center gap-2.5 text-sm">Usar memoria<Switch checked={enabled} onCheckedChange={setEnabled} /></label>}>
      <div className="grid gap-2">
        <div className="flex justify-between gap-2 text-[13px] text-muted-foreground">
          <span>Espacio usado</span><span>{memories.length} recuerdos · {used} %</span>
        </div>
        <div role="progressbar" aria-label="Espacio usado" aria-valuemin={0} aria-valuemax={100} aria-valuenow={used} className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: used + '%' }} />
        </div>
      </div>
      {!enabled && <p className="rounded-xl border px-4 py-3 text-sm text-muted-foreground">La memoria está en pausa.</p>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div aria-label="Categorías de memoria" role="group" className="flex flex-wrap gap-1.5">
          {(Object.entries(categories) as [Filter, string][]).map(([id, label]) => (
            <Button key={id} variant={id === filter ? 'default' : 'outline'} className="h-[34px] rounded-full px-3.5 font-normal" aria-pressed={id === filter} onClick={() => setFilter(id)}>{label}</Button>
          ))}
        </div>
        <SearchField label="Buscar en la memoria" placeholder="Buscar" query={query} onChange={setQuery} />
      </div>
      <form onSubmit={(event) => {
        event.preventDefault()
        const text = draft.trim()
        if (!text) return
        const category: MemoryCategory = filter === 'all' ? 'you' : filter
        add(text, category)
        setDraft('')
      }} className="flex items-center gap-2.5 rounded-[28px] border py-1.5 pl-[18px] pr-1.5 focus-within:border-ring">
        <input aria-label="Nuevo recuerdo" value={draft} onChange={(event) => setDraft(event.target.value)}
          placeholder="Añade algo que Hermes deba recordar" className="min-w-0 flex-1 bg-transparent placeholder:text-muted-foreground/75 focus-visible:outline-none" />
        <Button type="submit" size="lg" className="h-[38px] rounded-full px-[18px]" disabled={!draft.trim()}>Añadir</Button>
      </form>
      <ul className="divide-y divide-border overflow-hidden rounded-2xl border">
        {shown.map((memory) => (
          <MemoryRow key={memory.id} memory={memory} onRemove={() => {
            setDeleted({ memory, index: memories.indexOf(memory) })
            remove(memory.id)
          }} />
        ))}
        {shown.length === 0 && <li className="px-4 py-7 text-center text-sm text-muted-foreground">No hay recuerdos que coincidan.</li>}
      </ul>
      {deleted && (
        <div className="absolute bottom-[max(24px,env(safe-area-inset-bottom))] left-1/2 flex -translate-x-1/2 items-center gap-3 rounded-full bg-primary py-2 pl-4 pr-2 text-sm whitespace-nowrap text-primary-foreground shadow-lg">
          <span role="status">Recuerdo borrado</span>
          <Button size="sm" variant="secondary" className="rounded-full" onClick={() => { restore(deleted.memory, deleted.index); setDeleted(undefined) }}>Deshacer</Button>
        </div>
      )}
    </PageContent>
  )
}
