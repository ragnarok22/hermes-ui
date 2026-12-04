const titleSuffix = ' - Hermes UI'

export const homePageTitle = `Web interface for Hermes Agent${titleSuffix}`

export function conversationPageTitle(title?: string | null) {
  return `${title?.trim() || 'Conversation'}${titleSuffix}`
}

export function isConversationPath(pathname: string) {
  return /^(?:\/p\/[a-z0-9][a-z0-9_-]{0,63})?\/c\/[^/]+\/?$/i.test(pathname)
}

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}

export function renderPageMetadata(
  html: string,
  {
    pathname = '/',
    origin,
    base = '/',
  }: { pathname?: string; origin?: string; base?: string } = {},
) {
  const isConversation =
    pathname.startsWith(base) && isConversationPath(`/${pathname.slice(base.length)}`)
  const title = isConversation ? conversationPageTitle() : homePageTitle
  const description = isConversation
    ? 'Open this conversation in Hermes UI. Access to the instance is required.'
    : 'Chat with your Hermes Agent, revisit conversations, browse skills, and manage scheduled tasks.'
  const imageAlt = 'Hermes UI mascot beside the Hermes UI wordmark'
  const imagePath = `${base}social-preview.jpg`
  const imageUrl = origin ? new URL(imagePath, origin).href : imagePath
  const pageUrl = origin ? new URL(origin) : undefined
  if (pageUrl) pageUrl.pathname = pathname === `${base}index.html` ? base : pathname

  const tags = [
    '<!-- page-metadata -->',
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}" />`,
    '<meta property="og:type" content="website" />',
    '<meta property="og:site_name" content="Hermes UI" />',
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(description)}" />`,
    ...(pageUrl ? [`<meta property="og:url" content="${escapeHtml(pageUrl.href)}" />`] : []),
    `<meta property="og:image" content="${escapeHtml(imageUrl)}" />`,
    '<meta property="og:image:type" content="image/jpeg" />',
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    `<meta property="og:image:alt" content="${escapeHtml(imageAlt)}" />`,
    '<meta name="twitter:card" content="summary_large_image" />',
    `<meta name="twitter:title" content="${escapeHtml(title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(description)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(imageUrl)}" />`,
    `<meta name="twitter:image:alt" content="${escapeHtml(imageAlt)}" />`,
    '<!-- /page-metadata -->',
  ]
  return html.replace(/<!-- page-metadata -->[\s\S]*?<!-- \/page-metadata -->/, () =>
    tags.join('\n    '),
  )
}
