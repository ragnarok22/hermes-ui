import { useQuery } from '@tanstack/react-query'
import { isRecord, json, request, useMocks } from './client'

export type SetupStatus = { configured: true } | { configured: false; needsUrl: boolean; needsKey: boolean }
export type ConnectionInfo = { url: string; model?: string; skills?: number }
export const setupStatusKey = ['ui', 'setup'] as const

const errors = {
  already_configured: 'Hermes UI ya está configurado.',
  setup_in_progress: 'Ya se está comprobando una conexión. Inténtalo de nuevo en un momento.',
  setup_link_required: 'Abre el enlace privado que aparece al iniciar Hermes UI. Si lo perdiste, reinicia la UI para obtener otro.',
  invalid_url: 'Usa una dirección HTTP o HTTPS válida, sin el sufijo /v1.',
  invalid_key: 'Pega API_SERVER_KEY sin espacios ni comillas.',
  key_rejected: 'Hermes rechazó la clave. Revisa que coincida con API_SERVER_KEY.',
  gateway_unreachable: 'Hermes no respondió. Revisa la dirección y el puerto, y comprueba que el gateway esté en marcha.',
  gateway_timeout: 'Hermes tardó demasiado en responder. Revisa la conexión y vuelve a intentarlo.',
  gateway_incompatible: 'Hermes no devolvió las capacidades de su API. Revisa que la dirección apunte al gateway.',
  gateway_auth_disabled: 'Activa API_SERVER_KEY en el gateway para que Hermes pueda verificar la clave.',
  setup_save_failed: 'El servidor no pudo guardar la configuración. Revisa los permisos del archivo de entorno.',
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
        throw new Error('No se pudo consultar la configuración de Hermes UI.')
      }
      return response.json()
    },
    enabled: !useMocks,
    staleTime: Infinity,
  })
}

export async function setupRequest<T>(path: '' | '/check', token: string, body: unknown, signal: AbortSignal): Promise<T> {
  const response = await fetch(`/ui-api/setup${path}`, {
    ...json('POST', body, { 'X-Hermes-Setup-Token': token }), cache: 'no-store', signal,
  })
  if (response.ok) return response.json()

  const data = await response.json().catch(() => null)
  const code = data?.code as ErrorCode | undefined
  if (!code || !Object.hasOwn(errors, code)) throw new Error('Hermes UI no pudo completar la configuración.')
  if (code === 'invalid_key' || code === 'key_rejected') throw new SetupError(code, 'key')
  if (code === 'invalid_url' || code === 'gateway_unreachable' || code === 'gateway_timeout') throw new SetupError(code, 'url')
  throw new SetupError(code)
}

export async function readConnectionInfo(url: string, signal: AbortSignal): Promise<ConnectionInfo> {
  const timedSignal = AbortSignal.any([signal, AbortSignal.timeout(4000)])
  const [models, skills] = await Promise.allSettled([
    request<unknown>('/api/model/options?include_unconfigured=false', { signal: timedSignal }),
    request<unknown>('/v1/skills', { signal: timedSignal }),
  ])
  const model = models.status === 'fulfilled' && isRecord(models.value) ? models.value.model : undefined
  const data = skills.status === 'fulfilled' ? skills.value : undefined
  const list = isRecord(data) ? data.data : data
  return { url, model: typeof model === 'string' ? model : undefined, skills: Array.isArray(list) ? list.length : undefined }
}
