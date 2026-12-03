import type { DraftAttachment } from './chat-attachments'

const thumbnailSize = 320
const maxPreviews = 150
let database: Promise<IDBDatabase | undefined> | undefined
const pendingWrites = new Map<string, Promise<void>>()

function openPreviews() {
  return (database ??= new Promise((resolve) => {
    try {
      const request = indexedDB.open('hermes-ui-attachment-previews', 1)
      request.onupgradeneeded = () => {
        const store = request.result.createObjectStore('previews', { keyPath: 'id' })
        store.createIndex('savedAt', 'savedAt')
      }
      request.onsuccess = () => {
        const db = request.result
        db.onversionchange = () => {
          db.close()
          database = undefined
        }
        resolve(db)
      }
      request.onerror = request.onblocked = () => resolve(undefined)
    } catch {
      resolve(undefined)
    }
  }))
}

async function thumbnail(file: File) {
  const image = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = thumbnailSize
    const context = canvas.getContext('2d')
    if (!context) return
    const side = Math.min(image.width, image.height)
    context.drawImage(
      image,
      (image.width - side) / 2,
      (image.height - side) / 2,
      side,
      side,
      0,
      0,
      thumbnailSize,
      thumbnailSize,
    )
    return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.82))
  } finally {
    image.close()
  }
}

export async function saveAttachmentPreviews(attachments: DraftAttachment[]) {
  const images = attachments.flatMap(({ previewId, file }) =>
    previewId ? [{ id: previewId, file }] : [],
  )
  if (!images.length) return

  const write = writePreviews(images)
  for (const { id } of images) pendingWrites.set(id, write)
  await write
  for (const { id } of images) if (pendingWrites.get(id) === write) pendingWrites.delete(id)
}

async function writePreviews(images: { id: string; file: File }[]) {
  try {
    const db = await openPreviews()
    if (!db) return
    const previews = await Promise.all(
      images.map(async ({ id, file }) => ({
        id,
        blob: await thumbnail(file).catch(() => undefined),
        savedAt: Date.now(),
      })),
    )

    await new Promise<void>((resolve) => {
      const transaction = db.transaction('previews', 'readwrite')
      transaction.oncomplete = transaction.onabort = () => resolve()
      const store = transaction.objectStore('previews')
      for (const preview of previews) {
        if (preview.blob) store.put(preview)
      }
      const index = store.index('savedAt').getAllKeys()
      index.onsuccess = () => {
        for (const key of index.result.slice(0, -maxPreviews)) store.delete(key)
      }
    })
  } catch {
    // Preview storage is optional; an unavailable database must not prevent sending an image.
  }
}

export async function readAttachmentPreview(id: string): Promise<Blob | undefined> {
  try {
    await pendingWrites.get(id)
    const db = await openPreviews()
    if (!db) return
    return await new Promise((resolve) => {
      const request = db.transaction('previews').objectStore('previews').get(id)
      request.onsuccess = () => resolve(request.result?.blob)
      request.onerror = () => resolve(undefined)
    })
  } catch {
    return undefined
  }
}
