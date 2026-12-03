import type { ElementContent, Root, RootContent } from 'hast'
import type { CitationSource } from './chat-types.ts'

declare module 'hast' {
  interface ElementData {
    citation?: { sources: CitationSource[]; unavailable: number }
  }
}

const citationStart = '\uE200'
const citationSeparator = '\uE202'
const citationPrefix = `${citationStart}cite${citationSeparator}`
const citationPattern = /\uE200cite\uE202([\w-]+(?:\uE202[\w-]+)*)\uE201/g
const partialCitationIds = /^[\w\uE202-]*$/

export function readCitationSource(part: Record<string, unknown>): CitationSource | undefined {
  const { type, sourceId, url, title } = part
  if (type !== 'source-url' || typeof sourceId !== 'string' || !sourceId || typeof url !== 'string')
    return

  try {
    const destination = new URL(url)
    if (destination.protocol !== 'http:' && destination.protocol !== 'https:') return
    if (destination.username || destination.password) return
    return {
      id: sourceId,
      url: destination.href,
      title: typeof title === 'string' ? title.trim() || undefined : undefined,
    }
  } catch {
    return
  }
}

function omitPartialCitation(text: string) {
  const start = text.lastIndexOf(citationStart)
  if (start < 0) return text
  const tail = text.slice(start)
  if (
    citationPrefix.startsWith(tail) ||
    (tail.startsWith(citationPrefix) && partialCitationIds.test(tail.slice(citationPrefix.length)))
  ) {
    return text.slice(0, start)
  }
  return text
}

function citationNodes(value: string, sourcesById: ReadonlyMap<string, CitationSource>) {
  const text = omitPartialCitation(value)
  const nodes: ElementContent[] = []
  let offset = 0
  for (const match of text.matchAll(citationPattern)) {
    if (match.index > offset) {
      nodes.push({ type: 'text', value: text.slice(offset, match.index) })
    }
    const ids = new Set(match[1].split(citationSeparator))
    const sources: CitationSource[] = []
    for (const id of ids) {
      const source = sourcesById.get(id)
      if (source) sources.push(source)
    }
    nodes.push({
      type: 'element',
      tagName: 'span',
      properties: {},
      children: [],
      data: { citation: { sources, unavailable: ids.size - sources.length } },
    })
    offset = match.index + match[0].length
  }
  if (offset < text.length) nodes.push({ type: 'text', value: text.slice(offset) })
  return nodes
}

export function rehypeCitations(sources?: readonly CitationSource[]) {
  const sourcesById = new Map(sources?.map((source) => [source.id, source]))

  function transform<Node extends RootContent>(node: Node): (Node | ElementContent)[] {
    if (node.type === 'text' && node.value.includes(citationStart)) {
      return citationNodes(node.value, sourcesById)
    }
    if (node.type === 'element' && !['a', 'code', 'pre'].includes(node.tagName)) {
      node.children = node.children.flatMap(transform)
    }
    return [node]
  }

  return (tree: Root) => {
    tree.children = tree.children.flatMap(transform)
  }
}
