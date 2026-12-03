type Phase = 'current' | 'waiting' | 'activating' | 'activated' | 'activation-failed'
type UpdateSnapshot = { phase: Phase; assetFailed: boolean }

export function isDeferredAssetError(error: unknown) {
  return (
    error instanceof Error &&
    /failed to fetch dynamically imported module|error loading dynamically imported module|importing a module script failed|unable to preload css for/i.test(
      error.message,
    )
  )
}

export function createAppUpdates() {
  let snapshot: UpdateSnapshot = { phase: 'current', assetFailed: false }
  let registration: ServiceWorkerRegistration | undefined
  let checking: Promise<void> | undefined
  let watchedWorker: ServiceWorker | null = null
  let requestedWorker: ServiceWorker | null = null
  let activationTimer: ReturnType<typeof setTimeout> | undefined
  const listeners = new Set<() => void>()

  function publish(next: UpdateSnapshot) {
    if (snapshot.phase === next.phase && snapshot.assetFailed === next.assetFailed) return
    snapshot = next
    listeners.forEach((listener) => listener())
  }

  function setPhase(phase: Phase) {
    publish({ ...snapshot, phase })
  }

  function activationFailed() {
    clearTimeout(activationTimer)
    setPhase('activation-failed')
  }

  function observeRegistration() {
    const worker = registration?.installing ?? registration?.waiting ?? null
    if (watchedWorker !== worker) {
      watchedWorker?.removeEventListener('statechange', observeRegistration)
      watchedWorker = worker
      watchedWorker?.addEventListener('statechange', observeRegistration)
    }
    if (snapshot.phase === 'activating') return

    if (registration?.active && registration.waiting && registration.waiting !== requestedWorker) {
      setPhase('waiting')
    } else if (snapshot.phase === 'waiting') setPhase('current')
  }

  function checkForUpdate() {
    if (!registration || checking || registration.installing || registration.waiting) return
    checking = registration
      .update()
      .then(observeRegistration)
      .catch(() => {
        // Update checks can fail offline or while the server restarts.
      })
      .finally(() => {
        checking = undefined
      })
  }

  async function register(container: ServiceWorkerContainer, scriptURL: string) {
    let controller = container.controller
    container.addEventListener('controllerchange', () => {
      const previous = controller
      controller = container.controller
      if (controller && controller !== previous && (previous || controller === requestedWorker)) {
        clearTimeout(activationTimer)
        setPhase('activated')
      }
    })

    try {
      registration = await container.register(scriptURL, { updateViaCache: 'none' })
      registration.addEventListener('updatefound', observeRegistration)
      observeRegistration()
      if (registration.active || snapshot.assetFailed) checkForUpdate()
    } catch {
      // The app can still recover in a new navigation without a registered worker.
    }
  }

  function activate() {
    if (snapshot.phase === 'activating') return
    const worker = registration?.waiting
    if (!worker) {
      activationFailed()
      checkForUpdate()
      return
    }

    requestedWorker = worker
    setPhase('activating')
    activationTimer = setTimeout(activationFailed, 15_000)
    try {
      worker.postMessage({ type: 'SKIP_WAITING' })
    } catch {
      activationFailed()
    }
  }

  function reportDeferredAssetError(error: unknown) {
    if (snapshot.assetFailed || !isDeferredAssetError(error)) return
    publish({ ...snapshot, assetFailed: true })
    checkForUpdate()
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    register,
    checkForUpdate,
    activate,
    reportDeferredAssetError,
    showNotice() {
      snapshot = { ...snapshot }
      listeners.forEach((listener) => listener())
    },
  }
}

export const appUpdates = createAppUpdates()
