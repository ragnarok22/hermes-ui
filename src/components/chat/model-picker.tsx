import { ChevronDown } from 'lucide-react'
import { useModels, modelKey, type ModelPricing } from '@/api/models'
import { useMocks } from '@/api/client'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { mockupData } from '@/mockup-data'
import { useDemo } from '@/stores/demo-store'
import { useModelSelection, useSelectedModel } from '@/stores/model-selection'

type Option = {
  id: string
  name: string
  shortName: string
  provider: string
  pricing?: ModelPricing
}

function priceLabel(pricing?: ModelPricing) {
  if (pricing?.free === true) return 'Free'
  const rates = [
    ['Input', pricing?.input],
    ['Output', pricing?.output],
    ['Cache read', pricing?.cache],
  ].flatMap(([label, rate]) => {
    if (rate === 'free') return [label + ' $0.00']
    return rate && /^\$\d+(?:\.\d+)?$/.test(rate) ? [label + ' ' + rate] : []
  })
  return rates.length ? rates.join(' · ') + ' per 1M tokens' : 'Price unavailable'
}

export function ModelPicker({ value, sessionId }: { value: string; sessionId?: string }) {
  const catalog = useModels()
  const selected = useSelectedModel(sessionId)
  const select = useModelSelection((state) => state.select)
  const selectDemo = useDemo((state) => state.selectModel)
  const rows = (catalog.data?.providers ?? []).flatMap((provider) =>
    (provider.models ?? []).map((model) => ({
      model,
      provider: provider.slug,
      name: provider.name,
      pricing: provider.pricing?.[model],
    })),
  )
  const options: Option[] = useMocks
    ? mockupData.models
    : rows.map((row) => ({
        id: modelKey(row),
        name: row.model,
        shortName: row.model,
        provider: row.name,
        pricing: row.pricing,
      }))
  const defaultLive = catalog.data && modelKey(catalog.data)
  const current =
    options.find(
      (option) =>
        option.id === (useMocks ? value : selected ? modelKey(selected) : defaultLive) &&
        (!sessionId || !value || useMocks || Boolean(selected)),
    ) ?? (!useMocks && sessionId ? options.find((option) => option.name === value) : undefined)
  const label = current?.name ?? value ?? catalog.data?.model
  const name = label || catalog.data?.model || 'Default model'

  return (
    <DropdownMenu
      onOpenChange={(open) => {
        if (
          open &&
          !useMocks &&
          (catalog.isStale ||
            catalog.isError ||
            catalog.data?.providers.some(({ pricing_pending }) => pricing_pending))
        ) {
          void catalog.refetch({ cancelRefetch: false })
        }
      }}
    >
      <DropdownMenuTrigger asChild>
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
          <ChevronDown className="text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="w-70 max-w-[calc(100vw-1.5rem)] rounded-2xl p-1.5"
      >
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
          {catalog.isLoading
            ? 'Loading models…'
            : catalog.isError
              ? 'Model catalog unavailable'
              : 'Model'}
        </DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={current?.id ?? ''}
          onValueChange={(id) => {
            if (useMocks) return selectDemo(id, sessionId)
            const row = rows.find((entry) => modelKey(entry) === id)
            if (row) select({ model: row.model, provider: row.provider }, sessionId)
          }}
        >
          {options.map((model) => (
            <DropdownMenuRadioItem
              value={model.id}
              key={model.id}
              textValue={model.name}
              className="rounded-[10px] py-2"
            >
              <span className="grid gap-0.5">
                <span className="break-all font-medium">{model.name}</span>
                <span className="text-xs text-muted-foreground">{model.provider}</span>
                {!useMocks && (
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {priceLabel(model.pricing)}
                  </span>
                )}
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
