import { ShieldCheck } from 'lucide-react'
import { lazy, memo, Suspense, useState } from 'react'
import type { ApprovalChoice } from '@/api/runs'
import type { RunControl } from '@/hooks/use-hermes-runs'
import type { Message } from '@/lib/chat-types'
import { appUpdates } from '@/lib/app-updates'
import { cn } from '@/lib/utils'
import { CopyControl } from '@/components/copy-control'
import { Button } from '@/components/ui/button'
import { SentAttachments } from './attachment-preview'
import { ToolActivity } from './tool-activity'

function PlainResponse({ text }: { text: string }) {
  return <p className="whitespace-pre-wrap wrap-anywhere">{text}</p>
}

const ResponseMarkdown = lazy(() =>
  import('@/components/response-markdown')
    .then(({ ResponseMarkdown }) => ({ default: ResponseMarkdown }))
    .catch((error: unknown) => {
      // Keep the reply readable if an update or offline visit leaves the chunk unavailable.
      appUpdates.reportDeferredAssetError(error)
      return { default: PlainResponse }
    }),
)

function Approval({
  command,
  onDecide,
  choices,
  pending,
}: {
  command: string
  onDecide: (decision: ApprovalChoice) => void
  choices: ApprovalChoice[]
  pending: boolean
}) {
  return (
    <section
      aria-label="Command approval"
      className="flex min-w-0 flex-col gap-3 rounded-2xl border p-3.5 sm:px-4"
    >
      <h3 className="flex items-center gap-2 text-sm font-medium">
        <ShieldCheck className="size-4 shrink-0" />
        Hermes wants to run a command
      </h3>
      <code className="overflow-x-auto rounded-[10px] bg-muted px-3 py-2.5 text-[13px]">
        {command}
      </code>
      <div className="flex flex-wrap gap-2">
        {choices.map((choice) => (
          <Button
            key={choice}
            size="lg"
            variant={choice === 'once' ? 'default' : 'outline'}
            className="rounded-full px-4"
            disabled={pending}
            onClick={() => onDecide(choice)}
          >
            {
              {
                once: 'Allow once',
                session: 'Allow for this chat',
                always: 'Always allow',
                deny: 'Deny',
              }[choice]
            }
          </Button>
        ))}
      </div>
    </section>
  )
}

export function RunControlCard({
  control,
  onRespond,
}: {
  control: RunControl
  onRespond: (value: string) => Promise<void>
}) {
  const [pending, setPending] = useState(false)
  const [answer, setAnswer] = useState('')
  async function respond(value: string) {
    setPending(true)
    try {
      await onRespond(value)
    } finally {
      setPending(false)
    }
  }
  if (control.kind === 'approval')
    return (
      <Approval
        command={control.command}
        choices={control.choices}
        pending={pending}
        onDecide={(value) => {
          void respond(value)
        }}
      />
    )
  return (
    <form
      className="flex min-w-0 flex-col gap-3 rounded-2xl border p-3.5 sm:px-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (answer.trim()) void respond(answer)
      }}
    >
      <label className="grid gap-2 text-sm">
        {control.question}
        <input
          className="rounded-lg border px-3 py-2"
          aria-label="Answer Hermes"
          value={answer}
          onChange={(event) => setAnswer(event.target.value)}
        />
      </label>
      <Button
        className="self-start rounded-full"
        type="submit"
        disabled={pending || !answer.trim()}
      >
        Reply
      </Button>
    </form>
  )
}

export const ChatMessage = memo(function ChatMessage({
  message,
  searchMatch,
  progressMatch,
}: {
  message: Message
  searchMatch?: boolean
  progressMatch?: string
}) {
  const anchor = searchMatch ? { 'data-search-match': '', tabIndex: -1 } : undefined
  const highlight = searchMatch && 'ring-2 ring-info/60 ring-offset-4 ring-offset-background'
  if (message.role === 'user') {
    return (
      <article {...anchor} aria-label="Your message" className="flex min-w-0 flex-col items-end">
        <div className="flex max-w-[88%] flex-col items-end gap-2.5 sm:max-w-[76%]">
          <SentAttachments attachments={message.attachments} />
          {message.text && (
            <p
              className={cn(
                'max-w-full whitespace-pre-wrap rounded-[20px] bg-muted px-4 py-2.5 leading-normal [overflow-wrap:anywhere]',
                highlight,
              )}
            >
              {message.text}
            </p>
          )}
        </div>
      </article>
    )
  }

  const updateIndex = progressMatch
    ? message.activity?.updateIds?.indexOf(progressMatch)
    : undefined
  return (
    <article
      {...anchor}
      aria-label="Response from Hermes"
      className={cn('flex min-w-0 flex-col gap-3.5 rounded-lg', highlight)}
    >
      {message.activity && (
        <ToolActivity
          key={progressMatch}
          {...message.activity}
          targetUpdate={updateIndex === -1 ? undefined : updateIndex}
        />
      )}
      {message.text && (
        <>
          <Suspense fallback={<PlainResponse text={message.text} />}>
            <ResponseMarkdown text={message.text} sources={message.sources} />
          </Suspense>
          <div className="-ml-2 flex gap-0.5">
            <CopyControl text={message.text} label="Copy response" />
          </div>
        </>
      )}
    </article>
  )
})
