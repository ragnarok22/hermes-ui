import { Share } from 'lucide-react'
import {
  memo,
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react'
import { useHref, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useModels } from '@/api/models'
import { useProfile, useProfilePath } from '@/api/profile-context'
import { useMessageContext, useMessages, useSession } from '@/api/sessions'
import { TopBar } from '@/components/app-layout'
import { Composer } from '@/components/chat/composer'
import { ChatMessage, RunControlCard } from '@/components/chat/message'
import { ModelPicker } from '@/components/chat/model-picker'
import { OpeningChatRecovery } from '@/components/chat/opening-chat-recovery'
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
import { savedTurnMessages, useRuns, useRunState, type LiveTurn } from '@/hooks/use-hermes-runs'
import type { RunPrompt } from '@/lib/chat-attachments'
import { chatPreview, newChatGreetings, suggestions } from '@/lib/chat-copy'
import { matchesChatMessage, mergeChatActivity } from '@/lib/chat-history'
import type { AssistantMessage, ChatActivity, Message, UserMessage } from '@/lib/chat-types'
import { isMeteredModel } from '@/lib/model-billing'
import { openingChat, rememberOpeningChat, runTracking } from '@/lib/tracked-runs'
import { useSelectedModel, useSelectModel } from '@/stores/model-selection'
import { readMessageSearchHash, type MessageSearchTarget } from '../../shared/chat-search.ts'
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
  const storageScope = useProfile()?.storageScope
  const path = useProfilePath()
  const [greeting] = useState(getNextGreeting)
  const [draft, setDraft] = useState(initialDraft)
  const [error, setError] = useState<Error>()
  const [creating, setCreating] = useState(false)
  const [opening, setOpening] = useState(() => openingChat('chat', storageScope))
  const runs = useRuns()
  const selection = useSelectedModel()
  const selectModel = useSelectModel()
  const navigate = useNavigate()

  useEffect(() => {
    lastGreeting = greeting
    try {
      sessionStorage.setItem(greetingStorageKey, greeting)
    } catch {
      // The last greeting is still available in memory until the page reloads.
    }
  }, [greeting])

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
                const existing = openingChat('chat', storageScope)
                const tracked = existing && runTracking(existing.id, storageScope)
                const sentModel = tracked?.kind === 'admission' ? tracked.model : selection
                const id = await runs.openConversation(prompt, selection)
                if (sentModel) selectModel(sentModel, id)
                void navigate(path('/c/' + encodeURIComponent(id)))
                return true
              } catch (cause) {
                setOpening(openingChat('chat', storageScope))
                setError(cause instanceof Error ? cause : new Error('Could not create the chat.'))
                return false
              } finally {
                setCreating(false)
              }
            }}
          />
          {creating && <RequestState loading />}
          {error && <RequestState error={error} />}
          {!creating && (
            <OpeningChatRecovery
              opening={opening}
              failed={Boolean(error)}
              onReset={() => {
                rememberOpeningChat('chat', undefined, storageScope)
                setOpening(undefined)
                setError(undefined)
              }}
            />
          )}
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
  const profilePath = useProfilePath()
  const path = useHref(profilePath('/c/' + encodeURIComponent(id)))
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

const MessageHistory = memo(function MessageHistory({
  messages,
  messageWithActivity,
  targetId,
  locationKey,
}: {
  messages: Message[]
  messageWithActivity?: AssistantMessage
  targetId?: string
  locationKey: string
}) {
  return messages.map((stored) => {
    const message = messageWithActivity?.id === stored.id ? messageWithActivity : stored
    const progressMatch =
      targetId && message.id !== targetId && matchesChatMessage(message, targetId)
        ? targetId
        : undefined
    return (
      <ChatMessage
        key={progressMatch ? `${message.id}:${locationKey}` : message.id}
        message={message}
        searchMatch={message.id === targetId}
        progressMatch={progressMatch}
      />
    )
  })
})

function visibleTurnActivity(
  stored: ChatActivity | undefined,
  live: ChatActivity | undefined,
  controls: LiveTurn['controls'] | undefined,
) {
  const merged = mergeChatActivity(stored, live)
  if (!merged) return
  const awaitingApproval = new Set(
    controls?.flatMap((control) =>
      control.kind === 'approval' && control.toolId ? [control.toolId] : [],
    ),
  )
  const tools = awaitingApproval.size
    ? merged.tools.filter(({ id }) => !awaitingApproval.has(id))
    : merged.tools
  if (tools.length || merged.thoughts?.length || merged.updates?.length)
    return tools === merged.tools ? merged : { ...merged, tools }
}

