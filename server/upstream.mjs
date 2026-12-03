import { addAbortListener } from 'node:events'
import { BodyTooLarge, decodeJson, readBody } from './http-body.mjs'

const maxResponseBytes = 32 * 1024 * 1024
const noStore = { 'Cache-Control': 'private, no-store' }
const undiciTimeouts = new Set([
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT',
])

export function upstreamUrl(base, path, search = '') {
  const target = new URL(base)
  target.pathname = target.pathname.replace(/\/+$/, '') + path
  target.search = search
  return target
}

export function isUpstreamTimeout(error) {
  return error?.name === 'TimeoutError' || undiciTimeouts.has(error?.cause?.code)
}

export function warnUpstream(service, phase, reason) {
  console.warn(`Hermes UI upstream: ${service} ${phase} ${reason}`)
}

function eventStream(body, upstream, signal, idleTimeout, service) {
  const reader = body.getReader()
  let timer
  let abortListener
  const cleanup = () => {
    clearTimeout(timer)
    abortListener[Symbol.dispose]()
  }
  return new ReadableStream({
    start(controller) {
      timer = setTimeout(() => {
        if (signal.aborted) return
        cleanup()
        warnUpstream(service, 'event stream', 'timeout')
        controller.error(new Error('Hermes event stream timed out.'))
        upstream.abort()
      }, idleTimeout).unref()
      abortListener = addAbortListener(signal, () => {
        cleanup()
        controller.close()
        void reader.cancel().catch(() => {})
      })
    },
    async pull(controller) {
      try {
        const { done, value } = await reader.read()
        if (signal.aborted) return
        if (done) {
          cleanup()
          controller.close()
        } else {
          timer.refresh()
          controller.enqueue(value)
        }
      } catch (error) {
        cleanup()
        if (!signal.aborted) {
          const timedOut = isUpstreamTimeout(error)
          warnUpstream(service, 'event stream', timedOut ? 'timeout' : 'error')
          controller.error(new Error(`Hermes event stream ${timedOut ? 'timed out' : 'failed'}.`))
        }
      }
    },
    cancel() {
      cleanup()
      upstream.abort()
      return reader.cancel().catch(() => {})
    },
  })
}

export function createRelay({
  headersTimeout = 30_000,
  responseTimeout = 60_000,
  sseIdleTimeout = 30_000,
} = {}) {
  return async (c, target, headers, body, { service = 'gateway', onlyStatus = false } = {}) => {
    const request = c.req.raw
    const started = performance.now()
    const upstream = new AbortController()
    const signal = AbortSignal.any([request.signal, upstream.signal])
    const timeout = (ms) =>
      setTimeout(
        () => upstream.abort(new DOMException('Upstream timed out.', 'TimeoutError')),
        ms,
      ).unref()
    let timer = timeout(Math.min(headersTimeout, responseTimeout))
    let phase = 'headers'
    headers.set('Accept-Encoding', 'identity')

    try {
      const response = await fetch(target, {
        method: request.method,
        headers,
        body,
        signal,
        redirect: 'manual',
      })
      if (response.status >= 300 && response.status < 400) {
        // Abort instead of waiting on a body we won't return.
        upstream.abort()
        warnUpstream(service, phase, 'unexpected redirect')
        return c.json({ error: 'Hermes returned an unexpected redirect.' }, 502, noStore)
      }
      const outgoing = new Headers(noStore)
      for (const name of [
        'Content-Type',
        'Retry-After',
        'Idempotency-Replayed',
        'X-Hermes-Session-Key',
        'X-Hermes-Session-Id',
      ]) {
        const value = response.headers.get(name)
        if (value) outgoing.set(name, value)
      }
      const statusOnly = onlyStatus && response.ok
      if (
        !statusOnly &&
        response.body &&
        /^text\/event-stream(?:\s*;|$)/i.test(outgoing.get('Content-Type') ?? '')
      ) {
        outgoing.set('Cache-Control', 'private, no-store, no-transform')
        outgoing.set('X-Accel-Buffering', 'no')
        return new Response(eventStream(response.body, upstream, signal, sseIdleTimeout, service), {
          status: response.status,
          headers: outgoing,
        })
      }

      phase = 'body'
      clearTimeout(timer)
      timer = timeout(Math.max(0, responseTimeout - (performance.now() - started)))
      // Finish ordinary replies before committing the downstream status so a stalled
      // or truncated body can still be reported as a gateway failure.
      const bytes = await readBody(response.body, maxResponseBytes, signal)
      if (statusOnly) {
        const { running, exit_code } = decodeJson(bytes)
        return c.json({ running, exit_code }, 200, { 'Cache-Control': 'no-store' })
      }
      return new Response(bytes, { status: response.status, headers: outgoing })
    } catch (error) {
      if (request.signal.aborted) return c.body(null, 499)
      if (isUpstreamTimeout(signal.reason) || isUpstreamTimeout(error)) {
        warnUpstream(service, phase, 'timeout')
        return c.json({ error: 'Hermes timed out.' }, 504, noStore)
      }
      warnUpstream(service, phase, error instanceof BodyTooLarge ? 'too large' : 'error')
      return c.json({ error: 'Hermes is unreachable.' }, 502, noStore)
    } finally {
      clearTimeout(timer)
    }
  }
}
