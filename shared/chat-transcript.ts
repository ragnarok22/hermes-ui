export type WireMessage = {
  id: number | string
  role: string
  content: unknown
  tool_calls?: unknown
  tool_call_id?: string | number | null
  tool_name?: string | null
  reasoning?: string | null
  reasoning_content?: string | null
  display_kind?: string
}

export function contentText(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .flatMap((part: unknown) =>
      part &&
      typeof part === 'object' &&
      'type' in part &&
      part.type === 'text' &&
      'text' in part &&
      typeof part.text === 'string'
        ? [part.text]
        : [],
    )
    .join('\n')
}

export function messageToolCalls(value: unknown) {
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value)
    } catch {
      return []
    }
  }
  if (!Array.isArray(value)) return []
  return value.flatMap((call: unknown, position) => {
    if (!call || typeof call !== 'object' || !('function' in call)) return []
    const fn = call.function
    if (!fn || typeof fn !== 'object' || !('name' in fn) || typeof fn.name !== 'string') return []
    return [
      {
        call: call as Record<string, unknown>,
        name: fn.name,
        args: 'arguments' in fn ? fn.arguments : undefined,
        position,
      },
    ]
  })
}

export type TranscriptPage = {
  data: WireMessage[]
  pagination?: { limit: number; offset: number; returned: number }
}

export function transcriptPagePath(id: string, offset: number): `/api/sessions/${string}` {
  return `/api/sessions/${encodeURIComponent(id)}/messages?inline_images=false&include_compacted=true&order=oldest&limit=100&offset=${offset}`
}

export function nextTranscriptOffset(page: TranscriptPage, offset: number) {
  const { pagination } = page
  if (pagination?.offset === offset && pagination.limit > 0 && page.data.length >= pagination.limit)
    return offset + pagination.limit
}
