import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import { compress } from 'hono/compress'
import { isConversationPath, renderPageMetadata } from '../shared/page-metadata.ts'
import { searchChats } from './chat-search.mjs'
import { configure, loopback } from './config.mjs'
import { requestBodyLimit, requestJson } from './http-body.mjs'
import { defaultProfile, profileConnection, splitGatewayUrl, validProfile } from './profiles.mjs'
import { isAllowedConnection, secureResponse } from './request-security.mjs'
import { isConfigured, setupRoutes } from './setup.mjs'
import { updateRoutes } from './updates.mjs'
import { createRelay, upstreamUrl } from './upstream.mjs'

const requestHeaders = [
  'Accept',
  'Content-Type',
  'Idempotency-Key',
  'Last-Event-ID',
  'X-Hermes-Session-Id',
  'X-Hermes-Session-Key',
]

function hasAllowedOrigin(request, publicOrigin) {
  const url = new URL(request.url)
  const origin = request.headers.get('Origin')
  const site = request.headers.get('Sec-Fetch-Site')
  if (site === 'cross-site' || site === 'same-site') return false
  if (publicOrigin && url.host === new URL(publicOrigin).host)
    return !origin || origin === publicOrigin
  return loopback.has(url.hostname) && (!origin || origin === url.origin)
}

function proxyBodyError(c, code, status) {
  const messages = {
    request_too_large: 'The request body is too large.',
    request_timeout: 'The request body timed out.',
    invalid_request: 'The request body could not be read.',
  }
  return c.json({ error: messages[code] }, status, { 'Cache-Control': 'no-store' })
}

