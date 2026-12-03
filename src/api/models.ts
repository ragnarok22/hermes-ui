import { useQuery } from '@tanstack/react-query'
import { request, useMocks } from './client'

export type ModelSelection = { model: string; provider: string }

type ModelInventory = ModelSelection & {
  providers: Array<{ slug: string; name: string; models: string[] }>
}

export function modelKey({ model, provider }: ModelSelection) {
  return JSON.stringify([provider, model])
}

export function useModels() {
  return useQuery({
    queryKey: ['hermes', 'models'],
    queryFn: ({ signal }) => request<ModelInventory>('/api/model/options?include_unconfigured=false', { signal }),
    enabled: !useMocks,
    staleTime: 60_000,
  })
}
