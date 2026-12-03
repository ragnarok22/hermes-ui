import { useState } from 'react'
import {
  Combobox,
  ComboboxCollection,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxLabel,
  ComboboxList,
  ComboboxSeparator,
} from '@/components/ui/combobox'

type Zone = { value: string; label: string }
type Region = { value: string; items: Zone[] }

const regions = [
  'Americas',
  'Europe',
  'Asia',
  'Pacific',
  'Australia',
  'Africa',
  'Atlantic',
  'Indian',
  'Antarctica',
]

function timezoneGroups(current: string | null): Region[] {
  const now = new Date()
  const defaults = { value: '', items: [{ value: '', label: 'Profile default' }] }
  const groups = new Map<string, Region>([['', defaults]])
  const zones = new Set([
    'UTC',
    ...Intl.supportedValuesOf('timeZone'),
    ...(current ? [current] : []),
  ])

  for (const value of zones) {
    const parts = value.split('/')
    const area = parts.length > 1 ? parts[0] : ''
    const region = area === 'America' ? 'Americas' : area
    const city = (parts.at(-1) ?? value).replaceAll('_', ' ')
    let label = value
    try {
      const offset = new Intl.DateTimeFormat('en', { timeZone: value, timeZoneName: 'shortOffset' })
        .formatToParts(now)
        .find(({ type }) => type === 'timeZoneName')?.value
      label = offset ? `(${offset === 'GMT' ? 'GMT+0' : offset}) ${city}` : city
    } catch {
      // Preserve a saved IANA name even if this browser cannot format it.
    }
    const group = groups.get(region) ?? { value: region, items: [] }
    group.items.push({ value, label })
    groups.set(region, group)
  }

  return [...groups.values()].sort((a, b) => regions.indexOf(a.value) - regions.indexOf(b.value))
}

export function TaskTimezone({
  value,
  onSelect,
}: {
  value: string | null
  onSelect: (value: string | null) => void
}) {
  const [groups] = useState(() => timezoneGroups(value))
  const selected = groups
    .flatMap((group) => group.items)
    .find((zone) => zone.value === (value ?? ''))

  return (
    <Combobox<Zone>
      items={groups}
      value={selected ?? null}
      onValueChange={(zone) => {
        if (zone) onSelect(zone.value || null)
      }}
      autoHighlight
      filter={(zone, query) =>
        `${zone.label} ${zone.value}`.toLowerCase().includes(query.trim().toLowerCase())
      }
    >
      <ComboboxInput aria-label="Time zone" placeholder="Select a time zone" className="h-10" />
      <ComboboxContent className="min-w-(--anchor-width)">
        <ComboboxEmpty>No time zones found.</ComboboxEmpty>
        <ComboboxList>
          {(group: Region, index: number) => (
            <ComboboxGroup key={group.value} items={group.items}>
              {index > 0 && <ComboboxSeparator />}
              {group.value && <ComboboxLabel>{group.value}</ComboboxLabel>}
              <ComboboxCollection>
                {(zone: Zone) => (
                  <ComboboxItem key={zone.value} value={zone} className="min-h-9">
                    {zone.label}
                  </ComboboxItem>
                )}
              </ComboboxCollection>
            </ComboboxGroup>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}
