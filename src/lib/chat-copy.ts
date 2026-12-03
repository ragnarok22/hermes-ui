export const reasoningLabels = { auto: 'Auto', quick: 'Quick', reason: 'Reason' } as const
export type ReasoningMode = keyof typeof reasoningLabels

export function isReasoningMode(value: string): value is ReasoningMode {
  return Object.hasOwn(reasoningLabels, value)
}

export const newChatGreetings = [
  'What are we working on today?',
  'What’s on your mind?',
  'How can I help today?',
  'Where should we start?',
  'What would you like to explore?',
  'Tell me what you’re working on.',
  'Got an idea you want to try?',
  'What can I take off your plate?',
  'Let’s figure it out together.',
  'What are you curious about today?',
  'Ready when you are.',
]

export const suggestions = [
  {
    label: 'Check my server',
    text: 'Check my Docker containers and tell me if anything is failing',
  },
  { label: 'Schedule a task', text: 'Summarize my important emails every morning at 8' },
  { label: 'Create a skill', text: 'Create a skill that turns PDF invoices into spreadsheet rows' },
  { label: 'Research a topic', text: 'Compare prices for VPS plans with 8 GB of RAM in Europe' },
]

export const jobPlaceholder = 'Check my service uptime every Monday at 9 AM'

export function chatPreview(message?: Pick<UserMessage, 'text' | 'attachments'>) {
  const text = message?.text.trim() || message?.attachments[0]?.name
  return text?.replace(/\s+/g, ' ').slice(0, 55).trimEnd()
}
import type { UserMessage } from './chat-types.ts'
