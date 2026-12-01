import type { TopicMessage } from '@/db/topicMessages'
import { useTranslation } from 'react-i18next'
import { MessageContent } from './MessageContent'

type SummarySourceCardProps = {
  source: TopicMessage
  expanded: boolean
  onSelect: () => void
}

export function SummarySourceCard({ source, expanded, onSelect }: SummarySourceCardProps) {
  const { t } = useTranslation()
  const title = source.title?.trim() || t('messages.untitled')

  function selectSource() {
    if (window.getSelection()?.toString()) return
    if (!expanded) onSelect()
  }

  return (
    <li
      onClick={(event) => {
        if (event.target instanceof Element && event.target.closest('a, button, input')) {
          return
        }

        selectSource()
      }}
      className={`min-w-0 cursor-pointer rounded-lg border p-3 transition-colors ${
        expanded
          ? 'border-brand-700 bg-brand-100 ring-1 ring-brand-700'
          : 'border-brand-200 bg-brand-50 hover:border-brand-500 hover:bg-brand-100'
      }`}>
      <button
        type='button'
        aria-expanded={expanded}
        onClick={selectSource}
        className='block w-full cursor-pointer rounded text-left'>
        <span className='break-words font-semibold'>{title}</span>
      </button>

      <MessageContent content={source.content} collapsed={!expanded} />
    </li>
  )
}
