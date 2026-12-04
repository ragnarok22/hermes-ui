import { upstreamUrl } from './upstream.mjs'

export const defaultProfile = 'default'
const profileSuffix = /\/p\/([a-z0-9][a-z0-9_-]{0,63})\/*$/
export const validProfile = (value) =>
  typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,63}$/.test(value)

export function splitGatewayUrl(url) {
  const match = url.pathname.match(profileSuffix)
  if (!match) return { base: url, profile: defaultProfile }
  const base = new URL(url)
  base.pathname = url.pathname.slice(0, match.index)
  return { base, profile: match[1] }
}

export function namedProfileUrl(base, id) {
  return upstreamUrl(base, `/p/${id}`)
}

export function profileConnection(config, id) {
  if (!config.url) return
  const { base, profile } = splitGatewayUrl(config.url)
  if (config.key && (id === undefined || id === profile)) {
    return { url: config.url, key: config.key, id: profile }
  }
  const key = id && config.profileKeys?.get(id)
  if (key) {
    return { url: namedProfileUrl(base, id), key, id }
  }
}

export function configuredProfiles(config) {
  if (!config.url) return []
  const legacy = profileConnection(config)
  return [...new Set([...(legacy ? [legacy.id] : []), ...(config.profileKeys?.keys() ?? [])])]
}

export function setupStatus(config) {
  const profiles = configuredProfiles(config)
  if (profiles.length) {
    return { configured: true, profiles, legacyProfile: profileConnection(config)?.id }
  }
  return {
    configured: false,
    needsUrl: !config.url,
    needsKey: !config.key,
    legacyProfile: config.url && splitGatewayUrl(config.url).profile,
  }
}
