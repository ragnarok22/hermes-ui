import { useQuery } from '@tanstack/react-query'
import { ApiError, isRecord, request } from './client'
import { useProfile } from './profile-context'

export type HermesToolset = {
  name: string
  label: string
  description: string
  enabled: boolean
  configured: boolean
  tools: string[]
}

export function useToolsets() {
  const profile = useProfile()?.id
  return useQuery({
    queryKey: ['hermes', 'toolsets'],
    queryFn: async ({ signal }) => {
      const response = await request<HermesToolset[] | { data: HermesToolset[] }>('/v1/toolsets', {
        signal,
        profile,
      })
      if (Array.isArray(response)) return response
      if (isRecord(response) && Array.isArray(response.data)) return response.data
      throw new Error('Hermes returned an invalid toolset list.')
    },
    retry: (count, error) => error instanceof ApiError && error.retryable && count < 2,
  })
}
