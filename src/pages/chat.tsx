import { Share } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useHref, useLocation, useNavigate, useParams } from 'react-router-dom'
import { TopBar } from '@/components/app-layout'
import { Composer } from '@/components/chat/composer'
import { ChatMessage } from '@/components/chat/message'
import { ModelPicker } from '@/components/chat/model-picker'
import { CopyControl } from '@/components/copy-control'
import { EmptyPage } from '@/components/page-content'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { mockupData, type Prompt, type Session } from '@/mockup-data'
import { useDemo } from '@/stores/demo-store'

export function NewChat() {
  const location = useLocation()
  return <NewChatForm key={location.key} initialDraft={typeof location.state?.draft === 'string' ? location.state.draft : ''} />
}

function NewChatForm({ initialDraft }: { initialDraft: string }) {
  const [draft, setDraft] = useState(initialDraft)
  const model = useDemo((state) => state.defaultModel)
  const send = useDemo((state) => state.send)
  const navigate = useNavigate()

  return (
    <>
      <TopBar><ModelPicker value={model} /></TopBar>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 sm:px-5">
        <div className="mx-auto flex min-h-full max-w-[760px] flex-col justify-center gap-7 pb-[max(40px,env(safe-area-inset-bottom))] pt-5 sm:pb-20">
          <h1 className="text-center text-[26px] font-medium tracking-tight sm:text-[30px]">¿En qué trabajamos hoy?</h1>
          <Composer hero draft={draft} setDraft={setDraft} onSend={(prompt) => {
            const id = send(prompt)
            if (!id) return false
            void navigate('/c/' + id)
            return true
          }} />
          <div className="flex flex-wrap justify-center gap-2">
            {mockupData.suggestions.map((suggestion) => (
              <Button key={suggestion.label} variant="outline" size="lg" className="h-10 rounded-full px-3.5 font-normal" onClick={() => setDraft(suggestion.text)}>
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
  const path = useHref('/c/' + session.id)
  const url = new URL(path, window.location.href).href
  const transcript = session.messages.map((message) => (
    message.role === 'user'
      ? ['Tú', message.text, ...message.attachments.map(({ name }) => name)].filter(Boolean).join('\n')
      : ['Hermes', message.text, message.log?.code, message.afterLog, message.approval?.command].filter(Boolean).join('\n')
  )).join('\n\n')

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="lg" aria-label="Compartir" className="rounded-full px-3"><Share /><span className="hidden sm:inline">Compartir</span></Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>Compartir chat</DialogTitle>
        <DialogDescription>El enlace abre la conversación si está guardada en este navegador. Para compartir su contenido, copia la transcripción.</DialogDescription>
        <input readOnly value={url} aria-label="Enlace al chat" onFocus={(event) => event.target.select()} className="min-w-0 rounded-lg border px-3 py-2 text-sm" />
        <div className="flex flex-wrap gap-2">
          <CopyControl text={url} label="Copiar enlace" visibleLabel />
          <CopyControl text={transcript} label="Copiar transcripción" visibleLabel />
        </div>
      </DialogContent>
    </Dialog>
  )
}

function ChatThread({ session }: { session: Session }) {
  const [draft, setDraft] = useState('')
  const scroll = useRef<HTMLDivElement>(null)
  const shouldFollow = useRef(true)
  const busy = useDemo((state) => Boolean(state.runs[session.id]))
  const latest = useRef({ count: session.messages.length, busy })
  const send = useDemo((state) => state.send)
  const stop = useDemo((state) => state.stop)

  useEffect(() => {
    const count = session.messages.length
    const changed = latest.current.count !== count || latest.current.busy !== busy
    latest.current = { count, busy }
    if (changed && shouldFollow.current && scroll.current) {
      scroll.current.scrollTop = scroll.current.scrollHeight
    }
  }, [session.messages.length, busy])

  function submit(prompt: Prompt) {
    shouldFollow.current = true
    return Boolean(send(prompt, session.id))
  }

  return (
    <>
      <TopBar action={<ShareChat session={session} />}><ModelPicker value={session.model} sessionId={session.id} /></TopBar>
      <div ref={scroll} className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 pt-2 sm:px-5" onScroll={(event) => {
        const node = event.currentTarget
        shouldFollow.current = node.scrollHeight - node.scrollTop - node.clientHeight < 80
      }}>
        <div className="mx-auto flex max-w-[760px] flex-col gap-7">
          <h1 className="sr-only">{session.title}</h1>
          {session.messages.map((message, index) => (
            <ChatMessage key={message.id} message={message} sessionId={session.id} canRegenerate={!busy && index === session.messages.length - 1} />
          ))}
          {busy && (
            <p className="flex items-center gap-2.5 text-sm text-muted-foreground" role="status">
              <span className="size-2 rounded-full bg-foreground motion-safe:animate-pulse" />Hermes está trabajando…
            </p>
          )}
        </div>
      </div>
      <div className="px-3 pb-[max(14px,env(safe-area-inset-bottom))] pt-1 sm:px-5">
        <div className="mx-auto max-w-[760px]">
          <Composer draft={draft} setDraft={setDraft} busy={busy} onSend={submit} onStop={() => stop(session.id)} />
          <p className="mt-2 text-center text-xs text-muted-foreground">Modo de prueba · mensajes y acciones simulados</p>
        </div>
      </div>
    </>
  )
}

export function Conversation() {
  const { id } = useParams()
  const session = useDemo((state) => state.sessions.find((entry) => entry.id === id))
  return session ? <ChatThread key={session.id} session={session} /> : <EmptyPage title="Chat no encontrado" />
}
