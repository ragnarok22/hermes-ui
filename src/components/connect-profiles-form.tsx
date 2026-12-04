import { Check, Eye, EyeOff, Plus, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import {
  connectProfiles,
  defaultGatewayAddress,
  profileError,
  SetupError,
  useProfileSuggestions,
  type ConnectedProfiles,
  type SetupErrorCode,
  type SetupStatus,
} from '@/api/setup'
import { profileLabel } from '@/api/profile-context'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

type ProfileRow = { slot: number; id: string; key: string; primary?: boolean }
const newRow = (slot: number): ProfileRow => ({ slot, id: '', key: '' })
const inputClass =
  'h-11 w-full min-w-0 rounded-xl border bg-background px-3 text-sm outline-none focus-visible:border-ring aria-invalid:border-destructive'

function ProfileFields({
  row,
  name,
  configuredKey,
  suggestions,
  error,
  verified,
  inDialog,
  onChange,
  onRemove,
}: {
  row: ProfileRow
  name: string
  configuredKey: boolean
  suggestions: string[]
  error?: SetupErrorCode
  verified: boolean
  inDialog: boolean
  onChange: (change: Partial<ProfileRow>) => void
  onRemove?: () => void
}) {
  const id = useId()
  const [visible, setVisible] = useState(false)
  const nameError =
    error && ['invalid_profile', 'duplicate_profile', 'profile_unavailable'].includes(error)
  const keyError = error === 'invalid_key' || error === 'key_rejected'
  const description = error ? `${id}-error` : undefined
  const labelClass = inDialog ? 'text-sm font-medium' : 'sr-only'
  const fieldClass = cn(inputClass, inDialog && 'rounded-lg text-base sm:text-sm')

  return (
    <div
      className={inDialog ? 'grid gap-4' : 'grid gap-2.5 rounded-2xl border bg-sidebar px-3.5 py-3'}
    >
      {!inDialog && (
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-sm font-medium">
            {row.primary ? (name === 'default' ? 'Default profile' : name) : 'Hermes profile'}
          </span>
          <div className="flex items-center gap-2">
            {verified && (
              <span className="flex items-center gap-1 text-xs text-success">
                <Check size={14} aria-hidden="true" /> Verified
              </span>
            )}
            {onRemove && (
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                onClick={onRemove}
                aria-label={`Remove ${name || 'profile'}`}
              >
                <X />
              </Button>
            )}
          </div>
        </div>
      )}
      {!row.primary && (
        <div className="grid gap-1.5">
          <label className={labelClass} htmlFor={`${id}-name`}>
            Profile name
          </label>
          <input
            id={`${id}-name`}
            className={fieldClass}
            placeholder="e.g. work"
            list={`${id}-suggestions`}
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={Boolean(nameError)}
            aria-describedby={nameError ? description : undefined}
            value={row.id}
            onChange={(event) => onChange({ id: event.target.value })}
          />
          <datalist id={`${id}-suggestions`}>
            {suggestions.map((profile) => (
              <option key={profile} value={profile} />
            ))}
          </datalist>
        </div>
      )}
      {configuredKey ? (
        <p className="text-sm text-muted-foreground">API key already configured</p>
      ) : (
        <div className="grid gap-1.5">
          <label className={labelClass} htmlFor={`${id}-key`}>
            API key{name && <span className="sr-only"> for {name}</span>}
          </label>
          <div className="relative">
            <input
              id={`${id}-key`}
              className={cn(fieldClass, 'pr-11')}
              type={visible ? 'text' : 'password'}
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              placeholder="Paste API key"
              aria-invalid={keyError}
              aria-describedby={error && !nameError ? description : undefined}
              value={row.key}
              onChange={(event) => onChange({ key: event.target.value })}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={`${visible ? 'Hide' : 'Show'} API key${name ? ` for ${name}` : ''}`}
              onClick={() => setVisible(!visible)}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 text-muted-foreground"
            >
              {visible ? <EyeOff /> : <Eye />}
            </Button>
          </div>
        </div>
      )}
      {error && (
        <p id={description} role="alert" className="text-sm text-destructive">
          {profileError(error)}
        </p>
      )}
    </div>
  )
}

export function ConnectProfilesForm({
  setup,
  token,
  onConnected,
  onAlreadyConfigured,
  onCancel,
}: {
  setup?: Extract<SetupStatus, { configured: false }>
  token?: string | null
  onConnected: (status: ConnectedProfiles, id: string) => void
  onAlreadyConfigured?: () => void
  onCancel?: () => void
}) {
  const [rows, setRows] = useState<ProfileRow[]>(() => [{ ...newRow(0), primary: Boolean(setup) }])
  const [address, setAddress] = useState(defaultGatewayAddress)
  const [showAddress, setShowAddress] = useState(false)
  const [results, setResults] = useState<Map<number, SetupErrorCode | undefined>>(new Map())
  const [error, setError] = useState<string>()
  const [checking, setChecking] = useState(false)
  const nextSlot = useRef(1)
  const inFlight = useRef<AbortController>(null)
  const addressId = useId()
  const inDialog = Boolean(onCancel)
  const suggestions = useProfileSuggestions(token)
  const addressValue = address.trim().replace(/\/+$/, '')
  const url =
    addressValue && (addressValue.includes('://') ? addressValue : `http://${addressValue}`)
  const primaryId =
    setup?.legacyProfile ?? url.match(/\/p\/([a-z0-9][a-z0-9_-]{0,63})$/)?.[1] ?? 'default'
  const configuredKey = setup?.needsKey === false
  const selected = rows.flatMap((row) =>
    row.primary && !row.key.trim() && !configuredKey && rows.length > 1
      ? []
      : [{ slot: row.slot, id: row.primary ? primaryId : row.id.trim(), key: row.key.trim() }],
  )
  const verified = selected.filter(({ slot }) => results.has(slot) && !results.get(slot))
  const detected = (suggestions.data ?? []).filter(
    (id) => !rows.some((row) => (row.primary ? primaryId : row.id.trim()) === id),
  )

  useEffect(() => () => inFlight.current?.abort(), [])

  function clearResults() {
    setResults(new Map())
    setError(undefined)
  }

  function chooseDetected(id: string) {
    clearResults()
    const blank = rows.find((row) => !row.primary && !row.id.trim())
    if (blank) setRows(rows.map((row) => (row === blank ? { ...row, id } : row)))
    else if (setup) setRows([...rows, { ...newRow(nextSlot.current++), id }])
    else setRows([{ ...newRow(rows[0].slot), id }])
  }

  async function submit(event: FormEvent, onlyVerified = false) {
    event.preventDefault()
    if (token === null || inFlight.current) return
    const submitting = onlyVerified ? verified : selected
    const controller = new AbortController()
    inFlight.current = controller
    setChecking(true)
    setError(undefined)
    try {
      const connected = await connectProfiles(
        token,
        {
          url: setup?.needsUrl ? url : undefined,
          profiles: submitting.map(({ id, key }) => ({ id, key })),
        },
        controller.signal,
      )
      if (!controller.signal.aborted) onConnected(connected, submitting[0].id)
    } catch (cause) {
      if (controller.signal.aborted) return
      if (cause instanceof SetupError && cause.code === 'already_configured') {
        onAlreadyConfigured?.()
      } else if (cause instanceof SetupError && cause.code === 'profiles_failed') {
        setResults(new Map(submitting.map(({ slot }, index) => [slot, cause.rows[index]])))
        if (cause.rows.slice(submitting.length).some(Boolean)) setError(cause.message)
        if (
          setup?.needsUrl &&
          cause.rows.every(
            (code) =>
              code === 'gateway_incompatible' ||
              code === 'gateway_timeout' ||
              code === 'profile_unavailable',
          )
        )
          setShowAddress(true)
      } else {
        if (cause instanceof SetupError && cause.code === 'invalid_url') setShowAddress(true)
        setError(
          cause instanceof SetupError
            ? cause.message
            : 'Could not connect to the Hermes UI server.',
        )
      }
    } finally {
      inFlight.current = null
      if (!controller.signal.aborted) setChecking(false)
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="grid gap-4" aria-busy={checking}>
      <fieldset disabled={checking || token === null} className="grid min-w-0 gap-3">
        <legend className="sr-only">Profiles to connect</legend>
        {setup?.needsUrl && (
          <div className="flex flex-col gap-2 text-sm">
            {showAddress ? (
              <>
                <label htmlFor={addressId} className="font-medium">
                  Gateway address
                </label>
                <input
                  id={addressId}
                  autoComplete="url"
                  spellCheck={false}
                  value={address}
                  placeholder={defaultGatewayAddress}
                  className={cn(inputClass, 'font-mono')}
                  onChange={(event) => {
                    setAddress(event.target.value)
                    clearResults()
                  }}
                />
              </>
            ) : (
              <div className="flex items-center justify-between gap-2 text-muted-foreground">
                <span>
                  Gateway <code className="text-xs">{address || defaultGatewayAddress}</code>
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowAddress(true)}
                >
                  Change
                </Button>
              </div>
            )}
          </div>
        )}
        {rows.map((row) => (
          <ProfileFields
            key={row.slot}
            row={row}
            name={row.primary ? primaryId : row.id.trim()}
            configuredKey={Boolean(row.primary && configuredKey)}
            suggestions={detected}
            error={results.get(row.slot)}
            verified={results.has(row.slot) && !results.get(row.slot)}
            inDialog={inDialog}
            onChange={(change) => {
              clearResults()
              setRows(
                rows.map((entry) => (entry.slot === row.slot ? { ...entry, ...change } : entry)),
              )
            }}
            onRemove={
              !row.primary && rows.length > 1
                ? () => {
                    clearResults()
                    setRows(rows.filter((entry) => entry.slot !== row.slot))
                  }
                : undefined
            }
          />
        ))}
        {detected.length > 0 && rows.length < 16 && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            <span className="mr-1">Found in Hermes</span>
            {detected.slice(0, 5).map((id) => (
              <Button
                key={id}
                type="button"
                size="sm"
                variant="outline"
                className="rounded-full"
                title={id}
                onClick={() => chooseDetected(id)}
              >
                {profileLabel(id)}
              </Button>
            ))}
          </div>
        )}
        {setup && rows.length < 16 && (
          <Button
            type="button"
            variant="ghost"
            className="justify-self-start text-muted-foreground"
            onClick={() => {
              clearResults()
              setRows([...rows, newRow(nextSlot.current++)])
            }}
          >
            <Plus /> Add another profile
          </Button>
        )}
      </fieldset>
      {token === null && (
        <p role="status" className="text-sm text-muted-foreground">
          Open the private setup link printed by Hermes UI to continue.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className={inDialog ? 'flex flex-wrap justify-end gap-2 border-t pt-4' : 'grid'}>
        {onCancel && (
          <Button type="button" variant="outline" size="lg" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button
          type="submit"
          disabled={checking || token === null}
          size={inDialog ? 'lg' : undefined}
          className={inDialog ? 'min-w-24' : 'h-11 rounded-full'}
        >
          {checking ? 'Checking connection…' : 'Connect'}
        </Button>
      </div>
      {!checking && verified.length > 0 && (
        <Button
          type="button"
          variant="outline"
          className="rounded-full"
          onClick={(event) => void submit(event, true)}
        >
          Continue with verified profiles
        </Button>
      )}
    </form>
  )
}
