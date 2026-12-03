import { Plus } from 'lucide-react'
import { Tabs } from 'radix-ui'
import { useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useMocks } from '@/api/client'
import {
  dashboardSkillsKey,
  installSkill,
  installedSkillsKey,
  toggleSkill,
  useDashboardSkills,
  useSkillCatalog,
  useSkills,
} from '@/api/skills'
import { RequestState } from '@/components/request-state'
import { ToolsetsPanel } from '@/components/toolsets-panel'
import { suggestions } from '@/lib/chat-copy'
import { Link } from 'react-router-dom'
import { PageContent, SearchField } from '@/components/page-content'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import type { Skill } from '@/mockup-data'
import { useDemo } from '@/stores/demo-store'

const tabClass =
  'rounded-full px-4 py-1.5 text-sm font-medium data-[state=active]:bg-background data-[state=active]:shadow-sm'

function SkillCard({
  skill,
  available,
  busy,
  onChange,
}: {
  skill: Skill
  available: boolean
  busy: boolean
  onChange: (enabled: boolean) => void
}) {
  return (
    <article className="flex min-h-[132px] flex-col gap-2.5 rounded-2xl border p-4 transition-colors hover:border-input">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-muted text-sm font-semibold"
          >
            {skill.name[0]}
          </span>
          <div className="min-w-0">
            <h2 className="text-[15px] font-medium">{skill.name}</h2>
            <p className="text-xs text-muted-foreground">{skill.source}</p>
          </div>
        </div>
        <span
          className="inline-flex"
          title={available ? undefined : 'Connect the Dashboard to manage this skill.'}
        >
          {skill.installed ? (
            <Switch
              aria-label={'Enable ' + skill.name}
              checked={skill.enabled}
              disabled={!available || busy}
              onCheckedChange={onChange}
            />
          ) : (
            <Button
              variant="outline"
              className="rounded-full"
              aria-label={'Install ' + skill.name}
              disabled={!available || busy}
              onClick={() => onChange(true)}
            >
              Install
            </Button>
          )}
        </span>
      </div>
      <p className="text-sm leading-normal text-muted-foreground">{skill.description}</p>
    </article>
  )
}

export function SkillsPage() {
  const demo = useDemo((state) => state.skills)
  const updateDemo = useDemo((state) => state.updateSkill)
  const [tab, setTab] = useState('installed')
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [toolQuery, setToolQuery] = useState('')
  const installed = useSkills()
  const dashboard = useDashboardSkills()
  const catalog = useSkillCatalog(search, tab === 'explore' && dashboard.isSuccess)
  const queryClient = useQueryClient()
  const mutation = useMutation({
    mutationFn: async ({ skill, enabled }: { skill: Skill; enabled: boolean }) => {
      if (skill.installed) await toggleSkill(skill.name, enabled)
      else await installSkill(skill.id)
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: installedSkillsKey })
      void queryClient.invalidateQueries({ queryKey: dashboardSkillsKey })
      void queryClient.invalidateQueries({ queryKey: ['hermes', 'dashboard', 'skill-catalog'] })
    },
  })

  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), 250)
    return () => clearTimeout(timer)
  }, [query])

  const configured = dashboard.isSuccess
  const active = new Map((dashboard.data ?? []).map((skill) => [skill.name, skill]))
  const skills: Skill[] = useMocks
    ? demo
    : [
        ...(installed.data ?? []).map((skill) => ({
          id: skill.name,
          name: skill.name,
          description: skill.description ?? '',
          source: skill.category ?? 'Hermes',
          installed: true,
          enabled: active.get(skill.name)?.enabled ?? false,
        })),
        ...(catalog.data?.results ?? [])
          .filter((entry) => !Object.hasOwn(catalog.data?.installed ?? {}, entry.identifier))
          .map((entry) => ({
            id: entry.identifier,
            name: entry.name,
            description: entry.description ?? '',
            source: entry.source ?? 'Hub',
            installed: false,
            enabled: false,
          })),
      ]
  const installedCount = skills.filter(({ installed }) => installed).length
  const needle = query.trim().toLocaleLowerCase()
  const shown = skills.filter(
    ({ name, description, installed }) =>
      (!installed && !useMocks) || (name + ' ' + description).toLocaleLowerCase().includes(needle),
  )
  const createSkillPrompt = suggestions[2].text

  return (
    <PageContent
      title="Skills"
      description="Browse Hermes skills, enable the ones you need, or ask Hermes to create one."
      className="max-w-[960px]"
      action={
        <Button asChild size="lg" className="h-10 rounded-full px-4">
          <Link to="/" state={{ draft: createSkillPrompt }}>
            <Plus />
            Create skill
          </Link>
        </Button>
      }
    >
      <Tabs.Root value={tab} onValueChange={setTab} className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs.List
            aria-label="Skills and tools"
            className="flex flex-wrap gap-1 rounded-full bg-muted p-1"
          >
            <Tabs.Trigger value="installed" className={tabClass}>
              Installed · {installedCount}
            </Tabs.Trigger>
            <Tabs.Trigger value="explore" className={tabClass}>
              Explore
            </Tabs.Trigger>
            <Tabs.Trigger value="tools" className={tabClass}>
              Tools
            </Tabs.Trigger>
          </Tabs.List>
          {tab === 'tools' ? (
            <SearchField
              label="Search tools"
              placeholder="Search tools"
              query={toolQuery}
              onChange={setToolQuery}
            />
          ) : (
            <SearchField
              label="Search skills"
              placeholder="Search skills"
              query={query}
              onChange={setQuery}
            />
          )}
        </div>
        {(['installed', 'explore'] as const).map((tab) => {
          const entries = shown.filter(({ installed }) => installed === (tab === 'installed'))
          return (
            <Tabs.Content
              key={tab}
              value={tab}
              className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,270px),1fr))] gap-3"
            >
              {entries.map((skill) => (
                <SkillCard
                  key={skill.id}
                  skill={skill}
                  available={useMocks || configured}
                  busy={mutation.isPending}
                  onChange={(enabled) => {
                    if (useMocks) updateDemo(skill.id, enabled)
                    else mutation.mutate({ skill, enabled })
                  }}
                />
              ))}
              <div className="col-span-full">
                {!useMocks && tab === 'installed' && (
                  <RequestState
                    loading={installed.isLoading}
                    error={installed.error}
                    retry={() => {
                      void installed.refetch()
                    }}
                  />
                )}
                {!useMocks && tab === 'explore' && (
                  <RequestState
                    loading={catalog.isLoading}
                    error={catalog.error}
                    retry={() => {
                      void catalog.refetch()
                    }}
                  />
                )}
                <RequestState error={mutation.error} />
                {entries.length === 0 &&
                  !installed.isLoading &&
                  !catalog.isLoading &&
                  !installed.error &&
                  !catalog.error && (
                    <p className="py-8 text-center text-sm text-muted-foreground">
                      {!useMocks && tab === 'explore' && !configured
                        ? 'Connect the Dashboard to search for and install skills.'
                        : needle
                          ? 'No skills match your search.'
                          : tab === 'explore' && !useMocks
                            ? 'Search the Hermes skill catalog.'
                            : 'No skills in this section.'}
                    </p>
                  )}
              </div>
            </Tabs.Content>
          )
        })}
        <Tabs.Content value="tools">
          <ToolsetsPanel query={toolQuery} />
        </Tabs.Content>
      </Tabs.Root>
    </PageContent>
  )
}
