import { ApiError, useMocks } from '@/api/client'
import { useToolsets } from '@/api/toolsets'
import { RequestState } from '@/components/request-state'
import { cn } from '@/lib/utils'
import { mockupData } from '@/mockup-data'

export function ToolsetsPanel({ query }: { query: string }) {
  const toolsets = useToolsets()
  const entries = useMocks ? mockupData.toolsets : (toolsets.data ?? [])
  const needle = query.trim().toLocaleLowerCase()
  const shown = entries
    .filter(({ name, label, description, tools }) =>
      [name, label, description, ...tools].some((value) =>
        value.toLocaleLowerCase().includes(needle),
      ),
    )
    .sort((a, b) => Number(b.enabled && b.configured) - Number(a.enabled && a.configured))

  if (toolsets.error instanceof ApiError && toolsets.error.status === 404) {
    return <RequestState empty="This Hermes server does not support toolset discovery." />
  }
  if (toolsets.isLoading || toolsets.error) {
    return (
      <RequestState
        loading={toolsets.isLoading}
        error={toolsets.error}
        retry={() => {
          void toolsets.refetch()
        }}
      />
    )
  }
  if (shown.length === 0) {
    return (
      <RequestState
        empty={entries.length ? 'No tools match your search.' : 'Hermes reported no toolsets.'}
      />
    )
  }

  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,270px),1fr))] gap-3">
      {shown.map(({ name, label, description, enabled, configured, tools }) => {
        const available = enabled && configured
        return (
          <article key={name} className="flex min-w-0 flex-col gap-2.5 rounded-2xl border p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
              <h2 className="min-w-0 text-[15px] font-medium [overflow-wrap:anywhere]">
                {label || name}
              </h2>
              <span
                className={cn(
                  'rounded-full px-2 py-0.5 text-xs font-medium',
                  available ? 'bg-primary/10' : 'bg-muted text-muted-foreground',
                )}
              >
                {available ? 'Available' : enabled ? 'Setup required' : 'Disabled'}
              </span>
            </div>
            {description && (
              <p className="text-sm leading-normal text-muted-foreground">{description}</p>
            )}
            {tools.length > 0 && (
              <ul className="flex flex-wrap gap-1.5" aria-label={'Tools in ' + (label || name)}>
                {tools.map((tool) => (
                  <li
                    key={tool}
                    className="max-w-full rounded-md bg-muted px-2 py-1 font-mono text-xs [overflow-wrap:anywhere]"
                  >
                    {tool}
                  </li>
                ))}
              </ul>
            )}
          </article>
        )
      })}
    </div>
  )
}
