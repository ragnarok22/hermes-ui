import { useEffect, useState, type ReactNode } from 'react'
import { readAttachmentPreview } from '@/lib/attachment-previews'
import { attachmentKind } from '@/lib/chat-attachments'
import { cn } from '@/lib/utils'
import type { Attachment } from '@/lib/chat-types'
import { AttachmentIcon } from './attachment-icon'

export function AttachmentPreview({
  attachment,
  file,
  className,
  children,
}: {
  attachment: Attachment
  file?: File
  className?: string
  children: ReactNode
}) {
  const { name, previewId } = attachment
  const [source, setSource] = useState<string>()

  useEffect(() => {
    if (!previewId) return
    const preview = file ? Promise.resolve(file) : readAttachmentPreview(previewId)
    let url: string | undefined
    let active = true

    void preview.then((blob) => {
      if (!active || !blob) return
      url = URL.createObjectURL(blob)
      setSource(url)
    })
    return () => {
      active = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [file, previewId])

  return (
    <div
      className={cn(
        'overflow-hidden rounded-[calc(var(--radius-xl)/3)] border bg-muted/60',
        className,
      )}
      title={name}
    >
      {source ? (
        <img
          src={source}
          alt={name}
          className="size-full object-cover"
          loading={file ? 'eager' : 'lazy'}
          onError={() => setSource(undefined)}
        />
      ) : (
        children
      )}
    </div>
  )
}

function fileLabel(name: string) {
  switch (attachmentKind(name)) {
    case 'code':
      return 'Code'
    case 'text':
      return 'Text file'
    default:
      return name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toUpperCase() : 'File'
  }
}

export function SentAttachments({ attachments }: { attachments: Attachment[] }) {
  if (!attachments.length) return null
  const images = attachments.filter(({ name }) => attachmentKind(name) === 'image')
  const files = attachments.filter(({ name }) => attachmentKind(name) !== 'image')
  return (
    <div className="flex max-w-full flex-col items-end gap-2">
      {images.length > 0 && (
        <ul aria-label="Attached images" className="flex max-w-full flex-wrap justify-end gap-2">
          {images.map((image) => (
            <li key={image.id}>
              <AttachmentPreview attachment={image} className="size-20 sm:size-24">
                <div className="flex size-full flex-col items-center justify-center gap-2 px-2 text-muted-foreground">
                  <AttachmentIcon name={image.name} className="size-5" />
                  <span className="max-w-full truncate text-xs">{image.name}</span>
                </div>
              </AttachmentPreview>
            </li>
          ))}
        </ul>
      )}
      {files.length > 0 && (
        <ul aria-label="Attached files" className="flex w-80 max-w-full flex-col gap-2">
          {files.map(({ id, name }) => (
            <li
              key={id}
              className="flex items-center gap-3 rounded-sm border bg-card px-3.5 py-2.5"
            >
              <AttachmentIcon name={name} className="size-5 text-muted-foreground" />
              <div className="min-w-0">
                <p title={name} className="truncate text-sm font-medium">
                  {name}
                </p>
                <p className="truncate text-xs text-muted-foreground">{fileLabel(name)}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
