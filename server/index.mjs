import { extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import { configure } from './config.mjs'

const loopback = new Set(['localhost', '127.0.0.1', '[::1]'])
const requestHeaders = ['Accept', 'Content-Type', 'Idempotency-Key', 'Last-Event-ID', 'X-Hermes-Session-Id', 'X-Hermes-Session-Key']

function isLocalRequest(request, publicOrigin) {
  const url = new URL(request.url)
  const origin = request.headers.get('Origin')
  const site = request.headers.get('Sec-Fetch-Site')
  if (site === 'cross-site' || site === 'same-site') return false
  if (publicOrigin && url.host === new URL(publicOrigin).host) return !origin || origin === publicOrigin
  return loopback.has(url.hostname) && (!origin || origin === url.origin)
}

async function relay(c, base, path, credential, onlyStatus = false) {
  const request = c.req.raw
  const incoming = new URL(request.url)
  const target = new URL(base)
  target.pathname = target.pathname.replace(/\/$/, '') + path
  target.search = incoming.search
  const headers = new Headers({ ...credential, 'Accept-Encoding': 'identity' })
  for (const name of requestHeaders) {
    const value = request.headers.get(name)
    if (value) headers.set(name, value)
  }
  try {
    const response = await fetch(target, {
      method: request.method, headers, body: request.body, duplex: 'half', signal: request.signal, redirect: 'manual',
    })
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel()
      return c.json({ error: 'Hermes returned an unexpected redirect.' }, 502)
    }
    if (onlyStatus && response.ok) {
      const { running, exit_code } = await response.json()
      return c.json({ running, exit_code }, 200, { 'Cache-Control': 'no-store' })
    }
    const outgoing = new Headers({ 'Cache-Control': 'no-store' })
    for (const name of ['Content-Type', 'Retry-After', 'Idempotency-Replayed', 'X-Hermes-Session-Key', 'X-Hermes-Session-Id']) {
      const value = response.headers.get(name)
      if (value) outgoing.set(name, value)
    }
    if (outgoing.get('Content-Type')?.startsWith('text/event-stream')) outgoing.set('X-Accel-Buffering', 'no')
    return new Response(response.body, { status: response.status, headers: outgoing })
  } catch {
    return c.json({ error: 'Hermes is unreachable.' }, 502)
  }
}

function createApp(config) {
  const app = new Hono()
  app.all('/hermes/*', async (c) => {
    const request = c.req.raw
    if (!isLocalRequest(request, config.publicOrigin)) return c.json({ error: 'Origin is not allowed.' }, 403)
    if (!config.key) return c.json({ error: 'Hermes is not configured.' }, 503)

    const path = new URL(request.url).pathname.slice('/hermes'.length)
    if (path.startsWith('/dashboard/')) {
      if (!config.dashboard) return c.json({ error: 'The optional Hermes Dashboard connection is not configured.' }, 503)
      const dashboardPath = path.slice('/dashboard'.length)
      const status = request.method === 'GET' && /^\/api\/actions\/skills-install-[a-z0-9-]+\/status$/.test(dashboardPath)
      const allowed = status || [
        'GET /api/skills', 'GET /api/skills/hub/search', 'PUT /api/skills/toggle', 'POST /api/skills/hub/install',
      ].includes(request.method + ' ' + dashboardPath)
      if (!allowed) return c.notFound()
      return relay(c, config.dashboard.url, dashboardPath, { 'X-Hermes-Session-Token': config.dashboard.token }, status)
    }
    return relay(c, config.url, path, { Authorization: `Bearer ${config.key}` })
  })

  const root = fileURLToPath(new URL('../dist/', import.meta.url))
  const fallback = serveStatic({ root, path: 'index.html' })
  app.get('*', serveStatic({
    root,
    onFound: (_path, c) => {
      c.header('Cache-Control', c.req.path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache')
    },
  }), async (c, next) => {
    if (extname(c.req.path)) return c.notFound()
    c.header('Cache-Control', 'no-cache')
    return fallback(c, next)
  })
  return app
}

try {
  const config = await configure()
  if (process.argv.includes('--dev')) {
    const { createServer } = await import('vite')
    const frontend = await createServer()
    await frontend.listen()
    frontend.printUrls()
  }
  serve({ fetch: createApp(config).fetch, hostname: config.host, port: config.port }, ({ address, port }) => {
    console.log(`Hermes UI server listening on http://${address}:${port}`)
  })
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Hermes UI could not start.')
  process.exitCode = 1
}
