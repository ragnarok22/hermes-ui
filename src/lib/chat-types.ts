export type Attachment = { id: string; name: string; previewId?: string }

export type ToolCall = {
  id: string
  kind: 'terminal' | 'file' | 'web'
  label: string
  output: string
  failed?: boolean
}

export type UserMessage = {
  id: string
  role: 'user'
  text: string
  attachments: Attachment[]
}

export type AssistantMessage = {
  id: string
  role: 'assistant'
  text: string
  activity?: { seconds: number; tools: ToolCall[] }
}

export type Message = UserMessage | AssistantMessage
