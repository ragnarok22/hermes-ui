import { ChevronRight, FileText, Globe, Paperclip, RotateCcw, ShieldCheck, Terminal } from 'lucide-react'
import { Collapsible } from 'radix-ui'
import { CodeBlock } from '@/components/code-block'
import { CopyControl } from '@/components/copy-control'
import { ResponseMarkdown } from '@/components/response-markdown'
import { Button } from '@/components/ui/button'
import { mockupData, type ApprovalDecision, type Message, type ToolCall } from '@/mockup-data'
import { useDemo } from '@/stores/demo-store'

const toolIcons = { terminal: Terminal, file: FileText, web: Globe }

function ToolActivity({ seconds, tools }: { seconds: number; tools: ToolCall[] }) {
  return (
    <Collapsible.Root className="flex flex-col gap-2">
      <Collapsible.Trigger className="group flex items-center gap-1.5 self-start rounded py-1 text-sm text-muted-foreground hover:text-foreground">
        Trabajó durante {seconds} s · {tools.length} herramientas
        <ChevronRight size={14} className="transition-transform group-data-[state=open]:rotate-90" />
      </Collapsible.Trigger>
      <Collapsible.Content>
        <ul className="flex flex-col gap-0.5 border-l-2 border-accent pl-3.5 text-sm">
          {tools.map((tool) => {
            const Icon = toolIcons[tool.kind]
            return (
              <li className="flex min-w-0 items-start gap-2 py-1" key={tool.output}>
                <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="shrink-0 text-muted-foreground">{tool.label}</span>
                <code className="break-all text-[13px]">{tool.output}</code>
              </li>
            )
          })}
        </ul>
      </Collapsible.Content>
    </Collapsible.Root>
  )
}

function Approval({ approval, onDecide }: {
  approval: NonNullable<Extract<Message, { role: 'assistant' }>['approval']>
  onDecide: (decision: ApprovalDecision) => void
}) {
  return (
    <section aria-label="Aprobación de comando" className="flex min-w-0 flex-col gap-3 rounded-2xl border p-3.5 sm:px-4">
      <h3 className="flex items-center gap-2 text-sm font-medium"><ShieldCheck className="size-4 shrink-0" />Hermes quiere ejecutar un comando</h3>
      <code className="overflow-x-auto rounded-[10px] bg-muted px-3 py-2.5 text-[13px]">{approval.command}</code>
      {approval.decision ? (
        <p role="status" className="text-sm text-muted-foreground">{mockupData.approvalReceipts[approval.decision]}</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button size="lg" className="rounded-full px-4" onClick={() => onDecide('once')}>Permitir</Button>
          <Button size="lg" variant="outline" className="rounded-full px-4" onClick={() => onDecide('always')}>Permitir siempre</Button>
          <Button size="lg" variant="outline" className="rounded-full px-4" onClick={() => onDecide('deny')}>Denegar</Button>
        </div>
      )}
    </section>
  )
}

export function ChatMessage({ message, sessionId, canRegenerate }: { message: Message; sessionId: string; canRegenerate: boolean }) {
  const approve = useDemo((state) => state.approve)
  const regenerate = useDemo((state) => state.regenerate)
  if (message.role === 'user') {
    return (
      <article aria-label="Tu mensaje" className="flex justify-end">
        <div className="flex max-w-[88%] flex-col gap-2 whitespace-pre-wrap rounded-[20px] bg-muted px-4 py-2.5 leading-normal [overflow-wrap:anywhere] sm:max-w-[76%]">
          {message.attachments.length > 0 && (
            <ul aria-label="Archivos adjuntos" className="flex flex-wrap gap-2">
              {message.attachments.map((attachment) => (
                <li key={attachment.id} className="flex min-w-0 items-center gap-1.5 rounded-lg border bg-background px-2 py-1 text-sm">
                  <Paperclip size={14} className="shrink-0" /><span>{attachment.name}</span>
                </li>
              ))}
            </ul>
          )}
          {message.text && <p>{message.text}</p>}
        </div>
      </article>
    )
  }

  const response = [message.text, message.log?.code, message.afterLog, message.approval?.command].filter(Boolean).join('\n\n')

  return (
    <article aria-label="Respuesta de Hermes" className="flex min-w-0 flex-col gap-3.5">
      {message.activity && <ToolActivity {...message.activity} />}
      <ResponseMarkdown text={message.text} />
      {message.log && <CodeBlock title={message.log.title} code={message.log.code} language="text" />}
      {message.afterLog && <ResponseMarkdown text={message.afterLog} />}
      {message.approval && <Approval approval={message.approval} onDecide={(decision) => approve(sessionId, message.id, decision)} />}
      <div className="-ml-2 flex gap-0.5">
        <CopyControl text={response} label="Copiar respuesta" />
        {canRegenerate && (
          <Button variant="ghost" size="icon" aria-label="Regenerar respuesta" title="Regenerar respuesta" className="text-muted-foreground" onClick={() => regenerate(sessionId, message.id)}><RotateCcw /></Button>
        )}
      </div>
    </article>
  )
}
