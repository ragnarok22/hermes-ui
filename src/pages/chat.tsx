import { Share } from 'lucide-react'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { useHref, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useMocks } from '@/api/client'
import { useMessages, useSession } from '@/api/sessions'
import { TopBar } from '@/components/app-layout'
import { Composer } from '@/components/chat/composer'
import { ChatMessage, RunControlCard } from '@/components/chat/message'
import { ModelPicker } from '@/components/chat/model-picker'
import { RunReviewNotice } from '@/components/chat/run-review-notice'
import { CopyControl } from '@/components/copy-control'
import { EmptyPage } from '@/components/page-content'
import { RequestState } from '@/components/request-state'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { useRuns } from '@/hooks/use-hermes-runs'
import { suggestions } from '@/lib/chat-copy'
import type { Prompt, Session } from '@/mockup-data'
import { useDemo } from '@/stores/demo-store'
import { useModelSelection, useSelectedModel } from '@/stores/model-selection'

export function NewChat() {
  const location = useLocation()
  return (
    <NewChatForm
      key={location.key}
      initialDraft={typeof location.state?.draft === 'string' ? location.state.draft : ''}
    />
  )
}

function NewChatForm({ initialDraft }: { initialDraft: string }) {
  const [draft, setDraft] = useState(initialDraft)
  const [error, setError] = useState<Error>()
  const [creating, setCreating] = useState(false)
  const model = useDemo((state) => state.defaultModel)
  const send = useDemo((state) => state.send)
  const { openConversation } = useRuns()
  const selection = useSelectedModel()
  const select = useModelSelection((state) => state.select)
  const navigate = useNavigate()

  return (
    <>
      <TopBar>
        <ModelPicker value={model} />
      </TopBar>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 sm:px-5">
        <div className="mx-auto flex min-h-full max-w-[760px] flex-col justify-center gap-7 pb-[max(40px,env(safe-area-inset-bottom))] pt-5 sm:pb-20">
          <h1 className="text-center text-[26px] font-medium tracking-tight sm:text-[30px]">
            What are we working on today?
          </h1>
          <Composer
            hero
            draft={draft}
            setDraft={setDraft}
            onSend={async (prompt) => {
              if (creating) return false
              setCreating(true)
              setError(undefined)
              try {
                const id = useMocks
                  ? send(prompt)
                  : await openConversation(prompt.text, selection, prompt.mode)
                if (!id) return false
                if (selection && !useMocks) select(selection, id)
                void navigate('/c/' + encodeURIComponent(id))
                return true
              } catch (cause) {
                setError(cause instanceof Error ? cause : new Error('Could not create the chat.'))
                return false
              } finally {
                setCreating(false)
              }
            }}
          />
          {creating && <RequestState loading />}
          {error && <RequestState error={error} />}
          <div className="flex flex-wrap justify-center gap-2">
            {suggestions.map((suggestion) => (
              <Button
                key={suggestion.label}
                variant="outline"
                size="lg"
                className="h-10 rounded-full px-3.5 font-normal"
                onClick={() => setDraft(suggestion.text)}
              >
                {suggestion.label}
              </Button>
            ))}
          </div>
        </div>
      </div>
    </>
  )
}

function ShareChat({ session }: { session: Session }) {
  const path = useHref('/c/' + encodeURIComponent(session.id))
  const url = new URL(path, window.location.href).href
  const transcript = session.messages
    .map((message) =>
      message.role === 'user'
        ? ['You', message.text, ...message.attachments.map(({ name }) => name)]
            .filter(Boolean)
            .join('\n')
        : ['Hermes', message.text, message.log?.code, message.afterLog, message.approval?.command]
            .filter(Boolean)
            .join('\n'),
    )
    .join('\n\n')

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="lg" aria-label="Share" className="rounded-full px-3">
          <Share />
          <span className="hidden sm:inline">Share</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>Share chat</DialogTitle>
        <DialogDescription>
          {useMocks
            ? 'This link opens the chat when it is saved in this browser.'
            : 'This link requires access to this Hermes instance.'}{' '}
          Copy the transcript to share the conversation.
        </DialogDescription>
        <input
          readOnly
          value={url}
          aria-label="Chat link"
          onFocus={(event) => event.target.select()}
          className="min-w-0 rounded-lg border px-3 py-2 text-sm"
        />
        <div className="flex flex-wrap gap-2">
          <CopyControl text={url} label="Copy link" visibleLabel />
          <CopyControl text={transcript} label="Copy transcript" visibleLabel />
        </div>
      </DialogContent>
    </Dialog>
  )
}

