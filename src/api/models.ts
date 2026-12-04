import { useQuery } from '@tanstack/react-query'
import { request } from './client'
import { useProfile } from './profile-context'

export type ModelSelection = { model: string; provider: string }

export type ModelPricing = {
  input?: string
  output?: string
  cache?: string | null
  free?: boolean
}

export type ModelInventory = ModelSelection & {
  providers: Array<{
    slug: string
    name: string
    models: string[]
    source?: string
    auth_type?: string
    authenticated?: boolean
    plan_usage?: object
    pricing?: Record<string, ModelPricing>
    pricing_pending?: boolean
  }>
}

export function modelKey({ model, provider }: ModelSelection) {
  return JSON.stringify([provider, model])
}

export function useModels(enabled = true) {
  const profile = useProfile()?.id
  return useQuery({
    queryKey: ['hermes', 'models'],
    queryFn: ({ signal }) =>
      request<ModelInventory>('/api/model/options?include_unconfigured=false', { signal, profile }),
    enabled,
    staleTime: 60_000,
  })
}
