import { Fragment, useEffect, useState } from 'react'
import type { BundledLanguage, TokensResult } from 'shiki/bundle/web'

type CodeBlockProps = {
  code: string
  language: string
}

type Highlight = CodeBlockProps & { result: TokensResult }

async function highlightCode(code: string, language: string) {
  const { bundledLanguages, codeToTokens } = await import('shiki/bundle/web')

  if (Object.hasOwn(bundledLanguages, language)) {
    return codeToTokens(code, { lang: language as BundledLanguage, theme: 'github-dark' })
  }
}

export function CodeBlock({ code, language }: CodeBlockProps) {
  const [highlight, setHighlight] = useState<Highlight>()

  useEffect(() => {
    let active = true

    void highlightCode(code, language)
      .then((result) => {
        if (active && result) setHighlight({ code, language, result })
      })
      .catch(() => {
        // Keep the plain code readable if highlighting fails to load.
      })

    return () => {
      active = false
    }
  }, [code, language])

  const result = highlight?.code === code && highlight.language === language
    ? highlight.result
    : undefined

  return (
    <pre style={{ backgroundColor: result?.bg, color: result?.fg }}>
      <code className={`language-${language}`}>
        {result ? result.tokens.map((line, lineIndex) => (
          <Fragment key={lineIndex}>
            {lineIndex > 0 && '\n'}
            {line.map((token) => (
              <span key={token.offset} style={{ color: token.color }}>
                {token.content}
              </span>
            ))}
          </Fragment>
        )) : code}
      </code>
    </pre>
  )
}
