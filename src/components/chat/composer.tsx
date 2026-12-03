import { ArrowUp, Mic, Paperclip, Plus, Square, X, Zap } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { createId } from '@/lib/id'
import { cn } from '@/lib/utils'
import { mockupData, type Attachment, type Prompt } from '@/mockup-data'
import { useDemo } from '@/stores/demo-store'
import { useDictation } from './dictation'

type Props = {
  hero?: boolean
  busy?: boolean
  draft: string
  setDraft: (draft: string) => void
  onSend: (prompt: Prompt) => boolean
  onStop?: () => void
}

export function Composer({ hero, busy, draft, setDraft, onSend, onStop }: Props) {
  const [attachments, setAttachments] = useState<Attachment[]>([])
  const textarea = useRef<HTMLTextAreaElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const mode = useDemo((state) => state.mode)
  const setMode = useDemo((state) => state.setMode)
  const dictation = useDictation((words) => {
    setDraft(draft ? draft + ' ' + words : words)
    textarea.current?.focus()
  })

  useLayoutEffect(() => {
    const input = textarea.current
    if (!input) return
    input.style.height = 'auto'
    input.style.height = Math.min(input.scrollHeight, 180) + 'px'
  }, [draft])

  const canSend = !busy && (draft.trim().length > 0 || attachments.length > 0)

  function send() {
    if (!canSend || !onSend({ text: draft.trim(), mode, attachments })) return
    setDraft('')
    setAttachments([])
    if (!hero) textarea.current?.focus()
  }

  return (
    <form onSubmit={(event) => { event.preventDefault(); send() }}
      className={cn('flex min-w-0 flex-col gap-1.5 rounded-[28px] border bg-card pr-2.5 shadow-[0_2px_10px_rgba(0,0,0,0.05)] focus-within:border-input', hero ? 'py-3 pl-[18px]' : 'py-2.5 pl-4')}>
      {attachments.length > 0 && (
        <ul aria-label="Archivos adjuntos" className="flex flex-wrap gap-2 px-0.5 pt-0.5">
          {attachments.map((file) => (
            <li key={file.id} className="flex max-w-full items-center gap-1.5 rounded-lg bg-muted pl-2 text-sm">
              <Paperclip size={14} className="shrink-0" />
              <span className="truncate" title={file.name}>{file.name}</span>
              <Button type="button" variant="ghost" size="icon-xs" aria-label={'Quitar ' + file.name} onClick={() => setAttachments(attachments.filter(({ id }) => id !== file.id))}><X /></Button>
            </li>
          ))}
        </ul>
      )}
      <textarea ref={textarea} aria-label="Mensaje para Hermes" value={draft} rows={hero ? 2 : 1}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && !event.nativeEvent.repeat) {
            event.preventDefault()
            send()
          }
        }}
        placeholder="Pregunta o pide algo a Hermes"
        className="max-h-[180px] w-full resize-none bg-transparent py-1.5 text-base leading-normal outline-none placeholder:text-muted-foreground/75 focus-visible:outline-none"
      />
      <input ref={fileInput} type="file" multiple className="hidden" aria-label="Seleccionar archivos" onChange={(event) => {
        const files = Array.from(event.target.files ?? [], (file) => ({ id: createId(), name: file.name }))
        setAttachments((current) => [...current, ...files])
        event.target.value = ''
      }} />
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <Button type="button" variant="outline" size="icon-lg" className="rounded-full" aria-label="Adjuntar archivo" onClick={() => fileInput.current?.click()}><Plus className="size-[18px]" /></Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="outline" size="lg" className="rounded-full px-3" aria-label={'Modo de razonamiento: ' + mode}><Zap />{mode}</Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuRadioGroup value={mode} onValueChange={setMode}>
                {mockupData.modes.map((option) => <DropdownMenuRadioItem key={option} value={option}>{option}</DropdownMenuRadioItem>)}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <Button type="button" variant="ghost" size="icon-lg" className="rounded-full" title={dictation.supported ? 'Dictar mensaje' : 'Dictado no disponible en este navegador'}
            aria-label={dictation.active ? 'Detener dictado' : 'Dictar mensaje'} aria-pressed={dictation.active} disabled={!dictation.supported} onClick={dictation.toggle}>
            {dictation.active ? <Square /> : <Mic className="size-[18px]" />}
          </Button>
          {busy ? (
            <Button type="button" size="icon-lg" aria-label="Detener respuesta" onClick={onStop} className="rounded-full"><Square className="size-3.5 fill-current" /></Button>
          ) : (
            <Button type="submit" size="icon-lg" aria-label="Enviar" disabled={!canSend} className="rounded-full disabled:bg-input disabled:opacity-100"><ArrowUp className="size-[18px]" /></Button>
          )}
        </div>
      </div>
      {dictation.status && <p role="status" className="px-1 text-xs text-muted-foreground">{dictation.status}</p>}
    </form>
  )
}
