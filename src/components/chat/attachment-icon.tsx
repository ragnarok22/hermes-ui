import { File, FileCode, FileJson, FileSpreadsheet, FileText, Image } from 'lucide-react'
import { attachmentKind } from '@/lib/chat-attachments'
import { cn } from '@/lib/utils'

const icons = {
  image: Image,
  text: FileText,
  table: FileSpreadsheet,
  data: FileJson,
  code: FileCode,
  file: File,
}

export function AttachmentIcon({ name, className }: { name: string; className?: string }) {
  const Icon = icons[attachmentKind(name)]
  return <Icon aria-hidden="true" className={cn('size-3.5 shrink-0', className)} />
}
