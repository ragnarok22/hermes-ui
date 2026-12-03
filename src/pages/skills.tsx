import { Plus } from 'lucide-react'
import { Tabs } from 'radix-ui'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { PageContent, SearchField } from '@/components/page-content'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { mockupData, type Skill } from '@/mockup-data'
import { useDemo } from '@/stores/demo-store'

function SkillCard({ skill }: { skill: Skill }) {
  const updateSkill = useDemo((state) => state.updateSkill)

  return (
    <article className="flex min-h-[132px] flex-col gap-2.5 rounded-2xl border p-4 transition-colors hover:border-input">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-muted text-sm font-semibold">{skill.name[0]}</span>
          <div className="min-w-0">
            <h2 className="text-[15px] font-medium">{skill.name}</h2>
            <p className="text-xs text-muted-foreground">{skill.source}</p>
          </div>
        </div>
        {skill.installed ? (
          <Switch aria-label={'Activar ' + skill.name} checked={skill.enabled} onCheckedChange={(enabled) => updateSkill(skill.id, enabled)} />
        ) : (
          <Button variant="outline" className="rounded-full" aria-label={'Instalar ' + skill.name} onClick={() => updateSkill(skill.id, true)}>Instalar</Button>
        )}
      </div>
      <p className="text-sm leading-normal text-muted-foreground">{skill.description}</p>
    </article>
  )
}

export function SkillsPage() {
  const skills = useDemo((state) => state.skills)
  const [query, setQuery] = useState('')
  const installedCount = skills.filter(({ installed }) => installed).length
  const needle = query.trim().toLocaleLowerCase()
  const shown = skills.filter(({ name, description }) => (name + ' ' + description).toLocaleLowerCase().includes(needle))
  const createSkillPrompt = mockupData.suggestions[2].text

  return (
    <PageContent title="Skills" description="Lo que Hermes sabe hacer. Activa las skills que necesites o pídele que cree una nueva."
      className="max-w-[960px]" action={
        <Button asChild size="lg" className="h-10 rounded-full px-4"><Link to="/" state={{ draft: createSkillPrompt }}><Plus />Crear skill</Link></Button>
      }>
      <Tabs.Root defaultValue="installed" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs.List aria-label="Catálogo de skills" className="flex gap-1 rounded-full bg-muted p-1">
            <Tabs.Trigger value="installed" className="rounded-full px-4 py-1.5 text-sm font-medium data-[state=active]:bg-background data-[state=active]:shadow-sm">Instaladas · {installedCount}</Tabs.Trigger>
            <Tabs.Trigger value="explore" className="rounded-full px-4 py-1.5 text-sm font-medium data-[state=active]:bg-background data-[state=active]:shadow-sm">Explorar</Tabs.Trigger>
          </Tabs.List>
          <SearchField label="Buscar skills" placeholder="Buscar skills" query={query} onChange={setQuery} />
        </div>
        {(['installed', 'explore'] as const).map((tab) => {
          const entries = shown.filter(({ installed }) => installed === (tab === 'installed'))
          return (
            <Tabs.Content key={tab} value={tab} className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,270px),1fr))] gap-3">
              {entries.map((skill) => <SkillCard key={skill.id} skill={skill} />)}
              {entries.length === 0 && <p className="col-span-full py-8 text-center text-sm text-muted-foreground">{needle ? 'Ninguna skill coincide con tu búsqueda.' : 'No quedan skills en esta sección.'}</p>}
            </Tabs.Content>
          )
        })}
      </Tabs.Root>
    </PageContent>
  )
}
