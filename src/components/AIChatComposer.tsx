import { Button } from '@/ui/Button'
import { TextAreaInput } from '@/ui/TextAreaInput'
import { AI_CHAT_MESSAGE_MAX_LENGTH } from '@/util/useAIChatConversation'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

type AIChatComposerProps = {
  backLink: ReactNode
  value: string
  onChange: (value: string) => void
  onSend: () => void
  onRetry: () => void
  onRefresh: () => void
  onSummarize?: () => void
  summarizeDisabled?: boolean
  readOnly: boolean
  canSend: boolean
  canRetry: boolean
  generating: boolean
  waiting: boolean
  generationFailed: boolean
  refreshFailed: boolean
  inputError: 'blank' | 'tooLong' | null
}

export function AIChatComposer({
  backLink,
  value,
  onChange,
  onSend,
  onRetry,
  onRefresh,
  onSummarize,
  summarizeDisabled = false,
  readOnly,
  canSend,
  canRetry,
  generating,
  waiting,
  generationFailed,
  refreshFailed,
  inputError,
}: AIChatComposerProps) {
  const { t } = useTranslation()
  const tooLong = value.length > AI_CHAT_MESSAGE_MAX_LENGTH

  return (
    <form
      className='mt-4 flex flex-col gap-3'
      onSubmit={(event) => {
        event.preventDefault()
        onSend()
      }}>
      <TextAreaInput
        label={t('aiChat.composerLabel')}
        value={value}
        onChange={onChange}
        readOnly={readOnly}
        aria-invalid={tooLong || inputError !== null}
      />

      <div className='flex min-h-6 flex-wrap items-start justify-between gap-x-4 gap-y-1 text-sm'>
        <div className='min-w-0'>
          {(tooLong || inputError === 'tooLong') && (
            <p role='alert' className='text-red-700'>
              {t('aiChat.messageTooLong')}
            </p>
          )}
          {inputError === 'blank' && (
            <p role='alert' className='text-red-700'>
              {t('aiChat.messageBlank')}
            </p>
          )}
          {generationFailed && (
            <p role='alert' className='text-red-700'>
              {t('aiChat.generateFailed')}
            </p>
          )}
          {refreshFailed && (
            <p role='alert' className='text-red-700'>
              {t('aiChat.refreshFailed')}
            </p>
          )}
          {waiting && (
            <p role='status' className='text-brand-700'>
              {t('aiChat.waiting')}
            </p>
          )}
          {canRetry && !generationFailed && (
            <p className='text-brand-700'>{t('aiChat.retryHint')}</p>
          )}
        </div>

        <p className={`ml-auto shrink-0 ${tooLong ? 'text-red-700' : 'text-brand-700'}`}>
          {t('aiChat.characterCount', { length: value.length, max: AI_CHAT_MESSAGE_MAX_LENGTH })}
        </p>
      </div>

      <div className='flex flex-wrap items-center justify-between gap-2'>
        {backLink}

        <div className='ml-auto flex flex-wrap justify-end gap-2'>
          {refreshFailed && (
            <Button type='button' variant='secondary' disabled={generating} onClick={onRefresh}>
              {t('aiChat.refresh')}
            </Button>
          )}

          {onSummarize && (
            <Button
              type='button'
              variant='secondary'
              disabled={generating || summarizeDisabled}
              onClick={onSummarize}>
              {t('aiChat.summarize')}
            </Button>
          )}

          {canRetry ? (
            <Button
              type='button'
              disabled={generating}
              pending={generating}
              pendingLabel={t('aiChat.sending')}
              onClick={onRetry}>
              {t('aiChat.retry')}
            </Button>
          ) : (
            <Button
              type='submit'
              disabled={!canSend}
              pending={generating}
              pendingLabel={t('aiChat.sending')}>
              {t('aiChat.send')}
            </Button>
          )}
        </div>
      </div>
    </form>
  )
}
