import { useQuery } from '@tanstack/react-query'
import { ApiError, isRecord, json, request } from './client'

export type HermesJob = {
  id: string
  name: string
  prompt?: string
  schedule?: string | { expr?: string; display?: string; run_at?: string; minutes?: number }
  schedule_display?: string
  enabled: boolean
  state?: string
  next_run_at?: string | null
  last_run_at?: string | null
  last_status?: string | null
  last_error?: string | null
  last_delivery_error?: string | null
  last_failure?: { at: string; detail: string } | null
  failure_streak?: number
  live_execution?: object | null
  timezone?: string | null
  skills?: string[] | null
  skill?: string | null
  deliver?: string | null
  no_agent?: boolean
  script?: string | null
  model?: string | null
  provider?: string | null
}

export type JobFields = {
  name: string
  schedule: string
  prompt: string
  timezone: string | null
  skills: string[]
  deliver: string
  no_agent?: boolean
  script?: string | null
  model?: string | null
  provider?: string | null
}

type DeliveryTarget = { id: string; name: string; home_target_set: boolean }

export const jobsKey = ['hermes', 'jobs'] as const
const jobsPath = '/api/jobs'
const dashboardJobsPath = '/dashboard/api/cron/jobs'
const jobPath = (id: string) => `${jobsPath}/${encodeURIComponent(id)}` as const

export function useJobs() {
  return useQuery({
    queryKey: jobsKey,
    queryFn: ({ signal }) =>
      request<{ jobs: HermesJob[] }>(`${jobsPath}?include_disabled=true`, { signal }).then(
        ({ jobs }) => jobs,
      ),
    refetchInterval: 20_000,
  })
}

export function useJobDeliveryTargets() {
  return useQuery({
    queryKey: ['hermes', 'dashboard', 'job-delivery-targets'],
    queryFn: async ({ signal }) => {
      const result = await request<unknown>('/dashboard/api/cron/delivery-targets', { signal })
      if (!isRecord(result) || !Array.isArray(result.targets))
        throw new ApiError('This Dashboard does not support scheduled task settings.', 501)
      return result.targets.filter(
        (target): target is DeliveryTarget =>
          isRecord(target) && typeof target.id === 'string' && typeof target.name === 'string',
      )
    },
    staleTime: 60_000,
    retry: false,
  })
}

// The gateway reads these fields but silently drops them from mixed writes.
export function needsJobDashboard(fields: Partial<JobFields>) {
  return ['no_agent', 'script', 'model', 'provider'].some((key) => Object.hasOwn(fields, key))
}

export function saveJob(fields: Partial<JobFields>, id?: string) {
  if (needsJobDashboard(fields)) {
    if (!id) return request<HermesJob>(dashboardJobsPath, json('POST', fields))
    return request<HermesJob>(`${dashboardJobsPath}/${encodeURIComponent(id)}`, json('PUT', fields))
  }
  return request<{ job: HermesJob }>(
    id ? jobPath(id) : jobsPath,
    json(id ? 'PATCH' : 'POST', fields),
  ).then(({ job }) => job)
}

export function deleteJob(id: string) {
  return request<unknown>(jobPath(id), { method: 'DELETE' })
}

export function controlJob(id: string, action: 'pause' | 'resume' | 'run') {
  return request<unknown>(`${jobPath(id)}/${action}`, { method: 'POST' })
}
