import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm, stat, writeFile } from 'node:fs/promises'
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

test('setup shows the preset gateway origin and distinguishes connection failures from invalid replies', async (t) => {
  t.mock.method(console, 'warn', () => {})
  let reply
  let redirected = false
  const base = await upstream(t, (request, response) => {
    if (request.url === '/redirect-target') {
      redirected = true
      return response.end()
    }
    if (reply === 'unreachable') return response.destroy()
    if (reply === 'redirect') response.writeHead(302, { Location: '/redirect-target' })
    response.end('<html>Not the Hermes API</html>')
  })
  const call = await runApp(
    t,
    { url: new URL(`${base}/private-base/p/work`) },
    undefined,
    Buffer.from('fixture-setup'),
  )
  const status = await call('/ui-api/setup/status')
  assert.deepEqual(await status.json(), {
    configured: false,
    needsUrl: false,
    needsKey: true,
    gatewayOrigin: base,
    legacyProfile: 'work',
  })

  for (const [replyType, error] of [
    ['unreachable', 'gateway_unreachable'],
    ['html', 'gateway_incompatible'],
    ['redirect', 'gateway_incompatible'],
  ]) {
    reply = replyType
    const response = await call('/ui-api/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hermes-Setup-Token': 'fixture-setup' },
      body: JSON.stringify({ profiles: [{ id: 'work', key: 'fixture-key' }] }),
    })
    assert.equal(response.status, 422)
    assert.deepEqual(await response.json(), { code: 'profiles_failed', errors: [error] })
  }
  assert.equal(redirected, false)
})

test('connects and persists multiple profiles without mixing keys, streams, or Dashboard data', async (t) => {
  const seen = []
  const base = await upstream(t, (request, response) => {
    const path = new URL(request.url, 'http://localhost').pathname
    const id = path.match(/^\/gateway\/p\/([^/]+)/)?.[1] ?? 'default'
    seen.push([path, request.headers.authorization])
    response.setHeader('Content-Type', 'application/json')
    if (path === '/dashboard/api/profiles') {
      assert.equal(request.headers['x-hermes-session-token'], 'dashboard-secret')
      return response.end(
        JSON.stringify({
          profiles: [
            { name: 'work', home: '/private' },
            { name: 'personal' },
            { name: '../invalid' },
          ],
        }),
      )
    }
    if (path.startsWith('/dashboard/')) return response.end('[]')
    if (request.headers.authorization !== `Bearer ${id}-secret`) {
      response.statusCode = 401
      return response.end()
    }
    if (path.endsWith('/v1/capabilities')) {
      return response.end('{"object":"hermes.api_server.capabilities","auth":{"required":true}}')
    }
    if (path.endsWith('/events')) {
      assert.equal(request.headers['last-event-id'], '9')
      response.setHeader('Content-Type', 'text/event-stream')
      return response.end(`id: 10\ndata: ${id}\n\n`)
    }
    response.end(JSON.stringify({ id }))
  })
  const envFile = join(await temporaryDirectory(t), '.env')
  const url = new URL(`${base}/gateway`)
  const dashboard = { url: new URL(`${base}/dashboard`), token: 'dashboard-secret' }
  const call = await runApp(t, { envFile, dashboard }, undefined, Buffer.from('fixture-setup'))
  const submit = (path, profiles, headers = {}) =>
    call(`/ui-api/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ url: url.href, profiles }),
    })
  const status = async () => (await call('/ui-api/setup/status')).json()
  const token = { 'X-Hermes-Setup-Token': 'fixture-setup' }
  const work = { id: 'work', key: 'work-secret' }
  const personal = { id: 'personal', key: 'personal-secret' }
  const fallback = { id: 'default', key: 'default-secret' }

  assert.equal((await submit('profiles', [work])).status, 403)
  assert.equal((await call('/ui-api/profiles/suggestions')).status, 403)
  const suggested = await call('/ui-api/profiles/suggestions', { headers: token })
  assert.deepEqual(await suggested.json(), { profiles: ['personal', 'work'] })
  const failed = await submit('setup', [fallback, { ...work, key: personal.key }], token)
  assert.equal(failed.status, 422)
  assert.deepEqual(await failed.json(), { code: 'profiles_failed', errors: [null, 'key_rejected'] })
  assert.equal((await status()).configured, false)
  await assert.rejects(stat(envFile), { code: 'ENOENT' })

  assert.equal((await submit('setup', [fallback, work], token)).status, 200)
  assert.equal(
    (await submit('profiles', [personal], { Origin: 'https://untrusted.test' })).status,
    403,
  )
  assert.equal((await submit('profiles', [personal])).status, 200)
  assert.deepEqual(await status(), {
    configured: true,
    profiles: ['default', 'work', 'personal'],
    legacyProfile: 'default',
  })
  assert.equal((await submit('profiles', [{ ...work, key: personal.key }])).status, 422)
  assert.equal((await stat(envFile)).mode & 0o777, 0o600)

  const read = (path, id, headers) =>
    call(`/hermes${path}`, {
      headers: { ...(id ? { 'X-Hermes-Profile': id } : {}), ...headers },
    })
  for (const id of ['default', 'work', 'personal']) {
    const response = await read('/api/sessions', id === 'default' ? undefined : id)
    assert.deepEqual(await response.json(), { id })
  }
  const stream = await read('/v1/runs/shared-id/events', 'work', { 'Last-Event-ID': '9' })
  assert.equal(await stream.text(), 'id: 10\ndata: work\n\n')
  assert.deepEqual(seen.at(-1), ['/gateway/p/work/v1/runs/shared-id/events', 'Bearer work-secret'])
  const forwarded = seen.length
  assert.equal((await read('/v1/capabilities', 'unknown')).status, 404)
  assert.equal((await read('/p/personal/v1/capabilities', 'work')).status, 404)
  assert.equal((await read('/dashboard/api/skills', 'personal')).status, 503)
  assert.equal(seen.length, forwarded)
  assert.equal((await read('/dashboard/api/skills', 'default')).status, 200)

  const reloaded = execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
    import { configure } from './server/config.mjs'
    import { setupStatus } from './server/profiles.mjs'
    console.log(JSON.stringify(setupStatus(configure())))
  `,
    ],
    { env: { HERMES_UI_ENV_FILE: envFile }, encoding: 'utf8' },
  )
  assert.deepEqual(JSON.parse(reloaded), await status())
})

