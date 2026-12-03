import assert from 'node:assert/strict'
import test from 'node:test'
import {
  attachToPrompt,
  attachmentError,
  readAttachmentHistory,
} from '../src/lib/chat-attachments.ts'

test('keeps the filename and prompt after Hermes flattens a text attachment', async () => {
  const name = 'sales "final".CSV'
  const text = 'Summarize this file.'
  const file = new File(['region,total\nWest,42'], name)
  const [{ content }] = await attachToPrompt(text, [{ id: 'draft', name, file }])
  assert.match(content[1].text, /region,total\nWest,42/)
  assert.deepEqual(readAttachmentHistory(content.map((part) => part.text).join('\n')), {
    text,
    attachments: [{ id: '0', name }],
  })
})

test('renders an image-only history entry without the gateway path or screenshot placeholder', () => {
  const content =
    '[Hermes UI attachments: ["photo.jpg"]]\n\n[Image attached at: /tmp/test.jpg]\n[Attached image "photo.jpg"]\n[screenshot]'
  assert.deepEqual(readAttachmentHistory(content), {
    text: '',
    attachments: [{ id: '0', name: 'photo.jpg' }],
  })
})

test('restores the preview identifier for new images alongside filename-only attachments', () => {
  const content =
    'Compare these.\n\n[Hermes UI attachments: [{"name":"photo.jpg","previewId":"photo-48"},"data.csv"]]\n\n[Image attached at: /tmp/test.jpg]\n[screenshot]'
  assert.deepEqual(readAttachmentHistory(content), {
    text: 'Compare these.',
    attachments: [
      { id: '0', name: 'photo.jpg', previewId: 'photo-48' },
      { id: '1', name: 'data.csv' },
    ],
  })
})

test('refuses invalid files and measures the text limit across attachments', async () => {
  const selected = new File(['a'.repeat(128 * 1024)], 'data.txt')
  const extra = new File(['a'], 'extra.txt')
  assert.match(
    attachmentError(extra, [{ id: '1', name: selected.name, file: selected }]),
    /128 KiB/,
  )
  assert.match(attachmentError(new File(['a'], 'file.pdf'), []), /supported text file/)
  const binary = new File([new Uint8Array([0xff])], 'bad.txt')
  await assert.rejects(
    attachToPrompt('', [{ id: '1', name: binary.name, file: binary }]),
    /UTF-8 text file/,
  )
})
