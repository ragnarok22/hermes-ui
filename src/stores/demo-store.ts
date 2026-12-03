import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { createId } from '@/lib/id'
import { useMocks } from '@/api/client'
import { reasoningModes } from '@/lib/chat-copy'
import { mockupData, type ApprovalDecision, type Job, type Memory, type MemoryCategory, type Message, type Prompt, type Session } from '@/mockup-data'

type DemoState = {
  sessions: Session[]
  skills: typeof mockupData.skills
  jobs: Job[]
  memories: Memory[]
  memoryEnabled: boolean
  defaultModel: string
  mode: string
  theme: 'light' | 'dark' | null
  sidebarOpen: boolean
  runs: Partial<Record<string, string>>
  runningJobs: Partial<Record<string, boolean>>
  toggleTheme: (dark: boolean) => void
  setSidebarOpen: (open: boolean) => void
  selectModel: (model: string, sessionId?: string) => void
  setMode: (mode: string) => void
  send: (prompt: Prompt, sessionId?: string) => string | undefined
  stop: (sessionId: string) => void
  regenerate: (sessionId: string, messageId: string) => void
  approve: (sessionId: string, messageId: string, decision: ApprovalDecision) => void
  updateSkill: (id: string, enabled: boolean) => void
  addJob: (name: string) => void
  toggleJob: (id: string, enabled: boolean) => void
  runJob: (id: string) => void
  setMemoryEnabled: (enabled: boolean) => void
  addMemory: (text: string, category: MemoryCategory) => void
  editMemory: (id: string, text: string) => void
  removeMemory: (id: string) => void
  restoreMemory: (memory: Memory, index: number) => void
}

const fixtures = useMocks ? mockupData : undefined

function updateSession(sessions: Session[], id: string, update: (session: Session) => Session) {
  return sessions.map((session) => session.id === id ? update(session) : session)
}

