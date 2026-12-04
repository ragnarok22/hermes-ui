import { useQuery } from '@tanstack/react-query'
import { json } from './client'

export type ConnectedProfiles = { configured: true; profiles: string[]; legacyProfile?: string }
export type SetupStatus =
  | ConnectedProfiles
  | {
      configured: false
      needsUrl: boolean
      needsKey: boolean
      gatewayOrigin?: string
      legacyProfile?: string
    }

export const setupStatusKey = ['ui', 'setup'] as const
export const defaultGatewayAddress = '127.0.0.1:8642'

const errors = {
  already_configured: 'Hermes UI is already configured.',
  setup_in_progress: 'A connection check is in progress. Try again in a moment.',
  setup_link_required:
    'This setup link is no longer valid. Open the newest one in the Hermes UI logs.',
  invalid_url: 'Enter an HTTP or HTTPS address without /v1.',
  invalid_profile: 'Enter the profile name as it appears in Hermes.',
  invalid_profiles: 'Enter at least one profile and its API key.',
  duplicate_profile: 'This profile has already been entered or connected.',
  invalid_key: 'Enter the API key from this Hermes profile.',
  key_rejected: 'Hermes rejected this key. Use the API_SERVER_KEY for this profile.',
  gateway_timeout: 'The Hermes gateway did not respond in time. Check that it is running.',
  gateway_unreachable:
    'Hermes UI could not reach the gateway. Check that the Hermes API is enabled and reachable from the Hermes UI server.',
  gateway_incompatible:
    'The server did not return a compatible Hermes API response. Check the gateway address and Hermes Agent version.',
  gateway_auth_disabled: 'Set API_SERVER_KEY on the gateway so it can verify the key.',
  profile_unavailable:
    'This profile is not available on the gateway. Check its name and that it is running.',
  setup_save_failed:
    'Could not save the connection. Check the server’s configuration file permissions.',
  profiles_failed: 'Some profiles could not connect.',
} as const

export type SetupErrorCode = keyof typeof errors

function errorCode(value: unknown): SetupErrorCode | undefined {
  if (typeof value === 'string' && Object.hasOwn(errors, value)) return value as SetupErrorCode
}

export class SetupError extends Error {
  readonly code?: SetupErrorCode
  readonly rows: (SetupErrorCode | undefined)[]

  constructor(code?: SetupErrorCode, rows: (SetupErrorCode | undefined)[] = []) {
    super(code ? errors[code] : 'Could not connect to the Hermes UI server.')
    this.code = code
    this.rows = rows
  }
}

export const profileError = (code?: SetupErrorCode) => (code ? errors[code] : undefined)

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

export function useProfileSuggestions(token?: string) {
  return useQuery({
    queryKey: ['ui', 'profile-suggestions', token !== undefined],
    staleTime: 30_000,
    queryFn: async ({ signal }): Promise<string[]> => {
      const response = await fetch('/ui-api/profiles/suggestions', {
        cache: 'no-store',
        signal,
        headers: token ? { 'X-Hermes-Setup-Token': token } : undefined,
      })
      if (!response.ok) return []
      const data = await response.json()
      return data.profiles
    },
  })
}

export async function connectProfiles(
  token: string | undefined,
  body: { url?: string; profiles: { id: string; key: string }[] },
  signal: AbortSignal,
): Promise<ConnectedProfiles> {
  const response = await fetch(token ? '/ui-api/setup' : '/ui-api/profiles', {
    ...json('POST', body, token ? { 'X-Hermes-Setup-Token': token } : undefined),
    cache: 'no-store',
    signal,
  })
  if (!response.ok) {
    const data = response.headers.get('Content-Type')?.includes('application/json')
      ? await response.json().catch(() => null)
      : null
    throw new SetupError(
      errorCode(data?.code),
      Array.isArray(data?.errors) ? data.errors.map(errorCode) : [],
    )
  }
  return response.json()
}
