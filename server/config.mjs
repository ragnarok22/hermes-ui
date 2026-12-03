import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { loadEnvFile } from 'node:process'
import { fileURLToPath } from 'node:url'
import { parseEnv } from 'node:util'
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

export function saveGateway(config, url, key) {
  const { envFile } = config
  const previous = existsSync(envFile) ? readFileSync(envFile, 'utf8') : ''
  const entries = []
  if (!config.url) entries.push(`HERMES_URL='${url.href}'`)
  if (!config.key) entries.push(`HERMES_API_KEY='${key}'`)
  const temporary = `${envFile}.${randomUUID()}.tmp`
  const separator = previous && !previous.endsWith('\n') ? '\n' : ''
  try {
    writeFileSync(temporary, previous + separator + entries.join('\n') + '\n', {
      mode: 0o600,
      flag: 'wx',
    })
    renameSync(temporary, envFile)
  } finally {
    rmSync(temporary, { force: true })
  }
  config.url = url
  config.key = key
}

export function configure() {
  const envFile =
    process.env.HERMES_UI_ENV_FILE ?? fileURLToPath(new URL('../.env', import.meta.url))
  const hasEnvFile = existsSync(envFile)
  if (hasEnvFile) loadEnvFile(envFile)

  const storedGateway =
    hasEnvFile && (!process.env.HERMES_URL || !process.env.HERMES_API_KEY)
      ? parseEnv(readFileSync(envFile, 'utf8'))
      : {}
  const address = process.env.HERMES_URL || storedGateway.HERMES_URL
  const url = parseUrl(address)
  const key = process.env.HERMES_API_KEY || storedGateway.HERMES_API_KEY || undefined
  if ((address && !url) || (key && !validateKey(key))) {
    throw new Error(
      'Review HERMES_URL and HERMES_API_KEY. The URL must be HTTP(S) and the key must be a bearer token.',
    )
  }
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
  const memoryToken = process.env.HERMES_MEMORY_READ_TOKEN
  const host = process.env.HOST || '127.0.0.1'
  if (process.env.HERMES_DASHBOARD_URL || dashboardToken) {
    if (!dashboardUrl || !validateKey(dashboardToken)) {
      throw new Error(
        'Set both HERMES_DASHBOARD_URL and HERMES_DASHBOARD_TOKEN to use Dashboard features.',
      )
    }
  }
  const dashboard =
    dashboardUrl && dashboardToken
      ? { url: dashboardUrl, token: dashboardToken, memoryToken }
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
  return { url, key, envFile, port, publicOrigin, trustedProxyIps, dashboard, host }
}
