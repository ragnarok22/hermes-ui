import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { serve } from '@hono/node-server'
import { createApp } from '../server/index.mjs'

const expectedHeaders = {
  'x-frame-options': 'DENY',
  'content-security-policy': "frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
}

function makeApp(overrides = {}) {
  return createApp({ trustedProxyIps: new Set(), ...overrides })
}

function connection(remoteAddress) {
  return { incoming: { socket: { remoteAddress } } }
}

function assertSecurityHeaders(headers) {
  for (const [name, value] of Object.entries(expectedHeaders)) {
    assert.equal(headers.get(name), value, name)
  }
}

test('rejects a non-loopback peer claiming a local or configured public origin', async () => {
  const app = makeApp({ publicOrigin: 'https://ui.example.test' })
  for (const origin of ['http://127.0.0.1:8080', 'https://ui.example.test']) {
    const response = await app.request(
      `${origin}/hermes/v1/runs`,
      {
        method: 'POST',
        headers: { Origin: origin, Host: new URL(origin).host, 'X-Forwarded-For': '127.0.0.1' },
      },
      connection('192.0.2.12'),
    )
    assert.equal(response.status, 403)
    assertSecurityHeaders(response.headers)
  }
  const withoutPeer = await app.request('http://127.0.0.1:8080/ui-api/setup/status')
  assert.equal(withoutPeer.status, 403)
})

test('allows loopback and specific trusted peers while enforcing the origin check', async () => {
  const origin = 'https://ui.example.test'
  const app = makeApp({ publicOrigin: origin, trustedProxyIps: new Set(['192.0.2.12']) })
  const path = `${origin}/ui-api/setup/status`
  for (const address of [
    '127.0.0.1',
    '::1',
    '::ffff:127.0.0.1',
    '192.0.2.12',
    '::ffff:192.0.2.12',
  ]) {
    const response = await app.request(path, { headers: { Origin: origin } }, connection(address))
    assert.equal(response.status, 200, address)
  }

  for (const [address, headers] of [
    ['192.0.2.13', { Origin: origin, 'X-Forwarded-For': '192.0.2.12' }],
    ['192.0.2.12', { Origin: 'https://other.example.test' }],
  ]) {
    const response = await app.request(path, { headers }, connection(address))
    assert.equal(response.status, 403)
  }
})

test('sets security headers on success, forbidden, missing and unavailable responses', async () => {
  const app = makeApp()
  for (const [path, options, status] of [
    ['/ui-api/setup/status', {}, 200],
    ['/ui-api/setup/status', { headers: { Origin: 'https://other.example.test' } }, 403],
    ['/ui-api/unknown', {}, 404],
    ['/hermes/v1/capabilities', {}, 503],
    ['/missing.css', {}, 404],
  ]) {
    const response = await app.request(`http://localhost${path}`, options, connection('127.0.0.1'))
    assert.equal(response.status, status, path)
    assertSecurityHeaders(response.headers)
  }
})

test('blocks a spoofed Host before forwarding and keeps real loopback streaming working', async (t) => {
  let proxied = 0
  const gateway = createServer((incoming, outgoing) => {
    incoming.resume()
    proxied += 1
    outgoing.writeHead(200, { 'Content-Type': 'text/event-stream' }).end('data: {}\n\n')
  })
  gateway.listen(0, '127.0.0.1')
  t.after(() => gateway.close())
  await once(gateway, 'listening')

  const app = makeApp({
    url: new URL(`http://127.0.0.1:${gateway.address().port}`),
    key: 'fixture-key',
  })
  const server = serve({ fetch: app.fetch, hostname: '0.0.0.0', port: 0 })
  t.after(() => server.close())
  await once(server, 'listening')
  const { port } = server.address()

  const rejected = await app.request(
    `http://127.0.0.1:${port}/hermes/v1/runs`,
    {
      method: 'POST',
      headers: { Host: `127.0.0.1:${port}` },
    },
    connection('192.0.2.12'),
  )
  assert.equal(rejected.status, 403)
  assertSecurityHeaders(rejected.headers)
  assert.equal(proxied, 0)

  const allowed = await fetch(`http://127.0.0.1:${port}/hermes/v1/runs/fixture/events`)
  assert.equal(allowed.status, 200)
  assertSecurityHeaders(allowed.headers)
  assert.equal(allowed.headers.get('X-Accel-Buffering'), 'no')
  assert.equal(await allowed.text(), 'data: {}\n\n')
  assert.equal(proxied, 1)
})
