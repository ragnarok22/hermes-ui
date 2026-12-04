import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { sessionKeys, stopOpeningTitle } from '../src/api/sessions.ts'
import { openingChat, rememberAdmission, runTracking } from '../src/lib/tracked-runs.ts'

const src = new URL('../src/', import.meta.url)
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('@/'))
      return next(new URL(specifier.slice(2) + '.ts', src).href, context)
    if (
      specifier.startsWith('.') &&
      !/\.\w+$/.test(specifier) &&
      context.parentURL?.startsWith(src.href)
    )
      return next(specifier + '.ts', context)
    return next(specifier, context)
  },
})
const { useRunController } = await import('../src/hooks/use-hermes-runs.ts')

function storage(t) {
  for (const name of ['localStorage', 'sessionStorage']) {
    const entries = new Map()
    const original = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, {
      configurable: true,
      value: {
        getItem: (key) => entries.get(key) ?? null,
        setItem: (key, value) => entries.set(key, value),
        removeItem: (key) => entries.delete(key),
        entries,
      },
    })
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original)
      else delete globalThis[name]
    })
  }
}

function controller(query = new QueryClient()) {
  let runs
  function Harness() {
    runs = useRunController()
    return null
  }
  renderToString(createElement(QueryClientProvider, { client: query }, createElement(Harness)))
  return runs
}

function setupGateway(
  t,
  startRun,
  events = [{ event: 'run.completed', output: 'Saved reply' }],
  createReply = (session) => Response.json({ session }, { status: 201 }),
) {
  const sessions = new Map()
  const admissions = []
  const creations = []
  t.mock.method(globalThis, 'fetch', async (path, init) => {
    if (path === '/hermes/api/sessions' && init.method === 'POST') {
      const { id } = JSON.parse(init.body)
      creations.push(id)
      if (sessions.has(id))
        return Response.json({ error: { code: 'session_exists' } }, { status: 409 })
      const session = { id, source: 'api_server', title: null, started_at: 1 }
      sessions.set(id, session)
      return createReply(session)
    }
    if (path.endsWith('/messages?inline_images=false')) return Response.json({ data: [] })
    if (path.startsWith('/hermes/api/sessions/')) {
      const session = sessions.get(path.split('/').at(-1))
      return Response.json({ session }, { status: session ? 200 : 404 })
    }
    if (path === '/hermes/v1/runs') {
      const request = { key: init.headers.get('Idempotency-Key'), body: JSON.parse(init.body) }
      admissions.push(request)
      return startRun(request)
    }
    if (path.endsWith('/events'))
      return new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''), {
        headers: { 'Content-Type': 'text/event-stream' },
      })
    throw new Error(`Unexpected fetch: ${path}`)
  })
  return { admissions, creations, sessions }
}

const prompt = (text) => ({ text, attachments: [] })
const accepted = () => Response.json({ run_id: 'run_1', status: 'started' }, { status: 202 })

test('a first confirmed rejection preserves the opening session but retires its key', async (t) => {
  storage(t)
  const response = Promise.withResolvers()
  const requested = Promise.withResolvers()
  let first = true
  const gateway = setupGateway(t, () => {
    if (!first) return accepted()
    first = false
    requested.resolve()
    return response.promise
  })
  const query = new QueryClient()
  const runs = controller(query)
  let resolved = false
  const sending = runs.openConversation(prompt('original text')).finally(() => (resolved = true))
  await requested.promise
  assert.equal(resolved, false)
  const { id } = openingChat('chat')
  assert.equal(runTracking(id).kind, 'admission')
  response.resolve(Response.json({ error: 'Model refused' }, { status: 400 }))
  await assert.rejects(sending, /Model refused/)
  assert.equal(runTracking(id), undefined)
  assert.equal(openingChat('chat').id, id)

  assert.equal(await runs.openConversation(prompt('corrected text')), id)
  assert.deepEqual(gateway.creations, [id])
  assert.notEqual(gateway.admissions[0].key, gateway.admissions[1].key)
  assert.equal(openingChat('chat'), undefined)
  await setImmediate()
  stopOpeningTitle(query, id)
})

test('a lost session creation receipt recovers the same exclusive session ID', async (t) => {
  storage(t)
  const gateway = setupGateway(t, accepted, undefined, () => {
    throw new Error('Lost response')
  })
  const content = prompt('first message')
  await assert.rejects(controller().openConversation(content), /Could not connect/)
  const { id, created } = openingChat('chat')
  assert.equal(created, false)
  assert.equal(gateway.admissions.length, 0)

  const query = new QueryClient()
  assert.equal(await controller(query).openConversation(content), id)
  assert.deepEqual(gateway.creations, [id, id])
  assert.equal(gateway.admissions.length, 1)
  await setImmediate()
  stopOpeningTitle(query, id)
})

