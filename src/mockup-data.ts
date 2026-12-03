import { jobPlaceholder, suggestions as chatSuggestions, type ReasoningMode } from '@/lib/chat-copy'
import type { HermesToolset } from '@/api/toolsets'

// Fixtures and simulated outcomes for the UI while the Hermes backend is disconnected.
export type ToolCall = {
  id?: string
  kind: 'terminal' | 'file' | 'web'
  label: string
  output: string
  failed?: boolean
}

export type ApprovalDecision = 'once' | 'always' | 'deny'
export type Attachment = { id: string; name: string; previewId?: string }
export type Prompt = { text: string; mode?: ReasoningMode; attachments: Attachment[] }

type UserMessage = Prompt & { id: string; role: 'user' }
type AssistantMessage = {
  id: string
  role: 'assistant'
  text: string
  activity?: { seconds: number; tools: ToolCall[] }
  log?: { title: string; code: string }
  afterLog?: string
  approval?: { command: string; decision?: ApprovalDecision }
}
export type Message = UserMessage | AssistantMessage

export type Session = {
  id: string
  title: string
  group: 'today' | 'recent'
  model: string
  messages: Message[]
}

export type Skill = {
  id: string
  name: string
  source: string
  description: string
  installed: boolean
  enabled: boolean
}

export type Job = {
  id: string
  name: string
  schedule: string
  cron: string
  next: string
  last: string
  status: 'success' | 'failed' | 'idle'
  enabled: boolean
}

const models = [
  {
    id: 'claude',
    name: 'Claude Sonnet 5.5',
    shortName: 'Sonnet 5.5',
    provider: 'Anthropic',
    providerId: 'anthropic',
  },
  {
    id: 'hermes',
    name: 'Hermes 4 405B',
    shortName: 'Hermes 4 405B',
    provider: 'Nous Portal',
    providerId: 'nous',
  },
  {
    id: 'gpt',
    name: 'GPT-5',
    shortName: 'GPT-5',
    provider: 'OpenRouter',
    providerId: 'openrouter',
  },
  {
    id: 'qwen',
    name: 'Qwen 3 32B',
    shortName: 'Qwen 3 32B',
    provider: 'Local · Ollama',
    providerId: 'ollama',
  },
]

const suggestions = [
  {
    ...chatSuggestions[0],
    response:
      'In this example, **api** fails during the build and **db** is healthy. Open **Failed staging deploy** in chat history to see the diagnosis and approval request.',
  },
  {
    ...chatSuggestions[1],
    response:
      'The demo has an **8:00 AM daily email summary**. You can pause the task or simulate a run in [Scheduled tasks](/tasks).',
  },
  {
    ...chatSuggestions[2],
    response:
      'The demo **Invoice parser** skill records the date, issuer, and amount from each PDF. You can find it in the [Skills](/skills) catalog.',
  },
  {
    ...chatSuggestions[3],
    response:
      'Compare 8 GB VPS plans by **vCPU, storage, bandwidth, region, and monthly price**. Open **VPS price research** in chat history for an example.',
  },
]

const stagedResponse: AssistantMessage = {
  id: 'staging-answer',
  role: 'assistant',
  text: 'The deployment fails during the build. The image uses \x60node:22-alpine\x60, and the pinned version of **sharp** has no compatible binary for that environment.',
  activity: {
    seconds: 18,
    tools: [
      { kind: 'terminal', label: 'Terminal', output: 'tail -n 200 /var/log/deploy.log' },
      { kind: 'file', label: 'Read', output: 'docker-compose.yml' },
      {
        kind: 'web',
        label: 'Searched the web',
        output: 'sharp compatibility with Alpine and Node 22',
      },
    ],
  },
  log: {
    title: 'deploy.log',
    code: 'Error: Could not load the "sharp" module using the linuxmusl-x64 runtime\n  at /app/node_modules/sharp/lib/sharp.js:114',
  },
  afterLog:
    'Update **sharp** to version 0.33 and rebuild the container. The sample change in \x60package.json\x60 is ready for review.',
  approval: { command: 'docker compose up -d --build api' },
}

