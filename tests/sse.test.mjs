import assert from 'node:assert/strict'
import test from 'node:test'
import { readSse } from '../src/api/sse.ts'

test('resumes at the cursor and dispatches frames across split SSE line endings', async (t) => {
  t.mock.method(globalThis, 'fetch', async (path, { headers }) => {
    assert.equal(path, '/hermes/v1/runs/fixture/events')
    assert.equal(headers.get('Accept'), 'text/event-stream')
    assert.equal(headers.get('Last-Event-ID'), '42')
    const encode = new TextEncoder()
    const body = new ReadableStream({
      start(controller) {
        for (const chunk of [
          ': keepalive\r\nid: 43\r\nevent: message.delta\r\ndata: first\r',
          '\n',
          '\n',
          'id: 44\nevent: run.completed\ndata: second\n\n',
        ]) {
          controller.enqueue(encode.encode(chunk))
        }
        controller.close()
      },
    })
    return new Response(body, { headers: { 'Content-Type': 'text/event-stream' } })
  })

  const events = await Array.fromAsync(
    readSse('/v1/runs/fixture/events', new AbortController().signal, '42'),
  )
  assert.deepEqual(events, [
    { id: '43', event: 'message.delta', data: 'first' },
    { id: '44', event: 'run.completed', data: 'second' },
  ])
})

test('retains a fragmented data line across chunks and joins multiline data', async (t) => {
  const payload = 'x'.repeat(16_000)
  t.mock.method(globalThis, 'fetch', async () => {
    const encoder = new TextEncoder()
    const body = new ReadableStream({
      start(controller) {
        for (const chunk of [
          'id: 12\nevent: tool.completed\nda',
          'ta: ',
          payload,
          payload,
          '\r',
          '\ndata: next line\r\n\r',
          '\ndata: another event\n\n',
        ]) {
          controller.enqueue(encoder.encode(chunk))
        }
        controller.close()
      },
    })
    return new Response(body, { headers: { 'Content-Type': 'text/event-stream' } })
  })

  const events = await Array.fromAsync(
    readSse('/v1/runs/fixture/events', new AbortController().signal),
  )
  assert.deepEqual(events, [
    { id: '12', event: 'tool.completed', data: `${payload}${payload}\nnext line` },
    { id: undefined, event: 'message', data: 'another event' },
  ])
})
