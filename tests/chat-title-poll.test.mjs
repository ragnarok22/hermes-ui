import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { QueryClient } from '@tanstack/react-query'
import { cacheRenamedSession, sessionKeys, watchOpeningTitle } from '../src/api/sessions.ts'

test('title polling stays sequential across completion and stops on a manual rename', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const query = new QueryClient()
  const session = {
    id: 'opening',
    source: 'api_server',
    started_at: 1,
    last_active: 1,
    preview: 'Opening prompt',
  }
  query.setQueryData(sessionKeys.detail(session.id), session)
  query.setQueryData(sessionKeys.list, { data: [session] })
  const first = Promise.withResolvers()
  let calls = 0
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    if (++calls === 1) return first.promise
    return Response.json({ session: { ...session, title: 'Generated title' } })
  })

  const poll = watchOpeningTitle(query, session.id)
  assert.equal(watchOpeningTitle(query, session.id), poll)
  t.mock.timers.tick(1000)
  await setImmediate()
  assert.equal(fetch.mock.callCount(), 1)
  const finished = poll.finish(true)
  t.mock.timers.tick(15_000)
  await setImmediate()
  assert.equal(fetch.mock.callCount(), 1)

  first.resolve(Response.json({ session: { ...session, title: 'Initial title' } }))
  await setImmediate()
  assert.equal(query.getQueryData(sessionKeys.list).data[0].title, 'Generated title')
  const count = fetch.mock.callCount()
  await cacheRenamedSession(query, { ...session, title: 'Manual title' })
  t.mock.timers.tick(30_000)
  await finished
  assert.equal(fetch.mock.callCount(), count)
  assert.equal(query.getQueryData(sessionKeys.detail(session.id)).title, 'Manual title')
  assert.equal(query.getQueryData(sessionKeys.list).data[0].title, 'Manual title')
})
