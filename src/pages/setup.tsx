import { useQueryClient } from '@tanstack/react-query'
import { KeyRound, Lock } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { setupStatusKey, useSetupStatus } from '@/api/setup'
import hermesLogo from '@/assets/hermes-logo.webp'
import { ConnectProfilesForm } from '@/components/connect-profiles-form'
import { RequestState } from '@/components/request-state'

export function SetupPage({ redirect = false }: { redirect?: boolean }) {
  const status = useSetupStatus()
  const query = useQueryClient()
  const navigate = useNavigate()
  const [token, setToken] = useState<string | null>(null)

  useEffect(() => {
    function readLink() {
      const fragment = new URLSearchParams(window.location.hash.slice(1)).get('token')
      if (fragment) {
        window.history.replaceState(
          window.history.state,
          '',
          window.location.pathname + window.location.search,
        )
        setToken(fragment)
      }
    }
    readLink()
    window.addEventListener('hashchange', readLink)
    return () => window.removeEventListener('hashchange', readLink)
  }, [])

  if (status.data?.configured) return <Navigate to="/" replace />
  if (redirect && status.data) return <Navigate to="/setup" replace />

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-5 py-10 text-foreground">
      <div className="flex w-full max-w-[440px] flex-col gap-7">
        <header className="flex flex-col items-center gap-3 text-center">
          <img src={hermesLogo} alt="" width={44} height={44} className="rounded-xl" />
          <h1 className="text-[26px] font-semibold tracking-tight">Connect to Hermes</h1>
          <p className="text-[15px] text-muted-foreground">
            {token && status.data?.needsKey
              ? 'Enter the API_SERVER_KEY from your Hermes Agent profile.'
              : 'Connect one profile to get started. You can add more anytime.'}
          </p>
        </header>
        {status.data && !token && (
          <section className="grid gap-3 rounded-2xl border bg-sidebar px-4 py-4 text-sm">
            <h2 className="flex items-center gap-2 font-medium">
              <KeyRound aria-hidden="true" size={16} />
              Open your private setup link
            </h2>
            <p className="text-muted-foreground">
              Open the newest setup link from the Hermes UI logs. On Umbrel, go to{' '}
              <strong className="font-medium text-foreground">Settings → Troubleshoot</strong> and
              select the Hermes UI logs.
            </p>
            <p className="text-muted-foreground">The link changes when Hermes UI restarts.</p>
          </section>
        )}
        {status.data && token && (
          <ConnectProfilesForm
            setup={status.data}
            token={token}
            onConnected={(connected) => {
              query.setQueryData(setupStatusKey, connected)
              void navigate('/', { replace: true })
            }}
            onAlreadyConfigured={() => void status.refetch()}
          />
        )}
        {!status.data && (
          <RequestState
            loading={status.isPending}
            error={status.error}
            retry={() => void status.refetch()}
          />
        )}
        <footer className="grid justify-items-center gap-2 text-center text-xs text-muted-foreground">
          <div className="flex flex-wrap justify-center gap-x-4 gap-y-2">
            <a
              href="https://github.com/ragnarok22/hermes-ui/blob/main/INSTALLATION.md"
              target="_blank"
              rel="noreferrer"
              className="underline underline-offset-2 hover:text-foreground"
            >
              Installation guide
            </a>
            <a
              href="https://github.com/ragnarok22/hermes-ui/blob/main/INSTALLATION.md#umbrelos"
              target="_blank"
              rel="noreferrer"
              className="underline underline-offset-2 hover:text-foreground"
            >
              Umbrel setup
            </a>
          </div>
          {token && (
            <p className="flex items-center gap-1.5">
              <Lock aria-hidden="true" size={14} />
              Your keys are saved on the Hermes UI server.
            </p>
          )}
        </footer>
      </div>
    </main>
  )
}
