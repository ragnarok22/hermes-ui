import { useQueryClient } from '@tanstack/react-query'
import { Check, CircleAlert, Eye, EyeOff, Globe, KeyRound, Lock } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Navigate, Outlet, useNavigate } from 'react-router-dom'
import { useMocks } from '@/api/client'
import {
  readConnectionInfo,
  SetupError,
  setupRequest,
  setupStatusKey,
  useSetupStatus,
  type ConnectionInfo,
  type SetupStatus,
} from '@/api/setup'
import { RequestState } from '@/components/request-state'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const presets = [
  { label: 'This device · 127.0.0.1:8642', value: '127.0.0.1:8642' },
  { label: 'Docker · hermes-agent:8642', value: 'hermes-agent:8642' },
]

function SetupFrame({ children, done = false }: { children: ReactNode; done?: boolean }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-5 py-10 text-foreground sm:py-12">
      <div className="flex w-full max-w-[440px] flex-col gap-7">
        <header className="flex flex-col items-center gap-3.5 text-center">
          <span
            aria-hidden="true"
            className="grid size-11 place-items-center rounded-xl bg-primary text-xl font-semibold text-primary-foreground"
          >
            H
          </span>
          <h1 className="text-[26px] font-semibold tracking-tight">
            {done ? 'Connected to Hermes' : 'Connect to Hermes'}
          </h1>
          <p className="text-[15px] leading-normal text-muted-foreground">
            {done
              ? 'Your agent is ready to receive messages.'
              : 'Enter your agent address and API key.'}
          </p>
        </header>
        {children}
      </div>
    </main>
  )
}

function PendingSetup({ query }: { query: ReturnType<typeof useSetupStatus> }) {
  return (
    <SetupFrame>
      <RequestState
        loading={query.isPending}
        error={query.error}
        retry={() => void query.refetch()}
      />
    </SetupFrame>
  )
}

export function RequireConnection() {
  const status = useSetupStatus()
  if (useMocks || status.data?.configured) return <Outlet />
  if (status.data) return <Navigate to="/setup" replace />
  return <PendingSetup query={status} />
}

function FieldError({ id, children }: { id?: string; children: string }) {
  return (
    <p id={id} role="alert" className="flex gap-1.5 text-[13px] leading-normal text-destructive">
      <CircleAlert aria-hidden="true" size={16} className="mt-0.5 shrink-0" />
      {children}
    </p>
  )
}

