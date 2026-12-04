export class ApiError extends Error {
  readonly status: number
  readonly code?: string

  constructor(message: string, status: number, code?: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }

  get retryable() {
    return this.status === 0 || this.status === 429 || this.status >= 500
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

type HermesRequestInit = RequestInit & { profile?: string }

export async function hermesFetch(
  path: `/${string}`,
  { profile, ...init }: HermesRequestInit = {},
) {
  let response: Response
  try {
    const headers = new Headers(init.headers)
    if (profile) headers.set('X-Hermes-Profile', profile)
    response = await fetch('/hermes' + path, { ...init, headers, cache: 'no-store' })
  } catch (error) {
    if (init.signal?.aborted) throw error
    throw new ApiError('Could not connect to Hermes.', 0)
  }
  if (!response.ok) {
    const body: unknown = await response.json().catch((error: unknown) => {
      if (init.signal?.aborted) throw error
      return undefined
    })
    const details = isRecord(body) ? (body.error ?? body.detail) : undefined
    const message =
      typeof details === 'string' ? details : isRecord(details) ? details.message : undefined
    const code = isRecord(details) && typeof details.code === 'string' ? details.code : undefined
    if (response.status === 401)
      throw new ApiError('Hermes rejected the server API key.', 401, code)
    if (response.status === 404)
      throw new ApiError(
        'The resource or endpoint is unavailable on this Hermes server.',
        404,
        code,
      )
    throw new ApiError(
      typeof message === 'string' ? message : `Hermes returned HTTP ${response.status}.`,
      response.status,
      code,
    )
  }
  return response
}

export async function request<T>(path: `/${string}`, init: HermesRequestInit = {}): Promise<T> {
  const response = await hermesFetch(path, init)
  if (response.status === 204) return undefined as T
  return response.json()
}

export function json(method: string, body: unknown, headers?: HeadersInit): RequestInit {
  const merged = new Headers(headers)
  merged.set('Content-Type', 'application/json')
  return { method, headers: merged, body: JSON.stringify(body) }
}
