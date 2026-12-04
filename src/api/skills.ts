import { useQuery } from '@tanstack/react-query'
import { json, request } from './client'
import { useProfile } from './profile-context'

type HermesSkill = { name: string; description?: string; category?: string }

export function useSkills(enabled = true) {
  const profile = useProfile()?.id
  return useQuery({
    queryKey: installedSkillsKey,
    queryFn: async ({ signal }) => {
      const result = await request<{ data: HermesSkill[] } | HermesSkill[]>('/v1/skills', {
        signal,
        profile,
      })
      return Array.isArray(result) ? result : result.data
    },
    enabled,
  })
}

type DashboardSkill = HermesSkill & { enabled: boolean; provenance?: string }
type HubSkill = { identifier: string; name: string; description?: string; source?: string }

export const installedSkillsKey = ['hermes', 'skills'] as const
export const dashboardSkillsKey = ['hermes', 'dashboard', 'skills'] as const

export function useDashboardSkills() {
  const profile = useProfile()?.id
  return useQuery({
    queryKey: dashboardSkillsKey,
    queryFn: ({ signal }) =>
      request<DashboardSkill[]>('/dashboard/api/skills', { signal, profile }),
    staleTime: 20_000,
    retry: false,
  })
}

export function useSkillCatalog(query: string, active: boolean) {
  const profile = useProfile()?.id
  return useQuery({
    queryKey: ['hermes', 'dashboard', 'skill-catalog', query],
    queryFn: ({ signal }) =>
      request<{ results: HubSkill[]; installed: Record<string, string> }>(
        `/dashboard/api/skills/hub/search?q=${encodeURIComponent(query)}`,
        { signal, profile },
      ),
    enabled: active && Boolean(query),
    staleTime: 20_000,
    retry: false,
  })
}

export function toggleSkill(name: string, enabled: boolean, profile?: string) {
  return request<{ ok: boolean }>('/dashboard/api/skills/toggle', {
    ...json('PUT', { name, enabled }),
    profile,
  })
}

export async function installSkill(identifier: string, profile?: string) {
  const { name } = await request<{ name: string }>('/dashboard/api/skills/hub/install', {
    ...json('POST', { identifier }),
    profile,
  })
  const deadline = Date.now() + 60_000
  while (Date.now() < deadline) {
    const status = await request<{ running: boolean; exit_code: number | null }>(
      `/dashboard/api/actions/${encodeURIComponent(name)}/status`,
      { profile },
    )
    if (!status.running) {
      if (status.exit_code === 0) return
      throw new Error('Hermes could not install the skill. Check the result in the Dashboard.')
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 1000))
  }
  throw new Error('Check the Dashboard for the skill installation status.')
}
