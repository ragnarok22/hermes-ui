import { Link } from 'react-router-dom'
import { useProfile, useProfilePath } from '@/api/profile-context'
import { Button } from '@/components/ui/button'
import { admissionHelp } from '@/hooks/use-hermes-runs'
import { runTracking, type OpeningChat } from '@/lib/tracked-runs'

export function OpeningChatRecovery({
  opening,
  failed,
  onReset,
}: {
  opening?: OpeningChat
  failed: boolean
  onReset: () => void
}) {
  const storageScope = useProfile()?.storageScope
  const path = useProfilePath()
  if (!opening?.created) return null
  const tracking = runTracking(opening.id, storageScope)
  if (!tracking && !failed) return null

  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      {!failed && tracking?.kind === 'admission' && (
        <p role="status" className="w-full text-sm text-muted-foreground">
          {admissionHelp(tracking)}
        </p>
      )}
      <Button variant="outline" asChild>
        <Link to={path('/c/' + encodeURIComponent(opening.id))}>Open existing chat</Link>
      </Button>
      <Button variant="ghost" onClick={onReset}>
        Use a different chat
      </Button>
    </div>
  )
}