const sessions: Session[] = [
  {
    id: 'staging-deploy',
    title: 'Failed staging deploy',
    group: 'today',
    model: models[0].id,
    messages: [
      {
        id: 'staging-prompt',
        role: 'user',
        text: 'Check the staging logs and tell me why the API deployment is failing',
        mode: 'auto',
        attachments: [],
      },
      stagedResponse,
    ],
  },
  ...(
    [
      [
        'daily-mail',
        'Daily email summary',
        'today',
        'Which emails need a reply today?',
        '**High priority:** confirm the time of the next meeting. The other sample messages are project updates.',
      ],
      [
        's3-backup',
        'S3 backup script',
        'today',
        'How can I check which files the script will back up?',
        'Run a dry run to review the file list before transferring anything.\n\n\x60\x60\x60bash\naws s3 sync ./backups s3://example-backups --dryrun\n\x60\x60\x60',
      ],
      [
        'cron-systemd',
        'Migrate cron jobs to systemd',
        'recent',
        'How do I migrate a cron job to systemd?',
        'Create a **service** unit for the command and a **timer** unit for its schedule. Check the schedule with \x60systemctl list-timers\x60.',
      ],
      [
        'vps-prices',
        'VPS price research',
        'recent',
        'What details do we need to compare three European VPS plans?',
        'This table uses fictional plans.\n\n| Plan | RAM | Monthly price |\n| --- | ---: | ---: |\n| A | 8 GB | 12 € |\n| B | 8 GB | 15 € |\n| C | 8 GB | 19 € |',
      ],
      [
        'invoice-skill',
        'Skill: invoice parser',
        'recent',
        'What fields should I extract from a PDF invoice?',
        'Start with the **number, date, issuer, currency, and amount**. Keep the filename so you can trace each row back to its source.',
      ],
    ] as const
  ).map(([id, title, group, prompt, response]): Session => ({
    id,
    title,
    group,
    model: models[0].id,
    messages: [
      { id: id + '-prompt', role: 'user', text: prompt, mode: 'auto', attachments: [] },
      { id: id + '-answer', role: 'assistant', text: response },
    ],
  })),
]

const skills: Skill[] = [
  {
    id: 'server',
    name: 'Server health check',
    source: 'Built-in',
    description: 'Check logs, Docker containers, and disk space over SSH.',
    installed: true,
    enabled: true,
  },
  {
    id: 'mail',
    name: 'Email summary',
    source: 'Built-in',
    description: 'Prioritize recent emails and write a summary.',
    installed: true,
    enabled: true,
  },
  {
    id: 'web',
    name: 'Web research',
    source: 'Built-in',
    description: 'Consult several sources and summarize the findings with links.',
    installed: true,
    enabled: true,
  },
  {
    id: 'github',
    name: 'GitHub pull requests',
    source: 'Community',
    description: 'Review open pull requests in your repositories.',
    installed: true,
    enabled: false,
  },
  {
    id: 'backup',
    name: 'S3 backup',
    source: 'Created by Hermes',
    description: 'Compress folders and copy them to S3 with weekly rotation.',
    installed: true,
    enabled: true,
  },
  {
    id: 'invoices',
    name: 'Invoice parser',
    source: 'Created by Hermes',
    description: 'Extract the issuer, date, and total from PDF invoices.',
    installed: true,
    enabled: true,
  },
  {
    id: 'home',
    name: 'Home Assistant',
    source: 'Community',
    description: 'Check home devices, sensors, and scenes.',
    installed: false,
    enabled: false,
  },
  {
    id: 'calendar',
    name: 'Calendar',
    source: 'Community',
    description: 'Create events and detect scheduling conflicts.',
    installed: false,
    enabled: false,
  },
  {
    id: 'audio',
    name: 'Audio transcription',
    source: 'Community',
    description: 'Transcribe and summarize voice notes and meetings.',
    installed: false,
    enabled: false,
  },
  {
    id: 'notion',
    name: 'Notion',
    source: 'Community',
    description: 'Read and update Notion pages and databases.',
    installed: false,
    enabled: false,
  },
]

