import { ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup,
  DropdownMenuRadioItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { mockupData } from '@/mockup-data'
import { useDemo } from '@/stores/demo-store'

export function ModelPicker({ value, sessionId }: { value: string; sessionId?: string }) {
  const selectModel = useDemo((state) => state.selectModel)
  const current = mockupData.models.find((model) => model.id === value) ?? mockupData.models[0]

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" aria-label={'Modelo: ' + current.name} className="h-[38px] max-w-full gap-1.5 rounded-[10px] px-2.5 text-base md:text-[17px]">
          <span className="font-semibold">Hermes</span>
          <span className="min-w-0 truncate font-normal text-muted-foreground sm:hidden">{current.shortName}</span>
          <span className="hidden font-normal text-muted-foreground sm:inline">{current.name}</span>
          <ChevronDown className="text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-70 max-w-[calc(100vw-1.5rem)] rounded-2xl p-1.5">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Modelo</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={current.id} onValueChange={(model) => selectModel(model, sessionId)}>
          {mockupData.models.map((model) => (
            <DropdownMenuRadioItem value={model.id} key={model.id} className="rounded-[10px] py-2">
              <span className="grid gap-0.5">
                <span className="font-medium">{model.name}</span>
                <span className="text-xs text-muted-foreground">{model.provider}</span>
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