function dashboardRoutes(app, config, relay) {
  const limitDashboardBody = requestBodyLimit(1024 * 1024, proxyBodyError)
  const send = (c, path, { search = '', payload, onlyStatus = false, memory = false } = {}) => {
    const dashboard = config.dashboard
    const dashboardProfile = dashboard?.profile ?? profileConnection(config)?.id ?? defaultProfile
    if (
      !dashboard ||
      c.get('hermesConnection').id !== dashboardProfile ||
      (memory && !dashboard.memoryToken)
    ) {
      const feature = memory ? 'Memory' : 'The Dashboard connection'
      return c.json({ error: `${feature} is not configured.` }, 503, {
        'Cache-Control': 'no-store',
      })
    }
    const headers = new Headers({
      Accept: 'application/json',
      'X-Hermes-Session-Token': dashboard.token,
    })
    if (memory) headers.set('X-Hermes-Memory-Token', dashboard.memoryToken)
    if (payload) headers.set('Content-Type', 'application/json')
    return relay(c, upstreamUrl(dashboard.url, path, search), headers, JSON.stringify(payload), {
      service: 'dashboard',
      onlyStatus,
    })
  }

  app.get('/hermes/dashboard/memory', (c) =>
    send(c, '/api/plugins/hermes-ui-memory/blocks', { memory: true }),
  )
  app.get('/hermes/dashboard/api/skills', (c) => send(c, '/api/skills'))
  app.get('/hermes/dashboard/api/skills/hub/search', (c) =>
    send(c, '/api/skills/hub/search', {
      search: new URLSearchParams({ q: c.req.query('q') ?? '' }).toString(),
    }),
  )
  app.put('/hermes/dashboard/api/skills/toggle', limitDashboardBody, (c) => {
    const payload = requestJson(c)
    if (
      typeof payload?.name !== 'string' ||
      !payload.name.trim() ||
      typeof payload.enabled !== 'boolean'
    ) {
      return c.json({ error: 'A skill name and enabled state are required.' }, 400)
    }
    return send(c, '/api/skills/toggle', {
      payload: { name: payload.name, enabled: payload.enabled },
    })
  })
  app.post('/hermes/dashboard/api/skills/hub/install', limitDashboardBody, (c) => {
    const payload = requestJson(c)
    if (typeof payload?.identifier !== 'string' || !payload.identifier.trim()) {
      return c.json({ error: 'A skill identifier is required.' }, 400)
    }
    return send(c, '/api/skills/hub/install', { payload: { identifier: payload.identifier } })
  })
  const cronPath = '/api/cron/jobs'
  const cronFields = new Set([
    'name',
    'schedule',
    'prompt',
    'timezone',
    'skills',
    'deliver',
    'no_agent',
    'script',
    'model',
    'provider',
  ])
  // Multiplexed gateway URLs select a profile explicitly. Otherwise the Dashboard
  // is expected to be running on the same profile as the gateway.
  const cronProfile = () => {
    const gateway = config.url && splitGatewayUrl(config.url)
    return (
      config.dashboard?.profile ?? (gateway?.base !== config.url ? gateway?.profile : undefined)
    )
  }
  const cronSearch = () => {
    const profile = cronProfile()
    return profile ? new URLSearchParams({ profile }).toString() : ''
  }

  async function historyProfile(c, path, id) {
    const explicit = cronProfile()
    if (explicit) return explicit
    const owner = await send(c, path)
    if (!owner.ok) return owner
    const job = await owner.json().catch(() => null)
    const profile = job?.profile
    if (job?.id !== id || !validProfile(profile)) return c.notFound()
    if (profile === defaultProfile) return profile
    if (config.profileKeys?.has(profile)) return c.notFound()

    // A dedicated gateway can be connected as the local "default" while
    // serving a named profile. Verify the candidate from the Dashboard against
    // the gateway with this connection's credentials before reading any runs.
    const { url, key } = c.get('hermesConnection')
    const capabilities = await relay(
      c,
      upstreamUrl(url, `/p/${profile}/v1/capabilities`),
      new Headers({ Authorization: `Bearer ${key}` }),
    )
    if ([401, 403, 404].includes(capabilities.status)) return c.notFound()
    if (!capabilities.ok) return capabilities
    const data = await capabilities.json().catch(() => null)
    return data?.object === 'hermes.api_server.capabilities' && data.auth?.required === true
      ? profile
      : c.notFound()
  }

  app.get('/hermes/dashboard/api/cron/delivery-targets', (c) =>
    send(c, '/api/cron/delivery-targets', { search: cronSearch() }),
  )
  app.get('/hermes/dashboard/api/cron/jobs/:id/runs', async (c) => {
    const id = c.req.param('id')
    if (!/^[a-f0-9]{12}$/.test(id)) return c.notFound()
    const path = `${cronPath}/${id}`
    const profile = await historyProfile(c, path, id)
    if (typeof profile !== 'string') return profile
    const history = await send(c, `${path}/runs`, {
      search: new URLSearchParams({ profile, limit: '20' }).toString(),
    })
    if (!history.ok) return history

    // The Dashboard can fall back to another profile even with an explicit hint.
    // Confirm the job's owner before returning history; output-only rows lack a profile.
    const owner = await send(c, path, { search: new URLSearchParams({ profile }).toString() })
    if (!owner.ok) return owner
    const job = await owner.json().catch(() => null)
    if (job?.id !== id || job.profile !== profile) return c.notFound()
    const result = await history.json().catch(() => null)
    if (!Array.isArray(result?.runs)) {
      return c.json({ error: 'The Dashboard returned invalid run history.' }, 502, {
        'Cache-Control': 'no-store',
      })
    }
    const runs = result.runs.slice(0, 20).flatMap((run) => {
      if (
        typeof run?.id !== 'string' ||
        !Number.isFinite(run.started_at) ||
        (run.source !== 'cron' && run.source !== 'cron_output') ||
        (run.profile != null && run.profile !== profile)
      )
        return []
      return [
        {
          id: run.id,
          source: run.source,
          started_at: run.started_at,
          ended_at: Number.isFinite(run.ended_at) ? run.ended_at : null,
          scheduler_owned:
            typeof run.scheduler_owned === 'boolean' ? run.scheduler_owned : undefined,
          is_active: run.is_active === true,
          title: typeof run.title === 'string' ? run.title : null,
          preview:
            run.source === 'cron_output' && typeof run.preview === 'string' ? run.preview : null,
        },
      ]
    })
    return c.json({ runs }, 200, { 'Cache-Control': 'private, no-store' })
  })
  const writeCronJob = (c, id) => {
    if (id !== undefined && !/^[a-f0-9]{12}$/.test(id)) return c.notFound()
    const fields = requestJson(c)
    if (
      !fields ||
      typeof fields !== 'object' ||
      Array.isArray(fields) ||
      !Object.keys(fields).length ||
      Object.keys(fields).some((name) => !cronFields.has(name))
    ) {
      return c.json({ error: 'Only scheduled task settings can be saved here.' }, 400)
    }
    // An endpoint override belongs to the old model pin. Clear it when changing that pin.
    const updates =
      Object.hasOwn(fields, 'model') || Object.hasOwn(fields, 'provider')
        ? { ...fields, base_url: null }
        : fields
    return send(c, id ? `${cronPath}/${id}` : cronPath, {
      search: cronSearch(),
      payload: id ? { updates } : fields,
    })
  }
  app.post('/hermes/dashboard/api/cron/jobs', limitDashboardBody, (c) => writeCronJob(c))
  app.put('/hermes/dashboard/api/cron/jobs/:id', limitDashboardBody, (c) =>
    writeCronJob(c, c.req.param('id')),
  )
  app.get('/hermes/dashboard/api/actions/:name/status', (c) => {
    const name = c.req.param('name')
    if (!/^skills-install-[a-z0-9-]{1,48}-[a-f0-9]{8}$/.test(name)) return c.notFound()
    return send(c, `/api/actions/${name}/status`, { onlyStatus: true })
  })
  app.all('/hermes/dashboard', (c) => c.notFound())
  app.all('/hermes/dashboard/*', (c) => c.notFound())
}

