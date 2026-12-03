import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join, sep } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { serve } from '@hono/node-server'
import { createApp } from '../server/index.mjs'

async function address(t, server) {
  t.after(() => {
    server.closeAllConnections()
    return new Promise((resolve) => server.close(resolve))
  })
  await once(server, 'listening')
  return `http://127.0.0.1:${server.address().port}`
}

function upstream(t, listener) {
  return address(t, createServer(listener).listen(0, '127.0.0.1'))
}

async function runApp(t, config = {}, options, token) {
  const app = createApp({ trustedProxyIps: new Set(), ...config }, token, options)
  const base = await address(t, serve({ fetch: app.fetch, hostname: '127.0.0.1', port: 0 }))
  return (path, init) => fetch(base + path, { signal: AbortSignal.timeout(5000), ...init })
}

async function temporaryDirectory(t) {
  const path = await mkdtemp(join(tmpdir(), 'hermes-ui-operations-'))
  t.after(() => rm(path, { recursive: true, force: true }))
  return path
}

test('reports process health without a gateway configuration', async (t) => {
  const call = await runApp(t)
  const response = await call('/ui-api/health', { headers: { 'Accept-Encoding': 'gzip' } })
  assert.equal(response.status, 200)
  assert.match(response.headers.get('Content-Type'), /^application\/json/)
  assert.equal(response.headers.get('Cache-Control'), 'no-store')
  assert.equal(response.headers.get('Content-Encoding'), null)
  assert.deepEqual(await response.json(), { status: 'ok' })
  assert.equal((await call('/hermes/v1/models')).status, 503)
})