function imagePrompt(previewId, image = 'same-image') {
  const name = 'private.png'
  const text = 'private note'
  return {
    text,
    attachments: [{ id: previewId, name, previewId }],
    input: [
      {
        role: 'user',
        content: [
          {
            type: 'text',
            text: `${text}\n\n[Hermes UI attachments: ${JSON.stringify([{ name, previewId }])}]`,
          },
          { type: 'text', text: `[Attached image ${JSON.stringify(name)}]` },
          { type: 'image_url', image_url: { url: `data:image/png;base64,${image}` } },
        ],
      },
    ],
  }
}

test('an uncertain image send replays the exact request after reload only for matching content', async (t) => {
  storage(t)
  let status = 502
  const gateway = setupGateway(t, () =>
    status === 202 ? accepted() : Response.json({}, { status }),
  )
  const original = imagePrompt('old-preview')
  await assert.rejects(
    controller().openConversation({ ...original, mode: 'reason' }, { model: 'm1', provider: 'p1' }),
    /could not be confirmed/,
  )
  const { id } = openingChat('chat')
  const saved = JSON.stringify([...localStorage.entries, ...sessionStorage.entries])
  assert.doesNotMatch(saved, /private note|private\.png|data:image|same-image/)
  assert.equal(runTracking(id).fingerprint.length, 64)
  assert.equal(openingChat('tasks'), undefined)

  const query = new QueryClient()
  const reloaded = controller(query)
  await assert.rejects(
    reloaded.openConversation(imagePrompt('new-preview', 'different')),
    /does not match/,
  )
  assert.equal(gateway.admissions.length, 1)
  status = 401
  await assert.rejects(
    reloaded.openConversation(imagePrompt('new-preview')),
    /could not be confirmed/,
  )
  assert.equal(runTracking(id).kind, 'admission')
  status = 202
  assert.equal(await reloaded.openConversation(imagePrompt('another-preview')), id)
  assert.deepEqual(gateway.creations, [id])
  assert.deepEqual(gateway.admissions, Array(3).fill(gateway.admissions[0]))
  await setImmediate()
  stopOpeningTitle(query, id)
})

test('expired recovery and admission conflicts do not send a new run', async (t) => {
  storage(t)
  const gateway = setupGateway(t, () =>
    Response.json({ error: { code: 'idempotency_key_conflict' } }, { status: 409 }),
  )
  const runs = controller()
  await assert.rejects(
    runs.openConversation(prompt('one'), undefined, 'tasks'),
    /no longer be retried/,
  )
  const { id } = openingChat('tasks')
  assert.equal(runTracking(id).kind, 'admission')
  assert.equal(runTracking(id).replayBlocked, true)
  await assert.rejects(
    runs.openConversation(prompt('one'), undefined, 'tasks'),
    /no longer be retried/,
  )
  assert.equal(gateway.admissions.length, 1)

  rememberAdmission(id, {
    ...runTracking(id),
    replayBlocked: false,
    createdAt: Date.now() - 24 * 3600_000,
  })
  await assert.rejects(
    runs.openConversation(prompt('one'), undefined, 'tasks'),
    /no longer be retried/,
  )
  assert.equal(gateway.admissions.length, 1)
  runs.discardConversation(id)
  assert.equal(openingChat('tasks'), undefined)
  assert.equal(runTracking(id), undefined)
  assert.equal(runs.turnStore.getState()[id], undefined)
})

test('completed turns release their live buffers only when the matching turn is stored', async (t) => {
  storage(t)
  setupGateway(t, accepted, [
    { event: 'reasoning.available', text: 'Live-only note' },
    { event: 'tool.started', tool_call_id: 'a', tool: 'terminal', preview: 'pwd' },
    { event: 'tool.completed', tool_call_id: 'a', preview: '/workspace' },
    { event: 'run.completed', output: 'Saved reply' },
  ])
  const query = new QueryClient()
  const runs = controller(query)
  const user = { id: '1', role: 'user', text: 'Question', attachments: [] }
  const assistant = { id: '2', role: 'assistant', text: 'Saved reply' }
  const tool = {
    id: 'tool:a',
    kind: 'terminal',
    label: 'terminal',
    status: 'completed',
    input: 'pwd',
    output: '/workspace',
  }
  for (const id of ['fully-saved', 'missing-result', 'missing-overlay', 'old-reply']) {
    const baseline = id === 'old-reply' ? [user, assistant] : []
    query.setQueryData(sessionKeys.messages(id), baseline)
    assert.equal(await runs.send(id, prompt('Question')), true)
    const activity = {
      running: false,
      tools: [id === 'missing-result' ? { ...tool, output: undefined } : tool],
      thoughts: ['Live-only note'],
    }
    const history =
      id === 'fully-saved' || id === 'missing-result'
        ? [user, { ...assistant, activity }]
        : [user, assistant]
    query.setQueryData(sessionKeys.messages(id), history)
    await setImmediate()
    stopOpeningTitle(query, id)
  }
  assert.equal(runs.turnStore.getState()['fully-saved'], undefined)
  assert.deepEqual(runs.turnStore.getState()['missing-result'].tools, [tool])
  assert.deepEqual(runs.turnStore.getState()['missing-overlay'].thoughts, ['Live-only note'])
  assert.equal(runs.turnStore.getState()['old-reply'].output, 'Saved reply')
})
