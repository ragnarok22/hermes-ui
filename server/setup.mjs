import { timingSafeEqual } from 'node:crypto'
import { parseUrl, saveGateway, validateKey } from './config.mjs'
import { decodeJson, readBody, requestBodyLimit, requestJson } from './http-body.mjs'
import {
  configuredProfiles,
  defaultProfile,
  namedProfileUrl,
  setupStatus,
  splitGatewayUrl,
  validProfile,
} from './profiles.mjs'
import { isUpstreamTimeout, upstreamUrl, warnUpstream } from './upstream.mjs'

const noStore = { 'Cache-Control': 'no-store' }
const localGateway = new URL('http://127.0.0.1:8642')
const maxProfilesPerRequest = 16

async function probe(base, path, disconnect, timeout, credentials, service = 'gateway') {
  const headers = { Accept: 'application/json', 'Accept-Encoding': 'identity', ...credentials }
  const signal = AbortSignal.any([disconnect, AbortSignal.timeout(timeout)])
  let response
  try {
    response = await fetch(upstreamUrl(base, path), { headers, redirect: 'manual', signal })
    if (response.ok) return { data: decodeJson(await readBody(response.body, 1024 * 1024, signal)) }
    await response.body?.cancel()
    return { status: response.status }
  } catch (error) {
    if (disconnect.aborted) return { disconnected: true }
    const timedOut = isUpstreamTimeout(signal.reason) || isUpstreamTimeout(error)
    warnUpstream(service, 'setup probe', timedOut ? 'timeout' : 'error')
    return { timedOut, unreachable: !response }
  }
}

export function isConfigured(config) {
  return Boolean(config.url && (config.key || config.profileKeys?.size))
}

async function verifyProfile(url, key, signal, named) {
  const credentials = { Authorization: `Bearer ${key}` }
  const result = await probe(url, '/v1/capabilities', signal, 7000, credentials)
  if (result.status === 401 || result.status === 403) return ['key_rejected', 401]
  if (result.timedOut || result.status === 504) return ['gateway_timeout', 504]
  if (result.unreachable) return ['gateway_unreachable', 502]
  if (result.status === 404 && named) return ['profile_unavailable', 404]
  if (result.data?.object !== 'hermes.api_server.capabilities') return ['gateway_incompatible', 502]
  if (result.data.auth?.required !== true) return ['gateway_auth_disabled', 422]
  return [null, 200]
}