const usd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 4,
})

function ChatCost({ estimate }: { estimate?: number | null }) {
  const hasEstimate = typeof estimate === 'number' && Number.isFinite(estimate) && estimate >= 0
  const amount = hasEstimate
    ? estimate > 0 && estimate < 0.0001
      ? '<' + usd.format(0.0001)
      : usd.format(estimate)
    : undefined
  return (
    <p className="mt-2 text-center text-xs tabular-nums text-muted-foreground" role="status">
      {amount ? <>Estimated chat cost · {amount} USD</> : 'Estimated chat cost unavailable'}
    </p>
  )
}

function ChatThread({
  session,
  estimatedCost,
}: {
  session: Session
  estimatedCost?: number | null
}) {
  const [draft, setDraft] = useState('')
  const scroll = useRef<HTMLDivElement>(null)
  const shouldFollow = useRef(true)
  const demoBusy = useDemo((state) => Boolean(state.runs[session.id]))
  const runs = useRuns()
  const model = useSelectedModel(session.id)
  const turn = runs.turns[session.id]
  const busy = useMocks ? demoBusy : Boolean(turn?.running)
  const blocked = !useMocks && Boolean(turn?.review || turn?.checking || turn?.disconnected)
  const send = useDemo((state) => state.send)
  const stop = useDemo((state) => state.stop)

  const restore = useEffectEvent((id: string) => {
    runs.restore(id)
  })
  useEffect(() => {
    if (!useMocks) restore(session.id)
  }, [session.id])

  const previous = useRef({ count: session.messages.length, busy })
  useEffect(() => {
    const count = session.messages.length
    const changed = previous.current.count !== count || previous.current.busy !== busy
    previous.current = { count, busy }
    if ((changed || turn) && shouldFollow.current && scroll.current)
      scroll.current.scrollTop = scroll.current.scrollHeight
  }, [session.messages.length, busy, turn])

  function submit(prompt: Prompt) {
    shouldFollow.current = true
    return useMocks
      ? Boolean(send(prompt, session.id))
      : runs.send(session.id, prompt.text, model, prompt.mode)
  }

  const messages = [...session.messages]
  if (!useMocks && turn?.accepted) {
    const user = messages.find(
      (message) =>
        message.role === 'user' && !turn.before.has(message.id) && message.text === turn.text,
    )
    const assistant = messages.findLast(
      (message) =>
        message.role === 'assistant' &&
        !turn.before.has(message.id) &&
        message.text === turn.output,
    )
    if (turn.text && !user)
      messages.push({ id: turn.key + '-user', role: 'user', text: turn.text, attachments: [] })
    const activity = turn.tools.length
      ? { tools: turn.tools, seconds: Math.round(turn.elapsed ?? 0) }
      : undefined
    if (assistant?.role === 'assistant' && activity) {
      messages[messages.indexOf(assistant)] = { ...assistant, activity }
    } else if (!assistant && (turn.output || activity)) {
      messages.push({ id: turn.key + '-assistant', role: 'assistant', text: turn.output, activity })
    }
  }

  return (
    <>
      <TopBar action={<ShareChat session={session} />}>
        <ModelPicker value={session.model} sessionId={session.id} />
      </TopBar>
      <div
        ref={scroll}
        className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 pt-2 sm:px-5"
        onScroll={(event) => {
          const node = event.currentTarget
          shouldFollow.current = node.scrollHeight - node.scrollTop - node.clientHeight < 80
        }}
      >
        <div className="mx-auto flex max-w-[760px] flex-col gap-7">
          <h1 className="sr-only">{session.title}</h1>
          {messages.map((message, index) => (
            <ChatMessage
              key={message.id}
              message={message}
              sessionId={session.id}
              canRegenerate={useMocks && !busy && index === messages.length - 1}
            />
          ))}
          {!useMocks &&
            turn?.controls.map((control) => (
              <RunControlCard
                key={control.key}
                control={control}
                onRespond={(value) => runs.respond(session.id, control, value)}
              />
            ))}
          {!useMocks && turn?.review && (
            <RunReviewNotice
              review={turn.review}
              onReview={() => void runs.markReviewed(session.id)}
              onCheck={() => runs.reconnect(session.id)}
            />
          )}
          {!useMocks && turn?.reviewed && (
            <p role="status" className="text-sm text-muted-foreground">
              Run marked as reviewed.
            </p>
          )}
          {!useMocks && turn?.checking && (
            <p role="status" className="text-sm text-muted-foreground">
              Checking run status…
            </p>
          )}
          {turn?.error && (
            <RequestState
              error={new Error(turn.error)}
              retry={
                turn.disconnected
                  ? () => runs.reconnect(session.id)
                  : turn.admissionUncertain
                    ? () => runs.retryAdmission(session.id)
                    : undefined
              }
            />
          )}
          {busy && !turn?.disconnected && !turn?.controls.length && (
            <p className="flex items-center gap-2.5 text-sm text-muted-foreground" role="status">
              <span className="size-2 rounded-full bg-foreground motion-safe:animate-pulse" />
              Hermes is working…
            </p>
          )}
        </div>
      </div>
      <div className="px-3 pb-[max(14px,env(safe-area-inset-bottom))] pt-1 sm:px-5">
        <div className="mx-auto max-w-[760px]">
          <Composer
            draft={draft}
            setDraft={setDraft}
            busy={busy}
            blocked={blocked}
            stopping={turn?.stopping}
            onSend={submit}
            onStop={() => {
              if (useMocks) stop(session.id)
              else void runs.stop(session.id)
            }}
          />
          {useMocks && (
            <p className="mt-2 text-center text-xs text-muted-foreground">
              Demo mode · simulated messages and actions
            </p>
          )}
          {!useMocks && (session.messages.length > 0 || estimatedCost != null) && (
            <ChatCost estimate={estimatedCost} />
          )}
        </div>
      </div>
    </>
  )
}

export function Conversation() {
  const { id } = useParams()
  const session = useDemo((state) => state.sessions.find((entry) => entry.id === id))
  return useMocks ? (
    session ? (
      <ChatThread key={session.id} session={session} />
    ) : (
      <EmptyPage title="Chat not found" />
    )
  ) : (
    <LiveConversation id={id ?? ''} />
  )
}

function LiveConversation({ id }: { id: string }) {
  const session = useSession(id)
  const messages = useMessages(id)
  const error =
    (session.data ? undefined : session.error) ?? (messages.data ? undefined : messages.error)
  if (session.isLoading || messages.isLoading || error)
    return (
      <>
        <TopBar />
        <div className="mx-auto w-full max-w-[760px] px-4">
          <RequestState
            loading={!error}
            error={error}
            retry={() => {
              void session.refetch()
              void messages.refetch()
            }}
          />
        </div>
      </>
    )
  if (!session.data) return <EmptyPage title="Chat not found" />
  const view: Session = {
    id,
    title: session.data.title || 'Conversation',
    model: session.data.model ?? '',
    group: 'recent',
    messages: messages.data ?? [],
  }
  return <ChatThread key={id} session={view} estimatedCost={session.data.estimated_cost_usd} />
}
