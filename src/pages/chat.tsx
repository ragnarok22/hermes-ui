import { Share } from 'lucide-react'
import { memo, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { useHref, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useMocks } from '@/api/client'
import { useModels } from '@/api/models'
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
import { useRuns, useRunState, type LiveTurn } from '@/hooks/use-hermes-runs'
import type { RunPrompt } from '@/lib/chat-attachments'
import { suggestions } from '@/lib/chat-copy'
import { isMeteredModel } from '@/lib/model-billing'
import type { Message, Session } from '@/mockup-data'
import { useDemo } from '@/stores/demo-store'
import { useModelSelection, useSelectedModel } from '@/stores/model-selection'
import { conversationPageTitle, homePageTitle } from '../../shared/page-metadata.ts'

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
  const runs = useRuns()
  const pendingSession = useRef<string | undefined>(undefined)
  const selection = useSelectedModel()
  const selectModel = useModelSelection((state) => state.select)
  const navigate = useNavigate()

  async function openChat(prompt: RunPrompt) {
    if (useMocks) return send(prompt)
    if (!prompt.attachments.length && !pendingSession.current)
      return runs.openConversation(prompt, selection)
    // Keep the original files and session available if the first submission is rejected.
    const id = pendingSession.current ?? (await runs.createConversation(prompt))
    pendingSession.current = id
    if (!(await runs.send(id, prompt, selection))) {
      throw new Error(runs.turnStore.getState()[id]?.error ?? 'Could not send the message.')
    }
    return id
  }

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
                const id = await openChat(prompt)
                if (!id) return false
                if (selection && !useMocks) selectModel(selection, id)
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

const ShareChat = memo(function ShareChat({ id, messages }: { id: string; messages: Message[] }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="lg" aria-label="Share" className="rounded-full px-3">
          <Share />
          <span className="hidden sm:inline">Share</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <ShareChatDetails id={id} messages={messages} />
      </DialogContent>
    </Dialog>
  )
})

function ShareChatDetails({ id, messages }: { id: string; messages: Message[] }) {
  const path = useHref('/c/' + encodeURIComponent(id))
  const url = new URL(path, window.location.href).href
  const transcript = messages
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
    <>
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
    </>
  )
}

type AssistantMessage = Extract<Message, { role: 'assistant' }>
type UserMessage = Extract<Message, { role: 'user' }>

function userMessageKey({ text, attachments }: Pick<UserMessage, 'text' | 'attachments'>) {
  return JSON.stringify([text, attachments.map(({ name }) => name)])
}

const MessageHistory = memo(function MessageHistory({
  messages,
  sessionId,
  canRegenerate,
  messageWithActivity,
}: {
  messages: Message[]
  sessionId: string
  canRegenerate: boolean
  messageWithActivity?: AssistantMessage
}) {
  return messages.map((message, index) => (
    <ChatMessage
      key={message.id}
      message={messageWithActivity?.id === message.id ? messageWithActivity : message}
      sessionId={sessionId}
      canRegenerate={canRegenerate && index === messages.length - 1}
    />
  ))
})

