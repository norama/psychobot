import { Icon } from '@/ui/Icon'

export function ReplyIcon({ className = '' }: { className?: string }) {
  return (
    <Icon className={className}>
      <path d='m9 17-5-5 5-5' />
      <path d='M4 12h11a5 5 0 0 1 5 5v2' />
    </Icon>
  )
}
