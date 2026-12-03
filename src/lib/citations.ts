import type { Element, ElementContent, Root, RootContent } from 'hast'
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
  if (type === 'source-url' && typeof sourceId === 'string' && sourceId && typeof url === 'string')
    return webSource(sourceId, url, title)
}

export function citationHostname(url: string) {
  return new URL(url).hostname.replace(/^www\./, '')
}

function webSource(id: string, url: string, title: unknown): CitationSource | undefined {
  try {
    const destination = new URL(url)
    if (destination.protocol !== 'http:' && destination.protocol !== 'https:') return
    if (destination.username || destination.password) return
    return {
      id,
      url: destination.href,
      title: typeof title === 'string' ? title.trim() || undefined : undefined,
    }
  } catch {
    return
  }
}

function linkedCitation({ children, properties }: Element) {
  const { href, title } = properties
  const [label] = children
  if (typeof href !== 'string' || children.length !== 1 || label.type !== 'text') return

  const source = webSource(href, href, title)
  if (
    source &&
    label.value
      .trim()
      .toLowerCase()
      .replace(/^www\./, '') === citationHostname(source.url)
  )
    return source
}

function citationNode(sources: CitationSource[], unavailable = 0): Element {
  return {
    type: 'element',
    tagName: 'span',
    properties: {},
    children: [],
    data: { citation: { sources, unavailable } },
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
    nodes.push(citationNode(sources, ids.size - sources.length))
    offset = match.index + match[0].length
  }
  if (offset < text.length) nodes.push({ type: 'text', value: text.slice(offset) })
  return nodes
}

export function rehypeCitations(sources?: readonly CitationSource[]) {
  const sourcesById = new Map(sources?.map((source) => [source.id, source]))

  function transformChildren<Node extends RootContent>(
    children: Node[],
  ): (Node | ElementContent)[] {
    const result: (Node | ElementContent)[] = []
    for (const [index, node] of children.entries()) {
      if (node.type === 'element' && node.tagName === 'a') {
        // Hermes also writes citations as ([hostname](url)). Leave ordinary links in place.
        const before = result.at(-1)
        const after = children[index + 1]
        if (
          before?.type === 'text' &&
          before.value.endsWith('(') &&
          after?.type === 'text' &&
          after.value.startsWith(')')
        ) {
          const source = linkedCitation(node)
          if (source) {
            before.value = before.value.slice(0, -1)
            after.value = after.value.slice(1)
            result.push(citationNode([source]))
            continue
          }
        }
      } else if (node.type === 'element' && !['code', 'pre'].includes(node.tagName)) {
        node.children = transformChildren(node.children)
      } else if (node.type === 'text' && node.value.includes(citationStart)) {
        result.push(...citationNodes(node.value, sourcesById))
        continue
      }
      result.push(node)
    }
    return result
  }

  return (tree: Root) => {
    tree.children = transformChildren(tree.children)
  }
}
