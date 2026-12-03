import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import { isConversationPath, renderPageMetadata } from '../shared/page-metadata.ts'
import { configure, loopback } from './config.mjs'
import { isAllowedConnection, secureResponse } from './request-security.mjs'
import { isConfigured, setupRoutes } from './setup.mjs'
import { updateRoutes } from './updates.mjs'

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

function upstreamUrl(base, path, search) {
  const target = new URL(base)
  target.pathname = target.pathname.replace(/\/$/, '') + path
  target.search = search
  return target
}

async function relay(c, target, headers, body, onlyStatus = false) {
  const request = c.req.raw
  headers.set('Accept-Encoding', 'identity')
  try {
    const response = await fetch(target, {
      method: request.method,
      headers,
      body,
      duplex: 'half',
      signal: request.signal,
      redirect: 'manual',
    })
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel()
      return c.json({ error: 'Hermes returned an unexpected redirect.' }, 502)
    }
    if (onlyStatus && response.ok) {
      const { running, exit_code } = await response.json()
      return c.json({ running, exit_code }, 200, { 'Cache-Control': 'no-store' })
    }
    const outgoing = new Headers({ 'Cache-Control': 'private, no-store' })
    for (const name of [
      'Content-Type',
      'Retry-After',
      'Idempotency-Replayed',
      'X-Hermes-Session-Key',
      'X-Hermes-Session-Id',
    ]) {
      const value = response.headers.get(name)
      if (value) outgoing.set(name, value)
    }
    if (outgoing.get('Content-Type')?.startsWith('text/event-stream'))
      outgoing.set('X-Accel-Buffering', 'no')
    return new Response(response.body, { status: response.status, headers: outgoing })
  } catch {
    return c.json({ error: 'Hermes is unreachable.' }, 502)
  }
}

function dashboardRoutes(app, config) {
  const send = (c, path, { search = '', payload, onlyStatus = false, memory = false } = {}) => {
    const dashboard = config.dashboard
    if (!dashboard || (memory && !dashboard.memoryToken)) {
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
    return relay(
      c,
      upstreamUrl(dashboard.url, path, search),
      headers,
      JSON.stringify(payload),
      onlyStatus,
    )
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
  app.put('/hermes/dashboard/api/skills/toggle', async (c) => {
    const payload = await c.req.json().catch(() => null)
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
  app.post('/hermes/dashboard/api/skills/hub/install', async (c) => {
    const payload = await c.req.json().catch(() => null)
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
  const profile = config.url?.pathname.match(/\/p\/([a-z0-9_-]+)\/?$/)?.[1]
  const cronSearch = profile ? new URLSearchParams({ profile }).toString() : ''
  app.get('/hermes/dashboard/api/cron/delivery-targets', (c) =>
    send(c, '/api/cron/delivery-targets', { search: cronSearch }),
  )
  const writeCronJob = async (c, id) => {
    if (id !== undefined && !/^[a-f0-9]{12}$/.test(id)) return c.notFound()
    const fields = await c.req.json().catch(() => null)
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
      search: cronSearch,
      payload: id ? { updates } : fields,
    })
  }
  app.post('/hermes/dashboard/api/cron/jobs', (c) => writeCronJob(c))
  app.put('/hermes/dashboard/api/cron/jobs/:id', (c) => writeCronJob(c, c.req.param('id')))
  app.get('/hermes/dashboard/api/actions/:name/status', (c) => {
    const name = c.req.param('name')
    if (!/^skills-install-[a-z0-9-]{1,48}-[a-f0-9]{8}$/.test(name)) return c.notFound()
    return send(c, `/api/actions/${name}/status`, { onlyStatus: true })
  })
  app.all('/hermes/dashboard', (c) => c.notFound())
  app.all('/hermes/dashboard/*', (c) => c.notFound())
}

export function createApp(config, setupToken) {
  const app = new Hono()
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
  setupRoutes(app, config, setupToken)
  updateRoutes(app)
  app.all('/ui-api/*', (c) => c.notFound())

  app.use('/hermes/*', sameOrigin)
  app.use('/hermes/*', (c, next) => {
    if (!isConfigured(config)) return c.json({ error: 'Hermes is not configured.' }, 503)
    return next()
  })
  dashboardRoutes(app, config)
  app.all('/hermes/*', (c) => {
    const request = c.req.raw
    const url = new URL(request.url)
    const headers = new Headers({ Authorization: `Bearer ${config.key}` })
    for (const name of requestHeaders) {
      const value = request.headers.get(name)
      if (value) headers.set(name, value)
    }
    return relay(
      c,
      upstreamUrl(config.url, url.pathname.slice('/hermes'.length), url.search),
      headers,
      request.body,
    )
  })

  const root = fileURLToPath(new URL('../dist/', import.meta.url))
  const indexFile = new URL('../dist/index.html', import.meta.url)
  const fallback = serveStatic({ root, path: 'index.html' })
  app.get(
    '*',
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
  if (process.argv.includes('--dev')) {
    const { createServer } = await import('vite')
    const frontend = await createServer()
    await frontend.listen()
    frontend.printUrls()
    frontendUrl = frontend.resolvedUrls?.local[0]
  }
  serve(
    { fetch: createApp(config, setupToken).fetch, hostname: config.host, port: config.port },
    ({ address, port }) => {
      console.log(`Hermes UI server listening on http://${address}:${port}`)
      if (setupToken) {
        const setupUrl = new URL(
          '/setup',
          frontendUrl ?? `http://${address === '::1' ? '[::1]' : '127.0.0.1'}:${port}`,
        )
        setupUrl.hash = new URLSearchParams({ token: setupToken.toString() }).toString()
        console.log(`Open the private first-run setup link: ${setupUrl.href}`)
      }
    },
  )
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
