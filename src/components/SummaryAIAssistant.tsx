import { generateSummary, type GeneratedSummary } from '@/db/summaryAI'
import type { TopicMessage, TopicMessageInput } from '@/db/topicMessages'
import { Button } from '@/ui/Button'
import { CheckboxPill } from '@/ui/CheckboxPill'
import { CopyTextButton } from '@/ui/CopyTextButton'
import { MarkdownContent } from '@/ui/MarkdownContent'
import { TextAreaInput } from '@/ui/TextAreaInput'
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

type SummaryAIAssistantProps = {
  topicId: string
  sources: Pick<TopicMessage, 'id' | 'title'>[]
  draft: TopicMessageInput
  draftLabel: string
  onAccept: (content: string) => void
  disabled?: boolean
}

export function SummaryAIAssistant({
  topicId,
  sources,
  draft,
  draftLabel,
  onAccept,
  disabled = false,
}: SummaryAIAssistantProps) {
  const { t } = useTranslation()
  const id = useId()
  const [open, setOpen] = useState(false)
  const [instructions, setInstructions] = useState('')
  const [includeDraft, setIncludeDraft] = useState(true)
  const [suggestion, setSuggestion] = useState<GeneratedSummary | null>(null)
  const [generating, setGenerating] = useState(false)
  const [failed, setFailed] = useState(false)
  const requestRef = useRef<{ cancelled: boolean } | null>(null)

  const busy = disabled || generating

  useEffect(() => {
    return () => {
      if (requestRef.current) {
        requestRef.current.cancelled = true
      }
    }
  }, [])

  async function handleGenerate() {
    if (busy || requestRef.current || sources.length === 0) return

    const request = { cancelled: false }
    requestRef.current = request
    setGenerating(true)
    setFailed(false)

    try {
      const result = await generateSummary({
        topicId,
        sourceIds: sources.map((source) => source.id),
        instructions,
        draft: includeDraft ? { ...draft } : null,
      })

      if (!request.cancelled) {
        setSuggestion(result)
      }
    } catch {
      if (!request.cancelled) {
        setFailed(true)
      }
    } finally {
      if (requestRef.current === request) {
        requestRef.current = null
      }

      if (!request.cancelled) {
        setGenerating(false)
      }
    }
  }

  // Keep an open panel available even after the selection is cleared.
  if (!open && sources.length === 0 && suggestion === null) return null

  return (
    <div className='mt-6'>
      <CheckboxPill checked={open} onChange={setOpen} disabled={busy}>
        {t('summaryAI.assistance')}
      </CheckboxPill>

      {open && (
        <section
          id={`${id}-panel`}
          aria-label={t('summaryAI.assistance')}
          aria-busy={generating}
          className='mt-3 rounded-xl border border-brand-200 bg-brand-50 p-4'>
          <fieldset disabled={busy} className='min-w-0 space-y-4'>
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
              disabled={busy}
              value={instructions}
              onChange={setInstructions}
              placeholder={t('summaryAI.instructionsPlaceholder')}
              className='min-h-24 max-h-48'
            />

            <div className='flex flex-col items-start gap-3 md:flex-row md:items-center md:justify-between'>
              <CheckboxPill checked={includeDraft} onChange={setIncludeDraft} disabled={busy}>
                {t('summaryAI.includeDraft', { field: draftLabel })}
              </CheckboxPill>

              <Button
                type='button'
                className='self-end md:shrink-0 md:self-auto'
                disabled={busy || sources.length === 0}
                onClick={() => void handleGenerate()}>
                {t(
                  generating
                    ? 'summaryAI.generating'
                    : suggestion
                      ? 'summaryAI.regenerate'
                      : 'summaryAI.generate',
                )}
              </Button>
            </div>
          </fieldset>

          {failed && (
            <p role='alert' className='mt-4 text-sm'>
              {t('summaryAI.generateFailed')}
            </p>
          )}

          {suggestion && (
            <div className='mt-6 border-t border-brand-200 pt-4'>
              <div className='flex items-start justify-between gap-3'>
                <h4 className='font-semibold'>{t('summaryAI.suggestion')}</h4>

                <CopyTextButton text={suggestion.content} variant='quiet' />
              </div>

              <p className='mt-2 break-words text-sm text-brand-700'>
                {t('summaryAI.resultSources')}
                {': '}
                {suggestion.sources
                  .map((source) => source.title?.trim() || t('messages.untitled'))
                  .join(', ')}
              </p>

              <div className='mt-3 max-h-[60vh] overflow-y-auto p-3'>
                <MarkdownContent>{suggestion.content}</MarkdownContent>
              </div>
              <div className='mt-4 flex justify-end'>
                <Button
                  type='button'
                  disabled={busy || !suggestion.content.trim()}
                  onClick={() => onAccept(suggestion.content)}>
                  {t('summaryAI.insert')}
                </Button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
