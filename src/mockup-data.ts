// Fixtures and simulated outcomes for the UI while the Hermes backend is disconnected.
export type ToolCall = {
  kind: 'terminal' | 'file' | 'web'
  label: string
  output: string
}

export type ApprovalDecision = 'once' | 'always' | 'deny'
export type Attachment = { id: string; name: string }
export type Prompt = { text: string; mode: string; attachments: Attachment[] }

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

export type MemoryCategory = 'you' | 'servers' | 'preferences' | 'projects'
export type Memory = { id: string; category: MemoryCategory; text: string; source: string }

const models = [
  { id: 'claude', name: 'Claude Sonnet 5.5', shortName: 'Sonnet 5.5', provider: 'Anthropic' },
  { id: 'hermes', name: 'Hermes 4 405B', shortName: 'Hermes 4 405B', provider: 'Nous Portal' },
  { id: 'gpt', name: 'GPT-5', shortName: 'GPT-5', provider: 'OpenRouter' },
  { id: 'qwen', name: 'Qwen 3 32B', shortName: 'Qwen 3 32B', provider: 'Local · Ollama' },
]

const modes = ['Auto', 'Rápido', 'Razonar']

const suggestions = [
  {
    label: 'Revisar mi servidor',
    text: 'Revisa el estado de mis contenedores Docker y dime si algo falla',
    response: 'En este ejemplo, **api** falla durante el build y **db** aparece saludable. Abre **Deploy fallido en staging** en el historial para ver el diagnóstico y la solicitud de aprobación.',
  },
  {
    label: 'Programar una tarea',
    text: 'Cada mañana a las 8, resúmeme los correos importantes',
    response: 'El panel de tareas ya tiene un **resumen diario de correos a las 08:00** como ejemplo. Puedes pausar esa tarea o simular una ejecución en [Tareas programadas](/tasks).',
  },
  {
    label: 'Crear una skill',
    text: 'Crea una skill que convierta facturas PDF en filas de una hoja',
    response: 'La skill de ejemplo **Parser de facturas** registra la fecha, el emisor y el importe de cada PDF. Puedes encontrarla en el catálogo de [Skills](/skills).',
  },
  {
    label: 'Investigar algo',
    text: 'Compara precios de VPS con 8 GB de RAM en Europa',
    response: 'Para comparar VPS de 8 GB, pondría en la misma tabla **vCPU, almacenamiento, transferencia, región y coste mensual**. El chat **Investigar precios de VPS** del historial contiene la comparación de ejemplo.',
  },
]

const stagedResponse: AssistantMessage = {
  id: 'staging-answer',
  role: 'assistant',
  text: 'El deploy falla durante el build. La imagen usa \x60node:22-alpine\x60 y la versión fijada de **sharp** no tiene un binario compatible con ese entorno.',
  activity: {
    seconds: 18,
    tools: [
      { kind: 'terminal', label: 'Terminal', output: 'tail -n 200 /var/log/deploy.log' },
      { kind: 'file', label: 'Leyó', output: 'docker-compose.yml' },
      { kind: 'web', label: 'Buscó en la web', output: 'Compatibilidad de sharp con Alpine y Node 22' },
    ],
  },
  log: {
    title: 'deploy.log',
    code: 'Error: Could not load the "sharp" module using the linuxmusl-x64 runtime\n  at /app/node_modules/sharp/lib/sharp.js:114',
  },
  afterLog: 'La solución es actualizar **sharp** a la 0.33 y reconstruir el contenedor. El cambio de ejemplo en \x60package.json\x60 está listo para revisar.',
  approval: { command: 'docker compose up -d --build api' },
}

const sessions: Session[] = [
  {
    id: 'staging-deploy', title: 'Deploy fallido en staging', group: 'today', model: models[0].id,
    messages: [
      { id: 'staging-prompt', role: 'user', text: 'Revisa los logs de staging y dime por qué falla el deploy de la API', mode: modes[0], attachments: [] },
      stagedResponse,
    ],
  },
  ...([
    ['daily-mail', 'Resumen diario de correos', 'today', '¿Qué correos necesitan respuesta hoy?', '**Prioridad alta:** confirma el horario de la próxima reunión. Los otros mensajes del ejemplo son actualizaciones de proyectos.'],
    ['s3-backup', 'Script de backup a S3', 'today', '¿Cómo compruebo qué archivos va a respaldar el script?', 'Usa una ejecución de prueba para revisar la lista de archivos antes de transferirlos.\n\n\x60\x60\x60bash\naws s3 sync ./backups s3://example-backups --dryrun\n\x60\x60\x60'],
    ['cron-systemd', 'Migrar cron a systemd', 'recent', '¿Cómo migro una tarea de cron a systemd?', 'Crea una unidad **service** para el comando y una unidad **timer** con su horario. Puedes verificar el nuevo calendario con \x60systemctl list-timers\x60.'],
    ['vps-prices', 'Investigar precios de VPS', 'recent', '¿Qué datos necesitamos para comparar tres VPS europeos?', 'Esta tabla usa planes ficticios.\n\n| Plan | RAM | Precio mensual |\n| --- | ---: | ---: |\n| A | 8 GB | 12 € |\n| B | 8 GB | 15 € |\n| C | 8 GB | 19 € |'],
    ['invoice-skill', 'Skill: parser de facturas', 'recent', '¿Qué campos debería extraer de una factura PDF?', 'Empieza por **número, fecha, emisor, moneda e importe**. Guarda también el nombre del archivo para poder rastrear cada fila.'],
  ] as const).map(([id, title, group, prompt, response]): Session => ({
    id, title, group, model: models[0].id,
    messages: [
      { id: id + '-prompt', role: 'user', text: prompt, mode: modes[0], attachments: [] },
      { id: id + '-answer', role: 'assistant', text: response },
    ],
  })),
]

