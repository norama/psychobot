import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'
import { MarkdownContent } from '@/ui/MarkdownContent'
import { TextAreaInput } from '@/ui/TextAreaInput'
import { useTranslation } from 'react-i18next'

export const AI_CHAT_INSTRUCTIONS_MAX_LENGTH = 4000

// Postgres counts characters (code points), so count them the same way.
export function countInstructionCharacters(value: string) {
  return Array.from(value).length
}

type AIChatStartDialogProps = {
  title: string
  source: { title: string; content: string } | null
  value: string
  onChange: (value: string) => void
  onCancel: () => void
  onConfirm: () => void
  pending: boolean
  error: string | null
}

export function AIChatStartDialog({
  title,
  source,
  value,
  onChange,
  onCancel,
  onConfirm,
  pending,
  error,
}: AIChatStartDialogProps) {
  const { t } = useTranslation()
  const length = countInstructionCharacters(value)
  const tooLong = length > AI_CHAT_INSTRUCTIONS_MAX_LENGTH

  return (
    <Dialog title={title} onClose={onCancel} dismissible={!pending} showCloseButton={false}>
      {source && (
        <div className='rounded-xl border border-brand-200 bg-brand-50 p-3'>
          <p className='text-xs font-medium text-brand-700'>{t('aiChat.sourceTitle')}</p>
          <p className='mt-1 break-words font-semibold'>{source.title}</p>
          <div className='mt-2 max-h-40 overflow-hidden break-words text-sm'>
            <MarkdownContent>{source.content}</MarkdownContent>
          </div>
        </div>
      )}

      <p className='mt-4 text-sm text-brand-700'>{t('aiChat.instructionsHint')}</p>

      <div className='mt-4'>
        <TextAreaInput
          label={t('aiChat.instructionsLabel')}
          value={value}
          onChange={onChange}
          disabled={pending}
          rows={5}
        />
        <p className={`mt-1 text-right text-sm ${tooLong ? 'text-red-700' : 'text-brand-700'}`}>
          {t('aiChat.characterCount', {
            length,
            max: AI_CHAT_INSTRUCTIONS_MAX_LENGTH,
          })}
        </p>
        {tooLong && <p className='text-sm text-red-700'>{t('aiChat.instructionsTooLong')}</p>}
      </div>

      {error && (
        <p role='alert' className='mt-4 text-sm text-red-700'>
          {error}
        </p>
      )}

      <div className='mt-6 flex flex-wrap justify-end gap-2'>
        <Button type='button' variant='secondary' disabled={pending} onClick={onCancel}>
          {t('messages.cancel')}
        </Button>

        <Button type='button' disabled={pending || tooLong} onClick={onConfirm}>
          {t('aiChat.confirm')}
        </Button>
      </div>
    </Dialog>
  )
}
