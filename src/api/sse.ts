import { ApiError, hermesFetch } from './client.ts'

export type SseMessage = { id?: string; event: string; data: string }

export async function* readSse(
  path: `/${string}`,
  signal: AbortSignal,
  lastId?: string,
  profile?: string,
): AsyncGenerator<SseMessage> {
  const headers = new Headers({ Accept: 'text/event-stream' })
  if (lastId !== undefined) headers.set('Last-Event-ID', lastId)
  // Hermes sends a keepalive every ten seconds, even during long tool calls.
  const idle = new AbortController()
  const abortIdle = () => idle.abort(new ApiError('The Hermes stream stopped responding.', 502))
  let timer = setTimeout(abortIdle, 35_000)
  let reader: ReadableStreamDefaultReader<string> | undefined
  let pending = ''
  let event = 'message'
  let id: string | undefined
  let skipLineFeed = false
  let data: string[] = []

  try {
    const response = await hermesFetch(path, {
      profile,
      headers,
      signal: AbortSignal.any([signal, idle.signal]),
    })
    if (!response.body || !response.headers.get('Content-Type')?.startsWith('text/event-stream')) {
      throw new ApiError('Hermes did not return an SSE stream.', 502)
    }
    reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
    while (true) {
      const { value, done } = await reader.read()
      if (done) return
      clearTimeout(timer)
      timer = setTimeout(abortIdle, 35_000)

      // Handle CR, LF and CRLF even when the delimiter crosses a chunk boundary.
      const normalized: string = skipLineFeed && value.startsWith('\n') ? value.slice(1) : value
      if (value.length) skipLineFeed = value.endsWith('\r')
      const lines = normalized.replace(/\r\n?/g, '\n').split('\n')
      const tail = lines.pop() ?? ''
      // Only scan the incoming chunk; a fragmented line may already be large.
      if (!lines.length) {
        pending += tail
        continue
      }
      lines[0] = pending + lines[0]
      pending = tail
      for (const line of lines) {
        if (!line) {
          if (data.length > 0) yield { id, event, data: data.join('\n') }
          event = 'message'
          id = undefined
          data = []
        } else if (!line.startsWith(':')) {
          const colon = line.indexOf(':')
          const field = colon < 0 ? line : line.slice(0, colon)
          const value = colon < 0 ? '' : line.slice(colon + 1).replace(/^ /, '')
          if (field === 'data') data.push(value)
          if (field === 'event') event = value || 'message'
          if (field === 'id' && !value.includes('\0')) id = value
        }
      }
    }
  } finally {
    clearTimeout(timer)
    await reader?.cancel().catch(() => undefined)
    reader?.releaseLock()
  }
}
