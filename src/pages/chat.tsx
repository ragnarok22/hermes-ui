import { Share } from 'lucide-react'
import { memo, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { useHref, useLocation, useNavigate, useParams } from 'react-router-dom'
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
import { chatPreview, newChatGreetings, suggestions } from '@/lib/chat-copy'
import { mergeChatActivity } from '@/lib/chat-history'
import type { AssistantMessage, Message, UserMessage } from '@/lib/chat-types'
import { isMeteredModel } from '@/lib/model-billing'
import { useModelSelection, useSelectedModel } from '@/stores/model-selection'
import { conversationPageTitle, homePageTitle } from '../../shared/page-metadata.ts'

const greetingStorageKey = 'hermes-ui:new-chat-greeting'
let lastGreeting = ''

function getNextGreeting() {
  let previous = lastGreeting
  try {
    previous ||= sessionStorage.getItem(greetingStorageKey) ?? ''
  } catch {
    // The page can rotate greetings without browser storage.
  }
  const previousIndex = newChatGreetings.indexOf(previous)
  return newChatGreetings[(previousIndex + 1) % newChatGreetings.length]
}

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
  const [greeting] = useState(getNextGreeting)
  const [draft, setDraft] = useState(initialDraft)
  const [error, setError] = useState<Error>()
  const [creating, setCreating] = useState(false)
  const runs = useRuns()
  const pendingSession = useRef<string | undefined>(undefined)
  const selection = useSelectedModel()
  const selectModel = useModelSelection((state) => state.select)
  const navigate = useNavigate()

  useEffect(() => {
    lastGreeting = greeting
    try {
      sessionStorage.setItem(greetingStorageKey, greeting)
    } catch {
      // The last greeting is still available in memory until the page reloads.
    }
  }, [greeting])

  async function openChat(prompt: RunPrompt) {
    if (!prompt.attachments.length && !pendingSession.current)
      return runs.openConversation(prompt, selection)
    // Keep the original files and session available if the first submission is rejected.
    const id = pendingSession.current ?? (await runs.createConversation())
    pendingSession.current = id
    if (!(await runs.send(id, prompt, selection))) {
      throw new Error(runs.turnStore.getState()[id]?.error ?? 'Could not send the message.')
    }
    return id
  }

  return (
    <>
      <TopBar>
        <ModelPicker />
      </TopBar>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 sm:px-5">
        <div className="mx-auto flex min-h-full max-w-[760px] flex-col justify-center gap-7 pb-[max(40px,env(safe-area-inset-bottom))] pt-5 sm:pb-20">
          <h1 className="text-center text-[26px] font-medium tracking-tight sm:text-[30px]">
            {greeting}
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
                if (selection) selectModel(selection, id)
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
        : message.text && `Hermes\n${message.text}`,
    )
    .filter(Boolean)
    .join('\n\n')

  return (
    <>
      <DialogTitle>Share chat</DialogTitle>
      <DialogDescription>
        This link requires access to this Hermes instance. Copy the transcript to share the
        conversation.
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

function userMessageKey({ text, attachments }: Pick<UserMessage, 'text' | 'attachments'>) {
  return JSON.stringify([text, attachments.map(({ name }) => name)])
}

const MessageHistory = memo(function MessageHistory({
  messages,
  messageWithActivity,
}: {
  messages: Message[]
  messageWithActivity?: AssistantMessage
}) {
  return messages.map((message) => (
    <ChatMessage
      key={message.id}
      message={messageWithActivity?.id === message.id ? messageWithActivity : message}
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
    let last: Message | undefined
    for (const message of messages) {
      if (before.has(message.id)) continue
      last = message
      if (message.role === 'user') prompts.add(userMessageKey(message))
      else if (message.text) answers.set(message.text, message)
    }
    return { prompts, answers, last }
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
  const output = turn?.output
  const answer = output ? saved?.answers.get(output) : undefined
  const last = saved?.last
  const savedAssistant = answer ?? (last?.role === 'assistant' && !last.text ? last : undefined)
  const tools = turn?.tools
  const thoughts = turn?.thoughts
  const controls = turn?.controls
  const running = Boolean(turn?.running && !turn.disconnected && !turn.checking)
  const seconds = running || turn?.elapsed === undefined ? undefined : Math.round(turn.elapsed)
  const activity = useMemo(() => {
    const live =
      tools && (tools.length || thoughts?.length)
        ? { tools, thoughts, seconds, running }
        : undefined
    const merged = mergeChatActivity(savedAssistant?.activity, live)
    if (!merged) return
    const awaitingApproval = new Set(
      controls?.flatMap((control) =>
        control.kind === 'approval' && control.toolId ? [control.toolId] : [],
      ),
    )
    const actions = awaitingApproval.size
      ? merged.tools.filter(({ id }) => !awaitingApproval.has(id))
      : merged.tools
    if (actions.length || merged.thoughts?.length || merged.updates?.length)
      return actions === merged.tools ? merged : { ...merged, tools: actions }
  }, [tools, thoughts, controls, seconds, running, savedAssistant?.activity])
  const messageWithActivity = useMemo(
    () =>
      savedAssistant
        ? { ...savedAssistant, text: output || savedAssistant.text, activity }
        : undefined,
    [savedAssistant, output, activity],
  )
  const pendingAssistant: AssistantMessage | undefined =
    turn && !savedAssistant && (turn.output || activity)
      ? {
          id: turn.key + '-assistant',
          role: 'assistant',
          text: turn.output,
          activity,
        }
      : undefined

  return { pendingUser, pendingAssistant, messageWithActivity }
}

type ThreadSession = { id: string; title: string; model?: string; messages: Message[] }

function ChatThread({
  session,
  estimatedCost,
}: {
  session: ThreadSession
  estimatedCost?: number | null
}) {
  const [draft, setDraft] = useState('')
  const scroll = useRef<HTMLDivElement>(null)
  const shouldFollow = useRef(true)
  const runs = useRuns()
  const model = useSelectedModel(session.id)
  const turn = useRunState((turns) => turns[session.id])
  const busy = Boolean(turn?.running)
  const blocked = Boolean(turn?.review || turn?.checking || turn?.disconnected)
  const { pendingUser, pendingAssistant, messageWithActivity } = useTurnMessages(
    session.messages,
    turn?.accepted ? turn : undefined,
  )

  const restore = useEffectEvent((id: string) => {
    runs.restore(id)
  })
  useEffect(() => {
    restore(session.id)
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
    return runs.send(session.id, prompt, model)
  }

  return (
    <>
      <TopBar action={<ShareChat id={session.id} messages={session.messages} />}>
        <ModelPicker savedModel={session.model} sessionId={session.id} />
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
          <MessageHistory messages={session.messages} messageWithActivity={messageWithActivity} />
          {pendingUser && <ChatMessage key={pendingUser.id} message={pendingUser} />}
          {pendingAssistant && <ChatMessage key={pendingAssistant.id} message={pendingAssistant} />}
          {turn?.controls.map((control) => (
            <RunControlCard
              key={control.key}
              control={control}
              onRespond={(value) => runs.respond(session.id, control, value)}
            />
          ))}
          {turn?.review && (
            <RunReviewNotice
              review={turn.review}
              onReview={() => void runs.markReviewed(session.id)}
              onCheck={() => runs.reconnect(session.id)}
            />
          )}
          {turn?.reviewed && (
            <p role="status" className="text-sm text-muted-foreground">
              Run marked as reviewed.
            </p>
          )}
          {turn?.checking && (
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
            onStop={() => void runs.stop(session.id)}
          />
        </div>
      </div>
    </>
  )
}

function useConversationTitle(title?: string | null) {
  useEffect(() => {
    document.title = conversationPageTitle(title)
    return () => {
      document.title = homePageTitle
    }
  }, [title])
}

const emptyMessages: Message[] = []

export function Conversation() {
  const { id = '' } = useParams()
  const session = useSession(id)
  const messages = useMessages(id)
  const firstMessage = messages.data?.find(
    (message): message is UserMessage => message.role === 'user',
  )
  const openingPreview = useRunState((turns) => turns[id]?.openingPreview)
  const title = session.data?.title || chatPreview(firstMessage) || openingPreview || 'Conversation'
  useConversationTitle(title)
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
  const view: ThreadSession = {
    id,
    title,
    model: session.data.model ?? undefined,
    messages: messages.data ?? emptyMessages,
  }
  const estimatedCost = isMeteredModel(catalog, selection, session.data.model)
    ? session.data.estimated_cost_usd
    : undefined
  return <ChatThread key={id} session={view} estimatedCost={estimatedCost} />
}