function useTurnActivity(turn: LiveTurn | undefined, stored: ChatActivity | undefined) {
  const tools = turn?.tools
  const thoughts = turn?.thoughts
  const controls = turn?.controls
  const running = Boolean(turn?.running && !turn.disconnected && !turn.checking)
  const seconds = running || turn?.elapsed === undefined ? undefined : Math.round(turn.elapsed)
  return useMemo(() => {
    const live =
      tools && (tools.length || thoughts?.length)
        ? { tools, thoughts, seconds, running }
        : undefined
    return visibleTurnActivity(stored, live, controls)
  }, [tools, thoughts, controls, seconds, running, stored])
}

function useTurnMessages(messages: Message[], turn: LiveTurn | undefined) {
  const saved = turn ? savedTurnMessages(messages, turn) : undefined
  const key = turn?.key
  const prompt = turn?.text
  const attachments = turn?.attachments
  const savedUser = saved?.user
  const pendingUser = useMemo<UserMessage | undefined>(() => {
    if (key && !savedUser && (prompt || attachments?.length))
      return { id: key + '-user', role: 'user', text: prompt ?? '', attachments: attachments ?? [] }
  }, [key, savedUser, prompt, attachments])
  const savedAssistant = saved?.assistant
  const activity = useTurnActivity(turn, savedAssistant?.activity)
  const messageWithActivity = useMemo(
    () => (savedAssistant ? { ...savedAssistant, activity } : undefined),
    [savedAssistant, activity],
  )
  const pendingAssistant: AssistantMessage | undefined =
    turn && !savedAssistant && (turn.output || activity)
      ? {
          id: turn.key + '-assistant',
          role: 'assistant',
          text: turn.outputTruncated ? `${turn.output}\n\n…` : turn.output,
          activity,
        }
      : undefined

  return { pendingUser, pendingAssistant, messageWithActivity }
}

type ThreadSession = { id: string; title: string; model?: string; messages: Message[] }
type TranscriptRequest = { loading: boolean; error: Error | null; retry: () => void }

