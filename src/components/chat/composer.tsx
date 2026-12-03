import { ArrowUp, Mic, Plus, Square, X, Zap } from 'lucide-react'
import {
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type Dispatch,
  type SetStateAction,
} from 'react'
import { useCapabilities } from '@/api/capabilities'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { saveAttachmentPreviews } from '@/lib/attachment-previews'
import {
  attachmentAccept,
  attachmentError,
  attachmentKind,
  attachToPrompt,
  type DraftAttachment,
  type RunPrompt,
} from '@/lib/chat-attachments'
import { createId } from '@/lib/id'
import { cn } from '@/lib/utils'
import { isReasoningMode, reasoningLabels } from '@/lib/chat-copy'
import { usePreferences } from '@/stores/preferences'
import { AttachmentIcon } from './attachment-icon'
import { AttachmentPreview } from './attachment-preview'
import { ChatCost } from './chat-cost'
import { useDictation } from './dictation'

type Props = {
  hero?: boolean
  busy?: boolean
  blocked?: boolean
  stopping?: boolean
  estimatedCost?: number | null
  draft: string
  setDraft: Dispatch<SetStateAction<string>>
  onSend: (prompt: RunPrompt) => boolean | Promise<boolean>
  onStop?: () => void
}

function useDraftAttachments() {
  const [attachments, setAttachments] = useState<DraftAttachment[]>([])
  const [fileError, setFileError] = useState('')

  function selectFiles({ currentTarget: input }: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(input.files ?? [])
    input.value = ''
    if (!files.length) return
    const selected = [...attachments]
    const errors: string[] = []
    for (const file of files) {
      const error = attachmentError(file, selected)
      if (error) {
        errors.push(`${file.name}: ${error}`)
        continue
      }
      const id = createId()
      const previewId = attachmentKind(file.name) === 'image' ? id : undefined
      selected.push({ id, name: file.name, file, previewId })
    }
    setAttachments(selected)
    const remaining = errors.length - 1
    setFileError(
      remaining > 0
        ? `${errors[0]} (${remaining} more ${remaining === 1 ? 'file' : 'files'} skipped.)`
        : (errors[0] ?? ''),
    )
  }

  function removeAttachment(id: string) {
    setAttachments((current) => current.filter((file) => file.id !== id))
    setFileError('')
  }

  return { attachments, setAttachments, fileError, setFileError, selectFiles, removeAttachment }
}