export function createApp(
  config,
  setupToken,
  { proxy, staticRoot = new URL('../dist/', import.meta.url) } = {},
) {
  const app = new Hono()
  const relay = createRelay(proxy)
  app.onError((_error, c) => {
    console.error('Hermes UI could not handle a request.')
    return c.json({ error: 'Hermes UI could not handle the request.' }, 500, {
      'Cache-Control': 'no-store',
    })
  })
  app.use('*', secureResponse)
  app.use('*', (c, next) => {
    if (!isAllowedConnection(c, config.trustedProxyIps))
      return c.json({ error: 'Connection is not allowed.' }, 403)
    return next()
  })
  const sameOrigin = (c, next) => {
    if (!hasAllowedOrigin(c.req.raw, config.publicOrigin))
      return c.json({ error: 'Origin is not allowed.' }, 403)
    return next()
  }
  app.use('/ui-api/*', sameOrigin)
  app.get('/ui-api/health', (c) => c.json({ status: 'ok' }, 200, { 'Cache-Control': 'no-store' }))
  setupRoutes(app, config, setupToken)
  updateRoutes(app)
  app.all('/ui-api/*', (c) => c.notFound())

  app.use('/hermes/*', sameOrigin)
  app.use('/hermes/*', (c, next) => {
    if (!isConfigured(config)) return c.json({ error: 'Hermes is not configured.' }, 503)
    const id = c.req.header('X-Hermes-Profile')
    const connection = id === undefined || validProfile(id) ? profileConnection(config, id) : null
    if (!connection) {
      return c.json(
        { error: 'This Hermes profile is not connected.', code: 'profile_unknown' },
        404,
        {
          'Cache-Control': 'no-store',
        },
      )
    }
    c.set('hermesConnection', connection)
    return next()
  })
  dashboardRoutes(app, config, relay)
  app.post('/hermes/search/chats', requestBodyLimit(4096, proxyBodyError), searchChats)
  // Allow the UI's 5 MiB of images after base64 encoding, plus text and JSON.
  app.all('/hermes/*', requestBodyLimit(10 * 1024 * 1024, proxyBodyError), (c) => {
    const request = c.req.raw
    const url = new URL(request.url)
    const path = url.pathname.slice('/hermes'.length)
    let decoded
    try {
      decoded = decodeURIComponent(path)
    } catch {
      return c.notFound()
    }
    if (/^\/+(?:p|dashboard)(?:\/|$)/i.test(decoded)) return c.notFound()
    const { key, url: base } = c.get('hermesConnection')
    const headers = new Headers({ Authorization: `Bearer ${key}` })
    for (const name of requestHeaders) {
      const value = request.headers.get(name)
      if (value) headers.set(name, value)
    }
    return relay(c, upstreamUrl(base, path, url.search), headers, c.get('requestBody') ?? undefined)
  })

  const root = fileURLToPath(staticRoot)
  const indexFile = new URL('index.html', staticRoot)
  const fallback = serveStatic({ root, path: 'index.html' })
  app.get(
    '*',
    compress(),
    async (c, next) => {
      const path = c.req.path
      if (path !== '/' && path !== '/index.html' && !isConversationPath(path)) {
        return next()
      }
      const html = await readFile(indexFile, 'utf8').catch((error) => {
        if (error.code !== 'ENOENT') throw error
      })
      if (html === undefined) return c.notFound()
      const { pathname, origin } = new URL(c.req.url)
      return c.html(
        renderPageMetadata(html, { pathname, origin: config.publicOrigin ?? origin }),
        200,
        { 'Cache-Control': 'no-cache' },
      )
    },
    serveStatic({
      root,
      onFound: (_path, c) => {
        c.header(
          'Cache-Control',
          c.req.path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
        )
      },
    }),
    async (c, next) => {
      if (extname(c.req.path)) return c.notFound()
      c.header('Cache-Control', 'no-cache')
      return fallback(c, next)
    },
  )
  return app
}

