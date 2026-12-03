import { Check, ChevronDown } from 'lucide-react'
import { memo, useState } from 'react'
import { useMocks } from '@/api/client'
import {
  modelKey,
  useModels,
  type ModelInventory,
  type ModelPricing,
  type ModelSelection,
} from '@/api/models'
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
import { isMeteredProvider } from '@/lib/model-billing'
import { mockupData } from '@/mockup-data'
import { useDemo } from '@/stores/demo-store'
import { useModelSelection, useSelectedModel } from '@/stores/model-selection'
import { ProviderLogo } from './provider-logo'

type ModelOption = {
  id: string
  name: string
  shortName?: string
  price?: string
  selection?: ModelSelection
}

type ModelGroup = { id: string; label: string; options: ModelOption[] }

const demoGroups: ModelGroup[] = [
  ...new Set(mockupData.models.map(({ providerId }) => providerId)),
].map((id) => {
  const options = mockupData.models.filter((model) => model.providerId === id)
  return { id, label: options[0].provider, options }
})

function priceLabel(pricing: ModelPricing | undefined) {
  if (!pricing) return
  if (pricing.free === true) return 'Free'

  const rates = [
    ['Input', pricing.input],
    ['Output', pricing.output],
    ['Cache read', pricing.cache],
  ].flatMap(([label, rate]) => {
    if (rate === 'free') return [label + ' $0.00']
    return rate && /^\$\d+(?:\.\d+)?$/.test(rate) ? [label + ' ' + rate] : []
  })
  if (rates.length) return rates.join(' · ') + ' per 1M tokens'
}

function liveModelGroups(catalog?: ModelInventory): ModelGroup[] {
  return (catalog?.providers ?? [])
    .filter(({ models }) => models?.length)
    .map((provider) => {
      const pricing = isMeteredProvider(provider) ? provider.pricing : undefined
      return {
        id: provider.slug,
        label: provider.name,
        options: provider.models.map((model) => {
          const selection = { model, provider: provider.slug }
          return {
            id: modelKey(selection),
            name: model,
            price: priceLabel(pricing?.[model]),
            selection,
          }
        }),
      }
    })
}

function findCurrentOption(
  options: ModelOption[],
  value: string,
  savedName: string,
  selected?: ModelSelection,
  catalog?: ModelInventory,
) {
  if (useMocks) return options.find(({ id }) => id === value)

  const preferred =
    selected ?? (catalog && { model: savedName || catalog.model, provider: catalog.provider })
  const preferredId = preferred && modelKey(preferred)
  const current = options.find(({ id }) => id === preferredId)
  if (current || selected || !savedName) return current

  const matches = options.filter(({ name }) => name === savedName)
  if (matches.length === 1) return matches[0]
}

function filterModels(_value: string, search: string, keywords: string[] = []) {
  const query = search.trim().toLowerCase()
  const searchable = keywords.join(' ').toLowerCase()
  return query.split(/\s+/).every((word) => searchable.includes(word)) ? 1 : 0
}

export const ModelPicker = memo(function ModelPicker({
  value,
  sessionId,
}: {
  value: string
  sessionId?: string
}) {
  const [open, setOpen] = useState(false)
  const catalog = useModels()
  const selected = useSelectedModel(sessionId)
  const select = useModelSelection((state) => state.select)
  const selectDemo = useDemo((state) => state.selectModel)
  const groups = useMocks ? demoGroups : liveModelGroups(catalog.data)
  const current = findCurrentOption(
    groups.flatMap((group) => group.options),
    value,
    sessionId ? value : '',
    selected,
    catalog.data,
  )
  const currentGroup = current && groups.find(({ options }) => options.includes(current))
  const name = current?.name || selected?.model || value || catalog.data?.model || 'Default model'
  const triggerLabel = currentGroup
    ? `Model: ${name}, provider: ${currentGroup.label}`
    : `Model: ${name}`
  const emptyLabel = catalog.isLoading
    ? 'Loading models…'
    : catalog.isError
      ? 'Model catalog unavailable'
      : groups.length
        ? 'No matching models'
        : 'No models available'

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen)
        if (
          nextOpen &&
          !useMocks &&
          (catalog.isStale ||
            catalog.isError ||
            catalog.data?.providers.some(({ pricing_pending }) => pricing_pending))
        ) {
          void catalog.refetch({ cancelRefetch: false })
        }
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          aria-label={triggerLabel}
          className="h-[38px] max-w-full gap-1.5 rounded-[10px] px-2.5 text-base md:text-[17px]"
        >
          <ProviderLogo provider={currentGroup?.id ?? selected?.provider} />
          <span className="font-semibold">Hermes</span>
          <span className="min-w-0 truncate font-normal text-muted-foreground sm:hidden">
            {current?.shortName ?? name}
          </span>
          <span className="hidden min-w-0 truncate font-normal text-muted-foreground sm:inline">
            {name}
          </span>
          <ChevronDown aria-hidden="true" className="text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={6}
        collisionPadding={12}
        aria-label="Choose a model"
        className="max-h-(--radix-popover-content-available-height) w-[min(23rem,calc(100vw-1.5rem))] overflow-hidden rounded-xl p-0"
      >
        <Command label="Search models or providers" filter={filterModels}>
          <CommandInput placeholder="Search models or providers…" />
          <CommandList label="Models" className="max-h-88 overscroll-contain">
            <CommandEmpty>{emptyLabel}</CommandEmpty>
            {groups.map((group) => (
              <CommandGroup
                key={group.id}
                value={group.id}
                heading={
                  <span className="flex items-center gap-2">
                    <ProviderLogo provider={group.id} />
                    {group.label}
                  </span>
                }
              >
                {group.options.map((model) => (
                  <CommandItem
                    key={model.id}
                    value={model.id}
                    keywords={[model.name, group.label, group.id]}
                    data-current={model.id === current?.id ? '' : undefined}
                    className="min-h-11 cursor-pointer justify-between gap-2.5 data-current:font-semibold sm:min-h-8"
                    onSelect={() => {
                      if (model.selection) select(model.selection, sessionId)
                      else selectDemo(model.id, sessionId)
                      setOpen(false)
                    }}
                  >
                    <span className="grid min-w-0 gap-0.5">
                      <span className="wrap-anywhere">{model.name}</span>
                      {model.price && (
                        <span className="text-xs font-normal tabular-nums text-muted-foreground">
                          {model.price}
                        </span>
                      )}
                    </span>
                    {model.id === current?.id && (
                      <>
                        <Check
                          aria-hidden="true"
                          className="size-4 shrink-0 text-muted-foreground"
                        />
                        <span className="sr-only">Current model</span>
                      </>
                    )}
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
})
