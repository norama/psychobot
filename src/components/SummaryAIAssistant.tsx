import type { TopicMessage } from '@/db/topicMessages'
import { CheckboxPill } from '@/ui/CheckboxPill'
import { TextAreaInput } from '@/ui/TextAreaInput'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

type SummaryAIAssistantProps = {
  sources: Pick<TopicMessage, 'id' | 'title'>[]
  draftLabel: string
  disabled?: boolean
}

export function SummaryAIAssistant({
  sources,
  draftLabel,
  disabled = false,
}: SummaryAIAssistantProps) {
  const { t } = useTranslation()
  const id = useId()
  const [open, setOpen] = useState(false)
  const [instructions, setInstructions] = useState('')
  const [includeDraft, setIncludeDraft] = useState(false)

  // Keep an open panel available even after the selection is cleared.
  if (!open && sources.length === 0) return null

  return (
    <div className='mt-6'>
      <CheckboxPill checked={open} onChange={setOpen} disabled={disabled}>
        {t('summaryAI.assistance')}
      </CheckboxPill>

      {open && (
        <section
          id={`${id}-panel`}
          aria-label={t('summaryAI.assistance')}
          className='mt-3 rounded-xl border border-brand-200 bg-brand-50 p-4'>
          <fieldset disabled={disabled} className='min-w-0 space-y-4'>
            <div>
              <p className='text-sm font-medium'>
                {t('summaryAI.selectedSources', { count: sources.length })}
              </p>

              {sources.length > 0 ? (
                <ul className='mt-2 max-h-32 list-disc space-y-1 overflow-y-auto pl-5 text-sm'>
                  {sources.map((source) => (
                    <li key={source.id} className='break-words'>
                      {source.title?.trim() || t('messages.untitled')}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className='mt-2 text-sm text-brand-700'>{t('summaryAI.selectSourcesHint')}</p>
              )}
            </div>

            <TextAreaInput
              id={`${id}-instructions`}
              label={t('summaryAI.instructions')}
              rows={3}
              disabled={disabled}
              value={instructions}
              onChange={setInstructions}
              placeholder={t('summaryAI.instructionsPlaceholder')}
              className='min-h-24 max-h-48'
            />

            <CheckboxPill checked={includeDraft} onChange={setIncludeDraft} disabled={disabled}>
              {t('summaryAI.includeDraft', { field: draftLabel })}
            </CheckboxPill>
          </fieldset>
        </section>
      )}
    </div>
  )
}
