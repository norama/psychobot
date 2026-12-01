import type { TopicMessage, TopicMessageInput } from '@/db/topicMessages'
import { Dialog } from '@/ui/Dialog'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PreparationEntryComposer } from './PreparationEntryComposer'
import { SummarySourceCard } from './SummarySourceCard'

type SummaryDraftDialogProps = {
  sources: TopicMessage[]
  onSave: (input: TopicMessageInput) => Promise<void>
  onCancel: () => Promise<void>
}

export function SummaryDraftDialog({ sources, onSave, onCancel }: SummaryDraftDialogProps) {
  const { t } = useTranslation()
  const [composerState, setComposerState] = useState({
    dirty: false,
    saving: false,
  })
  const [cancelling, setCancelling] = useState(false)
  const [cancelFailed, setCancelFailed] = useState(false)
  const [expandedSourceId, setExpandedSourceId] = useState<string | null>(null)

  const busy = composerState.saving || cancelling

  async function handleCancel() {
    if (busy) return

    setCancelling(true)
    setCancelFailed(false)

    try {
      await onCancel()
    } catch (error) {
      console.error('Failed to cancel summary', error)
      setCancelFailed(true)
    } finally {
      setCancelling(false)
    }
  }

  return (
    <Dialog
      title={t('messages.editSummary')}
      dismissible={!busy}
      onClose={() => void handleCancel()}>
      <p className='text-sm text-brand-700'>
        {t('messages.summaryDraftHint', { count: sources.length })}
      </p>

      <section aria-label={t('messages.summarySelectedSources')} className='mt-4'>
        <h3 className='text-sm font-semibold'>{t('messages.summarySelectedSources')}</h3>

        <ul className='mt-2 max-h-64 space-y-3 overflow-y-auto p-3'>
          {sources.map((source) => (
            <SummarySourceCard
              key={source.id}
              source={source}
              expanded={expandedSourceId === source.id}
              onSelect={() => setExpandedSourceId(source.id)}
            />
          ))}
        </ul>
      </section>

      <fieldset disabled={cancelling}>
        <PreparationEntryComposer onSave={onSave} onStateChange={setComposerState} />
      </fieldset>
    </Dialog>
  )
}
