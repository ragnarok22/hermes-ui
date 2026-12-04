import { useQuery } from '@tanstack/react-query'
import { ApiError, request } from './client'
import { useProfile } from './profile-context'

export type MemoryStore = {
  id: 'user' | 'memory'
  file: 'USER.md' | 'MEMORY.md'
  used: number
  limit: number
  entries: string[]
}

export type MemorySnapshot = { profile: string; readAt: string; stores: MemoryStore[] }

export async function fetchMemory(signal?: AbortSignal, profile?: string): Promise<MemorySnapshot> {
  try {
    return await request<MemorySnapshot>('/dashboard/memory', { signal, profile })
  } catch (error) {
    if (!(error instanceof ApiError)) throw error
    if (error.status === 401) throw new Error('The Dashboard rejected the memory credentials.')
    if (error.status === 404) throw new Error('Enable the memory plugin in the Hermes Dashboard.')
    if (error.status === 503)
      throw new Error('Configure the Dashboard connection and the memory read token.')
    throw new Error('Could not read memory. Check that the Hermes Dashboard is running.')
  }
}

export function useMemory() {
  const profile = useProfile()?.id
  return useQuery({
    queryKey: ['hermes', 'dashboard', 'memory'],
    queryFn: ({ signal }) => fetchMemory(signal, profile),
    retry: false,
  })
}
