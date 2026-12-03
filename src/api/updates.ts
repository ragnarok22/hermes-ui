import { useQuery } from '@tanstack/react-query'
import { useMocks } from './client'

declare const __HERMES_UI_VERSION__: string

export const uiVersion = __HERMES_UI_VERSION__

export type Release = { version: string; url: string }
type UpdateCheck = {
  hermesAgent: Release | null
  hermesUi: Release | null
  checkedAt: number
}

export function useUpdates() {
  return useQuery({
    queryKey: ['ui', 'updates'],
    queryFn: async ({ signal }): Promise<UpdateCheck> => {
      const response = await fetch('/ui-api/updates', { cache: 'no-store', signal })
      if (!response.ok || !response.headers.get('Content-Type')?.includes('application/json')) {
        throw new Error('Could not check for updates.')
      }
      return response.json()
    },
    enabled: !useMocks,
    staleTime: 60 * 60 * 1000,
    refetchInterval: 60 * 60 * 1000,
  })
}
