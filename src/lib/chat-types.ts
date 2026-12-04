export type Attachment = { id: string; name: string; previewId?: string }

export type ToolCall = {
  id: string
  kind: 'terminal' | 'file' | 'web' | 'subagent' | 'tool'
  label: string
  status: 'running' | 'completed' | 'failed' | 'denied' | 'interrupted' | 'unconfirmed'
  input?: string
  output?: string
}

export type ChatActivity = {
  running: boolean
  seconds?: number
  tools: ToolCall[]
  thoughts?: string[]
  updates?: string[]
  updateIds?: string[]
}

export type UserMessage = {
  id: string
  role: 'user'
  text: string
  attachments: Attachment[]
}

export type CitationSource = { id: string; url: string; title?: string }

export type AssistantMessage = {
  id: string
  role: 'assistant'
  text: string
  activity?: ChatActivity
  sources?: CitationSource[]
}

export type Message = UserMessage | AssistantMessage
