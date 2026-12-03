import { useQuery } from '@tanstack/react-query'
import { mockupData } from '@/mockup-data'
import { ApiError, isRecord, request, useMocks } from './client'

export type ServerHealth = {
  status: 'ok' | 'degraded'
  checks?: Record<string, unknown>
  version?: string
  gatewayState?: string
}

export type ServerStatus = { label: string; tone: 'healthy' | 'warning' | 'danger' | 'neutral' }

export function getServerStatus(
  health: ServerHealth | undefined,
  error: Error | null,
): ServerStatus {
  if (useMocks) return { label: 'Demo mode', tone: 'neutral' }
  if (error instanceof ApiError) {
    if (error.status === 401) return { label: 'Authentication failed', tone: 'danger' }
    if (error.status === 403) return { label: 'Access denied', tone: 'danger' }
    if ([0, 502, 504].includes(error.status)) return { label: 'Unreachable', tone: 'danger' }
  }
  if (error) return { label: 'Status unavailable', tone: 'danger' }
  if (!health) return { label: 'Checking', tone: 'neutral' }
  if (health.status === 'degraded') return { label: 'Degraded', tone: 'warning' }
  if (health.gatewayState === 'draining') return { label: 'Draining', tone: 'warning' }
  if (!health.checks) return { label: 'Online · limited', tone: 'warning' }
  return { label: 'Online', tone: 'healthy' }
}

export async function fetchServerHealth(signal: AbortSignal): Promise<ServerHealth> {
  const timeout = AbortSignal.timeout(8_000)
  const options = { signal: AbortSignal.any([signal, timeout]) }
  try {
    const data = useMocks
      ? mockupData.health
      : await request<unknown>('/health/detailed', options).catch((error: unknown) => {
          if (error instanceof ApiError && error.status === 404)
            return request<unknown>('/health', options)
          throw error
        })
    if (!isRecord(data) || (data.status !== 'ok' && data.status !== 'degraded')) {
      throw new Error('Hermes returned an unrecognized health response.')
    }
    const checks = isRecord(data.readiness) ? data.readiness.checks : undefined
    const gateway = isRecord(checks) && isRecord(checks.gateway) ? checks.gateway : undefined
    return {
      status: data.status,
      checks: isRecord(checks) && Object.keys(checks).length ? checks : undefined,
      version: typeof data.version === 'string' ? data.version : undefined,
      gatewayState:
        typeof data.gateway_state === 'string'
          ? data.gateway_state
          : typeof gateway?.state === 'string'
            ? gateway.state
            : undefined,
    }
  } catch (error) {
    if (signal.aborted) throw error
    if (timeout.aborted) throw new ApiError('The health check timed out.', 504)
    if (error instanceof SyntaxError)
      throw new Error('Hermes returned an unrecognized health response.')
    throw error
  }
}

export function useServerHealth() {
  return useQuery({
    queryKey: ['hermes', 'server-health'],
    queryFn: ({ signal }) => fetchServerHealth(signal),
    staleTime: 30_000,
    refetchInterval: useMocks ? false : 60_000,
    retry: false,
  })
}
