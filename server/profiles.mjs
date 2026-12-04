import { upstreamUrl } from './upstream.mjs'

export const defaultProfile = 'default'
const profileSuffix = /\/p\/([a-z0-9][a-z0-9_-]{0,63})\/*$/
export const validProfile = (value) =>
  typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,63}$/.test(value)

function gatewayBase(url, match) {
  if (!match) return url
  const base = new URL(url)
  base.pathname = url.pathname.slice(0, match.index)
  return base
}

export function splitGatewayUrl(url) {
  const match = profileSuffix.exec(url.pathname)
  return { base: gatewayBase(url, match), profile: match?.[1] ?? defaultProfile }
}

export function namedProfileUrl(base, id) {
  return upstreamUrl(base, `/p/${id}`)
}

export function profileConnection(config, id) {
  const { url, key, profileKeys } = config
  if (!url) return
  const match = profileSuffix.exec(url.pathname)
  const profile = match?.[1] ?? defaultProfile
  if (key && (id === undefined || id === profile)) {
    return { url, key, id: profile }
  }
  const profileKey = id && profileKeys?.get(id)
  if (profileKey) {
    return { url: namedProfileUrl(gatewayBase(url, match), id), key: profileKey, id }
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
    gatewayOrigin: config.url?.origin,
    legacyProfile: config.url && splitGatewayUrl(config.url).profile,
  }
}
