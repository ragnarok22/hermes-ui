import { Check, ChevronsUpDown, Plus } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

type Option = { value: string; label: string; detail?: string }

export function TaskPicker({
  label,
  value,
  placeholder,
  options,
  onSelect,
  allowCustom = false,
}: {
  label: string
  value?: string
  placeholder?: string
  options: Option[]
  onSelect: (value: string) => void
  allowCustom?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const current = options.find((option) => option.value === value)?.label || value || placeholder
  const custom = search.trim()
  const showCustom = allowCustom && custom && !options.some(({ value }) => value === custom)

  function select(next: string) {
    onSelect(next)
    setOpen(false)
  }

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen) setSearch('')
        setOpen(nextOpen)
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          aria-label={`${label}: ${current}`}
          className="h-10 w-full min-w-0 justify-between px-3 text-left font-normal"
        >
          <span className={cn('truncate', value === undefined && 'text-muted-foreground')}>
            {current}
          </span>
          <ChevronsUpDown aria-hidden="true" className="size-3.5 text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={5}
        aria-label={`Choose ${label.toLowerCase()}`}
        className="w-(--radix-popover-trigger-width) min-w-48 max-w-(--radix-popover-content-available-width) overflow-hidden p-0"
      >
        <Command label={`Search ${label.toLowerCase()}`}>
          <CommandInput
            placeholder={allowCustom ? 'Search or enter…' : 'Search…'}
            value={search}
            onValueChange={setSearch}
            onKeyDown={(event) => {
              // cmdk handles Enter to select an option.
              if (event.key === 'Enter') event.preventDefault()
            }}
          />
          <CommandList className="max-h-[min(15rem,calc(var(--radix-popover-content-available-height)-3.5rem))] overscroll-contain">
            {!showCustom && <CommandEmpty>No matches.</CommandEmpty>}
            <CommandGroup>
              {options.map((option) => (
                <CommandItem
                  key={option.value}
                  value={option.value || option.label}
                  keywords={[option.label, option.detail ?? '']}
                  onSelect={() => select(option.value)}
                  className="min-h-9 cursor-pointer justify-between"
                >
                  <span className="grid min-w-0 gap-0.5 wrap-anywhere">
                    {option.label}
                    {option.detail && (
                      <span className="text-xs text-muted-foreground">{option.detail}</span>
                    )}
                  </span>
                  {value === option.value && (
                    <Check aria-hidden="true" className="size-4 shrink-0" />
                  )}
                </CommandItem>
              ))}
              {showCustom && (
                <CommandItem
                  forceMount
                  value={`custom:${custom}`}
                  onSelect={() => select(custom)}
                  className="min-h-9 cursor-pointer wrap-anywhere"
                >
                  <Plus aria-hidden="true" className="size-4 shrink-0" />
                  <span>Use “{custom}”</span>
                </CommandItem>
              )}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
