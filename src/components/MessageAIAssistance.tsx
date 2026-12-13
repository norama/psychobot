import type { TopicMessage } from '@/db/topicMessages'
import { Button } from '@/ui/Button'
import { TextAreaInput } from '@/ui/TextAreaInput'
import { getMessageLabel } from '@/util/messageText'
import type { useMessageAIAssistant } from '@/util/useMessageAIAssistant'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'

type MessageAIAssistanceProps = {
  sources: Pick<TopicMessage, 'id' | 'title' | 'content'>[]
  assistant: ReturnType<typeof useMessageAIAssistant>
}

// Renders the assistance panel (instructions + generate button). Shared by
// the new-message composer and the message editor. Rendered inside the
// composer's fieldset, so it is disabled along with the rest of the form
// while busy. The comparison dialog must stay outside that fieldset (its
// buttons would otherwise be implicitly disabled by the fieldset while a
// proposal is open), so callers render MessageProposalDialog separately.
export function MessageAIAssistance({ sources, assistant }: MessageAIAssistanceProps) {
  const { t } = useTranslation()
  const id = useId()
  const { instructions, setInstructions, generating, failed, busy, hasMaterial, handleGenerate } =
    assistant

  return (
    <section
      aria-label={t('messageAI.assistance')}
      aria-busy={generating}
      className='space-y-4 rounded-xl border border-brand-200 bg-brand-50 p-4'>
      <p className='text-sm text-brand-700'>
        {t(assistant.chatMode ? 'messageAI.chatHelp' : 'messageAI.help')}
      </p>

      {sources.length > 0 && (
        <div>
          <p className='text-sm font-medium'>
            {t('messageAI.selectedSources', { count: sources.length })}
          </p>

          <ul className='mt-2 max-h-32 list-disc space-y-1 overflow-y-auto pl-5 text-sm'>
            {sources.map((source) => (
              <li key={source.id} className='break-words'>
                {getMessageLabel(source, t('messages.untitled'))}
              </li>
            ))}
          </ul>
        </div>
      )}

      <TextAreaInput
        id={`${id}-instructions`}
        label={t('messageAI.instructions')}
        rows={3}
        maxLength={4000}
        disabled={busy}
        value={instructions}
        onChange={setInstructions}
        placeholder={t('messageAI.instructionsPlaceholder')}
        className='min-h-24 max-h-48'
      />

      {!hasMaterial && <p className='text-sm text-brand-700'>{t('messageAI.noMaterial')}</p>}

      {failed && (
        <p role='alert' className='text-sm'>
          {t('messageAI.generateFailed')}
        </p>
      )}

      <div className='flex justify-end'>
        <Button
          type='button'
          variant='secondary'
          disabled={busy || !hasMaterial}
          pending={generating}
          pendingLabel={t('messageAI.generating')}
          onClick={() => void handleGenerate()}>
          {t(assistant.chatMode ? 'messageAI.generateChat' : 'messageAI.generate')}
        </Button>
      </div>
    </section>
  )
}