export const useDemo = create<DemoState>()(persist((set, get) => {
  function queueReply(sessionId: string, reply: Extract<Message, { role: 'assistant' }>, replaceId?: string) {
    if (!fixtures) return
    const runId = createId()
    set((state) => ({ runs: { ...state.runs, [sessionId]: runId } }))

    window.setTimeout(() => {
      set((state) => {
        if (state.runs[sessionId] !== runId) return state
        return {
          runs: { ...state.runs, [sessionId]: undefined },
          sessions: updateSession(state.sessions, sessionId, (session) => ({
            ...session,
            messages: replaceId
              ? session.messages.map((message) => message.id === replaceId ? reply : message)
              : [...session.messages, reply],
          })),
        }
      })
    }, fixtures.runDelay)
  }

  return {
    sessions: fixtures?.sessions ?? [],
    skills: fixtures?.skills ?? [],
    jobs: fixtures?.jobs ?? [],
    memories: fixtures?.memories ?? [],
    memoryEnabled: useMocks,
    defaultModel: fixtures?.models[0].id ?? '',
    mode: reasoningModes[0],
    theme: null,
    sidebarOpen: true,
    runs: {},
    runningJobs: {},
    toggleTheme: (dark) => set({ theme: dark ? 'dark' : 'light' }),
    setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
    selectModel: (model, sessionId) => set((state) => (
      sessionId
        ? { sessions: updateSession(state.sessions, sessionId, (session) => ({ ...session, model })) }
        : { defaultModel: model }
    )),
    setMode: (mode) => set({ mode }),
    send: (prompt, sessionId) => {
      if (!fixtures) return
      const { runs, sessions, defaultModel } = get()
      const existing = sessions.find(({ id }) => id === sessionId)
      if (sessionId && (!existing || runs[sessionId])) return
      const message: Message = { ...prompt, id: createId(), role: 'user' }
      const id = existing?.id ?? createId()

      if (existing) {
        set({ sessions: updateSession(sessions, id, (session) => ({ ...session, messages: [...session.messages, message] })) })
      } else {
        const label = prompt.text.replace(/\s+/g, ' ') || prompt.attachments[0]?.name || 'Nuevo chat'
        const title = label.length > 55 ? label.slice(0, 54) + '…' : label
        set({ sessions: [{ id, title, model: defaultModel, group: 'today', messages: [message] }, ...sessions] })
      }

      const text = fixtures.suggestions.find((suggestion) => suggestion.text === prompt.text)?.response ?? fixtures.fallbackResponse
      queueReply(id, { id: createId(), role: 'assistant', text })
      return id
    },
    stop: (sessionId) => set((state) => ({ runs: { ...state.runs, [sessionId]: undefined } })),
    regenerate: (sessionId, messageId) => {
      const { sessions, runs } = get()
      const session = sessions.find(({ id }) => id === sessionId)
      const message = session?.messages.at(-1)
      if (runs[sessionId] || message?.role !== 'assistant' || message.id !== messageId) return

      queueReply(sessionId, {
        ...message,
        id: createId(),
        approval: message.approval && {
          command: message.approval.command,
          decision: message.approval.decision === 'always' ? 'always' : undefined,
        },
      }, message.id)
    },
    approve: (sessionId, messageId, decision) => set((state) => ({
      sessions: updateSession(state.sessions, sessionId, (session) => ({
        ...session,
        messages: session.messages.map((message) => (
          message.id === messageId && message.role === 'assistant' && message.approval && !message.approval.decision
            ? { ...message, approval: { ...message.approval, decision } }
            : message
        )),
      })),
    })),
    updateSkill: (id, enabled) => set((state) => ({
      skills: state.skills.map((skill) => skill.id === id ? { ...skill, installed: true, enabled } : skill),
    })),
    addJob: (name) => set((state) => {
      if (!fixtures) return state
      const schedule = name.toLowerCase() === fixtures.jobPlaceholder.toLowerCase() ? fixtures.sampleJobSchedule : {}
      return { jobs: [{ ...fixtures.newJob, ...schedule, name, id: createId() }, ...state.jobs] }
    }),
    toggleJob: (id, enabled) => set((state) => ({
      jobs: state.jobs.map((job) => job.id === id ? { ...job, enabled } : job),
    })),
    runJob: (id) => {
      if (!fixtures || get().runningJobs[id]) return
      set((state) => ({ runningJobs: { ...state.runningJobs, [id]: true } }))
      window.setTimeout(() => set((state) => ({
        runningJobs: { ...state.runningJobs, [id]: undefined },
        jobs: state.jobs.map((job) => job.id === id ? { ...job, ...fixtures.successfulJobRun } : job),
      })), fixtures.runDelay)
    },
    setMemoryEnabled: (memoryEnabled) => set({ memoryEnabled }),
    addMemory: (text, category) => set((state) => ({
      memories: [{ id: createId(), text, category, source: 'Añadido por ti · ahora' }, ...state.memories],
    })),
    editMemory: (id, text) => set((state) => ({
      memories: state.memories.map((memory) => memory.id === id ? { ...memory, text, source: 'Editado por ti · ahora' } : memory),
    })),
    removeMemory: (id) => set((state) => ({ memories: state.memories.filter((memory) => memory.id !== id) })),
    restoreMemory: (memory, index) => set((state) => {
      if (state.memories.some(({ id }) => id === memory.id)) return state
      const memories = [...state.memories]
      memories.splice(index, 0, memory)
      return { memories }
    }),
  }
}, {
  name: useMocks ? 'hermes-ui-demo' : 'hermes-ui-preferences',
  partialize: ({ sessions, skills, jobs, memories, memoryEnabled, defaultModel, mode, theme, sidebarOpen }) => useMocks
    ? { sessions, skills, jobs, memories, memoryEnabled, defaultModel, mode, theme, sidebarOpen }
    : { mode, theme, sidebarOpen },
}))
