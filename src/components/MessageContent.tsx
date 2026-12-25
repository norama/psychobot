import { MarkdownContent } from '@/ui/MarkdownContent'

type MessageContentProps = {
  title?: string | null
  content: string
  collapsed?: boolean
  restricted?: boolean
}

export function MessageContent({ title, content, collapsed = false, restricted = false }: MessageContentProps) {
  return (
    <>
      {title && <p className='break-words font-semibold'>{title}</p>}

      <div className={collapsed ? 'line-clamp-2' : undefined}>
        <MarkdownContent restricted={restricted}>{content}</MarkdownContent>
      </div>
    </>
  )
}
