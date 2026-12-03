import assert from 'node:assert/strict'
import { test } from 'node:test'
import { renderPageMetadata } from '../shared/page-metadata.ts'

const template = '<head><!-- page-metadata --><!-- /page-metadata --></head>'
const origin = 'https://ui.example.test'

test('renders a conversation card for the requested URL with a generic title', () => {
  const builtHtml = renderPageMetadata(template)
  const pathname = '/c/api_example&draft'
  const html = renderPageMetadata(builtHtml, { origin, pathname })

  assert.match(html, /<title>Conversation - Hermes UI<\/title>/)
  assert.match(html, /property="og:title" content="Conversation - Hermes UI"/)
  assert.match(
    html,
    /property="og:url" content="https:\/\/ui\.example\.test\/c\/api_example&amp;draft"/,
  )
  assert.match(
    html,
    /property="og:image" content="https:\/\/ui\.example\.test\/social-preview\.jpg"/,
  )
  assert.match(html, /name="twitter:card" content="summary_large_image"/)
  assert.equal(html.match(/property="og:title"/g)?.length, 1)
})

test('uses the home card and normalizes the index document URL', () => {
  const html = renderPageMetadata(template, { origin, pathname: '/index.html' })

  assert.match(html, /<title>Web interface for Hermes Agent - Hermes UI<\/title>/)
  assert.match(html, /property="og:url" content="https:\/\/ui\.example\.test\/"/)
})
