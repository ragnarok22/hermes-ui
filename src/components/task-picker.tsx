import { useState, type RefObject } from 'react'
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@/components/ui/combobox'

type Option = { value: string; label: string; detail?: string }

export function TaskPicker({
  label,
  value,
  placeholder,
  options,
  onSelect,
  allowCustom = false,
  container,
}: {
  label: string
  value?: string
  placeholder?: string
  options: Option[]
  onSelect: (value: string) => void
  allowCustom?: boolean
  container: RefObject<HTMLElement | null>
}) {
  const [search, setSearch] = useState('')
  const selected =
    options.find((option) => option.value === value) ??
    (value === undefined ? null : { value, label: value })
  const custom = search.trim()
  const items =
    allowCustom && custom && !options.some((option) => option.value === custom)
      ? [...options, { value: custom, label: `Use “${custom}”` }]
      : options

  return (
    <Combobox<Option>
      items={items}
      value={selected}
      isItemEqualToValue={(item, selection) => item.value === selection.value}
      filter={(item, query) =>
        `${item.label} ${item.detail ?? ''} ${item.value}`
          .toLowerCase()
          .includes(query.trim().toLowerCase())
      }
      autoHighlight
      onInputValueChange={(text, { reason }) => {
        if (allowCustom) setSearch(reason === 'input-change' ? text : '')
      }}
      onOpenChange={(open) => {
        if (!open && allowCustom) setSearch('')
      }}
      onValueChange={(option) => {
        if (option) onSelect(option.value)
      }}
    >
      <ComboboxInput aria-label={label} placeholder={placeholder} className="h-10" />
      <ComboboxContent container={container} className="min-w-(--anchor-width)">
        <ComboboxEmpty>No matches.</ComboboxEmpty>
        <ComboboxList>
          {(item: Option) => (
            <ComboboxItem key={item.value} value={item} className="min-h-9">
              <span className="grid min-w-0 gap-0.5 wrap-anywhere">
                {item.label}
                {item.detail && (
                  <span className="text-xs text-muted-foreground">{item.detail}</span>
                )}
              </span>
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}