test('setup, gateway and Dashboard preserve their upstream base paths', async (t) => {
  const paths = []
  const reply = { data: 'fixture '.repeat(1024) }
  const base = await upstream(t, (request, response) => {
    paths.push(request.url)
    response.setHeader('Content-Type', 'application/json')
    if (request.url === '/gateway/p/work/health') {
      assert.equal(request.headers.authorization, undefined)
      response.end('{"status":"ok","platform":"hermes-agent"}')
    } else if (request.url === '/gateway/p/work/v1/capabilities') {
      assert.equal(request.headers.authorization, 'Bearer fixture-key')
      response.end('{"object":"hermes.api_server.capabilities","auth":{"required":true}}')
    } else {
      assert.equal(request.headers['accept-encoding'], 'identity')
      response.end(JSON.stringify(reply))
    }
  })
  const gatewayUrl = `${base}/gateway/p/work///`
  const call = await runApp(
    t,
    {
      envFile: join(await temporaryDirectory(t), '.env'),
      dashboard: { url: new URL(`${base}/dashboard//`), token: 'fixture-dashboard' },
    },
    undefined,
    Buffer.from('fixture-setup'),
  )
  const setup = (path, data) =>
    call(`/ui-api/setup${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hermes-Setup-Token': 'fixture-setup' },
      body: JSON.stringify(data),
    })
  const check = await setup('/check', { url: gatewayUrl })
  assert.equal(check.status, 200)
  assert.deepEqual(await check.json(), { reachable: true })
  const save = await setup('', { url: gatewayUrl, key: 'fixture-key' })
  assert.equal(save.status, 200)
  assert.deepEqual(await save.json(), { url: gatewayUrl })

  for (const path of [
    '/v1/models?include=fixture%20one',
    '/dashboard/api/skills/hub/search?q=one+two',
    '/dashboard/api/cron/delivery-targets',
  ]) {
    const response = await call(`/hermes${path}`, { headers: { 'Accept-Encoding': 'gzip' } })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('Content-Encoding'), null)
    assert.deepEqual(await response.json(), reply)
  }
  assert.deepEqual(paths, [
    '/gateway/p/work/health',
    '/gateway/p/work/v1/capabilities',
    '/gateway/p/work/v1/models?include=fixture%20one',
    '/dashboard/api/skills/hub/search?q=one+two',
    '/dashboard/api/cron/delivery-targets?profile=work',
  ])
})

test('distinguishes upstream header and body timeouts from connection errors', async (t) => {
  const warnings = t.mock.method(console, 'warn', () => {})
  const base = await upstream(t, (request, response) => {
    if (request.url.startsWith('/reset')) {
      response.destroy()
    } else if (!request.url.startsWith('/slow-headers')) {
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.write('{"work":')
    }
  })
  const call = await runApp(
    t,
    {
      url: new URL(base),
      key: 'fixture-key',
      dashboard: { url: new URL(base), token: 'fixture-dashboard' },
    },
    { proxy: { headersTimeout: 150, responseTimeout: 350 } },
  )
  for (const [path, status, error] of [
    ['/slow-headers?value=fixture', 504, 'Hermes timed out.'],
    ['/dashboard/api/skills', 504, 'Hermes timed out.'],
    ['/reset', 502, 'Hermes is unreachable.'],
  ]) {
    const response = await call(`/hermes${path}`)
    assert.equal(response.status, status)
    assert.deepEqual(await response.json(), { error })
  }
  assert.deepEqual(
    warnings.mock.calls.map(({ arguments: args }) => args),
    [
      ['Hermes UI upstream: gateway headers timeout'],
      ['Hermes UI upstream: dashboard body timeout'],
      ['Hermes UI upstream: gateway headers error'],
    ],
  )
})

test('accepts a base64 attachment and rejects oversized declared or streamed requests', async (t) => {
  let received = 0
  const base = await upstream(t, async (request, response) => {
    received++
    const chunks = []
    for await (const chunk of request) chunks.push(chunk)
    const { image } = JSON.parse(Buffer.concat(chunks).toString())
    response.end(String(image.length))
  })
  const call = await runApp(t, {
    url: new URL(base),
    key: 'fixture-key',
    dashboard: { url: new URL(base), token: 'fixture-dashboard' },
  })
  const image = Buffer.alloc(5 * 1024 * 1024).toString('base64')
  const response = await call('/hermes/v1/runs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ image }),
  })
  assert.equal(response.status, 200)
  assert.equal(await response.text(), String(image.length))

  const chunk = new Uint8Array(1024 * 1024)
  for (const [path, body, duplex] of [
    ['/v1/runs', Buffer.alloc(11 * chunk.byteLength)],
    [
      '/v1/runs',
      (async function* () {
        for (let megabytes = 0; megabytes < 11; megabytes++) yield chunk
      })(),
      'half',
    ],
    ['/dashboard/api/skills/hub/install', Buffer.alloc(2 * chunk.byteLength)],
  ]) {
    const oversized = await call(`/hermes${path}`, { method: 'POST', body, duplex })
    assert.equal(oversized.status, 413)
    assert.deepEqual(await oversized.json(), { error: 'The request body is too large.' })
  }
  assert.equal(received, 1)
})

test(
  'streams SSE past the normal deadline, then cancels an idle upstream',
  { timeout: 7000 },
  async (t) => {
    t.mock.method(console, 'warn', () => {})
    t.mock.method(console, 'error', () => {})
    const closed = Promise.withResolvers()
    const base = await upstream(t, (_request, response) => {
      response.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' })
      response.write(': initial\n\n')
      let ticks = 0
      const interval = setInterval(() => {
        response.write(`data: ${++ticks}\n\n`)
        if (ticks === 8) clearInterval(interval)
      }, 40)
      response.on('close', () => {
        clearInterval(interval)
        closed.resolve()
      })
    })
    const call = await runApp(
      t,
      { url: new URL(base), key: 'fixture-key' },
      { proxy: { headersTimeout: 200, responseTimeout: 250, sseIdleTimeout: 220 } },
    )
    const response = await call('/hermes/v1/runs/fixture/events', {
      headers: { 'Accept-Encoding': 'gzip' },
    })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('X-Accel-Buffering'), 'no')
    assert.equal(response.headers.get('Content-Encoding'), null)
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
    let events = ''
    while (!events.includes('data: 8\n\n')) {
      const { done, value } = await reader.read()
      assert.equal(done, false)
      events += value
    }
    await assert.rejects(reader.read())
    await closed.promise
  },
)

test(
  'client disconnect aborts the gateway before and after upstream headers',
  { timeout: 7000 },
  async (t) => {
    for (const events of [false, true]) {
      const arrived = Promise.withResolvers()
      const closed = Promise.withResolvers()
      const base = await upstream(t, (_request, response) => {
        response.on('close', closed.resolve)
        if (events) {
          response.writeHead(200, { 'Content-Type': 'text/event-stream' })
          response.write(': keepalive\n\n')
        }
        arrived.resolve()
      })
      const call = await runApp(t, { url: new URL(base), key: 'fixture-key' })
      const abort = new AbortController()
      const pending = call('/hermes/v1/runs/fixture/events', {
        signal: AbortSignal.any([abort.signal, AbortSignal.timeout(2000)]),
      })
      if (events) {
        const response = await pending
        assert.equal(response.status, 200)
        abort.abort()
        await assert.rejects(response.text(), { name: 'AbortError' })
      } else {
        await arrived.promise
        abort.abort()
        await assert.rejects(pending, { name: 'AbortError' })
      }
      await closed.promise
    }
  },
)

test('static asset compression varies with encoding and preserves byte ranges', async (t) => {
  const root = await temporaryDirectory(t)
  await mkdir(join(root, 'assets'))
  const javascript = 'const name = "fixture";\n'.repeat(300)
  const asset = '/assets/app-fixture.js'
  await writeFile(join(root, asset), javascript)
  const call = await runApp(t, {}, { staticRoot: pathToFileURL(root + sep) })

  for (const [acceptEncoding, encoding] of [
    ['gzip', 'gzip'],
    ['gzip;q=0.2, deflate;q=0.8', 'deflate'],
    ['gzip;q=0, *;q=0, identity', null],
  ]) {
    const response = await call(asset, { headers: { 'Accept-Encoding': acceptEncoding } })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('Content-Encoding'), encoding)
    assert.equal(response.headers.get('Vary'), 'Accept-Encoding')
    assert.equal(response.headers.get('Cache-Control'), 'public, max-age=31536000, immutable')
    assert.equal(await response.text(), javascript)
  }

  const partial = await call(asset, { headers: { 'Accept-Encoding': 'gzip', Range: 'bytes=0-4' } })
  assert.equal(partial.status, 206)
  assert.equal(partial.headers.get('Content-Encoding'), null)
  assert.equal(await partial.text(), javascript.slice(0, 5))
})
