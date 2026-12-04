import { Check, ChevronDown } from 'lucide-react'
import { memo, useState } from 'react'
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
import { useSelectedModel, useSelectModel } from '@/stores/model-selection'
import { ProviderLogo } from './provider-logo'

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

function findCurrentModel(savedName: string, selected?: ModelSelection, catalog?: ModelInventory) {
  if (!catalog) return
  const preferred = selected ?? { model: savedName || catalog.model, provider: catalog.provider }
  const match = catalog.providers.find(
    ({ slug, models }) => slug === preferred.provider && models?.includes(preferred.model),
  )
  if (match) return { model: preferred.model, provider: match }
  if (selected || !savedName) return

  // Older sessions may have a model name but no usable provider.
  let provider: ModelInventory['providers'][number] | undefined
  for (const entry of catalog.providers) {
    for (const model of entry.models ?? []) {
      if (model !== savedName) continue
      if (provider) return
      provider = entry
    }
  }
  if (provider) return { model: savedName, provider }
}

function filterModels(_value: string, search: string, keywords: string[] = []) {
  const query = search.trim().toLowerCase()
  const searchable = keywords.join(' ').toLowerCase()
  return query.split(/\s+/).every((word) => searchable.includes(word)) ? 1 : 0
}

function ModelOptions({
  catalog,
  loading,
  failed,
  currentId,
  onSelect,
}: {
  catalog?: ModelInventory
  loading: boolean
  failed: boolean
  currentId?: string
  onSelect: (selection: ModelSelection) => void
}) {
  const providers = catalog?.providers.filter(({ models }) => models?.length) ?? []
  const emptyLabel = loading
    ? 'Loading models…'
    : failed
      ? 'Model catalog unavailable'
      : providers.length
        ? 'No matching models'
        : 'No models available'

  return (
    <Command label="Search models or providers" filter={filterModels}>
      <CommandInput placeholder="Search models or providers…" />
      <CommandList label="Models" className="max-h-88 overscroll-contain">
        <CommandEmpty>{emptyLabel}</CommandEmpty>
        {providers.map((provider) => {
          const { slug, name, models } = provider
          const pricing = isMeteredProvider(provider) ? provider.pricing : undefined
          return (
            <CommandGroup
              key={slug}
              value={slug}
              heading={
                <span className="flex items-center gap-2">
                  <ProviderLogo provider={slug} />
                  {name}
                </span>
              }
            >
              {models.map((model) => {
                const selection = { model, provider: slug }
                const id = modelKey(selection)
                const price = priceLabel(pricing?.[model])
                return (
                  <CommandItem
                    key={id}
                    value={id}
                    keywords={[model, name, slug]}
                    data-current={id === currentId ? '' : undefined}
                    className="min-h-11 cursor-pointer justify-between gap-2.5 data-current:font-semibold sm:min-h-8"
                    onSelect={() => onSelect(selection)}
                  >
                    <span className="grid min-w-0 gap-0.5">
                      <span className="wrap-anywhere">{model}</span>
                      {price && (
                        <span className="text-xs font-normal tabular-nums text-muted-foreground">
                          {price}
                        </span>
                      )}
                    </span>
                    {id === currentId && (
                      <>
                        <Check
                          aria-hidden="true"
                          className="size-4 shrink-0 text-muted-foreground"
                        />
                        <span className="sr-only">Current model</span>
                      </>
                    )}
                  </CommandItem>
                )
              })}
            </CommandGroup>
          )
        })}
      </CommandList>
    </Command>
  )
}

export const ModelPicker = memo(function ModelPicker({
  savedModel = '',
  sessionId,
}: {
  savedModel?: string
  sessionId?: string
}) {
  const [open, setOpen] = useState(false)
  const catalog = useModels()
  const selected = useSelectedModel(sessionId)
  const select = useSelectModel()
  const current = findCurrentModel(savedModel, selected, catalog.data)
  const name =
    current?.model || selected?.model || savedModel || catalog.data?.model || 'Default model'
  const triggerLabel = current
    ? `Model: ${name}, provider: ${current.provider.name}`
    : `Model: ${name}`

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen)
        if (
          nextOpen &&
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
          <ProviderLogo provider={current?.provider.slug ?? selected?.provider} />
          <span className="font-semibold">Hermes</span>
          <span className="min-w-0 truncate font-normal text-muted-foreground">{name}</span>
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
        <ModelOptions
          catalog={catalog.data}
          loading={catalog.isLoading}
          failed={catalog.isError}
          currentId={current && modelKey({ model: current.model, provider: current.provider.slug })}
          onSelect={(selection) => {
            select(selection, sessionId)
            setOpen(false)
          }}
        />
      </PopoverContent>
    </Popover>
  )
})
