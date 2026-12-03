import { ChevronRight, FileText, Globe, RotateCcw, ShieldCheck, Terminal } from 'lucide-react'
import { Collapsible } from 'radix-ui'
import { memo, useState } from 'react'
import type { ApprovalChoice } from '@/api/runs'
import { useMocks } from '@/api/client'
import type { RunControl } from '@/hooks/use-hermes-runs'
import { cn } from '@/lib/utils'
import { CodeBlock } from '@/components/code-block'
import { CopyControl } from '@/components/copy-control'
import { ResponseMarkdown } from '@/components/response-markdown'
import { Button } from '@/components/ui/button'
import { mockupData, type Message, type ToolCall } from '@/mockup-data'
import { useDemo } from '@/stores/demo-store'
import { AttachmentIcon } from './attachment-icon'

const toolIcons = { terminal: Terminal, file: FileText, web: Globe }

function ToolActivity({ seconds, tools }: { seconds: number; tools: ToolCall[] }) {
  return (
    <Collapsible.Root className="flex flex-col gap-2">
      <Collapsible.Trigger className="group flex items-center gap-1.5 self-start rounded py-1 text-sm text-muted-foreground hover:text-foreground">
        Worked for {seconds} s · {tools.length} {tools.length === 1 ? 'tool' : 'tools'}
        <ChevronRight
          size={14}
          className="transition-transform group-data-[state=open]:rotate-90"
        />
      </Collapsible.Trigger>
      <Collapsible.Content>
        <ul className="flex flex-col gap-0.5 border-l-2 border-accent pl-3.5 text-sm">
          {tools.map((tool, index) => {
            const Icon = toolIcons[tool.kind]
            return (
              <li
                className={cn(
                  'flex min-w-0 items-start gap-2 py-1',
                  tool.failed && 'text-destructive',
                )}
                key={tool.id ?? index}
              >
                <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className={cn('shrink-0', !tool.failed && 'text-muted-foreground')}>
                  {tool.label}
                </span>
                <code className="break-all text-[13px]">{tool.output}</code>
              </li>
            )
          })}
        </ul>
      </Collapsible.Content>
    </Collapsible.Root>
  )
}

function Approval({
  approval,
  onDecide,
  choices = ['once', 'always', 'deny'],
  pending,
}: {
  approval: NonNullable<Extract<Message, { role: 'assistant' }>['approval']>
  onDecide: (decision: ApprovalChoice) => void
  choices?: ApprovalChoice[]
  pending?: boolean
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
        {approval.command}
      </code>
      {useMocks && approval.decision ? (
        <p role="status" className="text-sm text-muted-foreground">
          {mockupData.approvalReceipts[approval.decision]}
        </p>
      ) : (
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
      )}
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
        approval={{ command: control.command }}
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
  sessionId,
  canRegenerate,
}: {
  message: Message
  sessionId: string
  canRegenerate: boolean
}) {
  const approve = useDemo((state) => state.approve)
  const regenerate = useDemo((state) => state.regenerate)
  if (message.role === 'user') {
    return (
      <article aria-label="Your message" className="flex justify-end">
        <div className="flex max-w-[88%] flex-col gap-2 whitespace-pre-wrap rounded-[20px] bg-muted px-4 py-2.5 leading-normal [overflow-wrap:anywhere] sm:max-w-[76%]">
          {message.attachments.length > 0 && (
            <ul aria-label="Attachments" className="flex flex-wrap gap-2">
              {message.attachments.map((attachment) => (
                <li
                  key={attachment.id}
                  className="flex min-w-0 items-center gap-1.5 rounded-lg border bg-background px-2 py-1 text-sm"
                >
                  <AttachmentIcon name={attachment.name} />
                  <span>{attachment.name}</span>
                </li>
              ))}
            </ul>
          )}
          {message.text && <p>{message.text}</p>}
        </div>
      </article>
    )
  }

  const response = [message.text, message.log?.code, message.afterLog, message.approval?.command]
    .filter(Boolean)
    .join('\n\n')

  return (
    <article aria-label="Response from Hermes" className="flex min-w-0 flex-col gap-3.5">
      {message.activity && <ToolActivity {...message.activity} />}
      <ResponseMarkdown text={message.text} />
      {message.log && (
        <CodeBlock title={message.log.title} code={message.log.code} language="text" />
      )}
      {message.afterLog && <ResponseMarkdown text={message.afterLog} />}
      {message.approval && (
        <Approval
          approval={message.approval}
          onDecide={(decision) => {
            if (decision !== 'session') approve(sessionId, message.id, decision)
          }}
        />
      )}
      <div className="-ml-2 flex gap-0.5">
        {response && <CopyControl text={response} label="Copy response" />}
        {canRegenerate && (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Regenerate response"
            title="Regenerate response"
            className="text-muted-foreground"
            onClick={() => regenerate(sessionId, message.id)}
          >
            <RotateCcw />
          </Button>
        )}
      </div>
    </article>
  )
})
