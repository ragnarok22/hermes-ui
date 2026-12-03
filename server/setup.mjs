import { timingSafeEqual } from 'node:crypto'
import { bodyLimit } from 'hono/body-limit'
import { parseUrl, saveGateway, validateKey } from './config.mjs'

const noStore = { 'Cache-Control': 'no-store' }

async function probe(base, path, signal, key) {
  const target = new URL(base)
  target.pathname = target.pathname.replace(/\/+$/, '') + path
  const headers = { Accept: 'application/json' }
  if (key) headers.Authorization = `Bearer ${key}`
  try {
    const response = await fetch(target, { headers, redirect: 'error', signal })
    if (response.ok) return { status: response.status, data: await response.json() }
    await response.body?.cancel()
    return { status: response.status }
  } catch {
    return { status: signal.aborted ? 504 : 502 }
  }
}

export function isConfigured(config) {
  return Boolean(config.url && config.key)
}

export function setupRoutes(app, config, token) {
  let saving = false
  const failure = (c, code, status) => c.json({ code }, status, noStore)

  app.get('/ui-api/setup/status', (c) => {
    if (isConfigured(config) || config.mockMode) return c.json({ configured: true }, 200, noStore)
    return c.json({ configured: false, needsUrl: !config.url, needsKey: !config.key }, 200, noStore)
  })

  const requireSetupToken = (c, next) => {
    if (isConfigured(config) || config.mockMode) return failure(c, 'already_configured', 409)
    const provided = Buffer.from(c.req.header('X-Hermes-Setup-Token') ?? '')
    if (!token || provided.length !== token.length || !timingSafeEqual(provided, token)) {
      return failure(c, 'setup_link_required', 403)
    }
    if (
      c.req.header('Content-Type')?.split(';', 1)[0].trim().toLowerCase() !== 'application/json'
    ) {
      return failure(c, 'invalid_request', 415)
    }
    return next()
  }

  const limit = bodyLimit({ maxSize: 8192, onError: (c) => failure(c, 'request_too_large', 413) })

  app.post('/ui-api/setup/check', requireSetupToken, limit, async (c) => {
    const body = await c.req.json().catch(() => null)
    const url = config.url ?? parseUrl(body?.url)
    if (!url || /\/v1\/?$/.test(url.pathname)) return failure(c, 'invalid_url', 400)
    const signal = AbortSignal.any([c.req.raw.signal, AbortSignal.timeout(5000)])
    const result = await probe(url, '/health', signal)
    if (result.status === 504) return failure(c, 'gateway_timeout', 504)
    if (
      result.data?.status !== 'ok' ||
      (result.data.platform && result.data.platform !== 'hermes-agent')
    ) {
      return failure(c, 'gateway_unreachable', 502)
    }
    return c.json({ reachable: true }, 200, noStore)
  })

  app.post('/ui-api/setup', requireSetupToken, limit, async (c) => {
    if (saving) return failure(c, 'setup_in_progress', 409)
    saving = true
    try {
      const body = await c.req.json().catch(() => null)
      if (isConfigured(config)) return failure(c, 'already_configured', 409)
      const url = config.url ?? parseUrl(body?.url)
      const key = config.key ?? body?.key
      if (!url || /\/v1\/?$/.test(url.pathname)) return failure(c, 'invalid_url', 400)
      if (!validateKey(key)) return failure(c, 'invalid_key', 400)

      const signal = AbortSignal.any([c.req.raw.signal, AbortSignal.timeout(7000)])
      const result = await probe(url, '/v1/capabilities', signal, key)
      if (result.status === 401 || result.status === 403) return failure(c, 'key_rejected', 401)
      if (result.status === 504 || signal.aborted) return failure(c, 'gateway_timeout', 504)
      if (result.data?.object !== 'hermes.api_server.capabilities')
        return failure(c, 'gateway_incompatible', 502)
      if (result.data.auth?.required !== true) return failure(c, 'gateway_auth_disabled', 422)
      try {
        saveGateway(config, url, key)
      } catch {
        return failure(c, 'setup_save_failed', 500)
      }
      return c.json({ url: url.href }, 200, noStore)
    } finally {
      saving = false
    }
  })
}
