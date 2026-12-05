import type { TopicMessage, TopicMessageInput } from '@/db/topicMessages'
import { Badge } from '@/ui/Badge'
import { Button } from '@/ui/Button'
import { CheckboxPill } from '@/ui/CheckboxPill'
import { CopyTextButton } from '@/ui/CopyTextButton'
import { DeleteIcon } from '@/ui/icons/DeleteIcon'
import { EditIcon } from '@/ui/icons/EditIcon'
import { LockIcon } from '@/ui/icons/LockIcon'
import { ReceivedIcon } from '@/ui/icons/ReceivedIcon'
import { SendIcon } from '@/ui/icons/SendIcon'
import { SummaryIcon } from '@/ui/icons/SummaryIcon'
import { formatMessageText } from '@/util/messageText'
import { useMessageAIAssistant } from '@/util/useMessageAIAssistant'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { CopyMessageLinkButton } from './CopyMessageLinkButton'
import { DeleteMessageDialog } from './DeleteMessageDialog'
import { MessageAIAssistance } from './MessageAIAssistance'
import { MessageContent } from './MessageContent'
import { MessageProposalDialog } from './MessageProposalDialog'
import { MessageTimestamp } from './MessageTimestamp'
import { OpenMessageInNewTab } from './OpenMessageInNewTab'
import { PreparationEntryComposer } from './PreparationEntryComposer'
import { SendMessageDialog } from './SendMessageDialog'

type MessageCardProps = {
  message: TopicMessage
  topicId: string
  isOwn: boolean
  isSummary: boolean
  summarySources: Pick<TopicMessage, 'id' | 'title' | 'content'>[]
  selected: boolean
  onSelect: () => void
  editing: boolean
  editDisabled: boolean
  isSource: boolean
  onEdit: () => void
  onDelete: () => Promise<void>
  onCancel: () => void
  onSave: (input: TopicMessageInput) => Promise<void>
  onEditorStateChange: (state: { dirty: boolean; saving: boolean }) => void
  onSend?: () => Promise<void>
  sendDisabled?: boolean
  sourceControl?: ReactNode
}

type MessagePreviewProps = Pick<
  MessageCardProps,
  'message' | 'isOwn' | 'isSummary' | 'selected' | 'onSelect'
>

function MessagePreview({ message, isOwn, isSummary, selected, onSelect }: MessagePreviewProps) {
  const { t } = useTranslation()
  const collapsed = !selected
  const unread = !isOwn && message.status === 'shared' && message.read_at === null

  const statusKey = !isOwn
    ? 'received'
    : message.status === 'shared'
      ? 'sent'
      : message.status === 'final'
        ? 'final'
        : 'draft'

  function selectMessage() {
    if (window.getSelection()?.toString()) return
    if (!selected) onSelect()
  }

  return (
    <div
      className='cursor-pointer px-4 py-3'
      onClick={(event) => {
        if (event.target instanceof Element && event.target.closest('a, button, input')) {
          return
        }

        selectMessage()
      }}>
      <div className='mb-2 flex items-center justify-between gap-3'>
        <button
          type='button'
          aria-pressed={selected}
          onClick={selectMessage}
          className='min-w-0 flex-1 cursor-pointer rounded text-left'>
          <span className='flex flex-wrap items-center gap-2 text-xs font-medium text-brand-700'>
            {!isOwn ? <ReceivedIcon /> : message.status === 'shared' ? <SendIcon /> : null}

            {isSummary && (
              <>
                <SummaryIcon />
                <span className='sr-only'>{t('messages.summary')}</span>
              </>
            )}

            {t(`messages.status.${statusKey}`)}
            {unread && <Badge>{t('messages.unread')}</Badge>}
          </span>
        </button>

        <div className='flex shrink-0 items-center gap-2'>
          {message.status === 'shared' && (
            <>
              <OpenMessageInNewTab messageId={message.id} />
              <CopyMessageLinkButton message={message} variant='quiet' />
            </>
          )}

          <CopyTextButton text={formatMessageText(message)} variant='quiet' />
        </div>
      </div>

      <MessageContent title={message.title} content={message.content} collapsed={collapsed} />
    </div>
  )
}

type MessageEditorProps = Pick<
  MessageCardProps,
  'message' | 'topicId' | 'summarySources' | 'onSave' | 'onCancel'
> & {
  onStateChange: MessageCardProps['onEditorStateChange']
}

