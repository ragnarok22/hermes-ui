import { Fragment, useEffect, useState } from 'react'
import { cn } from '@/lib/utils'
import { CopyControl } from './copy-control'
import type { BundledLanguage, TokensResult } from 'shiki/bundle/web'

type CodeBlockProps = {
  code: string
  language: string
  label?: string
  compact?: boolean
}

type Highlight = CodeBlockProps & { result: TokensResult }

async function highlightCode(code: string, language: string) {
  const { bundledLanguages, codeToTokens } = await import('shiki/bundle/web')

  if (Object.hasOwn(bundledLanguages, language)) {
    return codeToTokens(code, { lang: language as BundledLanguage, theme: 'github-dark' })
  }
}

export function CodeBlock({ code, language, label, compact }: CodeBlockProps) {
  const [highlight, setHighlight] = useState<Highlight>()

  useEffect(() => {
    if (language === 'text') return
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

  const result =
    highlight?.code === code && highlight.language === language ? highlight.result : undefined

  return (
    <div
      className={cn(
        'not-prose min-w-0 overflow-hidden rounded-2xl border border-transparent bg-muted/70',
        compact && 'rounded-lg',
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border/50 px-3 py-1 text-xs text-muted-foreground">
        <span>{label ?? (language === 'text' ? 'Code' : language)}</span>
        <CopyControl text={code} label={label ? `Copy ${label.toLowerCase()}` : 'Copy code'} />
      </div>
      <pre
        tabIndex={compact ? 0 : undefined}
        className={cn(
          'm-0 overflow-x-auto rounded-none bg-transparent p-3 font-mono text-[13px] text-foreground',
          compact && 'max-h-64 overflow-auto text-xs whitespace-pre-wrap wrap-anywhere',
        )}
        style={{ backgroundColor: result?.bg, color: result?.fg }}
      >
        <code className={`language-${language}`}>
          {result
            ? result.tokens.map((line, lineIndex) => (
                <Fragment key={lineIndex}>
                  {lineIndex > 0 && '\n'}
                  {line.map((token) => (
                    <span key={token.offset} style={{ color: token.color }}>
                      {token.content}
                    </span>
                  ))}
                </Fragment>
              ))
            : code}
        </code>
      </pre>
    </div>
  )
}
