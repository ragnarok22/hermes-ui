import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createAppUpdates } from '../src/lib/app-updates.ts'

function serviceWorkers(active = null) {
  const registration = Object.assign(new EventTarget(), {
    active,
    installing: null,
    waiting: null,
    update: async () => registration,
  })
  const container = Object.assign(new EventTarget(), {
    controller: active,
    register: async () => registration,
  })
  return { container, registration }
}

test('an installed update waits for an explicit request and for controller change', async () => {
  const updates = createAppUpdates()
  const { container, registration } = serviceWorkers(new EventTarget())
  const messages = []
  const worker = Object.assign(new EventTarget(), {
    postMessage: (message) => messages.push(message),
  })
  await updates.register(container, '/sw.js')

  registration.installing = worker
  registration.dispatchEvent(new Event('updatefound'))
  assert.equal(updates.getSnapshot().phase, 'current')
  registration.installing = null
  registration.waiting = worker
  worker.dispatchEvent(new Event('statechange'))
  assert.equal(updates.getSnapshot().phase, 'waiting')
  assert.deepEqual(messages, [])

  updates.activate()
  updates.activate()
  assert.equal(updates.getSnapshot().phase, 'activating')
  assert.deepEqual(messages, [{ type: 'SKIP_WAITING' }])

  registration.waiting = null
  container.controller = worker
  container.dispatchEvent(new Event('controllerchange'))
  assert.equal(updates.getSnapshot().phase, 'activated')
})

test('first install is silent, but activation from another tab is visible', async () => {
  const updates = createAppUpdates()
  const { container, registration } = serviceWorkers()
  const first = new EventTarget()
  registration.waiting = first
  await updates.register(container, '/sw.js')
  assert.equal(updates.getSnapshot().phase, 'current')

  registration.waiting = null
  container.controller = first
  container.dispatchEvent(new Event('controllerchange'))
  assert.equal(updates.getSnapshot().phase, 'current')

  container.controller = new EventTarget()
  container.dispatchEvent(new Event('controllerchange'))
  assert.equal(updates.getSnapshot().phase, 'activated')
})

test('a failed activation can be retried without navigating', async () => {
  const updates = createAppUpdates()
  const { container, registration } = serviceWorkers(new EventTarget())
  registration.waiting = Object.assign(new EventTarget(), {
    postMessage() {
      throw new Error('Worker disconnected')
    },
  })
  await updates.register(container, '/sw.js')

  updates.activate()
  assert.equal(updates.getSnapshot().phase, 'activation-failed')
  const next = Object.assign(new EventTarget(), { postMessage() {} })
  registration.waiting = next
  registration.dispatchEvent(new Event('updatefound'))
  assert.equal(updates.getSnapshot().phase, 'waiting')

  updates.activate()
  container.controller = next
  container.dispatchEvent(new Event('controllerchange'))
  assert.equal(updates.getSnapshot().phase, 'activated')
})

test('a stale import is recoverable even when no worker can be registered', async () => {
  const updates = createAppUpdates()
  const { container } = serviceWorkers()
  container.register = async () => {
    throw new Error('Service workers disabled')
  }
  await updates.register(container, '/sw.js')
  updates.reportDeferredAssetError(new Error('Application logic failed'))
  assert.equal(updates.getSnapshot().assetFailed, false)

  const failure = new TypeError('Failed to fetch dynamically imported module: /assets/chat-old.js')
  updates.reportDeferredAssetError(failure)
  const snapshot = updates.getSnapshot()
  assert.deepEqual(snapshot, { phase: 'current', assetFailed: true })
  updates.reportDeferredAssetError(failure)
  assert.equal(updates.getSnapshot(), snapshot)
})

test('an import failure before registration starts an update check once registered', async () => {
  const updates = createAppUpdates()
  const { container, registration } = serviceWorkers()
  let checks = 0
  registration.update = async () => {
    checks++
    return registration
  }

  updates.reportDeferredAssetError(new TypeError('Importing a module script failed.'))
  assert.equal(checks, 0)
  await updates.register(container, '/sw.js')
  assert.equal(checks, 1)
})
