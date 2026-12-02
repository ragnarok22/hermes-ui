import Markdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { CodeBlock } from './code-block'

const components: Components = {
  pre({ node, children, ...props }) {
    const code = node?.children[0]

    if (code?.type === 'element' && code.tagName === 'code') {
      const classes = code.properties.className
      const languageClass = Array.isArray(classes)
        ? classes.find((value): value is string => (
          typeof value === 'string' && value.startsWith('language-')
        ))
        : undefined
      const content = code.children[0]

      if (languageClass && content?.type === 'text') {
        return <CodeBlock code={content.value} language={languageClass.slice('language-'.length)} />
      }
    }

    return <pre {...props}>{children}</pre>
  },
}

export function ResponseMarkdown({ text }: { text: string }) {
  return (
    <div className="prose max-w-none break-words dark:prose-invert">
      <Markdown components={components} remarkPlugins={[remarkGfm]} skipHtml>
        {text}
      </Markdown>
    </div>
  )
}
