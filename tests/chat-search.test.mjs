import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { serve } from '@hono/node-server'
import { createApp } from '../server/index.mjs'

async function listen(t, server) {
  await once(server, 'listening')
  t.after(() => {
    server.closeAllConnections()
    return new Promise((resolve) => server.close(resolve))
  })
  return `http://127.0.0.1:${server.address().port}`
}

test('searches older chats and paginated transcripts using the active profile', async (t) => {
  const sessions = [
    ...Array.from({ length: 8 }, (_, index) => ({ id: `recent-${index}`, title: 'Recent chat' })),
    { id: 'older', title: 'An older chat', preview: 'Opening line' },
    { id: 'title', title: 'The ÁRBOL [v2] plan' },
    { id: 'preview', title: 'A renamed chat', preview: 'Planning for ÁRBOL [v2]' },
  ]
  const transcript = [
    ...Array.from({ length: 100 }, (_, id) => ({ id, role: 'user', content: 'Unrelated line' })),
    {
      id: 100,
      role: 'assistant',
      content: [{ type: 'text', text: `${'prefix '.repeat(40)}Árbol\n[v2] is ready.` }],
    },
    { id: 101, role: 'user', content: 'Check Árbol [v2] tomorrow.' },
    { id: 102, role: 'tool', content: 'Árbol [v2]' },
    { id: 103, role: 'assistant', display_kind: 'hidden', content: 'Árbol [v2]' },
    {
      id: 104,
      role: 'user',
      content: 'Read this file.\n\n[Hermes UI attachments: ["draft.txt"]]\nÁrbol [v2]',
    },
    {
      id: 105,
      role: 'assistant',
      content: 'Checking Árbol [v2]…',
      tool_calls: [{ id: 'check', function: { name: 'read_file' } }],
    },
  ]
  const pins = Array.from({ length: 9 }, (_, index) => ({
    id: `pin-${index}`,
    title: index === 8 ? 'Pinned archive' : 'Pinned chat',
    pinned: true,
  }))
  const calls = []
  const gateway = await listen(
    t,
    createServer((request, response) => {
      const url = new URL(request.url, 'http://localhost')
      calls.push([url.pathname, request.headers.authorization])
      const offset = Number(url.searchParams.get('offset'))
      const limit = Number(url.searchParams.get('limit'))
      const listing = url.pathname.endsWith('/api/sessions')
      const rows = listing ? sessions : url.pathname.endsWith('/older/messages') ? transcript : []
      const data =
        url.pathname === '/gateway/api/sessions' ? pins : rows.slice(offset, offset + limit)
      if (!listing) {
        assert.equal(url.searchParams.get('inline_images'), 'false')
        assert.equal(url.searchParams.get('include_compacted'), 'true')
      }
      response.setHeader('Content-Type', 'application/json')
      response.end(
        JSON.stringify(listing ? { data, offset } : { data, pagination: { limit, offset } }),
      )
    }).listen(0, '127.0.0.1'),
  )
  const app = createApp({
    url: new URL(`${gateway}/gateway`),
    key: 'default-fixture',
    profileKeys: new Map([['work', 'work-fixture']]),
    trustedProxyIps: new Set(),
  })
  const base = await listen(t, serve({ fetch: app.fetch, hostname: '127.0.0.1', port: 0 }))
  const search = (query, cursor, profile = 'work') =>
    fetch(`${base}/hermes/search/chats`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Hermes-Profile': profile },
      body: JSON.stringify({ query, cursor }),
    })

  const first = await search('  árbol [v2] ')
  assert.equal(first.status, 200)
  assert.match(first.headers.get('Cache-Control'), /no-store/)
  const { results, next } = await first.json()
  assert.deepEqual(results, [])
  assert.equal(next.sessionOffset, 8)
  assert.equal(next.messageOffset, 0)

  const second = await (await search('árbol [v2]', next)).json()
  assert.deepEqual(
    second.results.map(({ kind, sessionId, messageId, messageOffset }) => [
      kind,
      sessionId,
      messageId,
      messageOffset,
    ]),
    [
      ['assistant', 'older', '100', 100],
      ['user', 'older', '101', 100],
      ['progress', 'older', '105', 100],
      ['title', 'title', undefined, undefined],
      ['preview', 'preview', undefined, undefined],
    ],
  )
  assert.equal(second.results[0].snippet.match, 'Árbol [v2]')
  assert.match(second.results[0].snippet.before, /^…/)
  assert.equal(second.results[0].snippet.after, ' is ready.')
  assert.equal(second.next, undefined)

  // Deleting a chat in the already scanned window moves "older" from offset
  // eight to seven. It still has to be searched when the user continues.
  sessions.shift()
  const afterDeletion = await (await search('árbol [v2]', next)).json()
  assert.equal(afterDeletion.next.sessionId, 'older')
  assert.equal(afterDeletion.next.messageOffset, 100)

  // A run moved the in-progress chat to the head between its transcript pages.
  const [older] = sessions.splice(7, 1)
  sessions.unshift(older)
  const afterMove = await (await search('árbol [v2]', afterDeletion.next)).json()
  assert.ok(
    afterMove.results.some(
      ({ sessionId, messageId }) => sessionId === 'older' && messageId === '100',
    ),
  )

  assert.equal((await search('', undefined)).status, 400)
  assert.equal((await search('árbol', undefined, 'unconnected')).status, 404)
  assert.ok(
    calls.every(
      ([path, key]) => path.startsWith('/gateway/p/work/') && key === 'Bearer work-fixture',
    ),
  )

  // A gateway can append the same pins to every window, including empty ones.
  const pinned = await (await search('archive', undefined, 'default')).json()
  assert.equal(pinned.next.sessionIndex, 8)
  const archived = await (await search('archive', pinned.next, 'default')).json()
  assert.deepEqual(
    archived.results.map(({ sessionId }) => sessionId),
    ['pin-8'],
  )
  const exhausted = await (await search('archive', archived.next, 'default')).json()
  assert.deepEqual(exhausted, { results: [] })
})

test('keeps matches before and after a transcript fails, and marks the search partial', async (t) => {
  const gateway = await listen(
    t,
    createServer((request, response) => {
      const { pathname } = new URL(request.url, 'http://localhost')
      response.setHeader('Content-Type', 'application/json')
      if (pathname === '/api/sessions') {
        response.end(JSON.stringify({ data: ['first', 'broken', 'later'].map((id) => ({ id })) }))
      } else if (pathname === '/api/sessions/broken/messages') {
        response.writeHead(502).end('{"error":"Cannot open this transcript"}')
      } else {
        response.end(
          JSON.stringify({ data: [{ id: 1, role: 'user', content: 'Found the needle' }] }),
        )
      }
    }).listen(0, '127.0.0.1'),
  )
  const app = createApp({ url: new URL(gateway), key: 'fixture', trustedProxyIps: new Set() })
  const base = await listen(t, serve({ fetch: app.fetch, hostname: '127.0.0.1', port: 0 }))
  const response = await fetch(`${base}/hermes/search/chats`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: 'needle' }),
  })
  assert.equal(response.status, 200)
  const { results, partial, next } = await response.json()
  assert.deepEqual(
    results.map(({ sessionId }) => sessionId),
    ['first', 'later'],
  )
  assert.equal(partial, true)
  assert.equal(next, undefined)
})
