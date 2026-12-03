import { addAbortListener } from 'node:events'

export class BodyTooLarge extends Error {}

export async function readBody(body, maxBytes, signal) {
  if (!body) return null
  signal.throwIfAborted()
  const reader = body.getReader()
  const cancel = () => reader.cancel().catch(() => {})
  const abortListener = addAbortListener(signal, cancel)
  const chunks = []
  let size = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      signal.throwIfAborted()
      if (done) return Buffer.concat(chunks, size)
      size += value.byteLength
      if (size > maxBytes) throw new BodyTooLarge()
      chunks.push(value)
    }
  } finally {
    abortListener[Symbol.dispose]()
    if (size > maxBytes) void cancel()
    reader.releaseLock()
  }
}

export function requestBodyLimit(maxBytes, onError) {
  return async (c, next) => {
    const request = c.req.raw
    if (Number(request.headers.get('Content-Length')) > maxBytes) {
      return onError(c, 'request_too_large', 413)
    }
    if (request.body) {
      const deadline = AbortSignal.timeout(30_000)
      const signal = AbortSignal.any([request.signal, deadline])
      try {
        c.set('requestBody', await readBody(request.body, maxBytes, signal))
      } catch (error) {
        if (request.signal.aborted) return c.body(null, 499)
        if (deadline.aborted) return onError(c, 'request_timeout', 408)
        if (error instanceof BodyTooLarge) return onError(c, 'request_too_large', 413)
        return onError(c, 'invalid_request', 400)
      }
    }
    return next()
  }
}

const decoder = new TextDecoder()

export function decodeJson(body) {
  return JSON.parse(decoder.decode(body ?? undefined))
}

export function requestJson(c) {
  try {
    return decodeJson(c.get('requestBody'))
  } catch {
    return null
  }
}
