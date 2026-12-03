import { File, FileCode, FileJson, FileSpreadsheet, FileText, Image } from 'lucide-react'
import { attachmentKind } from '@/lib/chat-attachments'

const icons = {
  image: Image,
  text: FileText,
  table: FileSpreadsheet,
  data: FileJson,
  code: FileCode,
  file: File,
}

export function AttachmentIcon({ name }: { name: string }) {
  const Icon = icons[attachmentKind(name)]
  return <Icon aria-hidden="true" size={14} className="shrink-0" />
}
