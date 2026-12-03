import { useQuery } from '@tanstack/react-query'
import { isRecord, json, request } from './client'

export type SetupStatus =
  | { configured: true }
  | { configured: false; needsUrl: boolean; needsKey: boolean }
export type ConnectionInfo = { url: string; model?: string; skills?: number }
export const setupStatusKey = ['ui', 'setup'] as const

const errors = {
  already_configured: 'Hermes UI is already configured.',
  setup_in_progress: 'A connection check is in progress. Try again in a moment.',
  setup_link_required:
    'Open the private link printed when Hermes UI starts. Restart the UI to get a new link.',
  invalid_url: 'Enter a valid HTTP or HTTPS base URL without /v1.',
  invalid_key: 'Enter API_SERVER_KEY without spaces or quotation marks.',
  key_rejected: 'Hermes rejected the key. Check that it matches API_SERVER_KEY.',
  gateway_unreachable:
    'Hermes did not respond. Check the address and port, and make sure the gateway is running.',
  gateway_timeout: 'The connection to Hermes timed out. Check the connection and try again.',
  gateway_incompatible:
    'Hermes did not return its API capabilities. Check that the address points to the gateway.',
  gateway_auth_disabled: 'Set API_SERVER_KEY on the gateway so it can verify the key.',
  setup_save_failed:
    'The server could not save the configuration. Check the environment file permissions.',
} as const

type ErrorCode = keyof typeof errors

export class SetupError extends Error {
  readonly code: ErrorCode
  readonly field?: 'url' | 'key'

  constructor(code: ErrorCode, field?: 'url' | 'key') {
    super(errors[code])
    this.code = code
    this.field = field
  }
}

export function useSetupStatus() {
  return useQuery({
    queryKey: setupStatusKey,
    queryFn: async ({ signal }): Promise<SetupStatus> => {
      const response = await fetch('/ui-api/setup/status', { cache: 'no-store', signal })
      if (!response.ok || !response.headers.get('Content-Type')?.includes('application/json')) {
        throw new Error('Could not check the Hermes UI setup status.')
      }
      return response.json()
    },
    staleTime: Infinity,
  })
}

export async function setupRequest<T>(
  path: '' | '/check',
  token: string,
  body: unknown,
  signal: AbortSignal,
): Promise<T> {
  const response = await fetch(`/ui-api/setup${path}`, {
    ...json('POST', body, { 'X-Hermes-Setup-Token': token }),
    cache: 'no-store',
    signal,
  })
  if (!response.ok) {
    const data: unknown = await response.json().catch((error: unknown) => {
      if (signal.aborted) throw error
      return undefined
    })
    const code = isRecord(data) ? data.code : undefined
    if (typeof code !== 'string' || !Object.hasOwn(errors, code)) {
      throw new Error('Hermes UI could not complete setup.')
    }
    if (code === 'invalid_key' || code === 'key_rejected') throw new SetupError(code, 'key')
    if (code === 'invalid_url' || code === 'gateway_unreachable' || code === 'gateway_timeout')
      throw new SetupError(code, 'url')
    throw new SetupError(code as ErrorCode)
  }
  return response.json()
}

export async function readConnectionInfo(
  url: string,
  signal: AbortSignal,
): Promise<ConnectionInfo> {
  const timedSignal = AbortSignal.any([signal, AbortSignal.timeout(4000)])
  const [models, skills] = await Promise.allSettled([
    request<unknown>('/api/model/options?include_unconfigured=false', { signal: timedSignal }),
    request<unknown>('/v1/skills', { signal: timedSignal }),
  ])
  const model =
    models.status === 'fulfilled' && isRecord(models.value) ? models.value.model : undefined
  const data = skills.status === 'fulfilled' ? skills.value : undefined
  const list = isRecord(data) ? data.data : data
  return {
    url,
    model: typeof model === 'string' ? model : undefined,
    skills: Array.isArray(list) ? list.length : undefined,
  }
}
