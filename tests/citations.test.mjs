import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import Markdown from 'react-markdown'
import remarkBreaks from 'remark-breaks'
import remarkGfm from 'remark-gfm'
import { readChatHistory } from '../src/lib/chat-history.ts'
import { rehypeCitations } from '../src/lib/citations.ts'

function citation(...ids) {
  return `\uE200cite\uE202${ids.join('\uE202')}\uE201`
}

function render(text, sources) {
  const citations = []
  const html = renderToStaticMarkup(
    createElement(
      Markdown,
      {
        remarkPlugins: [remarkGfm, remarkBreaks],
        rehypePlugins: [[rehypeCitations, sources]],
        components: {
          span({ node }) {
            citations.push(node.data.citation)
            return createElement('span', null, 'Citation')
          },
        },
      },
      text,
    ),
  )
  return { html, citations }
}

test('replaces legacy markers in prose and tables while preserving code and links', () => {
  const marker = citation('turn792584view0', 'turn377277view0')
  const { html, citations } = render(
    [
      `**Compare plans.** ${marker} [Pricing](https://example.com/pricing)`,
      '',
      '| Plan | Price |',
      '| --- | --- |',
      `| A | $10${marker} |`,
      '',
      `Example: \`${marker}\``,
      '',
      '```text',
      marker,
      '```',
    ].join('\n'),
  )
  assert.deepEqual(citations, [
    { sources: [], unavailable: 2 },
    { sources: [], unavailable: 2 },
  ])
  assert.ok(html.includes('<strong>Compare plans.</strong> <span>Citation</span>'))
  assert.ok(html.includes('<td>$10<span>Citation</span></td>'))
  assert.ok(html.includes('<a href="https://example.com/pricing">Pricing</a>'))
  assert.ok(html.includes(`<code>${marker}</code>`))
  assert.ok(html.includes(`<code class="language-text">${marker}\n</code>`))
})

test('keeps partial markers out of streamed Markdown until they are complete', () => {
  const sentence = 'This result has a citation.'
  const marker = citation('turn977033view0', 'turn377277view4')
  for (let end = 1; end < marker.length; end++) {
    assert.deepEqual(render(sentence + marker.slice(0, end)), {
      html: `<p>${sentence}</p>`,
      citations: [],
    })
  }
  const { html, citations } = render(sentence + marker + ' Next sentence.')
  assert.equal(html, `<p>${sentence}<span>Citation</span> Next sentence.</p>`)
  assert.deepEqual(citations, [{ sources: [], unavailable: 2 }])
})

test('turns parenthesized hostname links into citations without changing ordinary links', () => {
  const url = 'https://www.example.com/history/2026'
  const { html, citations } = render(
    [
      `Steam data. ([example.com](${url} "Monthly player counts")) More context.`,
      '',
      `[example.com](${url}) ([View the data](${url})) ([other.example](${url}))`,
    ].join('\n'),
  )
  assert.deepEqual(citations, [
    { sources: [{ id: url, url, title: 'Monthly player counts' }], unavailable: 0 },
  ])
  assert.ok(html.includes('<p>Steam data. <span>Citation</span> More context.</p>'))
  assert.ok(html.includes(`<a href="${url}">example.com</a>`))
  assert.ok(html.includes(`(<a href="${url}">View the data</a>)`))
  assert.ok(html.includes(`(<a href="${url}">other.example</a>)`))
})

test('keeps adjacent lines readable with an inline citation on the last line', () => {
  const url = 'https://example.com/history'
  const { html, citations } = render(
    `Enero — 100\nFebrero — 200\nMarzo — 300 ([example.com](${url}))`,
  )

  assert.equal(
    html,
    '<p>Enero — 100<br/>\nFebrero — 200<br/>\nMarzo — 300 <span>Citation</span></p>',
  )
  assert.equal(citations[0].sources[0].url, url)
})

test('resolves only the matching sources from a saved message and rejects unsafe URLs', () => {
  const marker = citation('found', 'unsafe', 'missing', 'found')
  const text = `Comparison. ${marker}`
  const [answer, legacyAnswer] = readChatHistory([
    {
      id: 1,
      role: 'assistant',
      content: [
        { type: 'source-url', sourceId: 'unrelated', url: 'https://unrelated.example/' },
        { type: 'text', text },
        { type: 'source-url', sourceId: 'unsafe', url: 'javascript:alert(1)' },
        { type: 'source-url', sourceId: 'found', url: 'https://example.com/', title: 'Pricing' },
      ],
    },
    { id: 2, role: 'assistant', content: text },
  ])

  assert.deepEqual(render(answer.text, answer.sources).citations, [
    {
      sources: [{ id: 'found', url: 'https://example.com/', title: 'Pricing' }],
      unavailable: 2,
    },
  ])
  assert.deepEqual(render(legacyAnswer.text, legacyAnswer.sources).citations, [
    { sources: [], unavailable: 3 },
  ])
})