export function setupRoutes(app, config, token) {
  let saving = false
  const failure = (c, code, status) => c.json({ code }, status, noStore)

  app.get('/ui-api/setup/status', (c) => c.json(setupStatus(config), 200, noStore))

  const hasSetupToken = (c) => {
    const provided = Buffer.from(c.req.header('X-Hermes-Setup-Token') ?? '')
    return token && provided.length === token.length && timingSafeEqual(provided, token)
  }
  const requireJson = (c, next) => {
    if (
      c.req.header('Content-Type')?.split(';', 1)[0].trim().toLowerCase() !== 'application/json'
    ) {
      return failure(c, 'invalid_request', 415)
    }
    return next()
  }
  const requireSetupToken = (c, next) => {
    if (isConfigured(config)) return failure(c, 'already_configured', 409)
    if (!hasSetupToken(c)) return failure(c, 'setup_link_required', 403)
    return next()
  }

  const limit = requestBodyLimit(16 * 1024, failure)

  app.get('/ui-api/profiles/suggestions', async (c) => {
    if (!isConfigured(config) && !hasSetupToken(c)) return failure(c, 'setup_link_required', 403)
    const { dashboard } = config
    if (!dashboard) return c.json({ profiles: [] }, 200, noStore)
    const result = await probe(
      dashboard.url,
      '/api/profiles',
      c.req.raw.signal,
      3000,
      { 'X-Hermes-Session-Token': dashboard.token },
      'dashboard',
    )
    const connected = new Set(configuredProfiles(config))
    const rows = Array.isArray(result.data?.profiles) ? result.data.profiles : []
    const profiles = [...new Set(rows.map((row) => row?.name))]
      .filter((id) => validProfile(id) && !connected.has(id))
      .sort()
    return c.json({ profiles }, 200, noStore)
  })

  app.post('/ui-api/setup/check', requireSetupToken, requireJson, limit, async (c) => {
    const body = requestJson(c)
    const url = config.url ?? parseUrl(body?.url)
    if (!url || /\/v1\/*$/.test(url.pathname)) return failure(c, 'invalid_url', 400)
    const result = await probe(url, '/health', c.req.raw.signal, 5000)
    if (result.disconnected) return c.body(null, 499)
    if (result.timedOut || result.status === 504) return failure(c, 'gateway_timeout', 504)
    if (
      result.data?.status !== 'ok' ||
      (result.data.platform && result.data.platform !== 'hermes-agent')
    ) {
      return failure(c, 'gateway_unreachable', 502)
    }
    return c.json({ reachable: true }, 200, noStore)
  })

  const connect = (initial) => async (c) => {
    if (initial && isConfigured(config)) return failure(c, 'already_configured', 409)
    if (!initial && !isConfigured(config)) return failure(c, 'setup_link_required', 403)
    if (saving) return failure(c, 'setup_in_progress', 409)
    saving = true
    try {
      const body = requestJson(c)
      if (!body || typeof body !== 'object' || Array.isArray(body))
        return failure(c, 'invalid_request', 400)
      const url = config.url ?? (body.url ? parseUrl(body.url) : localGateway)
      if (!url || /\/v1\/*$/.test(url.pathname)) return failure(c, 'invalid_url', 400)
      const { base, profile: legacyId } = splitGatewayUrl(url)
      const { signal } = c.req.raw
      const oldRequest = initial && body.profiles === undefined
      const rows = oldRequest ? [{ id: legacyId, key: body.key }] : body.profiles
      if (!Array.isArray(rows) || !rows.length || rows.length > maxProfilesPerRequest)
        return failure(c, 'invalid_profiles', 400)

      let key = config.key
      const profiles = new Map()
      const seen = new Set()
      const rowsToCheck =
        initial && config.key && !rows.some((row) => row?.id === legacyId)
          ? [...rows, { id: legacyId }]
          : rows
      const results = await Promise.all(
        rowsToCheck.map(async (row) => {
          const id = row?.id
          if (!validProfile(id)) return ['invalid_profile', 400]
          if (seen.has(id) || config.profileKeys?.has(id) || (!initial && key && id === legacyId))
            return ['duplicate_profile', 409]
          seen.add(id)
          const useLegacy = initial && id === legacyId
          const candidate = (useLegacy && key) || row.key
          if (!validateKey(candidate)) return ['invalid_key', 400]
          if (useLegacy) key ??= candidate
          else profiles.set(id, candidate)
          return verifyProfile(
            useLegacy ? url : namedProfileUrl(base, id),
            candidate,
            signal,
            !useLegacy || legacyId !== defaultProfile,
          )
        }),
      )
      if (signal.aborted) return c.body(null, 499)
      const invalid = results.find(([code]) => code)
      if (invalid) {
        if (oldRequest) return failure(c, ...invalid)
        return c.json(
          { code: 'profiles_failed', errors: results.map(([code]) => code) },
          422,
          noStore,
        )
      }
      try {
        saveGateway(config, url, key, profiles)
      } catch {
        return failure(c, 'setup_save_failed', 500)
      }
      return c.json(oldRequest ? { url: url.href } : setupStatus(config), 200, noStore)
    } finally {
      saving = false
    }
  }
  app.post('/ui-api/setup', requireSetupToken, requireJson, limit, connect(true))
  app.post('/ui-api/profiles', requireJson, limit, connect(false))
}
