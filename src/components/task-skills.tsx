import { useRef, useState, type RefObject } from 'react'
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from '@/components/ui/combobox'

export function TaskSkills({
  value,
  installed,
  onChange,
  container,
}: {
  value: string[]
  installed: string[]
  onChange: (skills: string[]) => void
  container: RefObject<HTMLElement | null>
}) {
  const anchor = useRef<HTMLDivElement>(null)
  const [search, setSearch] = useState('')
  const namedSkills = [...new Set([...installed, ...value])]
  const query = search.trim()
  const custom = query && !namedSkills.includes(query) ? query : undefined

  return (
    <Combobox<string, true>
      multiple
      items={custom ? [...namedSkills, custom] : namedSkills}
      value={value}
      onValueChange={(selection) =>
        onChange([
          ...new Set(
            selection
              .join(',')
              .split(',')
              .map((skill) => skill.trim())
              .filter(Boolean),
          ),
        ])
      }
      onInputValueChange={(text, { reason }) => setSearch(reason === 'input-change' ? text : '')}
      onOpenChange={(open) => {
        if (!open) setSearch('')
      }}
      autoHighlight
    >
      <ComboboxChips
        ref={anchor}
        className="relative min-h-10 gap-1.5 py-1.5 pr-8 has-data-[slot=combobox-chip]:pl-1.5 has-data-[slot=combobox-chip]:pr-8"
      >
        {value.map((skill) => (
          <ComboboxChip
            key={skill}
            removeLabel={`Remove ${skill}`}
            className="h-6 min-w-0 max-w-full shrink-0 gap-0.5 rounded-full border border-border bg-muted pl-2.5 *:data-[slot=combobox-chip-remove]:ml-0 *:data-[slot=combobox-chip-remove]:size-5 *:data-[slot=combobox-chip-remove]:rounded-full"
          >
            <span className="truncate" title={skill}>
              {skill}
            </span>
          </ComboboxChip>
        ))}
        <ComboboxChipsInput
          aria-label="Skills"
          placeholder={value.length ? 'Add more…' : 'Add skills'}
          className="h-6 min-w-20 font-normal placeholder:text-muted-foreground"
        />
        <ComboboxTrigger
          aria-label="Show skills"
          className="absolute top-2 right-1.5 grid size-6 place-items-center rounded-md hover:bg-muted focus-visible:outline-ring"
        />
      </ComboboxChips>
      <ComboboxContent anchor={anchor} container={container}>
        <ComboboxEmpty>No matching skills.</ComboboxEmpty>
        <ComboboxList>
          {(skill: string) => (
            <ComboboxItem key={skill} value={skill} className="min-h-9 wrap-anywhere">
              {skill === custom ? `Use “${skill}”` : skill}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}