function useTurnMessages(messages: Message[], turn: LiveTurn | undefined) {
  const before = turn?.before
  const saved = useMemo(() => {
    if (!before) return
    // An identical message from an earlier turn must not replace the pending message.
    const prompts = new Set<string>()
    const answers = new Map<string, AssistantMessage>()
    for (const message of messages) {
      if (before.has(message.id)) continue
      if (message.role === 'user') prompts.add(userMessageKey(message))
      else answers.set(message.text, message)
    }
    return { prompts, answers }
  }, [messages, before])

  const key = turn?.key
  const prompt = turn?.text
  const attachments = turn?.attachments
  const pendingUser = useMemo<UserMessage | undefined>(() => {
    if (!key || (!prompt && !attachments?.length)) return
    const message: UserMessage = {
      id: key + '-user',
      role: 'user',
      text: prompt ?? '',
      attachments: attachments ?? [],
    }
    if (!saved?.prompts.has(userMessageKey(message))) return message
  }, [key, prompt, attachments, saved])
  const answer = turn ? saved?.answers.get(turn.output) : undefined
  const tools = turn?.tools
  const seconds = Math.round(turn?.elapsed ?? 0)
  const messageWithActivity = useMemo(
    () => (answer && tools?.length ? { ...answer, activity: { tools, seconds } } : undefined),
    [answer, tools, seconds],
  )
  const pendingAssistant: AssistantMessage | undefined =
    turn && !answer && (turn.output || tools?.length)
      ? {
          id: turn.key + '-assistant',
          role: 'assistant',
          text: turn.output,
          activity: tools?.length ? { tools, seconds } : undefined,
        }
      : undefined

  return { pendingUser, pendingAssistant, messageWithActivity }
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
  const turn = useRunState((turns) => turns[session.id])
  const busy = useMocks ? demoBusy : Boolean(turn?.running)
  const blocked = !useMocks && Boolean(turn?.review || turn?.checking || turn?.disconnected)
  const send = useDemo((state) => state.send)
  const stop = useDemo((state) => state.stop)
  const { pendingUser, pendingAssistant, messageWithActivity } = useTurnMessages(
    session.messages,
    !useMocks && turn?.accepted ? turn : undefined,
  )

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

  function submit(prompt: RunPrompt) {
    shouldFollow.current = true
    return useMocks ? Boolean(send(prompt, session.id)) : runs.send(session.id, prompt, model)
  }

  return (
    <>
      <TopBar action={<ShareChat id={session.id} messages={session.messages} />}>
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
          <MessageHistory
            messages={session.messages}
            sessionId={session.id}
            canRegenerate={useMocks && !busy}
            messageWithActivity={messageWithActivity}
          />
          {pendingUser && (
            <ChatMessage
              key={pendingUser.id}
              message={pendingUser}
              sessionId={session.id}
              canRegenerate={false}
            />
          )}
          {pendingAssistant && (
            <ChatMessage
              key={pendingAssistant.id}
              message={pendingAssistant}
              sessionId={session.id}
              canRegenerate={false}
            />
          )}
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
          <p
            className="flex items-center gap-2.5 text-sm text-muted-foreground empty:absolute"
            role="status"
          >
            {busy && !turn?.disconnected && !turn?.controls.length && (
              <>
                <span
                  aria-hidden="true"
                  className="working-dots inline-flex shrink-0 items-center gap-1 text-info"
                >
                  <span className="size-1.5 rounded-full bg-current" />
                  <span className="size-1.5 rounded-full bg-current" />
                  <span className="size-1.5 rounded-full bg-current" />
                </span>
                Hermes is working…
              </>
            )}
          </p>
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
            estimatedCost={estimatedCost}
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
        </div>
      </div>
    </>
  )
}

export function Conversation() {
  const { id = '' } = useParams()
  return useMocks ? <DemoConversation id={id} /> : <LiveConversation id={id} />
}

function useConversationTitle(title?: string | null) {
  useEffect(() => {
    document.title = conversationPageTitle(title)
    return () => {
      document.title = homePageTitle
    }
  }, [title])
}

function DemoConversation({ id }: { id: string }) {
  const session = useDemo((state) => state.sessions.find((entry) => entry.id === id))
  useConversationTitle(session?.title)
  if (!session) return <EmptyPage title="Chat not found" />
  return <ChatThread key={session.id} session={session} />
}

const emptyMessages: Message[] = []

function LiveConversation({ id }: { id: string }) {
  const session = useSession(id)
  useConversationTitle(session.data?.title)
  const messages = useMessages(id)
  const { data: catalog } = useModels()
  const selection = useSelectedModel(id)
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
    messages: messages.data ?? emptyMessages,
  }
  const estimatedCost = isMeteredModel(catalog, selection, session.data.model)
    ? session.data.estimated_cost_usd
    : undefined
  return <ChatThread key={id} session={view} estimatedCost={estimatedCost} />
}
