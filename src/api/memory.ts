import { useQuery } from '@tanstack/react-query'
import { ApiError, request, useMocks } from './client'
import { mockupData } from '@/mockup-data'

export type MemoryStore = {
  id: 'user' | 'memory'
  file: 'USER.md' | 'MEMORY.md'
  used: number
  limit: number
  entries: string[]
}

export type MemorySnapshot = { profile: string; readAt: string; stores: MemoryStore[] }

export async function fetchMemory(signal?: AbortSignal): Promise<MemorySnapshot> {
  if (useMocks) return { ...mockupData.memory, readAt: new Date().toISOString() }
  try {
    return await request<MemorySnapshot>('/dashboard/memory', { signal })
  } catch (error) {
    if (!(error instanceof ApiError)) throw error
    if (error.status === 401) throw new Error('El Dashboard rechazó las credenciales de memoria.')
    if (error.status === 404) throw new Error('Activa el plugin de memoria en el Dashboard de Hermes.')
    if (error.status === 503) throw new Error('Configura la conexión al Dashboard y el token de lectura de memoria.')
    throw new Error('No se pudo leer la memoria. Comprueba que el Dashboard de Hermes esté en marcha.')
  }
}

export function useMemory() {
  return useQuery({
    queryKey: ['hermes', 'dashboard', 'memory'],
    queryFn: ({ signal }) => fetchMemory(signal),
    retry: false,
  })
}
