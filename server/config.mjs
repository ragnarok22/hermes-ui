import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { loadEnvFile } from 'node:process'
import { fileURLToPath } from 'node:url'
import { parseEnv } from 'node:util'
import { validProfile } from './profiles.mjs'
import { normalizeAddress } from './request-security.mjs'

export const loopback = new Set(['localhost', '127.0.0.1', '[::1]'])

export function parseUrl(value) {
  if (typeof value !== 'string' || /['"\\\s]/.test(value)) return undefined
  try {
    const url = new URL(value)
    if (
      ['http:', 'https:'].includes(url.protocol) &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash
    )
      return url
  } catch {
    return undefined
  }
}

export const validateKey = (value) =>
  typeof value === 'string' && /^[\x21-\x7e]+$/.test(value) && !/['"`\\]/.test(value)

const managedKeysName = 'HERMES_UI_MANAGED_PROFILE_KEYS'

function parseProfileKeys(value, name) {
  if (!value) return new Map()
  try {
    const entries = JSON.parse(value)
    if (entries && typeof entries === 'object' && !Array.isArray(entries)) {
      const pairs = Object.entries(entries)
      if (pairs.every(([id, key]) => validProfile(id) && validateKey(key))) {
        return new Map(pairs)
      }
    }
  } catch {
    // Report the variable name only.
  }
  throw new Error(`${name} must be a JSON object mapping Hermes profile names to API keys.`)
}

export function saveGateway(config, url, key, profiles = new Map()) {
  const { envFile } = config
  const previous = existsSync(envFile) ? readFileSync(envFile, 'utf8') : ''
  const entries = []
  if (!config.url) entries.push(`HERMES_URL='${url.href}'`)
  if (!config.key && key) entries.push(`HERMES_API_KEY='${key}'`)
  let contents = previous
  if (profiles.size) {
    const managed = parseProfileKeys(parseEnv(previous)[managedKeysName], managedKeysName)
    for (const [id, profileKey] of profiles) managed.set(id, profileKey)
    const serialized = `${managedKeysName}='${JSON.stringify(Object.fromEntries(managed))}'`
    const line = new RegExp(`^${managedKeysName}='[^'\\r\\n]*'\\r?$`, 'm')
    if (line.test(contents)) contents = contents.replace(line, () => serialized)
    else entries.push(serialized)
  }
  const temporary = `${envFile}.${randomUUID()}.tmp`
  const separator = contents && !contents.endsWith('\n') ? '\n' : ''
  try {
    writeFileSync(
      temporary,
      contents + (entries.length ? separator + entries.join('\n') + '\n' : ''),
      {
        mode: 0o600,
        flag: 'wx',
      },
    )
    renameSync(temporary, envFile)
  } finally {
    rmSync(temporary, { force: true })
  }
  config.url = url
  config.key = key
  config.profileKeys = new Map([...(config.profileKeys ?? []), ...profiles])
}

export function configure() {
  const envFile =
    process.env.HERMES_UI_ENV_FILE ?? fileURLToPath(new URL('../.env', import.meta.url))
  const hasEnvFile = existsSync(envFile)
  if (hasEnvFile) loadEnvFile(envFile)

  const storedGateway = hasEnvFile ? parseEnv(readFileSync(envFile, 'utf8')) : {}
  const address = process.env.HERMES_URL || storedGateway.HERMES_URL
  const url = parseUrl(address)
  const key = process.env.HERMES_API_KEY || storedGateway.HERMES_API_KEY || undefined
  if ((address && !url) || (key && !validateKey(key))) {
    throw new Error(
      'Review HERMES_URL and HERMES_API_KEY. The URL must be HTTP(S) and the key must be a bearer token.',
    )
  }
  const profileKeys = new Map([
    ...parseProfileKeys(storedGateway[managedKeysName], managedKeysName),
    ...parseProfileKeys(process.env.HERMES_PROFILE_KEYS, 'HERMES_PROFILE_KEYS'),
  ])
  const port = Number(process.env.PORT ?? 8080)
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error('PORT must be an integer between 1 and 65535.')
  let publicOrigin
  if (process.env.PUBLIC_ORIGIN) {
    const parsed = URL.parse(process.env.PUBLIC_ORIGIN)
    if (!parsed || !['http:', 'https:'].includes(parsed.protocol)) {
      throw new Error('PUBLIC_ORIGIN must be a valid HTTP(S) URL.')
    }
    publicOrigin = parsed.origin
  }
  const trustedProxyIps = new Set()
  for (const entry of (process.env.TRUSTED_PROXY_IPS ?? '').split(',')) {
    if (!entry.trim()) continue
    const ip = normalizeAddress(entry.trim())
    if (!ip || ip === '0.0.0.0' || ip === '::') {
      throw new Error(
        'TRUSTED_PROXY_IPS must contain comma-separated IP addresses of specific peers.',
      )
    }
    trustedProxyIps.add(ip)
  }
  const dashboardUrl = parseUrl(process.env.HERMES_DASHBOARD_URL)
  const dashboardToken = process.env.HERMES_DASHBOARD_TOKEN
  const dashboardProfile = process.env.HERMES_DASHBOARD_PROFILE
  const memoryToken = process.env.HERMES_MEMORY_READ_TOKEN
  const host = process.env.HOST || '127.0.0.1'
  if (process.env.HERMES_DASHBOARD_URL || dashboardToken || dashboardProfile) {
    if (
      !dashboardUrl ||
      !validateKey(dashboardToken) ||
      (dashboardProfile && !validProfile(dashboardProfile))
    ) {
      throw new Error(
        'Set HERMES_DASHBOARD_URL and HERMES_DASHBOARD_TOKEN, and use a valid HERMES_DASHBOARD_PROFILE if specified.',
      )
    }
  }
  const dashboard =
    dashboardUrl && dashboardToken
      ? { url: dashboardUrl, token: dashboardToken, memoryToken, profile: dashboardProfile }
      : undefined
  if (memoryToken) {
    if (!dashboard || !validateKey(memoryToken) || memoryToken === dashboard.token) {
      throw new Error(
        'Memory requires a Dashboard connection and a separate HERMES_MEMORY_READ_TOKEN.',
      )
    }
    if (
      !loopback.has(dashboard.url.hostname) ||
      dashboard.url.pathname !== '/' ||
      !loopback.has(host === '::1' ? '[::1]' : host)
    ) {
      throw new Error('Memory requires a loopback Dashboard URL and a loopback HOST for Hermes UI.')
    }
  }
  return { url, key, profileKeys, envFile, port, publicOrigin, trustedProxyIps, dashboard, host }
}
