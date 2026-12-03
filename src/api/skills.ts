import { useQuery } from '@tanstack/react-query'
import { json, request, useMocks } from './client'

type HermesSkill = { name: string; description?: string; category?: string }

export function useSkills() {
  return useQuery({
    queryKey: installedSkillsKey,
    queryFn: async ({ signal }) => {
      const result = await request<{ data: HermesSkill[] } | HermesSkill[]>('/v1/skills', {
        signal,
      })
      return Array.isArray(result) ? result : result.data
    },
    enabled: !useMocks,
  })
}

type DashboardSkill = HermesSkill & { enabled: boolean; provenance?: string }
type HubSkill = { identifier: string; name: string; description?: string; source?: string }

export const installedSkillsKey = ['hermes', 'skills'] as const
export const dashboardSkillsKey = ['hermes', 'dashboard', 'skills'] as const

export function useDashboardSkills() {
  return useQuery({
    queryKey: dashboardSkillsKey,
    queryFn: ({ signal }) => request<DashboardSkill[]>('/dashboard/api/skills', { signal }),
    enabled: !useMocks,
    staleTime: 20_000,
    retry: false,
  })
}

export function useSkillCatalog(query: string, active: boolean) {
  return useQuery({
    queryKey: ['hermes', 'dashboard', 'skill-catalog', query],
    queryFn: ({ signal }) =>
      request<{ results: HubSkill[]; installed: Record<string, string> }>(
        `/dashboard/api/skills/hub/search?q=${encodeURIComponent(query)}`,
        { signal },
      ),
    enabled: !useMocks && active && Boolean(query),
    staleTime: 20_000,
    retry: false,
  })
}

export function toggleSkill(name: string, enabled: boolean) {
  return request<{ ok: boolean }>('/dashboard/api/skills/toggle', json('PUT', { name, enabled }))
}

export async function installSkill(identifier: string) {
  const { name } = await request<{ name: string }>(
    '/dashboard/api/skills/hub/install',
    json('POST', { identifier }),
  )
  const deadline = Date.now() + 60_000
  while (Date.now() < deadline) {
    const status = await request<{ running: boolean; exit_code: number | null }>(
      `/dashboard/api/actions/${encodeURIComponent(name)}/status`,
    )
    if (!status.running) {
      if (status.exit_code === 0) return
      throw new Error('Hermes could not install the skill. Check the result in the Dashboard.')
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 1000))
  }
  throw new Error('Check the Dashboard for the skill installation status.')
}
