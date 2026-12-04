import { Check, Eye, EyeOff, Plus, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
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
const profileNameErrors: SetupErrorCode[] = [
  'invalid_profile',
  'duplicate_profile',
  'profile_unavailable',
]

function ProfileKeyField({
  id,
  name,
  value,
  configured,
  labelClass,
  fieldClass,
  error,
  description,
  onChange,
}: {
  id: string
  name: string
  value: string
  configured: boolean
  labelClass: string
  fieldClass: string
  error?: SetupErrorCode
  description?: string
  onChange: (value: string) => void
}) {
  const [visible, setVisible] = useState(false)
  const keyError = error === 'invalid_key' || error === 'key_rejected'
  const visibilityLabel = visible ? 'Hide API key' : 'Show API key'

  if (configured) return <p className="text-sm text-muted-foreground">API key already configured</p>

  return (
    <div className="grid gap-1.5">
      <label className={labelClass} htmlFor={id}>
        API key{name && <span className="sr-only"> for {name}</span>}
      </label>
      <div className="relative">
        <input
          id={id}
          className={cn(fieldClass, 'pr-11')}
          type={visible ? 'text' : 'password'}
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          placeholder="Paste API key"
          aria-invalid={keyError}
          aria-describedby={description}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={name ? `${visibilityLabel} for ${name}` : visibilityLabel}
          onClick={() => setVisible(!visible)}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 text-muted-foreground"
        >
          {visible ? <EyeOff /> : <Eye />}
        </Button>
      </div>
    </div>
  )
}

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
  const nameError = profileNameErrors.some((code) => code === error)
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
            aria-invalid={nameError}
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
      <ProfileKeyField
        id={`${id}-key`}
        name={name}
        value={row.key}
        configured={configuredKey}
        labelClass={labelClass}
        fieldClass={fieldClass}
        error={error}
        description={nameError ? undefined : description}
        onChange={(key) => onChange({ key })}
      />
      {error && (
        <p id={description} role="alert" className="text-sm text-destructive">
          {profileError(error)}
        </p>
      )}
    </div>
  )
}

function GatewayAddressField({
  address,
  editing,
  onEdit,
  onChange,
}: {
  address: string
  editing: boolean
  onEdit: () => void
  onChange: (address: string) => void
}) {
  const id = useId()

  if (!editing) {
    return (
      <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
        <span>
          Gateway <code className="text-xs">{address || defaultGatewayAddress}</code>
        </span>
        <Button type="button" variant="ghost" size="sm" onClick={onEdit}>
          Change
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-2 text-sm">
      <label htmlFor={id} className="font-medium">
        Gateway address
      </label>
      <input
        id={id}
        autoComplete="url"
        spellCheck={false}
        value={address}
        placeholder={defaultGatewayAddress}
        className={cn(inputClass, 'font-mono')}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  )
}

function gatewayConnection(address: string) {
  const value = address.trim().replace(/\/+$/, '')
  const url = value && (value.includes('://') ? value : `http://${value}`)
  let profile: string | undefined
  try {
    profile = new URL(url).pathname.match(/\/p\/([a-z0-9][a-z0-9_-]{0,63})\/*$/)?.[1]
  } catch {
    // The server validates the address on submit.
  }
  return { url, profile: profile ?? 'default' }
}

function ProfileFormActions({
  checking,
  disabled,
  onCancel,
  onContinue,
}: {
  checking: boolean
  disabled: boolean
  onCancel?: () => void
  onContinue?: () => void
}) {
  return (
    <>
      <div className={onCancel ? 'flex flex-wrap justify-end gap-2 border-t pt-4' : 'grid'}>
        {onCancel && (
          <Button type="button" variant="outline" size="lg" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button
          type="submit"
          disabled={disabled}
          size={onCancel ? 'lg' : undefined}
          className={onCancel ? 'min-w-24' : 'h-11 rounded-full'}
        >
          {checking ? 'Checking connection…' : 'Connect'}
        </Button>
      </div>
      {onContinue && (
        <Button type="button" variant="outline" className="rounded-full" onClick={onContinue}>
          Continue with verified profiles
        </Button>
      )}
    </>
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
  const inDialog = Boolean(onCancel)
  const disabled = checking || token === null
  const canAddRow = rows.length < 16
  const suggestions = useProfileSuggestions(token)
  const { url, profile } = gatewayConnection(address)
  const primaryId = setup?.legacyProfile ?? profile
  const configuredKey = setup?.needsKey === false
  const fields = rows.map((row) => {
    const error = results.get(row.slot)
    return {
      row,
      id: row.primary ? primaryId : row.id.trim(),
      error,
      verified: results.has(row.slot) && !error,
    }
  })
  const selected = fields.filter(
    ({ row }) => !row.primary || row.key.trim() || configuredKey || rows.length === 1,
  )
  const verified = selected.filter((field) => field.verified)
  const detected = (suggestions.data ?? []).filter((id) => !fields.some((field) => field.id === id))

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

  async function submit(onlyVerified = false) {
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
          profiles: submitting.map(({ id, row }) => ({ id, key: row.key.trim() })),
        },
        controller.signal,
      )
      if (!controller.signal.aborted) onConnected(connected, submitting[0].id)
    } catch (cause) {
      if (controller.signal.aborted) return
      if (cause instanceof SetupError && cause.code === 'already_configured') {
        onAlreadyConfigured?.()
      } else if (cause instanceof SetupError && cause.code === 'profiles_failed') {
        setResults(new Map(submitting.map(({ row }, index) => [row.slot, cause.rows[index]])))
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
    <form
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
      className="grid gap-4"
      aria-busy={checking}
    >
      <fieldset disabled={disabled} className="grid min-w-0 gap-3">
        <legend className="sr-only">Profiles to connect</legend>
        {setup?.needsUrl && (
          <GatewayAddressField
            address={address}
            editing={showAddress}
            onEdit={() => setShowAddress(true)}
            onChange={(value) => {
              setAddress(value)
              clearResults()
            }}
          />
        )}
        {fields.map(({ row, id, error, verified }) => (
          <ProfileFields
            key={row.slot}
            row={row}
            name={id}
            configuredKey={Boolean(row.primary && configuredKey)}
            suggestions={detected}
            error={error}
            verified={verified}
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
        {canAddRow && detected.length > 0 && (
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
        {setup && canAddRow && (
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
      <ProfileFormActions
        checking={checking}
        disabled={disabled}
        onCancel={onCancel}
        onContinue={!checking && verified.length > 0 ? () => void submit(true) : undefined}
      />
    </form>
  )
}