async function start() {
  const config = configure()
  const setupToken = isConfigured(config)
    ? undefined
    : Buffer.from(randomBytes(32).toString('base64url'))
  let frontendUrl = config.publicOrigin
  let frontend
  if (process.argv.includes('--dev')) {
    const { createServer } = await import('vite')
    // Node's watcher would restart whenever Vite deletes its bundled config.
    frontend = await createServer({ configLoader: 'native' })
    await frontend.listen()
    frontend.printUrls()
    frontendUrl = frontend.resolvedUrls?.local[0]
  }
  const server = serve({
    fetch: createApp(config, setupToken).fetch,
    hostname: config.host,
    port: config.port,
    serverOptions: {
      headersTimeout: 15_000,
      requestTimeout: 45_000,
      connectionsCheckingInterval: 1_000,
    },
  })
  try {
    await once(server, 'listening')
  } catch {
    await frontend?.close()
    throw new Error('Hermes UI could not listen on the configured HOST and PORT.')
  }
  const { address, port } = server.address()
  console.log(`Hermes UI server listening on http://${address}:${port}`)
  if (setupToken) {
    const setupUrl = new URL(
      '/setup',
      frontendUrl ?? `http://${address === '::1' ? '[::1]' : '127.0.0.1'}:${port}`,
    )
    setupUrl.hash = new URLSearchParams({ token: setupToken.toString() }).toString()
    console.log(`Open the private first-run setup link: ${setupUrl.href}`)
  }

  let stopping = false
  const shutdown = () => {
    if (stopping) return
    stopping = true
    console.log('Hermes UI is shutting down.')
    const force = setTimeout(() => {
      server.closeAllConnections()
      frontend?.httpServer?.closeAllConnections()
    }, 10_000).unref()
    const closed = new Promise((resolve) => server.close(resolve))
    void Promise.all([closed, frontend?.close()])
      .then(() => clearTimeout(force))
      .catch(() => {
        console.error('Hermes UI could not finish shutting down cleanly.')
        process.exitCode = 1
      })
  }
  process.on('SIGTERM', shutdown)
  process.on('SIGINT', shutdown)
}

if (
  import.meta.main ??
  (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
) {
  try {
    await start()
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Hermes UI could not start.')
    process.exitCode = 1
  }
}
