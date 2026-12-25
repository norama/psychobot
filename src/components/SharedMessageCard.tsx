import { useParticipantStyles } from '@/ui/ParticipantThemes'
import type { SharedTopicMessage } from '@/db/topicMessages'
import { Badge } from '@/ui/Badge'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { MessageContent } from './MessageContent'

type SharedMessageCardProps = {
  message: SharedTopicMessage
  authorName: string | null
  authorRole: 'therapist' | 'client' | null
  isOwn: boolean
  expanded: boolean
  onToggle: () => void
}

export function SharedMessageCard({
  message,
  authorName,
  authorRole,
  isOwn,
  expanded,
  onToggle,
}: SharedMessageCardProps) {
  const { t, i18n } = useTranslation()
  const styles = useParticipantStyles()
  const formatter = new Intl.DateTimeFormat(i18n.resolvedLanguage, {
    dateStyle: 'short',
    timeStyle: 'short',
  })
  const unread = !isOwn && message.read_at === null

  const cardRef = useRef<HTMLDivElement>(null)
  const selectedByClickRef = useRef(false)

  function toggle() {
    if (window.getSelection()?.toString()) return
    selectedByClickRef.current = true
    onToggle()
  }

  useEffect(() => {
    if (!expanded) return

    if (selectedByClickRef.current) {
      selectedByClickRef.current = false
      return
    }

    const frame = window.requestAnimationFrame(() => {
      cardRef.current?.scrollIntoView({ behavior: 'auto', block: 'center', inline: 'nearest' })
    })

    return () => window.cancelAnimationFrame(frame)
  }, [expanded])

  return (
    <li
      id={`shared-message-${message.id}`}
      style={isOwn ? styles.viewer : styles.counterpart}
      className={`flex w-full max-w-[95%] text-brand-950 ${isOwn ? 'ml-auto' : 'mr-auto'}`}>
      <div
        ref={cardRef}
        className={`min-w-0 flex-1 cursor-pointer rounded-2xl border px-4 py-3 transition-colors ${
          isOwn ? '' : 'border-l-4 border-l-brand-500'
        } ${
          expanded
            ? `border-brand-700 ring-1 ring-brand-700 ${isOwn ? 'bg-brand-100' : 'bg-white'}`
            : isOwn
              ? 'border-brand-200 bg-brand-50 hover:border-brand-500'
              : 'border-brand-300 bg-white hover:border-brand-500'
        }`}
        onClick={(event) => {
          if (event.target instanceof Element && event.target.closest('a, button')) return
          toggle()
        }}>
        <button
          type='button'
          aria-expanded={expanded}
          onClick={toggle}
          className='mb-2 flex w-full cursor-pointer flex-wrap items-center gap-2 rounded text-left text-xs font-medium text-brand-700'>
          <span className='break-words'>{authorName ?? t('shared.unknownAuthor')}</span>
          {authorRole && (
            <Badge>{authorRole === 'therapist' ? t('shared.roleTherapist') : t('shared.roleClient')}</Badge>
          )}
          {unread && <Badge>{t('messages.unread')}</Badge>}
          <span className='sr-only'>{expanded ? t('shared.collapse') : t('shared.expand')}</span>
        </button>

        <MessageContent
          title={message.title}
          content={message.content}
          collapsed={!expanded}
          restricted
        />

        <time dateTime={message.shared_at} className='mt-2 block text-xs text-brand-700'>
          {formatter.format(new Date(message.shared_at))}
        </time>
      </div>
    </li>
  )
}