function DraftAttachmentList({
  attachments,
  error,
  disabled,
  onRemove,
}: {
  attachments: DraftAttachment[]
  error: string
  disabled: boolean
  onRemove: (id: string) => void
}) {
  return (
    <>
      {attachments.length > 0 && (
        <ul
          aria-label="Attachments"
          className="flex min-w-0 gap-2.5 overflow-x-auto px-0.5 pb-2 pt-1"
        >
          {attachments.map((attachment) => (
            <li key={attachment.id} className="relative size-24 shrink-0 sm:size-28">
              <AttachmentPreview
                attachment={attachment}
                file={attachment.file}
                className="size-full"
              >
                <div className="flex size-full flex-col bg-background/70">
                  <div className="grid flex-1 place-items-center">
                    <AttachmentIcon
                      name={attachment.name}
                      className="size-6 text-muted-foreground"
                    />
                  </div>
                  <span className="truncate px-2 pb-2 text-xs font-medium">{attachment.name}</span>
                </div>
              </AttachmentPreview>
              <Button
                type="button"
                variant="outline"
                size="icon-xs"
                className="absolute right-1.5 top-1.5 rounded-full bg-background/95 text-foreground shadow-sm"
                disabled={disabled}
                aria-label={'Remove ' + attachment.name}
                onClick={() => onRemove(attachment.id)}
              >
                <X />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert" className="break-words px-1 text-xs text-destructive">
          {error}
        </p>
      )}
    </>
  )
}

export function Composer({
  hero,
  busy,
  blocked,
  stopping,
  estimatedCost,
  draft,
  setDraft,
  onSend,
  onStop,
}: Props) {
  const { attachments, setAttachments, fileError, setFileError, selectFiles, removeAttachment } =
    useDraftAttachments()
  const [submitting, setSubmitting] = useState(false)
  const textarea = useRef<HTMLTextAreaElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const sending = useRef(false)
  const capabilities = useCapabilities()
  const reasoning = capabilities.data?.features?.reasoning_streaming === true
  const mode = usePreferences((state) => state.mode)
  const setMode = usePreferences((state) => state.setMode)
  const dictation = useDictation((words) => {
    setDraft(draft ? draft + ' ' + words : words)
    textarea.current?.focus()
  })
  const dictationLabel = dictation.active ? 'Stop dictation' : 'Dictate message'

  useLayoutEffect(() => {
    const input = textarea.current
    if (!input) return
    input.style.height = 'auto'
    input.style.height = Math.min(input.scrollHeight, 180) + 'px'
  }, [draft])

  const canSend =
    !busy && !blocked && !submitting && (draft.trim().length > 0 || attachments.length > 0)

  async function send() {
    if (!canSend || sending.current) return
    sending.current = true
    setSubmitting(true)
    setFileError('')
    try {
      const prompt: RunPrompt = {
        text: draft.trim(),
        mode: reasoning ? mode : undefined,
        attachments: attachments.map(({ id, name, previewId }) => ({ id, name, previewId })),
        onAccepted: (sent) => {
          void saveAttachmentPreviews(
            attachments.map((attachment, index) => ({
              ...attachment,
              previewId: sent[index]?.previewId,
            })),
          )
        },
      }
      if (attachments.length > 0) prompt.input = await attachToPrompt(prompt.text, attachments)
      if (!(await onSend(prompt))) return
      setDraft((current) => (current === draft ? '' : current))
      setAttachments([])
      if (!hero) textarea.current?.focus()
    } catch (error) {
      setFileError(error instanceof Error ? error.message : 'Could not send the message.')
    } finally {
      sending.current = false
      setSubmitting(false)
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        void send()
      }}
      className={cn(
        'flex min-w-0 flex-col gap-1.5 rounded-[28px] border bg-card pr-2.5 shadow-[0_2px_10px_rgba(0,0,0,0.05)] focus-within:border-input',
        hero ? 'py-3 pl-[18px]' : 'py-2.5 pl-4',
      )}
    >
      <ChatCost estimate={estimatedCost} />
      <DraftAttachmentList
        attachments={attachments}
        error={fileError}
        disabled={submitting}
        onRemove={removeAttachment}
      />
      <textarea
        ref={textarea}
        aria-label="Message to Hermes"
        value={draft}
        rows={hero ? 2 : 1}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (
            event.key === 'Enter' &&
            !event.shiftKey &&
            !event.nativeEvent.isComposing &&
            !event.nativeEvent.repeat
          ) {
            event.preventDefault()
            void send()
          }
        }}
        placeholder="Ask Hermes anything"
        className="max-h-[180px] w-full resize-none bg-transparent py-1.5 text-base leading-normal outline-none placeholder:text-muted-foreground/75 focus-visible:outline-none"
      />
      <div className="flex items-center gap-1.5">
        <input
          ref={fileInput}
          type="file"
          accept={attachmentAccept}
          multiple
          disabled={submitting}
          className="hidden"
          aria-label="Select files"
          onChange={selectFiles}
        />
        <Button
          type="button"
          variant="outline"
          size="icon-lg"
          className="rounded-full"
          aria-label="Attach file"
          title="Attach PNG, JPEG, or text files"
          disabled={submitting}
          onClick={() => fileInput.current?.click()}
        >
          <Plus className="size-[18px]" />
        </Button>
        {reasoning && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="rounded-full px-3"
                aria-label={'Reasoning mode: ' + reasoningLabels[mode]}
              >
                <Zap />
                {reasoningLabels[mode]}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuRadioGroup
                value={mode}
                onValueChange={(value) => {
                  if (isReasoningMode(value)) setMode(value)
                }}
              >
                {Object.entries(reasoningLabels).map(([id, label]) => (
                  <DropdownMenuRadioItem key={id} value={id}>
                    {label}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          {dictation.supported && (
            <Button
              type="button"
              variant="ghost"
              size="icon-lg"
              className="rounded-full"
              title={dictationLabel}
              aria-label={dictationLabel}
              aria-pressed={dictation.active}
              onClick={dictation.toggle}
            >
              {dictation.active ? <Square /> : <Mic className="size-[18px]" />}
            </Button>
          )}
          {busy ? (
            <Button
              type="button"
              size="icon-lg"
              aria-label="Stop response"
              disabled={stopping}
              onClick={onStop}
              className="rounded-full"
            >
              <Square className="size-3.5 fill-current" />
            </Button>
          ) : (
            <Button
              type="submit"
              size="icon-lg"
              aria-label="Send"
              disabled={!canSend}
              className="rounded-full disabled:bg-input disabled:opacity-100"
            >
              <ArrowUp className="size-[18px]" />
            </Button>
          )}
        </div>
      </div>
      {dictation.status && (
        <p role="status" className="px-1 text-xs text-muted-foreground">
          {dictation.status}
        </p>
      )}
    </form>
  )
}
