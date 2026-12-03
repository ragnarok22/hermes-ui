import assert from 'node:assert/strict'
import test from 'node:test'
import { createSession } from '../src/api/sessions.ts'

test('creates separate sessions when generated titles match', async (t) => {
  const title = 'Compara cómo comprobar la versión de Node.js y Python d'
  const sessions = new Map()
  const fetch = t.mock.method(globalThis, 'fetch', async (path, init) => {
    assert.equal(path, '/hermes/api/sessions')
    assert.equal(init.method, 'POST')
    const { title } = JSON.parse(init.body)
    const existing = sessions.get(title)
    if (existing) {
      return Response.json(
        {
          error: {
            code: 'invalid_title',
            message: `Title '${title}' is already in use by session ${existing.id}`,
          },
        },
        { status: 400 },
      )
    }
    const session = { id: `api_${sessions.size}`, title, source: 'api_server', started_at: 0 }
    sessions.set(title, session)
    return Response.json({ session }, { status: 201 })
  })

  const first = await createSession(title)
  const duplicates = await Promise.all([createSession(title), createSession(title)])

  assert.equal(first.title, title)
  assert.equal(sessions.size, 3)
  for (const session of duplicates) {
    assert.ok(session.title.startsWith(`${title} (`))
  }
  assert.equal(new Set([first, ...duplicates].map(({ id }) => id)).size, 3)
  assert.equal(fetch.mock.callCount(), 5)
})

test('does not retry other invalid title errors', async (t) => {
  const message = 'Title too long (101 chars, max 100)'
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ error: { code: 'invalid_title', message } }, { status: 400 }),
  )

  await assert.rejects(createSession('a'.repeat(101)), { message, status: 400 })
  assert.equal(fetch.mock.callCount(), 1)
})