const skills: Skill[] = [
  { id: 'server', name: 'Revisar servidor', source: 'Integrada', description: 'Consulta logs, contenedores Docker y espacio de disco por SSH.', installed: true, enabled: true },
  { id: 'mail', name: 'Resumen de correo', source: 'Integrada', description: 'Ordena los correos recientes por prioridad y prepara un resumen.', installed: true, enabled: true },
  { id: 'web', name: 'Investigación web', source: 'Integrada', description: 'Consulta varias fuentes y reúne los hallazgos con enlaces.', installed: true, enabled: true },
  { id: 'github', name: 'Pull requests de GitHub', source: 'Comunidad', description: 'Revisa las propuestas de cambios abiertas en tus repositorios.', installed: true, enabled: false },
  { id: 'backup', name: 'Backup a S3', source: 'Creada por Hermes', description: 'Comprime carpetas y las copia a S3 con rotación semanal.', installed: true, enabled: true },
  { id: 'invoices', name: 'Parser de facturas', source: 'Creada por Hermes', description: 'Extrae el emisor, la fecha y el importe de facturas PDF.', installed: true, enabled: true },
  { id: 'home', name: 'Home Assistant', source: 'Comunidad', description: 'Consulta dispositivos, sensores y escenas del hogar.', installed: false, enabled: false },
  { id: 'calendar', name: 'Calendario', source: 'Comunidad', description: 'Crea eventos y detecta conflictos de horario.', installed: false, enabled: false },
  { id: 'audio', name: 'Transcribir audio', source: 'Comunidad', description: 'Transcribe notas de voz y reuniones con un resumen.', installed: false, enabled: false },
  { id: 'notion', name: 'Notion', source: 'Comunidad', description: 'Lee y actualiza páginas y bases de datos de Notion.', installed: false, enabled: false },
]

const jobs: Job[] = [
  { id: 'mail', name: 'Resumen diario de correos', schedule: 'Cada día · 08:00', cron: '0 8 * * *', next: 'Mañana, 08:00', last: 'Correcto · hoy 08:00', status: 'success', enabled: true },
  { id: 'backup', name: 'Backup de /srv a S3', schedule: 'Cada domingo · 03:00', cron: '0 3 * * 0', next: 'Domingo, 03:00', last: 'Correcto · domingo pasado', status: 'success', enabled: true },
  { id: 'disk', name: 'Revisar espacio en disco del homelab', schedule: 'Cada 6 horas', cron: '0 */6 * * *', next: 'Hoy, 18:00', last: 'Falló · sin conexión SSH', status: 'failed', enabled: true },
  { id: 'prs', name: 'Informe semanal de PRs abiertos', schedule: 'Cada viernes · 17:00', cron: '0 17 * * 5', next: 'Viernes, 17:00', last: 'Correcto · viernes pasado', status: 'success', enabled: false },
]

const memories: Memory[] = [
  { id: 'language', category: 'you', text: 'Prefiere respuestas breves en español y comentarios de código en inglés.', source: 'Aprendido en «Script de backup a S3» · hace 3 días' },
  { id: 'homelab', category: 'servers', text: 'El homelab usa Docker sobre Ubuntu y tiene el alias SSH «homelab».', source: 'Aprendido en «Migrar cron a systemd» · la semana pasada' },
  { id: 'staging', category: 'servers', text: 'Staging usa Node 22 en Alpine y producción sigue en Node 20.', source: 'Aprendido en «Deploy fallido en staging» · hoy' },
  { id: 'approval', category: 'preferences', text: 'Pedir aprobación antes de reiniciar contenedores.', source: 'Añadido por ti · 12 nov' },
  { id: 'projects', category: 'projects', text: 'Trabaja en una web para un gimnasio y un servicio de soporte por WhatsApp.', source: 'Aprendido en varias conversaciones' },
  { id: 'telegram', category: 'preferences', text: 'Enviar los resúmenes diarios a Telegram.', source: 'Añadido por ti · 2 nov' },
]

const jobPlaceholder = 'Cada lunes a las 9, revisa el uptime de mis servicios'

export const mockupData = {
  profile: { name: 'Reinier', workspace: 'homelab', status: 'en línea' },
  models,
  modes,
  sessions,
  suggestions,
  skills,
  jobs,
  memories,
  memoryCapacity: 15,
  jobPlaceholder,
  newJob: { schedule: 'Horario pendiente de interpretar', cron: '—', next: 'Por confirmar', last: 'Aún no se ha ejecutado', status: 'idle', enabled: true } satisfies Omit<Job, 'id' | 'name'>,
  sampleJobSchedule: { schedule: 'Cada lunes · 09:00', cron: '0 9 * * 1', next: 'Lunes, 09:00' },
  successfulJobRun: { last: 'Correcto · simulación completada', status: 'success' } satisfies Pick<Job, 'last' | 'status'>,
  runDelay: 1100,
  fallbackResponse: 'Mensaje recibido. En este modo de prueba puedes recorrer una conversación, probar las herramientas de ejemplo y revisar cómo se muestran las respuestas en **Markdown**.',
  approvalReceipts: {
    once: 'Permitido una vez · aprobación simulada',
    always: 'Permitido siempre para este comando · aprobación simulada',
    deny: 'Denegado · operación cancelada',
  } satisfies Record<ApprovalDecision, string>,
}
