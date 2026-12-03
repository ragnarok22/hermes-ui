import { useState, type RefObject } from 'react'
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
  'Arctic',
  '',
]

const popularZones = [
  'America/New_York',
  'America/Los_Angeles',
  'America/Chicago',
  'America/Toronto',
  'America/Vancouver',
  'America/Sao_Paulo',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'Europe/Rome',
  'Europe/Madrid',
  'Europe/Amsterdam',
  'Asia/Tokyo',
  'Asia/Shanghai',
  'Asia/Singapore',
  'Asia/Dubai',
  'Asia/Seoul',
  'Australia/Sydney',
]

const zoneFormatters = new Map<string, Intl.DateTimeFormat>()

function zoneOffset(zone: string, date: Date) {
  let formatter = zoneFormatters.get(zone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en', { timeZone: zone, timeZoneName: 'shortOffset' })
    zoneFormatters.set(zone, formatter)
  }
  return formatter.formatToParts(date).find(({ type }) => type === 'timeZoneName')?.value
}

function searchText(value: string) {
  return value
    .normalize('NFD')
    .replace(/\p{Mark}/gu, '')
    .replaceAll('_', ' ')
    .toLowerCase()
}

function timezoneGroups(current: string | null): Region[] {
  const now = new Date()
  const defaults = { value: '', items: [{ value: '', label: 'Profile default' }] }
  const groups = new Map<string, Region>([['', defaults]])
  const zones = new Set([
    ...popularZones,
    ...(Intl.supportedValuesOf?.('timeZone') ?? []),
    'UTC',
    ...(current ? [current] : []),
  ])

  for (const value of zones) {
    const parts = value.split('/')
    const area = parts.length > 1 ? parts[0] : ''
    const region = area === 'America' ? 'Americas' : area
    const city =
      value === 'America/Sao_Paulo' ? 'São Paulo' : (parts.at(-1) ?? value).replaceAll('_', ' ')
    let label = value
    try {
      const offset = zoneOffset(value, now)
      label = offset ? `(${offset === 'GMT' ? 'GMT+0' : offset}) ${city}` : city
    } catch {
      // Preserve a saved IANA name even if this browser cannot format it.
    }
    const group = groups.get(region) ?? { value: region, items: [] }
    group.items.push({ value, label })
    groups.set(region, group)
  }

  const regionOrder = (region: Region) =>
    regions.includes(region.value) ? regions.indexOf(region.value) : regions.length
  return [...groups.values()].sort((a, b) => regionOrder(a) - regionOrder(b))
}

export function TaskTimezone({
  value,
  onSelect,
  container,
}: {
  value: string | null
  onSelect: (value: string | null) => void
  container: RefObject<HTMLElement | null>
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
        searchText(`${zone.label} ${zone.value}`).includes(searchText(query.trim()))
      }
    >
      <ComboboxInput aria-label="Time zone" placeholder="Select a time zone" className="h-10" />
      <ComboboxContent container={container} className="min-w-(--anchor-width)">
        <ComboboxEmpty>No time zones found.</ComboboxEmpty>
        <ComboboxList className="max-h-[min(18rem,var(--available-height))] p-0">
          {(group: Region, index: number) => (
            <ComboboxGroup key={group.value} items={group.items} className="py-1">
              {index > 0 && <ComboboxSeparator className="mx-0 mt-0" />}
              {group.value && <ComboboxLabel className="px-3 py-2">{group.value}</ComboboxLabel>}
              <ComboboxCollection>
                {(zone: Zone) => (
                  <ComboboxItem key={zone.value} value={zone} className="mx-1 min-h-9 w-auto pl-2">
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
