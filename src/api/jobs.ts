import { useQuery } from '@tanstack/react-query'
import { json, request, useMocks } from './client'

export type HermesJob = {
  id: string
  name: string
  prompt?: string
  schedule?: { expr?: string; display?: string }
  schedule_display?: string
  enabled: boolean
  state?: string
  next_run_at?: string | null
  last_run_at?: string | null
  last_status?: string | null
  last_error?: string | null
}

export const jobsKey = ['hermes', 'jobs'] as const
const jobPath = (id: string): `/api/jobs/${string}` =>
  ('/api/jobs/' + encodeURIComponent(id)) as `/api/jobs/${string}`

export function useJobs() {
  return useQuery({
    queryKey: jobsKey,
    queryFn: ({ signal }) =>
      request<{ jobs: HermesJob[] }>('/api/jobs?include_disabled=true', { signal }).then(
        ({ jobs }) => jobs,
      ),
    enabled: !useMocks,
    refetchInterval: 20_000,
  })
}

export function updateJob(id: string, name: string) {
  return request<{ job: HermesJob }>(jobPath(id), json('PATCH', { name }))
}

export function deleteJob(id: string) {
  return request<unknown>(jobPath(id), { method: 'DELETE' })
}

export function controlJob(id: string, action: 'pause' | 'resume' | 'run') {
  return request<unknown>(`${jobPath(id)}/${action}`, { method: 'POST' })
}