const ThreadHistory = memo(function ThreadHistory({
  session,
  messageWithActivity,
  scroll,
  onSearchMatch,
  target,
  transcriptRequest,
}: {
  session: ThreadSession
  messageWithActivity?: AssistantMessage
  scroll: RefObject<HTMLDivElement | null>
  onSearchMatch: () => void
  target?: MessageSearchTarget
  transcriptRequest?: TranscriptRequest
}) {
  const { key: locationKey } = useLocation()
  const targetId = target?.id
  const inHistory = Boolean(
    targetId && session.messages.some((message) => matchesChatMessage(message, targetId)),
  )
  const context = useMessageContext(session.id, inHistory ? undefined : target)
  const contextMatch =
    targetId && context.data?.find((message) => matchesChatMessage(message, targetId))
  const contextMatchId = contextMatch ? contextMatch.id : undefined
  const hasTarget = inHistory || contextMatchId !== undefined
  const earlierMessages = useMemo(() => {
    if (!contextMatchId || !context.data) return []
    const recent = new Set(session.messages.map(({ id }) => id))
    return context.data.filter(({ id }) => id === contextMatchId || !recent.has(id))
  }, [context.data, contextMatchId, session.messages])
  const currentMessages = useMemo(
    () =>
      contextMatchId
        ? session.messages.filter(({ id }) => id !== contextMatchId)
        : session.messages,
    [contextMatchId, session.messages],
  )

  useEffect(() => {
    if (!targetId || !hasTarget) return
    const node = scroll.current?.querySelector<HTMLElement>('[data-search-match]')
    if (!node) return
    onSearchMatch()
    const frame = requestAnimationFrame(() => {
      node.scrollIntoView({ block: 'center', behavior: 'instant' })
      node.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [targetId, hasTarget, inHistory, locationKey, scroll, onSearchMatch])

  return (
    <>
      {targetId && !inHistory && (
        <RequestState
          loading={context.isLoading}
          error={context.error}
          retry={() => void context.refetch()}
          empty={
            context.data?.length === 0
              ? 'This message is no longer in the chat history.'
              : undefined
          }
        />
      )}
      {earlierMessages.length > 0 && (
        <section aria-label="Earlier messages" className="flex flex-col gap-7">
          <p className="text-xs font-medium text-muted-foreground">Earlier messages</p>
          <MessageHistory
            messages={earlierMessages}
            targetId={targetId}
            locationKey={locationKey}
          />
          <p className="border-t pt-3 text-xs font-medium text-muted-foreground">
            Current transcript
          </p>
        </section>
      )}
      {transcriptRequest && <RequestState {...transcriptRequest} />}
      <MessageHistory
        messages={currentMessages}
        messageWithActivity={messageWithActivity}
        targetId={targetId}
        locationKey={locationKey}
      />
    </>
  )
})

function TurnStatus({ id, turn }: { id: string; turn: LiveTurn }) {
  const runs = useRuns()
  return (
    <>
      {turn.controls.map((control) => (
        <RunControlCard
          key={control.key}
          control={control}
          onRespond={(value) => runs.respond(id, control, value)}
        />
      ))}
      {turn.review && (
        <RunReviewNotice
          review={turn.review}
          onReview={() => void runs.markReviewed(id)}
          onCheck={() => runs.reconnect(id)}
        />
      )}
      {turn.reviewed && (
        <p role="status" className="text-sm text-muted-foreground">
          Run marked as reviewed.
        </p>
      )}
      {turn.checking && (
        <p role="status" className="text-sm text-muted-foreground">
          Checking run status…
        </p>
      )}
      {turn.error && (
        <RequestState
          error={new Error(turn.error)}
          retry={turn.disconnected ? () => runs.reconnect(id) : undefined}
        />
      )}
    </>
  )
}

function ChatThread({
  session,
  estimatedCost,
  target,
  transcriptRequest,
}: {
  session: ThreadSession
  estimatedCost?: number | null
  target?: MessageSearchTarget
  transcriptRequest?: TranscriptRequest
}) {
  const [draft, setDraft] = useState('')
  const scroll = useRef<HTMLDivElement>(null)
  const shouldFollow = useRef(true)
  const pauseAutoScroll = useCallback(() => {
    shouldFollow.current = false
  }, [])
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
      <TopBar
        action={
          transcriptRequest ? undefined : <ShareChat id={session.id} messages={session.messages} />
        }
      >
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
          <ThreadHistory
            session={session}
            messageWithActivity={messageWithActivity}
            scroll={scroll}
            onSearchMatch={pauseAutoScroll}
            target={target}
            transcriptRequest={transcriptRequest}
          />
          {pendingUser && <ChatMessage key={pendingUser.id} message={pendingUser} />}
          {pendingAssistant && <ChatMessage key={pendingAssistant.id} message={pendingAssistant} />}
          {turn && <TurnStatus id={session.id} turn={turn} />}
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
            blocked={blocked || Boolean(transcriptRequest)}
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

function useConversationTranscript(id: string, target?: MessageSearchTarget) {
  const messages = useMessages(id)
  const request = messages.data
    ? undefined
    : {
        loading: messages.isPending || messages.isFetching,
        error:
          target && messages.error
            ? new Error('Could not load the current transcript. Retry to continue chatting.', {
                cause: messages.error,
              })
            : messages.error,
        retry: () => void messages.refetch(),
      }
  return {
    messages: messages.data ?? emptyMessages,
    request,
    loading: !target && messages.isLoading,
    error: target ? undefined : request?.error,
  }
}

export function Conversation() {
  const { id = '' } = useParams()
  const { hash } = useLocation()
  const target = useMemo(() => readMessageSearchHash(hash), [hash])
  const session = useSession(id)
  const transcript = useConversationTranscript(id, target)
  const firstMessage = transcript.messages.find(
    (message): message is UserMessage => message.role === 'user',
  )
  const openingPreview = useRunState((turns) => turns[id]?.openingPreview)
  const title = session.data?.title || chatPreview(firstMessage) || openingPreview || 'Conversation'
  useConversationTitle(title)
  const { data: catalog } = useModels()
  const selection = useSelectedModel(id)
  const error = (session.data ? undefined : session.error) ?? transcript.error
  if (session.isLoading || transcript.loading || error)
    return (
      <>
        <TopBar />
        <div className="mx-auto w-full max-w-[760px] px-4">
          <RequestState
            loading={!error}
            error={error}
            retry={() => {
              void session.refetch()
              transcript.request?.retry()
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
    messages: transcript.messages,
  }
  const estimatedCost = isMeteredModel(catalog, selection, session.data.model)
    ? session.data.estimated_cost_usd
    : undefined
  return (
    <ChatThread
      key={id}
      session={view}
      estimatedCost={estimatedCost}
      target={target}
      transcriptRequest={transcript.request}
    />
  )
}
