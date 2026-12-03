import { useQuery } from '@tanstack/react-query'
import { request, useMocks } from './client'

type Capabilities = {
  object: 'hermes.api_server.capabilities'
  model?: string
  features: Record<string, boolean | string>
  endpoints?: Record<string, unknown>
}

export function useCapabilities() {
  return useQuery({
    queryKey: ['hermes', 'capabilities'],
    queryFn: ({ signal }) => request<Capabilities>('/v1/capabilities', { signal }),
    enabled: !useMocks,
    staleTime: 60_000,
  })
}
