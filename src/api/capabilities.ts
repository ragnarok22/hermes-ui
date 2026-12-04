import { useQuery } from '@tanstack/react-query'
import { request } from './client'
import { useProfile } from './profile-context'

type Capabilities = {
  object: 'hermes.api_server.capabilities'
  model?: string
  features: Record<string, boolean | string>
  endpoints?: Record<string, unknown>
}

export function useCapabilities() {
  const profile = useProfile()?.id
  return useQuery({
    queryKey: ['hermes', 'capabilities'],
    queryFn: ({ signal }) => request<Capabilities>('/v1/capabilities', { signal, profile }),
    staleTime: 60_000,
  })
}