// Mounted only while editing, so each edit starts from the saved message.
// AI assistance here uses the current edit buffer and the message's own
// existing summary sources, never the composer's source selection.
function MessageEditor({
  message,
  topicId,
  summarySources,
  onSave,
  onCancel,
  onStateChange,
}: MessageEditorProps) {
  const { t } = useTranslation()
  const [savedValue] = useState<TopicMessageInput>(() => ({
    title: message.title,
    content: message.content,
  }))
  const [draft, setDraft] = useState<TopicMessageInput>(savedValue)
  const assistant = useMessageAIAssistant({
    topicId,
    sources: summarySources,
    value: draft,
    onChange: setDraft,
  })

  return (
    <>
      <PreparationEntryComposer
        value={draft}
        onChange={setDraft}
        savedValue={savedValue}
        onSave={onSave}
        onCancel={onCancel}
        onStateChange={onStateChange}
        mode='edit'
        disabled={assistant.busy}
        afterActions={
          assistant.enabled ? (
            <MessageAIAssistance sources={summarySources} assistant={assistant} />
          ) : undefined
        }
        actions={
          <div className='mr-auto self-center'>
            <CheckboxPill
              checked={assistant.enabled}
              onChange={assistant.setEnabled}
              disabled={assistant.busy}>
              {t('messageAI.assistance')}
            </CheckboxPill>
          </div>
        }
      />

      {assistant.proposal && (
        <MessageProposalDialog
          currentContent={draft.content}
          proposal={assistant.proposal}
          disabled={assistant.disabled || assistant.generating}
          onClose={assistant.closeProposal}
          onAccept={assistant.acceptProposal}
        />
      )}
    </>
  )
}

export function MessageCard({
  message,
  topicId,
  isOwn,
  isSummary,
  summarySources,
  selected,
  onSelect,
  editing,
  editDisabled,
  isSource,
  onEdit,
  onCancel,
  onSave,
  onEditorStateChange,
  onDelete,
  onSend,
  sendDisabled = false,
  sourceControl,
}: MessageCardProps) {
  const { t } = useTranslation()
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [confirmingSend, setConfirmingSend] = useState(false)

  return (
    <div
      className={`flex w-full items-start gap-2 ${
        isSource ? 'max-w-full' : 'max-w-[95%]'
      } ${isOwn ? 'ml-auto' : 'mr-auto'}`}>
      <div
        className={`min-w-0 flex-1 rounded-2xl border transition-colors ${
          isOwn ? '' : 'border-l-4 border-l-brand-500 hover:border-l-brand-700'
        } ${
          selected
            ? `border-brand-700 ring-1 ring-brand-700 ${isOwn ? 'bg-brand-100' : 'bg-white'}`
            : isOwn
              ? 'border-brand-200 bg-brand-50 hover:border-brand-500 hover:bg-brand-100'
              : 'border-brand-300 bg-white hover:border-brand-500'
        }`}>
        {editing ? (
          <div className='px-4 pb-4'>
            {isSummary && (
              <p className='pt-3 text-sm text-brand-700'>{t('messages.editSummaryHint')}</p>
            )}

            {isSource && (
              <p className='pt-3 text-sm text-brand-700'>{t('messages.editSourceHint')}</p>
            )}

            <MessageEditor
              message={message}
              topicId={topicId}
              summarySources={summarySources}
              onSave={onSave}
              onCancel={onCancel}
              onStateChange={onEditorStateChange}
            />
          </div>
        ) : (
          <>
            <MessagePreview
              message={message}
              isOwn={isOwn}
              isSummary={isSummary}
              selected={selected}
              onSelect={onSelect}
            />

            <div className='flex items-center justify-between gap-3 px-4 pb-3'>
              <MessageTimestamp message={message} showReadReceipt={isOwn} />

              <div className='flex h-10 shrink-0 items-center gap-2'>
                {isOwn && message.status !== 'shared' && (
                  <Button
                    type='button'
                    variant='secondary'
                    className={`inline-flex h-10 w-10 items-center justify-center p-2 ${
                      selected ? 'visible' : 'invisible'
                    }`}
                    title={t('messages.send')}
                    aria-label={t('messages.send')}
                    disabled={!onSend || sendDisabled || editDisabled}
                    onClick={() => setConfirmingSend(true)}>
                    <SendIcon />
                  </Button>
                )}
                {isOwn && message.status === 'draft' ? (
                  <div className={`flex gap-2 ${selected ? 'visible' : 'invisible'}`}>
                    <Button
                      type='button'
                      variant='secondary'
                      className='inline-flex h-10 w-10 items-center justify-center p-2'
                      title={t('messages.edit')}
                      aria-label={t('messages.edit')}
                      disabled={editDisabled}
                      onClick={onEdit}>
                      <EditIcon />
                    </Button>

                    <Button
                      type='button'
                      variant='secondary'
                      className='inline-flex h-10 w-10 items-center justify-center p-2'
                      title={t('messages.delete')}
                      aria-label={t('messages.delete')}
                      disabled={editDisabled}
                      onClick={() => setConfirmingDelete(true)}>
                      <DeleteIcon />
                    </Button>
                  </div>
                ) : message.status !== 'draft' ? (
                  <span
                    className='inline-flex h-10 w-10 items-center justify-center text-brand-700'
                    title={t('messages.locked')}>
                    <LockIcon />
                    <span className='sr-only'>{t('messages.locked')}</span>
                  </span>
                ) : null}
              </div>
            </div>
          </>
        )}

        {confirmingSend && onSend && (
          <SendMessageDialog
            message={message}
            isSummary={isSummary}
            onSend={onSend}
            onClose={() => setConfirmingSend(false)}
          />
        )}

        {confirmingDelete && (
          <DeleteMessageDialog
            message={message}
            isSummary={isSummary}
            isSource={isSource}
            onDelete={onDelete}
            onClose={() => setConfirmingDelete(false)}
          />
        )}
      </div>

      {sourceControl}
    </div>
  )
}