function SetupForm({
  setup,
  token,
  onConfigured,
}: {
  setup: Extract<SetupStatus, { configured: false }>
  token: string | null
  onConfigured: () => void
}) {
  const [rawUrl, setRawUrl] = useState('')
  const [key, setKey] = useState('')
  const [showKey, setShowKey] = useState(false)
  const [urlError, setUrlError] = useState('')
  const [keyError, setKeyError] = useState('')
  const [error, setError] = useState('')
  const [step, setStep] = useState<number>()
  const [info, setInfo] = useState<ConnectionInfo>()
  const inFlight = useRef<AbortController>(null)
  const address = rawUrl.trim().replace(/\/+$/, '')
  const url = address && !address.includes('://') ? `http://${address}` : address

  useEffect(() => () => inFlight.current?.abort(), [])

  async function connect(event: FormEvent) {
    event.preventDefault()
    if (!token || inFlight.current) return
    const missingAddress = setup.needsUrl && !url
    const missingKey = setup.needsKey && !key.trim()
    setUrlError(missingAddress ? 'Enter the address where Hermes is running.' : '')
    setKeyError(missingKey ? 'Enter the API key to continue.' : '')
    setError('')
    if (missingAddress || missingKey) return

    const controller = new AbortController()
    const { signal } = controller
    inFlight.current = controller
    setStep(0)
    try {
      await setupRequest('/check', token, { url }, signal)
      setStep(1)
      const saved = await setupRequest<{ url: string }>('', token, { url, key: key.trim() }, signal)
      setKey('')
      setShowKey(false)
      setStep(2)
      const result = await readConnectionInfo(saved.url, signal)
      if (!signal.aborted) {
        setStep(undefined)
        setInfo(result)
      }
    } catch (failure) {
      if (signal.aborted) return
      if (failure instanceof SetupError) {
        if (failure.code === 'already_configured') onConfigured()
        else if (failure.field === 'url' && setup.needsUrl) setUrlError(failure.message)
        else if (failure.field === 'key' && setup.needsKey) setKeyError(failure.message)
        else setError(failure.message)
      } else {
        setError('Could not connect to the Hermes UI server.')
      }
    } finally {
      if (inFlight.current === controller) {
        inFlight.current = null
        setStep(undefined)
      }
    }
  }

  function cancel() {
    inFlight.current?.abort()
    inFlight.current = null
    setStep(undefined)
  }

  const fieldBox = (invalid: boolean) =>
    cn(
      'flex h-12 items-center gap-2.5 rounded-[14px] border bg-background focus-within:border-ring',
      invalid && 'border-destructive',
    )
  const steps = [
    `Looking for Hermes at ${url || 'the configured address'}`,
    'Checking the API key',
    'Loading the model and skills',
  ]

  return (
    <SetupFrame done={Boolean(info)}>
      {step === undefined && !info && (
        <form
          noValidate
          onSubmit={(event) => void connect(event)}
          className="flex flex-col gap-[22px]"
        >
          {setup.needsUrl && (
            <div className="flex flex-col gap-2">
              <label htmlFor="hermes-url" className="text-sm font-medium">
                Hermes address
              </label>
              <div className={cn(fieldBox(Boolean(urlError)), 'px-3.5')}>
                <Globe aria-hidden="true" size={18} className="shrink-0 text-muted-foreground" />
                <input
                  id="hermes-url"
                  value={rawUrl}
                  onChange={(event) => {
                    setRawUrl(event.target.value)
                    setUrlError('')
                  }}
                  autoComplete="url"
                  spellCheck={false}
                  placeholder="192.168.1.20:8642"
                  aria-invalid={Boolean(urlError)}
                  aria-describedby={urlError ? 'hermes-url-error' : 'hermes-url-help'}
                  className="min-w-0 flex-1 bg-transparent font-mono outline-none placeholder:text-muted-foreground"
                />
              </div>
              {urlError ? (
                <FieldError id="hermes-url-error">{urlError}</FieldError>
              ) : (
                <p
                  id="hermes-url-help"
                  className="text-[13px] text-muted-foreground [overflow-wrap:anywhere]"
                >
                  {url
                    ? `Will connect to ${url}`
                    : 'You can use an IP address or domain name. Hermes uses port 8642 by default.'}
                </p>
              )}
              <div className="flex flex-wrap gap-1.5">
                {presets.map(({ label, value }) => (
                  <Button
                    key={value}
                    type="button"
                    size="sm"
                    variant="outline"
                    className="rounded-full"
                    onClick={() => {
                      setRawUrl(value)
                      setUrlError('')
                    }}
                  >
                    {label}
                  </Button>
                ))}
              </div>
            </div>
          )}

          {setup.needsKey && (
            <div className="flex flex-col gap-2">
              <label htmlFor="hermes-key" className="text-sm font-medium">
                API key
              </label>
              <div className={cn(fieldBox(Boolean(keyError)), 'pl-3.5 pr-1.5')}>
                <KeyRound aria-hidden="true" size={18} className="shrink-0 text-muted-foreground" />
                <input
                  id="hermes-key"
                  type={showKey ? 'text' : 'password'}
                  value={key}
                  onChange={(event) => {
                    setKey(event.target.value)
                    setKeyError('')
                  }}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="Enter your API_SERVER_KEY"
                  aria-invalid={Boolean(keyError)}
                  aria-describedby={keyError ? 'hermes-key-error' : 'hermes-key-help'}
                  className="min-w-0 flex-1 bg-transparent font-mono outline-none placeholder:text-muted-foreground"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={showKey ? 'Hide API key' : 'Show API key'}
                  onClick={() => setShowKey(!showKey)}
                  className="shrink-0 rounded-[10px] text-muted-foreground"
                >
                  {showKey ? <EyeOff /> : <Eye />}
                </Button>
              </div>
              {keyError && <FieldError id="hermes-key-error">{keyError}</FieldError>}
              <p id="hermes-key-help" className="text-[13px] leading-normal text-muted-foreground">
                Find{' '}
                <code className="rounded bg-muted px-1 font-mono text-foreground">
                  API_SERVER_KEY
                </code>{' '}
                in the <code>.env</code> file for your Hermes profile.
              </p>
            </div>
          )}

          <div className="grid gap-3">
            {!token && (
              <FieldError>Open the private link printed when Hermes UI starts.</FieldError>
            )}
            {error && <FieldError>{error}</FieldError>}
            <Button type="submit" disabled={!token} className="h-12 rounded-full text-[15px]">
              Connect
            </Button>
            <p className="flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
              <Lock aria-hidden="true" size={14} className="shrink-0" />
              The Hermes UI server stores your API key.
            </p>
          </div>
        </form>
      )}

      {step !== undefined && (
        <div className="grid gap-4">
          <ol aria-live="polite" className="divide-y rounded-2xl border px-[18px] py-1.5">
            {steps.map((label, index) => (
              <li
                key={label}
                aria-current={index === step ? 'step' : undefined}
                className="flex items-center gap-3 py-3"
              >
                <span
                  className={cn(
                    'grid size-[22px] shrink-0 place-items-center rounded-full border-2',
                    index < step
                      ? 'border-success bg-success text-background'
                      : index === step
                        ? 'border-foreground'
                        : 'border-border',
                  )}
                >
                  {index < step && <Check aria-hidden="true" size={13} strokeWidth={3} />}
                  {index === step && (
                    <span className="size-2 rounded-full bg-foreground motion-safe:animate-pulse" />
                  )}
                </span>
                <span
                  className={cn(
                    'min-w-0 flex-1 text-sm [overflow-wrap:anywhere]',
                    index > step && 'text-muted-foreground',
                  )}
                >
                  {label}
                  {index < step && <span className="sr-only"> complete</span>}
                </span>
              </li>
            ))}
          </ol>
          {step < 2 && (
            <Button
              type="button"
              variant="outline"
              onClick={cancel}
              className="justify-self-center rounded-full"
            >
              Cancel
            </Button>
          )}
        </div>
      )}

      {info && (
        <div className="grid gap-[18px]">
          <dl className="divide-y rounded-2xl border px-[18px] py-1">
            {[
              ['Address', info.url],
              ['Model', info.model],
              ['Skills', info.skills],
            ].map(
              ([label, value]) =>
                value !== undefined && (
                  <div key={label} className="flex justify-between gap-4 py-3 text-sm">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="text-right [overflow-wrap:anywhere]">{value}</dd>
                  </div>
                ),
            )}
          </dl>
          <Button onClick={onConfigured} className="h-12 rounded-full text-[15px]">
            Start chatting
          </Button>
        </div>
      )}
    </SetupFrame>
  )
}

export function SetupPage() {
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

  if (useMocks || status.data?.configured) return <Navigate to="/" replace />
  if (!status.data) return <PendingSetup query={status} />
  return (
    <SetupForm
      setup={status.data}
      token={token}
      onConfigured={() => {
        setToken(null)
        query.setQueryData<SetupStatus>(setupStatusKey, { configured: true })
        void navigate('/', { replace: true })
      }}
    />
  )
}
