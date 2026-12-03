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

type ModelOption = {
  id: string
  name: string
  shortName?: string
  price?: string
  selection?: ModelSelection
}

type ModelGroup = { id: string; label: string; options: ModelOption[] }

const demoGroups: ModelGroup[] = [
  ...new Set(mockupData.models.map(({ provider }) => provider)),
].map((provider) => ({
  id: provider,
  label: provider,
  options: mockupData.models.filter((model) => model.provider === provider),
}))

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
  const options = groups.flatMap((group) => group.options)
  const savedName = sessionId ? value : ''
  const preferred =
    selected ??
    (catalog.data && {
      model: savedName || catalog.data.model,
      provider: catalog.data.provider,
    })
  const currentId = useMocks ? value : preferred && modelKey(preferred)
  const savedOptions =
    !useMocks && !selected && savedName ? options.filter(({ name }) => name === savedName) : []
  const current =
    options.find(({ id }) => id === currentId) ??
    (savedOptions.length === 1 ? savedOptions[0] : undefined)
  const name = current?.name || selected?.model || value || catalog.data?.model || 'Default model'
  const emptyLabel = catalog.isLoading
    ? 'Loading models…'
    : catalog.isError
      ? 'Model catalog unavailable'
      : options.length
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
          aria-label={'Model: ' + name}
          className="h-[38px] max-w-full gap-1.5 rounded-[10px] px-2.5 text-base md:text-[17px]"
        >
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
        <Command label="Search models or providers" defaultValue={current?.id}>
          <CommandInput placeholder="Search models or providers…" />
          <CommandList label="Models" className="max-h-88 overscroll-contain">
            <CommandEmpty>{emptyLabel}</CommandEmpty>
            {groups.map((group) => (
              <CommandGroup key={group.id} value={group.id} heading={group.label}>
                {group.options.map((model) => (
                  <CommandItem
                    key={model.id}
                    value={model.id}
                    keywords={[model.name, group.label]}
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
