import { chmodSync, existsSync, appendFileSync } from 'node:fs'
import { loadEnvFile } from 'node:process'
import { fileURLToPath } from 'node:url'
import { input, password } from '@inquirer/prompts'

const defaultUrl = 'http://127.0.0.1:8642'
export const loopback = new Set(['localhost', '127.0.0.1', '[::1]'])

function validateUrl(value) {
  if (/['"\r\n]/.test(value) || value !== value.trim()) return false
  try {
    const url = new URL(value)
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash
  } catch {
    return false
  }
}

const validateKey = (value) => /^[\x21-\x7e]+$/.test(value) && !/['"`\\]/.test(value)

export async function configure() {
  const envFile = process.env.HERMES_UI_ENV_FILE ?? fileURLToPath(new URL('../.env', import.meta.url))
  if (existsSync(envFile)) loadEnvFile(envFile)

  const mockMode = process.env.VITE_USE_MOCKS === 'true'
  let url = process.env.HERMES_URL
  let key = process.env.HERMES_API_KEY
  if (!mockMode && (!url || !key)) {
    if (!process.stdin.isTTY || !process.stdout.isTTY) {
      throw new Error('Set HERMES_URL and HERMES_API_KEY in .env or start an interactive terminal to configure Hermes.')
    }
    const entries = []
    if (!url) {
      url = await input({ message: 'Hermes API URL', default: defaultUrl, validate: (value) => validateUrl(value) || 'Enter an HTTP or HTTPS API URL.' })
      entries.push(`HERMES_URL='${url}'`)
    }
    if (!key) {
      key = await password({ message: 'Hermes API key', mask: '*', validate: (value) => validateKey(value) || 'Enter a valid bearer key.' })
      entries.push(`HERMES_API_KEY='${key}'`)
    }
    if (existsSync(envFile)) chmodSync(envFile, 0o600)
    appendFileSync(envFile, '\n' + entries.join('\n') + '\n', { mode: 0o600 })
  }

  if (!validateUrl(url ?? defaultUrl) || (key && !validateKey(key))) {
    throw new Error('Review HERMES_URL and HERMES_API_KEY. The URL must be HTTP(S) and the key must be a bearer token.')
  }
  const port = Number(process.env.PORT ?? 8080)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be an integer between 1 and 65535.')
  const publicOrigin = process.env.PUBLIC_ORIGIN ? new URL(process.env.PUBLIC_ORIGIN).origin : undefined
  const dashboardUrl = process.env.HERMES_DASHBOARD_URL
  const dashboardToken = process.env.HERMES_DASHBOARD_TOKEN
  const memoryToken = process.env.HERMES_MEMORY_READ_TOKEN
  const host = process.env.HOST || '127.0.0.1'
  if (dashboardUrl || dashboardToken) {
    if (!dashboardUrl || !validateUrl(dashboardUrl) || !dashboardToken || !validateKey(dashboardToken)) {
      throw new Error('Set both HERMES_DASHBOARD_URL and HERMES_DASHBOARD_TOKEN to use Dashboard features.')
    }
  }
  const dashboard = dashboardUrl && dashboardToken ? { url: new URL(dashboardUrl), token: dashboardToken, memoryToken } : undefined
  if (memoryToken) {
    if (!dashboard || !validateKey(memoryToken) || memoryToken === dashboard.token) {
      throw new Error('Memory requires a Dashboard connection and a separate HERMES_MEMORY_READ_TOKEN.')
    }
    if (!loopback.has(dashboard.url.hostname) || dashboard.url.pathname !== '/' || !loopback.has(host === '::1' ? '[::1]' : host)) {
      throw new Error('Memory requires a loopback Dashboard URL and a loopback HOST for Hermes UI.')
    }
  }
  return { url: new URL(url ?? defaultUrl), key, port, publicOrigin, dashboard, host }
}