test('verifies an existing legacy key and preserves named keys when setup adds the gateway URL', async (t) => {
  const verified = []
  const base = await upstream(t, (request, response) => {
    verified.push([request.url, request.headers.authorization])
    response.setHeader('Content-Type', 'application/json')
    response.end('{"object":"hermes.api_server.capabilities","auth":{"required":true}}')
  })
  const envFile = join(await temporaryDirectory(t), '.env')
  const call = await runApp(
    t,
    { envFile, key: 'work-secret', profileKeys: new Map([['personal', 'personal-secret']]) },
    undefined,
    Buffer.from('fixture-setup'),
  )
  const setup = (profiles) =>
    call('/ui-api/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hermes-Setup-Token': 'fixture-setup' },
      body: JSON.stringify({ url: `${base}/gateway/p/work/`, profiles }),
    })

  const duplicate = await setup([{ id: 'personal', key: 'replacement' }])
  assert.equal(duplicate.status, 422)
  assert.deepEqual(await duplicate.json(), {
    code: 'profiles_failed',
    errors: ['duplicate_profile', null],
  })
  await assert.rejects(stat(envFile), { code: 'ENOENT' })

  const connected = await setup([{ id: 'team', key: 'team-secret' }])
  assert.equal(connected.status, 200)
  assert.deepEqual(await connected.json(), {
    configured: true,
    profiles: ['work', 'personal', 'team'],
    legacyProfile: 'work',
  })
  assert.deepEqual(verified.slice(0, 1), [
    ['/gateway/p/work/v1/capabilities', 'Bearer work-secret'],
  ])
  assert.deepEqual(verified.slice(1).sort(), [
    ['/gateway/p/team/v1/capabilities', 'Bearer team-secret'],
    ['/gateway/p/work/v1/capabilities', 'Bearer work-secret'],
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
