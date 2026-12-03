import { isIP, isIPv4, SocketAddress } from 'node:net'
import { getConnInfo } from '@hono/node-server/conninfo'
import securityHeaders from './security-headers.json' with { type: 'json' }

export function normalizeAddress(address) {
  if (!address) return undefined
  const family = isIP(address)
  if (family === 4) return address
  if (family === 6) {
    const normalized = new SocketAddress({ address, family: 'ipv6' }).address
    const mapped = normalized.slice('::ffff:'.length)
    return normalized.startsWith('::ffff:') && isIPv4(mapped) ? mapped : normalized
  }
}

export async function secureResponse(c, next) {
  await next()
  for (const [header, value] of Object.entries(securityHeaders)) c.header(header, value)
}

export function isAllowedConnection(c, trustedProxyIps) {
  const bindings = c.env?.server ?? c.env
  if (!bindings?.incoming?.socket) return false
  const address = normalizeAddress(getConnInfo(c).remote.address)
  return Boolean(
    address && (address.startsWith('127.') || address === '::1' || trustedProxyIps.has(address)),
  )
}
