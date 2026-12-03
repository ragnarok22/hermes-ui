import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { createId } from '@/lib/id'
import { useMocks } from '@/api/client'
import type { ReasoningMode } from '@/lib/chat-copy'
import {
  mockupData,
  type ApprovalDecision,
  type Job,
  type Message,
  type Prompt,
  type Session,
} from '@/mockup-data'

type DemoState = {
  sessions: Session[]
  skills: typeof mockupData.skills
  jobs: Job[]
  defaultModel: string
  mode: ReasoningMode
  theme: 'light' | 'dark' | null
  sidebarOpen: boolean
  runs: Partial<Record<string, string>>
  runningJobs: Partial<Record<string, boolean>>
  toggleTheme: (dark: boolean) => void
  setSidebarOpen: (open: boolean) => void
  selectModel: (model: string, sessionId?: string) => void
  setMode: (mode: ReasoningMode) => void
  send: (prompt: Prompt, sessionId?: string) => string | undefined
  stop: (sessionId: string) => void
  regenerate: (sessionId: string, messageId: string) => void
  approve: (sessionId: string, messageId: string, decision: ApprovalDecision) => void
  updateSkill: (id: string, enabled: boolean) => void
  addJob: (name: string) => void
  toggleJob: (id: string, enabled: boolean) => void
  runJob: (id: string) => void
}

const fixtures = useMocks ? mockupData : undefined

type SavedState = Partial<
  Pick<DemoState, 'sessions' | 'skills' | 'jobs' | 'defaultModel' | 'theme' | 'sidebarOpen'>
> & {
  mode?: string
}

function savedMode(mode: string | undefined): ReasoningMode {
  switch (mode) {
    case 'quick':
    case 'Rápido':
      return 'quick'
    case 'reason':
    case 'Razonar':
      return 'reason'
    default:
      return 'auto'
  }
}

function migrateDemoState(persisted: unknown) {
  const { mode, ...state } = persisted as SavedState
  const preferences = { ...state, mode: savedMode(mode) }
  if (!fixtures) return preferences

  const samples = fixtures
  return {
    ...preferences,
    sessions: (state.sessions ?? samples.sessions).map((session) => {
      const sample = samples.sessions.find(({ id }) => id === session.id)
      return {
        ...session,
        title: sample?.title ?? session.title,
        messages: session.messages.map((saved, index): Message => {
          // Seed replies may have a new ID after regeneration. Later messages are history.
          const message = sample?.messages[index]
          if (message?.role === 'assistant' && saved.role === 'assistant') {
            return {
              ...message,
              id: saved.id,
              approval: message.approval && {
                ...message.approval,
                decision: saved.approval?.decision,
              },
            }
          }
          if (message?.role === 'user' && message.id === saved.id) return message
          return saved.role === 'user'
            ? { ...saved, mode: saved.mode ? savedMode(saved.mode) : undefined }
            : saved
        }),
      }
    }),
    skills: (state.skills ?? samples.skills).map((skill) => {
      const sample = samples.skills.find(({ id }) => id === skill.id)
      return sample ? { ...sample, installed: skill.installed, enabled: skill.enabled } : skill
    }),
    jobs: (state.jobs ?? samples.jobs).map((job) => {
      const sample = samples.jobs.find(({ id }) => id === job.id)
      const schedule =
        sample ??
        (job.cron === samples.sampleJobSchedule.cron ? samples.sampleJobSchedule : samples.newJob)
      return {
        ...job,
        name: sample?.name ?? job.name,
        schedule: schedule.schedule,
        next: schedule.next,
        last:
          job.last === samples.legacySuccessfulJobRun
            ? samples.successfulJobRun.last
            : (sample?.last ?? samples.newJob.last),
      }
    }),
  }
}

function updateSession(sessions: Session[], id: string, update: (session: Session) => Session) {
  return sessions.map((session) => (session.id === id ? update(session) : session))
}

