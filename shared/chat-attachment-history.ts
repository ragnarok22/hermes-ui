export const imageTypes: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
}

export const maxAttachments = 5
export const attachmentHeading = '[Hermes UI attachments: '
const attachmentHeader = /(?:^|\n\n)\[Hermes UI attachments: (\[[^\r\n]*\])\](?=\n|$)/

export function extensionOf(name: string) {
  return name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : ''
}

function attachmentFromHistory(value: unknown, index: number) {
  const id = String(index)
  if (typeof value === 'string' && value.length > 0) return { id, name: value }
  if (
    value &&
    typeof value === 'object' &&
    'name' in value &&
    typeof value.name === 'string' &&
    value.name.length > 0 &&
    'previewId' in value &&
    typeof value.previewId === 'string' &&
    /^[a-z0-9-]{1,64}$/.test(value.previewId) &&
    Object.hasOwn(imageTypes, extensionOf(value.name))
  ) {
    return { id, name: value.name, previewId: value.previewId }
  }
}

export function readAttachmentHistory(content: string) {
  // Hermes persists multipart user turns as text, including its own image notes.
  const header = attachmentHeader.exec(content)
  if (header) {
    try {
      const entries: unknown = JSON.parse(header[1])
      if (Array.isArray(entries) && entries.length > 0 && entries.length <= maxAttachments) {
        const attachments = entries.map(attachmentFromHistory).filter((item) => item !== undefined)
        if (attachments.length === entries.length)
          return { text: content.slice(0, header.index), attachments }
      }
    } catch {
      // Ordinary text may contain a similar heading.
    }
  }
  return { text: content, attachments: [] }
}
