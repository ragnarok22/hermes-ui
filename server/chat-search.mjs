import { createHash } from 'node:crypto'
import { readAttachmentHistory } from '../shared/chat-attachment-history.ts'
import { chatSearchMaxLength } from '../shared/chat-search.ts'
import {
  contentText,
  messageToolCalls,
  nextTranscriptOffset,
  transcriptPagePath,
} from '../shared/chat-transcript.ts'
import { decodeJson, readBody, requestJson } from './http-body.mjs'
import { upstreamUrl } from './upstream.mjs'

const batchSize = 8
const noStore = { 'Cache-Control': 'private, no-store' }
const space = /\s+/g

function snippet(text, pattern) {
  const normalized = text.replace(space, ' ').trim()
  const hit = pattern.exec(normalized)
  if (!hit) return
  const start = Math.max(0, hit.index - 64)
  const endOfMatch = hit.index + hit[0].length
  const end = Math.min(normalized.length, endOfMatch + 100)
  return {
    before: (start ? '…' : '') + normalized.slice(start, hit.index),
    match: hit[0],
    after: normalized.slice(endOfMatch, end) + (end < normalized.length ? '…' : ''),
  }
}

function messageResults(rows, chat, messageOffset, pattern) {
  const results = []
  for (const row of rows) {
    const { id, role, display_kind } = row
    if (
      display_kind === 'hidden' ||
      (typeof id !== 'string' && typeof id !== 'number') ||
      (role !== 'user' && role !== 'assistant') ||
      (role === 'assistant' && messageToolCalls(row.tool_calls).length)
    )
      continue
    const text = contentText(row.content)
    const match = snippet(role === 'user' ? readAttachmentHistory(text).text : text, pattern)
    if (match)
      results.push({ ...chat, kind: role, messageId: String(id), messageOffset, snippet: match })
  }
  return results
}

class GatewayError extends Error {
  constructor(status) {
    super('Could not read the Hermes history.')
    this.status = status
  }
}

async function gatewayPage(connection, path, search, signal, allowMissing = false) {
  const response = await fetch(upstreamUrl(connection.url, path, search), {
    headers: { Authorization: `Bearer ${connection.key}`, Accept: 'application/json' },
    redirect: 'error',
    signal,
  })
  if (!response.ok) {
    await response.body?.cancel()
    if (allowMissing && response.status === 404) return { data: [] }
    throw new GatewayError(response.status)
  }
  const page = decodeJson(await readBody(response.body, 32 * 1024 * 1024, signal))
  if (!Array.isArray(page?.data)) throw new GatewayError(502)
  return page
}

function isOffset(value) {
  return Number.isSafeInteger(value) && value >= 0
}

export async function searchChats(c) {
  const payload = requestJson(c)
  const query = typeof payload?.query === 'string' ? payload.query.trim().replace(space, ' ') : ''
  const { sessionOffset = 0, sessionIndex = 0, previousWindow } = payload?.cursor ?? {}
  let { messageOffset = 0 } = payload?.cursor ?? {}
  if (
    !query ||
    query.length > chatSearchMaxLength ||
    !isOffset(sessionOffset) ||
    !isOffset(sessionIndex) ||
    !isOffset(messageOffset) ||
    (previousWindow !== undefined && !/^[a-f0-9]{64}$/.test(previousWindow))
  )
    return c.json({ error: 'Invalid chat search.' }, 400, noStore)

  const pattern = new RegExp(RegExp.escape(query), 'iu')
  const connection = c.get('hermesConnection')
  const requestSignal = c.req.raw.signal
  const deadline = AbortSignal.timeout(25_000)
  const unfinished = new AbortController()
  const signal = AbortSignal.any([requestSignal, deadline, unfinished.signal])
  try {
    const page = await gatewayPage(
      connection,
      '/api/sessions',
      new URLSearchParams({ limit: String(batchSize), offset: String(sessionOffset) }),
      signal,
    )
    const window = page.data.slice(0, batchSize)
    const windowKey = createHash('sha256')
      .update(JSON.stringify(window.map(({ id }) => id)))
      .digest('hex')
    // Search backfilled pins on the first page. Later pages can repeat those
    // pins even after the ordinary history has been exhausted.
    if (
      (page.offset !== undefined && page.offset !== sessionOffset) ||
      previousWindow === windowKey
    )
      return c.json({ results: [] }, 200, noStore)

    const sessions = sessionOffset === 0 ? page.data : window
    const results = []
    let index = sessionIndex
    let reads = 0
    let prefetched

    async function readTranscript(session, offset) {
      reads++
      try {
        const [path, search] = transcriptPagePath(session.id, offset).split('?')
        return { transcript: await gatewayPage(connection, path, search, signal, true) }
      } catch (error) {
        // A prefetched failure matters only if the scan reaches that conversation.
        return { error }
      }
    }

    async function scanNext() {
      if (index >= sessions.length || results.length >= 40) return
      const usePrefetch = prefetched?.index === index
      if (!usePrefetch && reads >= batchSize) return
      signal.throwIfAborted()
      const session = sessions[index]
      const current = usePrefetch ? prefetched.read : readTranscript(session, messageOffset)
      if (usePrefetch) prefetched = undefined
      // The next page of this transcript depends on its response, but the next
      // conversation's first page can start now. Count both against the read budget.
      if (!prefetched && reads < batchSize && index + 1 < sessions.length) {
        prefetched = { index: index + 1, read: readTranscript(sessions[index + 1], 0) }
      }

      const outcome = await current
      if ('error' in outcome) throw outcome.error
      const { transcript } = outcome
      const chat = {
        sessionId: session.id,
        title: session.title || session.preview || 'Conversation',
      }
      const matches = messageResults(transcript.data, chat, messageOffset, pattern)
      results.push(...matches)
      if (!messageOffset && !matches.length) {
        const title = session.title && snippet(session.title, pattern)
        const preview = session.preview && snippet(session.preview, pattern)
        if (title) results.push({ ...chat, kind: 'title', snippet: title })
        else if (preview) results.push({ ...chat, kind: 'preview', snippet: preview })
      }
      const nextOffset = nextTranscriptOffset(transcript, messageOffset)
      if (nextOffset === undefined) {
        index++
        messageOffset = 0
      } else {
        messageOffset = nextOffset
      }
      return scanNext()
    }

    await scanNext()
    let next
    if (index < sessions.length)
      next = { sessionOffset, sessionIndex: index, messageOffset, previousWindow }
    else if (window.length === batchSize || (window.length > 0 && page.has_more))
      next = {
        sessionOffset: sessionOffset + batchSize,
        messageOffset: 0,
        previousWindow: windowKey,
      }
    return c.json({ results, next }, 200, noStore)
  } catch (error) {
    if (requestSignal.aborted) return c.body(null, 499)
    if (deadline.aborted) return c.json({ error: 'Chat search timed out.' }, 504, noStore)
    const status =
      error instanceof GatewayError && [401, 403, 429, 503, 504].includes(error.status)
        ? error.status
        : 502
    return c.json({ error: 'Could not search the Hermes history.' }, status, noStore)
  } finally {
    unfinished.abort()
  }
}