export const useDemo = create<DemoState>()(
  persist(
    (set, get) => {
      function queueReply(
        sessionId: string,
        reply: Extract<Message, { role: 'assistant' }>,
        replaceId?: string,
      ) {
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
                  ? session.messages.map((message) => (message.id === replaceId ? reply : message))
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
        defaultModel: fixtures?.models[0].id ?? '',
        mode: 'auto',
        theme: null,
        sidebarOpen: true,
        runs: {},
        runningJobs: {},
        toggleTheme: (dark) => set({ theme: dark ? 'dark' : 'light' }),
        setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
        selectModel: (model, sessionId) =>
          set((state) =>
            sessionId
              ? {
                  sessions: updateSession(state.sessions, sessionId, (session) => ({
                    ...session,
                    model,
                  })),
                }
              : { defaultModel: model },
          ),
        setMode: (mode) => set({ mode }),
        send: (prompt, sessionId) => {
          if (!fixtures) return
          const { runs, sessions, defaultModel } = get()
          const existing = sessions.find(({ id }) => id === sessionId)
          if (sessionId && (!existing || runs[sessionId])) return
          const message: Message = { ...prompt, id: createId(), role: 'user' }
          const id = existing?.id ?? createId()

          if (existing) {
            set({
              sessions: updateSession(sessions, id, (session) => ({
                ...session,
                messages: [...session.messages, message],
              })),
            })
          } else {
            const label =
              prompt.text.replace(/\s+/g, ' ') || prompt.attachments[0]?.name || 'New chat'
            const title = label.length > 55 ? label.slice(0, 54) + '…' : label
            set({
              sessions: [
                { id, title, model: defaultModel, group: 'today', messages: [message] },
                ...sessions,
              ],
            })
          }

          const text =
            fixtures.suggestions.find((suggestion) => suggestion.text === prompt.text)?.response ??
            fixtures.fallbackResponse
          queueReply(id, { id: createId(), role: 'assistant', text })
          return id
        },
        stop: (sessionId) => set((state) => ({ runs: { ...state.runs, [sessionId]: undefined } })),
        regenerate: (sessionId, messageId) => {
          const { sessions, runs } = get()
          const session = sessions.find(({ id }) => id === sessionId)
          const message = session?.messages.at(-1)
          if (runs[sessionId] || message?.role !== 'assistant' || message.id !== messageId) return

          queueReply(
            sessionId,
            {
              ...message,
              id: createId(),
              approval: message.approval && {
                command: message.approval.command,
                decision: message.approval.decision === 'always' ? 'always' : undefined,
              },
            },
            message.id,
          )
        },
        approve: (sessionId, messageId, decision) =>
          set((state) => ({
            sessions: updateSession(state.sessions, sessionId, (session) => ({
              ...session,
              messages: session.messages.map((message) =>
                message.id === messageId &&
                message.role === 'assistant' &&
                message.approval &&
                !message.approval.decision
                  ? { ...message, approval: { ...message.approval, decision } }
                  : message,
              ),
            })),
          })),
        updateSkill: (id, enabled) =>
          set((state) => ({
            skills: state.skills.map((skill) =>
              skill.id === id ? { ...skill, installed: true, enabled } : skill,
            ),
          })),
        addJob: (name) =>
          set((state) => {
            if (!fixtures) return state
            const schedule =
              name.toLowerCase() === fixtures.jobPlaceholder.toLowerCase()
                ? fixtures.sampleJobSchedule
                : {}
            return {
              jobs: [{ ...fixtures.newJob, ...schedule, name, id: createId() }, ...state.jobs],
            }
          }),
        toggleJob: (id, enabled) =>
          set((state) => ({
            jobs: state.jobs.map((job) => (job.id === id ? { ...job, enabled } : job)),
          })),
        runJob: (id) => {
          if (!fixtures || get().runningJobs[id]) return
          set((state) => ({ runningJobs: { ...state.runningJobs, [id]: true } }))
          window.setTimeout(
            () =>
              set((state) => ({
                runningJobs: { ...state.runningJobs, [id]: undefined },
                jobs: state.jobs.map((job) =>
                  job.id === id ? { ...job, ...fixtures.successfulJobRun } : job,
                ),
              })),
            fixtures.runDelay,
          )
        },
      }
    },
    {
      version: 1,
      migrate: migrateDemoState,
      name: useMocks ? 'hermes-ui-demo' : 'hermes-ui-preferences',
      partialize: ({ sessions, skills, jobs, defaultModel, mode, theme, sidebarOpen }) =>
        useMocks
          ? { sessions, skills, jobs, defaultModel, mode, theme, sidebarOpen }
          : { mode, theme, sidebarOpen },
    },
  ),
)
