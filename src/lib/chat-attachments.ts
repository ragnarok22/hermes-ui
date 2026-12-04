import {
  attachmentHeading,
  extensionOf,
  imageTypes,
  maxAttachments,
} from '../../shared/chat-attachment-history.ts'
import type { ReasoningMode } from './chat-copy'
import type { Attachment, UserMessage } from './chat-types'

export { readAttachmentHistory } from '../../shared/chat-attachment-history.ts'

type TextPart = { type: 'text'; text: string }
type ImagePart = { type: 'image_url'; image_url: { url: string } }

export type RunInput = string | [{ role: 'user'; content: (TextPart | ImagePart)[] }]
type PromptContent = Pick<UserMessage, 'text' | 'attachments'>

export type RunPrompt = PromptContent & {
  mode?: ReasoningMode
  input?: RunInput
  onAccepted?: (attachments: Attachment[]) => void
}
export type DraftAttachment = Attachment & { file: File }

const textFormats = [
  ['text', 'txt md markdown log'],
  ['table', 'csv tsv'],
  ['data', 'json jsonl yaml yml toml xml'],
  [
    'code',
    'html css js jsx mjs cjs ts tsx py sh bash zsh sql rb go rs java kt swift c h cpp hpp cs php r lua ps1',
  ],
] as const

const textKinds = new Map(
  textFormats.flatMap(([kind, formats]) =>
    formats.split(' ').map((extension) => [extension, kind] as const),
  ),
)

export const attachmentAccept = [...Object.keys(imageTypes), ...textKinds.keys()]
  .map((extension) => `.${extension}`)
  .join(',')

const maxImageBytes = 5 * 1024 * 1024
const maxTextBytes = 128 * 1024

export function attachmentKind(name: string) {
  const extension = extensionOf(name)
  return Object.hasOwn(imageTypes, extension) ? 'image' : (textKinds.get(extension) ?? 'file')
}

export function attachmentError(file: File, current: DraftAttachment[]) {
  const kind = attachmentKind(file.name)
  if (kind === 'file') return 'Choose a PNG, JPEG, or supported text file.'
  if (!file.size) return 'This file is empty.'
  if (current.length >= maxAttachments) return 'You can attach up to 5 files per message.'
  const image = kind === 'image'
  const total = current.reduce(
    (bytes, { file }) =>
      (attachmentKind(file.name) === 'image') === image ? bytes + file.size : bytes,
    file.size,
  )
  if (image && total > maxImageBytes) return 'Images can be up to 5 MiB combined.'
  if (!image && total > maxTextBytes) return 'Text files can be up to 128 KiB combined.'
}

function imageDataUrl(file: File, mime: string) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`))
    reader.readAsDataURL(file.slice(0, file.size, mime))
  })
}

async function attachmentParts({ file, name }: DraftAttachment): Promise<(TextPart | ImagePart)[]> {
  const extension = extensionOf(name)
  if (Object.hasOwn(imageTypes, extension)) {
    const mime = imageTypes[extension]
    const signature = mime === 'image/png' ? [137, 80, 78, 71, 13, 10, 26, 10] : [255, 216, 255]
    const bytes = new Uint8Array(await file.slice(0, signature.length).arrayBuffer())
    if (!signature.every((byte, index) => bytes[index] === byte))
      throw new Error(`${name} is not a valid PNG or JPEG image.`)
    return [
      { type: 'text', text: `[Attached image ${JSON.stringify(name)}]` },
      { type: 'image_url', image_url: { url: await imageDataUrl(file, mime) } },
    ]
  }

  const bytes = await file.arrayBuffer()
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    throw new Error(`${name} must be a UTF-8 text file.`)
  }
  if (text.includes('\0')) throw new Error(`${name} contains binary data.`)
  return [
    {
      type: 'text',
      text: `[Attached text file ${JSON.stringify(name)}]\n${text}\n[/Attached text file]`,
    },
  ]
}

export async function attachToPrompt(text: string, files: DraftAttachment[]): Promise<RunInput> {
  const filenames = JSON.stringify(
    files.map(({ name, previewId }) => (previewId ? { name, previewId } : name)),
  )
  const heading = `${attachmentHeading}${filenames}]`
  const attachments = await Promise.all(files.map(attachmentParts))
  const intro: TextPart = { type: 'text', text: text ? `${text}\n\n${heading}` : heading }
  return [{ role: 'user', content: [intro, ...attachments.flat()] }]
}
