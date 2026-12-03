import Markdown, { type Components } from 'react-markdown'
import { Link } from 'react-router-dom'
import remarkBreaks from 'remark-breaks'
import remarkGfm from 'remark-gfm'
import type { CitationSource } from '@/lib/chat-types'
import { rehypeCitations } from '@/lib/citations'
import { InlineCitation } from './chat/inline-citation'
import { CodeBlock } from './code-block'

function isExternalWebLink(href: string) {
  try {
    const url = new URL(href, window.location.href)
    return (
      (url.protocol === 'https:' || url.protocol === 'http:') &&
      url.origin !== window.location.origin
    )
  } catch {
    return false
  }
}

const components: Components = {
  a({ href, children }) {
    if (href && isExternalWebLink(href)) {
      return (
        <a href={href} target="_blank" rel="noopener noreferrer">
          {children}
        </a>
      )
    }
    if (href?.startsWith('/') && !href.startsWith('//')) return <Link to={href}>{children}</Link>
    return <a href={href}>{children}</a>
  },
  span({ node, ...props }) {
    const citation = node?.data?.citation
    return citation ? <InlineCitation {...citation} /> : <span {...props} />
  },
  table({ node: _node, children, ...props }) {
    return (
      <div className="overflow-x-auto">
        <table {...props}>{children}</table>
      </div>
    )
  },
  pre({ node, children, ...props }) {
    const code = node?.children[0]

    if (code?.type === 'element' && code.tagName === 'code') {
      const classes = code.properties.className
      const languageClass = Array.isArray(classes)
        ? classes.find(
            (value): value is string => typeof value === 'string' && value.startsWith('language-'),
          )
        : undefined
      const content = code.children[0]

      if (content?.type === 'text') {
        return (
          <CodeBlock
            code={content.value}
            language={languageClass?.slice('language-'.length) ?? 'text'}
          />
        )
      }
    }

    return <pre {...props}>{children}</pre>
  },
}

export function ResponseMarkdown({ text, sources }: { text: string; sources?: CitationSource[] }) {
  return (
    <div className="prose min-w-0 max-w-none [overflow-wrap:anywhere] prose-p:my-0 prose-p:leading-[1.65] prose-p:[&+p]:mt-3 prose-code:rounded-md prose-code:bg-muted prose-code:px-1 prose-code:font-normal prose-code:before:content-none prose-code:after:content-none dark:prose-invert">
      <Markdown
        components={components}
        remarkPlugins={[remarkGfm, remarkBreaks]}
        rehypePlugins={[[rehypeCitations, sources]]}
        skipHtml
      >
        {text}
      </Markdown>
    </div>
  )
}
