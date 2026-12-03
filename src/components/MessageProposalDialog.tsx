import type { GeneratedAIMessage } from '@/db/messageAI'
import { Button } from '@/ui/Button'
import { CopyTextButton } from '@/ui/CopyTextButton'
import { Dialog } from '@/ui/Dialog'
import { MarkdownContent } from '@/ui/MarkdownContent'
import { useTranslation } from 'react-i18next'

type MessageProposalDialogProps = {
  currentContent: string
  proposal: GeneratedAIMessage
  disabled?: boolean
  onClose: () => void
  onAccept: () => void
}

function VersionPreview({ title, content }: { title: string; content: string }) {
  return (
    <section className='min-w-0 rounded-xl border border-brand-200 p-3'>
      <div className='flex items-start justify-between gap-3'>
        <h3 className='font-semibold'>{title}</h3>
        <CopyTextButton text={content} variant='quiet' />
      </div>

      <div className='mt-3 max-h-[30vh] overflow-y-auto p-2 md:max-h-[50vh]'>
        <MarkdownContent>{content}</MarkdownContent>
      </div>
    </section>
  )
}

export function MessageProposalDialog({
  currentContent,
  proposal,
  disabled = false,
  onClose,
  onAccept,
}: MessageProposalDialogProps) {
  const { t } = useTranslation()
  const hasCurrentText = currentContent.trim().length > 0

  return (
    <Dialog
      title={t(hasCurrentText ? 'messageAI.compareTitle' : 'messageAI.newVersion')}
      size={hasCurrentText ? 'wide' : 'default'}
      onClose={onClose}
      showCloseButton={false}>
      <p className='mb-4 text-sm text-brand-700'>{t('messageAI.compareHint')}</p>

      {proposal.sources.length > 0 && (
        <p className='mb-4 break-words text-sm text-brand-700'>
          {t('messageAI.resultSources')}
          {': '}
          {proposal.sources
            .map((source) => source.title?.trim() || t('messages.untitled'))
            .join(', ')}
        </p>
      )}

      <div className={`grid gap-4 ${hasCurrentText ? 'md:grid-cols-2' : ''}`}>
        {hasCurrentText && (
          <VersionPreview title={t('messageAI.currentVersion')} content={currentContent} />
        )}

        <VersionPreview title={t('messageAI.newVersion')} content={proposal.content} />
      </div>

      <div className='mt-6 flex flex-col gap-2 sm:flex-row sm:justify-end'>
        <Button type='button' variant='secondary' onClick={onClose}>
          {t(hasCurrentText ? 'messageAI.keepCurrent' : 'messageAI.discardProposal')}
        </Button>

        <Button type='button' disabled={disabled} onClick={onAccept}>
          {t('messageAI.useProposal')}
        </Button>
      </div>
    </Dialog>
  )
}
