import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createApp } from '../server/index.mjs'
import { isUpdateAvailable } from '../src/lib/update-status.ts'

test('compares installed versions against stable releases using semantic precedence', () => {
  assert.equal(isUpdateAvailable('0.9.9', 'v0.10.0'), true)
  assert.equal(isUpdateAvailable('v0.10.0-rc.1', 'v0.10.0'), true)
  assert.equal(isUpdateAvailable('v0.10.0+local', '0.10.0'), false)
  assert.equal(isUpdateAvailable('v0.11.0-beta.1', 'v0.10.0'), false)
  assert.equal(isUpdateAvailable('v0.10.0', 'v0.11.0-beta.1'), undefined)
  assert.equal(isUpdateAvailable('vnightly', 'v0.10.0'), undefined)
  assert.equal(isUpdateAvailable(undefined, 'v0.10.0'), undefined)
})

test('shares cached release checks and reports each repository independently', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 0 })
  const github = t.mock.method(globalThis, 'fetch', async (url) => {
    if (url === 'https://api.github.com/repos/NousResearch/hermes-agent/releases/latest') {
      return new Response(null, { status: 503 })
    }
    assert.equal(url, 'https://api.github.com/repos/ragnarok22/hermes-ui/releases/latest')
    return Response.json({ draft: false, prerelease: Date.now() > 0, tag_name: 'v0.2.0' })
  })
  const app = createApp({ trustedProxyIps: new Set() })
  const check = async () => {
    const response = await app.request(
      'http://127.0.0.1/ui-api/updates',
      {},
      {
        incoming: { socket: { remoteAddress: '127.0.0.1' } },
      },
    )
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('Cache-Control'), 'no-store')
    return response.json()
  }

  const [first, concurrent] = await Promise.all([check(), check()])
  assert.deepEqual(first, {
    hermesAgent: null,
    hermesUi: {
      version: 'v0.2.0',
      url: 'https://github.com/ragnarok22/hermes-ui/releases/tag/v0.2.0',
    },
    checkedAt: 0,
  })
  assert.deepEqual(concurrent, first)
  assert.deepEqual(await check(), first)
  assert.equal(github.mock.callCount(), 2)

  const fiveMinutes = 5 * 60 * 1000
  t.mock.timers.tick(fiveMinutes)
  assert.deepEqual(await check(), {
    hermesAgent: null,
    hermesUi: null,
    checkedAt: fiveMinutes,
  })
  assert.equal(github.mock.callCount(), 4)
})
