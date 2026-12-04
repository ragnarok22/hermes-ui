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

test('forwards only supported task settings to the configured Dashboard profile', async (t) => {
  const requests = []
  const dashboard = createServer(async (incoming, outgoing) => {
    let body = ''
    for await (const chunk of incoming) body += chunk
    requests.push({
      path: incoming.url,
      method: incoming.method,
      token: incoming.headers['x-hermes-session-token'],
      payload: body ? JSON.parse(body) : undefined,
    })
    outgoing.writeHead(200, { 'Content-Type': 'application/json' }).end('{}')
  })
  dashboard.listen(0, '127.0.0.1')
  t.after(() => dashboard.close())
  await once(dashboard, 'listening')

  const app = makeApp({
    url: new URL('http://127.0.0.1:8642/p/work/'),
    key: 'fixture-gateway-key',
    dashboard: {
      url: new URL(`http://127.0.0.1:${dashboard.address().port}`),
      token: 'fixture-dashboard-token',
    },
  })
  const id = '123abc456def'
  const call = (path, method, payload) =>
    app.request(
      `http://localhost/hermes/dashboard/api/cron/${path}`,
      {
        method,
        headers: { 'Content-Type': 'application/json', 'X-Hermes-Session-Token': 'client-value' },
        body: JSON.stringify(payload),
      },
      connection('127.0.0.1'),
    )

  assert.equal((await call('delivery-targets?profile=default', 'GET')).status, 200)
  const scriptJob = {
    name: 'Report',
    schedule: 'weekdays at 9am',
    no_agent: true,
    script: 'report.sh',
  }
  assert.equal((await call('jobs', 'POST', scriptJob)).status, 200)
  assert.equal((await call(`jobs/${id}`, 'PUT', { model: null, provider: null })).status, 200)
  assert.equal(
    (await call('jobs', 'POST', { ...scriptJob, base_url: 'https://example.test' })).status,
    400,
  )
  assert.equal((await call(`jobs/${id}`, 'PUT', { state: 'running' })).status, 400)
  assert.equal((await call('jobs/work', 'PUT', { name: 'Renamed' })).status, 404)
  assert.equal((await call(`jobs/${id}/trigger`, 'POST', {})).status, 404)

  assert.deepEqual(
    requests.map(({ path, method, payload }) => ({ path, method, payload })),
    [
      { path: '/api/cron/delivery-targets?profile=work', method: 'GET', payload: undefined },
      { path: '/api/cron/jobs?profile=work', method: 'POST', payload: scriptJob },
      {
        path: `/api/cron/jobs/${id}?profile=work`,
        method: 'PUT',
        payload: { updates: { model: null, provider: null, base_url: null } },
      },
    ],
  )
  assert.ok(requests.every(({ token }) => token === 'fixture-dashboard-token'))
})

test('only shows run history for jobs owned by the connected Dashboard profile', async (t) => {
  const id = '123abc456def'
  const run = { id: 'cron_output:123abc456def:latest', source: 'cron_output', started_at: 2 }
  const requests = []
  let ownerProfile = 'work'
  const dashboard = createServer((incoming, outgoing) => {
    requests.push(incoming.url)
    assert.equal(incoming.headers['x-hermes-session-token'], 'fixture-dashboard-token')
    const { pathname } = new URL(incoming.url, 'http://localhost')
    const response = pathname.endsWith('/runs')
      ? {
          runs: [
            { ...run, preview: 'Saved output', system_prompt: 'Internal data' },
            { ...run, id: 'other-run', source: 'cron', profile: 'personal' },
          ],
        }
      : { id, profile: ownerProfile }
    outgoing.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(response))
  })
  dashboard.listen(0, '127.0.0.1')
  t.after(() => dashboard.close())
  await once(dashboard, 'listening')

  const app = makeApp({
    url: new URL('http://127.0.0.1:8642/'),
    key: 'fixture-gateway-key',
    profileKeys: new Map([['work', 'fixture-work-key']]),
    dashboard: {
      url: new URL(`http://127.0.0.1:${dashboard.address().port}`),
      token: 'fixture-dashboard-token',
      profile: 'work',
    },
  })
  const call = (job, profile = 'work', method = 'GET') =>
    app.request(
      `http://localhost/hermes/dashboard/api/cron/jobs/${job}/runs?profile=personal&limit=1000`,
      { method, headers: { 'X-Hermes-Profile': profile } },
      connection('127.0.0.1'),
    )

  assert.equal((await call(id, 'default')).status, 503)
  assert.equal((await call('not-a-job-id')).status, 404)
  assert.equal((await call(id, 'work', 'POST')).status, 404)
  assert.equal(requests.length, 0)

  const history = await call(id)
  assert.equal(history.status, 200)
  assert.equal(history.headers.get('Cache-Control'), 'private, no-store')
  assert.deepEqual(await history.json(), {
    runs: [{ ...run, ended_at: null, is_active: false, title: null, preview: 'Saved output' }],
  })
  assert.deepEqual(requests, [
    `/api/cron/jobs/${id}/runs?profile=work&limit=20`,
    `/api/cron/jobs/${id}?profile=work`,
  ])

  ownerProfile = 'personal'
  assert.equal((await call(id)).status, 404)
})

test('resolves a dedicated gateway’s profile independently of the Dashboard job owner', async (t) => {
  const id = '123abc456def'
  const requests = []
  let unscopedOwner = 'work'
  let owner = 'work'
  const upstream = createServer((incoming, outgoing) => {
    const url = new URL(incoming.url, 'http://localhost')
    requests.push(incoming.url)
    outgoing.setHeader('Content-Type', 'application/json')
    if (url.pathname === '/p/work/v1/capabilities') {
      assert.equal(incoming.headers.authorization, 'Bearer fixture-gateway-key')
      return outgoing.end(
        JSON.stringify({
          object: 'hermes.api_server.capabilities',
          auth: { required: true },
        }),
      )
    }
    if (url.pathname === '/p/personal/v1/capabilities') return outgoing.writeHead(404).end()
    assert.equal(incoming.headers['x-hermes-session-token'], 'fixture-dashboard-token')
    if (url.pathname === `/api/cron/jobs/${id}` && !url.searchParams.has('profile')) {
      return outgoing.end(JSON.stringify({ id, profile: unscopedOwner }))
    }
    assert.equal(url.searchParams.get('profile'), 'work')
    return outgoing.end(
      JSON.stringify(
        url.pathname.endsWith('/runs')
          ? { runs: [{ id: 'saved', source: 'cron_output', started_at: 2 }] }
          : { id, profile: owner },
      ),
    )
  }).listen(0, '127.0.0.1')
  t.after(() => upstream.close())
  await once(upstream, 'listening')

  const upstreamUrl = new URL(`http://127.0.0.1:${upstream.address().port}`)
  const app = makeApp({
    url: upstreamUrl,
    key: 'fixture-gateway-key',
    dashboard: { url: upstreamUrl, token: 'fixture-dashboard-token' },
  })
  const call = () =>
    app.request(
      `http://localhost/hermes/dashboard/api/cron/jobs/${id}/runs?profile=personal`,
      { headers: { 'X-Hermes-Profile': 'default' } },
      connection('127.0.0.1'),
    )
  const response = await call()
  assert.equal(response.status, 200)
  assert.equal((await response.json()).runs[0].id, 'saved')
  owner = 'personal'
  assert.equal((await call()).status, 404)

  unscopedOwner = 'personal'
  requests.length = 0
  assert.equal((await call()).status, 404)
  assert.deepEqual(requests, [`/api/cron/jobs/${id}`, '/p/personal/v1/capabilities'])
})
