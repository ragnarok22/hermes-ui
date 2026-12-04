import {
  Activity,
  Bot,
  Brain,
  CircleX,
  FileText,
  Globe,
  MessageSquareText,
  Terminal,
  Wrench,
} from 'lucide-react'
import { memo, useState } from 'react'
import { CodeBlock } from '@/components/code-block'
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from '@/components/ui/trace'
import type { ChatActivity, ToolCall } from '@/lib/chat-types'
import { describeToolError, toolInputTitle } from '@/lib/tool-activity'

const toolIcons = { terminal: Terminal, file: FileText, web: Globe, subagent: Bot, tool: Wrench }
const statusLabels = {
  running: 'Running',
  completed: 'Ran',
  failed: 'Failed',
  denied: 'Denied',
  interrupted: 'Interrupted',
  unconfirmed: 'Outcome unknown',
}
const internalFrame = /(?:node_modules|node:internal|site-packages)/

function ToolResultPreview({
  output,
  status,
  trace,
}: {
  output?: string
  status: ToolCall['status']
  trace?: ReturnType<typeof describeToolError>['trace']
}) {
  if (trace) {
    return (
      <pre
        aria-label="Stack trace"
        tabIndex={0}
        className="max-h-64 overflow-auto rounded-lg bg-muted/70 p-3 font-mono text-xs whitespace-pre-wrap wrap-anywhere"
      >
        <code>
          {trace.message && <span className="text-destructive">{trace.message + '\n'}</span>}
          {trace.frames.map((frame, index) => (
            <span
              key={index}
              className={internalFrame.test(frame) ? 'text-muted-foreground' : undefined}
            >
              {frame + '\n'}
            </span>
          ))}
        </code>
      </pre>
    )
  }

  if (output) {
    return (
      <CodeBlock
        code={output}
        language="text"
        label={status === 'failed' ? 'Error preview' : 'Output preview'}
        compact
      />
    )
  }

  if (status === 'failed' || status === 'completed') {
    return <p className="text-xs text-muted-foreground">Result preview unavailable.</p>
  }

  return null
}

function ToolRow({ tool, running }: { tool: ToolCall; running: boolean }) {
  const status = !running && tool.status === 'running' ? 'unconfirmed' : tool.status
  const error = status === 'failed' && tool.output ? describeToolError(tool.output) : undefined
  const detail = error?.title || toolInputTitle(tool.input)
  const Icon = status === 'failed' ? CircleX : toolIcons[tool.kind]
  const line = (
    <TraceLine
      status={status === 'failed' ? 'error' : status === 'running' ? 'running' : undefined}
    >
      <TraceIcon>
        <Icon />
      </TraceIcon>
      <TraceTitle>
        {statusLabels[status]}: {tool.label}
        {detail ? ` · ${detail}` : ''}
      </TraceTitle>
    </TraceLine>
  )

  if (status === 'running' || (!tool.input && !tool.output)) return line

  return (
    <TraceCollapsible>
      <TraceCollapsibleTrigger>{line}</TraceCollapsibleTrigger>
      <TraceCollapsibleContent className="grid gap-2">
        {tool.input && (
          <CodeBlock code={tool.input} language="text" label="Input preview" compact />
        )}
        <ToolResultPreview output={tool.output} status={status} trace={error?.trace} />
      </TraceCollapsibleContent>
    </TraceCollapsible>
  )
}

function ActivityText({
  label,
  icon: Icon,
  entries,
  targetIndex,
}: {
  label: string
  icon: typeof Brain
  entries: string[]
  targetIndex?: number
}) {
  const content =
    targetIndex === undefined ? (
      entries.join('\n\n')
    ) : (
      <>
        {targetIndex > 0 && `${entries.slice(0, targetIndex).join('\n\n')}\n\n`}
        <span data-search-match="" tabIndex={-1} className="rounded-sm bg-info/15 text-foreground">
          {entries[targetIndex]}
        </span>
        {targetIndex < entries.length - 1 && `\n\n${entries.slice(targetIndex + 1).join('\n\n')}`}
      </>
    )
  return (
    <TraceCollapsible defaultOpen={targetIndex !== undefined}>
      <TraceCollapsibleTrigger>
        <TraceLine>
          <TraceIcon>
            <Icon />
          </TraceIcon>
          <TraceTitle>{label}</TraceTitle>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent>
        <p
          aria-label={label}
          tabIndex={0}
          className="max-h-64 overflow-auto rounded-lg bg-muted/70 p-3 text-sm whitespace-pre-wrap wrap-anywhere"
        >
          {content}
        </p>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  )
}

export const ToolActivity = memo(function ToolActivity({
  running,
  seconds,
  tools,
  thoughts,
  updates,
  targetUpdate,
}: ChatActivity & { targetUpdate?: number }) {
  const [open, setOpen] = useState<boolean | undefined>(
    targetUpdate === undefined ? undefined : true,
  )
  const failed = tools.filter((tool) => tool.status === 'failed').length
  const denied = tools.filter((tool) => tool.status === 'denied').length

  return (
    <Trace>
      <TraceCollapsible open={open ?? running} onOpenChange={setOpen}>
        <TraceCollapsibleTrigger>
          <TraceLine status={running ? 'running' : undefined}>
            <TraceIcon>
              <Activity />
            </TraceIcon>
            <TraceTitle>
              {running ? 'Working' : 'Activity'}
              {tools.length
                ? ` · ${tools.length} ${tools.length === 1 ? 'action' : 'actions'}`
                : ''}
            </TraceTitle>
            {failed > 0 && (
              <TraceDescription className="text-destructive">{failed} failed</TraceDescription>
            )}
            {denied > 0 && <TraceDescription>{denied} denied</TraceDescription>}
            {seconds !== undefined && (
              <TraceDescription className="hidden sm:inline">{seconds} s</TraceDescription>
            )}
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          <Trace>
            {thoughts?.length ? (
              <ActivityText label="Reasoning" icon={Brain} entries={thoughts} />
            ) : null}
            {updates?.length ? (
              <ActivityText
                label="Progress updates"
                icon={MessageSquareText}
                entries={updates}
                targetIndex={targetUpdate}
              />
            ) : null}
            {tools.map((tool) => (
              <ToolRow key={tool.id} tool={tool} running={running} />
            ))}
          </Trace>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  )
})