const toolsets: HermesToolset[] = [
  {
    name: 'terminal',
    label: 'Terminal',
    description: 'Run shell commands and inspect their output.',
    enabled: true,
    configured: true,
    tools: ['terminal'],
  },
  {
    name: 'file',
    label: 'Files',
    description: 'Read, search, and edit files.',
    enabled: true,
    configured: true,
    tools: ['read_file', 'search_files', 'write_file', 'patch'],
  },
  {
    name: 'web',
    label: 'Web',
    description: 'Search the web and retrieve page content.',
    enabled: true,
    configured: false,
    tools: ['web_search', 'web_extract'],
  },
]

const jobs: Job[] = [
  {
    id: 'mail',
    name: 'Daily email summary',
    schedule: 'Daily · 08:00',
    cron: '0 8 * * *',
    next: 'Tomorrow at 08:00',
    last: 'Succeeded · today at 08:00',
    status: 'success',
    enabled: true,
  },
  {
    id: 'backup',
    name: 'Back up /srv to S3',
    schedule: 'Every Sunday · 03:00',
    cron: '0 3 * * 0',
    next: 'Sunday at 03:00',
    last: 'Succeeded · last Sunday',
    status: 'success',
    enabled: true,
  },
  {
    id: 'disk',
    name: 'Check homelab disk space',
    schedule: 'Every 6 hours',
    cron: '0 */6 * * *',
    next: 'Today at 18:00',
    last: 'Failed · SSH connection unavailable',
    status: 'failed',
    enabled: true,
  },
  {
    id: 'prs',
    name: 'Weekly open pull request report',
    schedule: 'Every Friday · 17:00',
    cron: '0 17 * * 5',
    next: 'Friday at 17:00',
    last: 'Succeeded · last Friday',
    status: 'success',
    enabled: false,
  },
]

const memory = {
  profile: 'default',
  stores: [
    {
      id: 'user' as const,
      file: 'USER.md' as const,
      limit: 1375,
      entries: [
        'Prefers short answers and code comments in English.',
        'Works on a gym website and a WhatsApp support service.',
        'Send the daily summaries to Telegram.',
      ],
    },
    {
      id: 'memory' as const,
      file: 'MEMORY.md' as const,
      limit: 2200,
      entries: [
        'The homelab uses Docker on Ubuntu and has the SSH alias “homelab.”',
        'Staging uses Node 22 on Alpine and production still runs Node 20.',
        'Ask for approval before restarting containers.',
      ],
    },
  ].map((store) => ({ ...store, used: Array.from(store.entries.join('\n§\n')).length })),
}

export const mockupData = {
  profile: { name: 'Reinier' },
  health: {
    status: 'degraded',
    gateway_state: 'running',
    readiness: {
      checks: {
        gateway: { status: 'ok', state: 'running', connected_platforms: 1, platforms: 1 },
        config: { status: 'ok', detail: 'using defaults' },
        state_db: { status: 'ok' },
        session_store: { status: 'ok' },
        model: { status: 'ok' },
        disk: { status: 'degraded', used_percent: 92.5, free_bytes: 8_053_063_680 },
        background_queues: {
          status: 'ok',
          active_api_runs: 2,
          process_completions: 0,
          active_delegations: 1,
        },
      },
    },
  },
  models,
  sessions,
  suggestions,
  skills,
  toolsets,
  jobs,
  memory,
  jobPlaceholder,
  newJob: {
    schedule: 'Schedule pending',
    cron: '—',
    next: 'To be confirmed',
    last: 'Has not run yet',
    status: 'idle',
    enabled: true,
  } satisfies Omit<Job, 'id' | 'name'>,
  sampleJobSchedule: {
    schedule: 'Every Monday · 09:00',
    cron: '0 9 * * 1',
    next: 'Monday at 09:00',
  },
  legacySuccessfulJobRun: 'Correcto · simulación completada',
  successfulJobRun: { last: 'Succeeded · simulation complete', status: 'success' } satisfies Pick<
    Job,
    'last' | 'status'
  >,
  runDelay: 1100,
  fallbackResponse:
    'Message received. In demo mode, you can explore a sample chat, try the example tools, and see how responses render in **Markdown**.',
  approvalReceipts: {
    once: 'Allowed once · simulated approval',
    always: 'Always allowed for this command · simulated approval',
    deny: 'Denied · operation canceled',
  } satisfies Record<ApprovalDecision, string>,
}
