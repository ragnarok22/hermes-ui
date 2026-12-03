import { Check, Copy } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'

export function CopyControl({
  text,
  label,
  visibleLabel = false,
}: {
  text: string
  label: string
  visibleLabel?: boolean
}) {
  const [status, setStatus] = useState<'ready' | 'copied' | 'error'>('ready')

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setStatus('copied')
    } catch {
      setStatus('error')
    }
  }

  return (
    <span className="inline-flex items-center gap-1">
      <Button
        type="button"
        variant="ghost"
        size={visibleLabel ? 'sm' : 'icon'}
        aria-label={label}
        title={label}
        className="text-muted-foreground"
        onClick={() => void copy()}
      >
        {status === 'copied' ? <Check /> : <Copy />}
        {visibleLabel && (status === 'copied' ? 'Copied' : label)}
      </Button>
      {status === 'copied' && (
        <span className="sr-only" role="status">
          Copied to clipboard.
        </span>
      )}
      {status === 'error' && (
        <span role="status" className="text-xs text-muted-foreground">
          Select the text to copy it.
        </span>
      )}
    </span>
  )
}
