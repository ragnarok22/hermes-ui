import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { QueryClient } from '@tanstack/react-query'
import { createSession, refreshSessionAfterRun, sessionKeys } from '../src/api/sessions.ts'

test('opens separate untitled sessions so Hermes can name each from its first message', async (t) => {
  let nextId = 0
  const fetch = t.mock.method(globalThis, 'fetch', async (path, init) => {
    assert.equal(path, '/hermes/api/sessions')
    assert.equal(init.method, 'POST')
    assert.deepEqual(JSON.parse(init.body), {})
    const session = { id: `api_${++nextId}`, title: null, source: 'api_server', started_at: 0 }
    return Response.json({ session }, { status: 201 })
  })

  const [first, second] = await Promise.all([createSession(), createSession()])
  assert.notEqual(first.id, second.id)
  assert.equal(fetch.mock.callCount(), 2)
})

test('updates the conversation and sidebar with a title that arrives after the first reply', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const query = new QueryClient()
  const session = {
    id: 'api_1',
    title: null,
    source: 'api_server',
    started_at: 0,
    last_active: 1,
    preview: 'Compara cómo comprobar la versión de Node.js y Python',
  }
  query.setQueryData(sessionKeys.list, { data: [session] })
  let title = session.preview
  t.mock.method(globalThis, 'fetch', async (path, init) => {
    assert.equal(path, '/hermes/api/sessions/api_1')
    assert.equal(init.method, undefined)
    return Response.json({ session: { ...session, title } })
  })

  const refresh = refreshSessionAfterRun(query, session.id, true)
  await setImmediate()
  assert.equal(query.getQueryData(sessionKeys.detail(session.id)).title, session.preview)
  title = 'Versiones de Node.js y Python'
  // A detail refetch can see the new title while the sidebar still has the previous one.
  query.setQueryData(sessionKeys.detail(session.id), { ...session, title })
  assert.equal(query.getQueryData(sessionKeys.list).data[0].title, session.preview)
  for (const wait of [2_000, 5_000, 15_000]) {
    t.mock.timers.tick(wait)
    await setImmediate()
  }
  await refresh

  assert.equal(query.getQueryData(sessionKeys.detail(session.id)).title, title)
  assert.equal(query.getQueryData(sessionKeys.list).data[0].title, title)
})
