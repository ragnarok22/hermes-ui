import { X } from 'lucide-react'
import { useState, useSyncExternalStore } from 'react'
import { useHref, useLocation } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { useRuns, useRunState, type LiveTurn } from '@/hooks/use-hermes-runs'
import { appUpdates } from '@/lib/app-updates'

const updateMessages = {
  current: 'Some app files could not load. Check your connection and reopen this page.',
  waiting: 'A new version of Hermes UI is available.',
  activating: 'Activating the update…',
  activated: 'The Hermes UI update is ready.',
  'activation-failed': 'The update could not be activated. Try again or reopen Hermes UI.',
}

function hasPendingRun(turns: Partial<Record<string, LiveTurn>>) {
  return Object.values(turns).some(
    (turn) =>
      turn &&
      (turn.running ||
        turn.stopping ||
        turn.checking ||
        turn.disconnected ||
        turn.admissionUncertain ||
        turn.review),
  )
}

function RecoveryActions() {
  const { pathname } = useLocation()
  const homeUrl = useHref('/')
  const runs = useRuns()
  const pending = useRunState(hasPendingRun)
  // Editable pages can contain drafts or mutations that only exist in this tab.
  const readOnly = /^\/(?:memory|diagnostics)\/?$/i.test(pathname)
  const canReload = readOnly && !pending

  return (
    <div className="flex flex-wrap items-center gap-2">
      {canReload && (
        <Button
          type="button"
          size="sm"
          onClick={() => {
            if (
              !hasPendingRun(runs.turnStore.getState()) &&
              !document.querySelector('[role="dialog"]')
            ) {
              window.location.reload()
            }
          }}
        >
          Reload this tab
        </Button>
      )}
      <a
        className="text-sm font-medium underline underline-offset-4"
        href={pending || /^\/setup\/?$/i.test(pathname) ? homeUrl : window.location.href}
        target="_blank"
        rel="noopener noreferrer"
      >
        Open in a new tab
      </a>
      {!canReload && (
        <p className="basis-full text-xs text-muted-foreground">
          Keep this tab open until your work here is finished.
        </p>
      )}
    </div>
  )
}

export function AppUpdateNotice() {
  const update = useSyncExternalStore(appUpdates.subscribe, appUpdates.getSnapshot)
  const [dismissed, setDismissed] = useState<typeof update>()
  const { phase, assetFailed } = update
  if ((phase === 'current' && !assetFailed) || dismissed === update) return null

  return (
    <aside
      aria-label="App update"
      className="fixed inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] z-40 mx-auto max-w-md rounded-xl border bg-background p-3 text-foreground shadow-md"
    >
      <div className="mb-2 flex items-start justify-between gap-2">
        <p role="status" className="text-sm font-medium">
          {updateMessages[phase]}
        </p>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label="Dismiss app update notice"
          onClick={() => setDismissed(update)}
        >
          <X aria-hidden="true" />
        </Button>
      </div>
      <div className="flex flex-wrap gap-2">
        {(phase === 'waiting' || phase === 'activation-failed') && (
          <Button type="button" size="sm" onClick={appUpdates.activate}>
            {phase === 'waiting' ? 'Activate update' : 'Try activation again'}
          </Button>
        )}
        {phase !== 'waiting' && phase !== 'activating' && <RecoveryActions />}
      </div>
    </aside>
  )
}
