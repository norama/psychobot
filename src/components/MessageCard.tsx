import { useParticipantStyles } from '@/ui/ParticipantThemes'
import type { TopicMessage, TopicMessageInput } from '@/db/topicMessages'
import { AppLink } from '@/ui/AppLink'
import { Badge } from '@/ui/Badge'
import { Button } from '@/ui/Button'
import { CheckboxPill } from '@/ui/CheckboxPill'
import { CopyTextButton } from '@/ui/CopyTextButton'
import { ChatContinueIcon } from '@/ui/icons/ChatContinueIcon'
import { ChatFromSourceIcon } from '@/ui/icons/ChatFromSourceIcon'
import { ChatNewFromSourceIcon } from '@/ui/icons/ChatNewFromSourceIcon'
import { ChatStartIcon } from '@/ui/icons/ChatStartIcon'
import { ChatViewIcon } from '@/ui/icons/ChatViewIcon'
import { DeleteIcon } from '@/ui/icons/DeleteIcon'
import { EditIcon } from '@/ui/icons/EditIcon'
import { TextAreaInput } from '@/ui/TextAreaInput'
import { LockIcon } from '@/ui/icons/LockIcon'
import { ReceivedIcon } from '@/ui/icons/ReceivedIcon'
import { ReplyIcon } from '@/ui/icons/ReplyIcon'
import { SendIcon } from '@/ui/icons/SendIcon'
import { SummaryIcon } from '@/ui/icons/SummaryIcon'
import { formatMessageText } from '@/util/messageText'
import { useMessageAIAssistant } from '@/util/useMessageAIAssistant'
import { useEffect, useState, type ReactNode } from 'react'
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

export type MessageChatActions = {
  attached: boolean
  disabled: boolean
  onStart: () => void
  onContinue: () => void
  onNewFromSource: () => void
  onView: () => void
  sourceHref?: string
}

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
  onSaveError?: (error: unknown) => void
  editNotice?: string | null
  onEditorStateChange: (state: { dirty: boolean; saving: boolean }) => void
  onSend?: () => Promise<void>
  sendDisabled?: boolean
  sourceControl?: ReactNode
  chatActions?: MessageChatActions
  onReply?: () => void
  replyDisabled?: boolean
}

type MessagePreviewProps = Pick<
  MessageCardProps,
  'message' | 'isOwn' | 'isSummary' | 'selected' | 'onSelect'
> & {
  chatNode: boolean
  // When given, clicking an already selected message calls it (e.g. to collapse).
  onDeselect?: () => void
}

export function messageFrameClassName({
  chatNode,
  isOwn,
  selected,
}: {
  chatNode: boolean
  isOwn: boolean
  selected: boolean
}) {
  return `min-w-0 flex-1 rounded-2xl border transition-colors ${
    chatNode ? 'border-dashed' : ''
  } ${isOwn ? '' : 'border-l-4 border-l-brand-500 hover:border-l-brand-700'} ${
    selected
      ? `border-brand-700 ring-1 ring-brand-700 ${isOwn ? 'bg-brand-100' : 'bg-white'}`
      : isOwn
        ? 'border-brand-200 bg-brand-50 hover:border-brand-500 hover:bg-brand-100'
        : 'border-brand-300 bg-white hover:border-brand-500'
  }`
}

export function MessageLockIcon() {
  const { t } = useTranslation()

  return (
    <span
      className='inline-flex h-10 w-10 shrink-0 items-center justify-center text-brand-700'
      title={t('messages.locked')}>
      <LockIcon />
      <span className='sr-only'>{t('messages.locked')}</span>
    </span>
  )
}

// Card for pages that show a single message, without the topic view's
// selection/send/delete/chat actions, except for an optional in-place
// title/content editor (bottom-right edit icon, same placement/styling as
// the topic view's MessageCard).
export function MessageDetailCard({
  message,
  isOwn,
  chatNode,
  expanded,
  onToggle,
  editing = false,
  editDisabled = false,
  onEdit,
  editor,
}: {
  message: TopicMessage
  isOwn: boolean
  chatNode: boolean
  expanded: boolean
  onToggle: (expanded: boolean) => void
  editing?: boolean
  editDisabled?: boolean
  onEdit?: () => void
  editor?: ReactNode
}) {
  const { t } = useTranslation()
  const canEdit = onEdit !== undefined && isOwn && message.status === 'draft'

  return (
    <div className={messageFrameClassName({ chatNode, isOwn, selected: expanded })}>
      {editing ? (
        <div className='px-4 pb-4'>{editor}</div>
      ) : (
        <>
          <MessagePreview
            message={message}
            isOwn={isOwn}
            isSummary={false}
            selected={expanded}
            onSelect={() => onToggle(true)}
            onDeselect={() => onToggle(false)}
            chatNode={chatNode}
          />

          <div className='flex items-center justify-between gap-3 px-4 pb-3'>
            <MessageTimestamp message={message} showReadReceipt={isOwn} />

            {expanded && canEdit ? (
              <ActionIconButton
                label={t('messages.edit')}
                compact
                disabled={editDisabled}
                onClick={onEdit}>
                <EditIcon />
              </ActionIconButton>
            ) : message.status !== 'draft' ? (
              <MessageLockIcon />
            ) : null}
          </div>
        </>
      )}
    </div>
  )
}

function MessagePreview({
  message,
  isOwn,
  isSummary,
  selected,
  onSelect,
  chatNode,
  onDeselect,
}: MessagePreviewProps) {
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
    else onDeselect?.()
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
      <div className='mb-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3'>
        <button
          type='button'
          aria-pressed={selected}
          onClick={selectMessage}
          className='min-w-0 flex-1 cursor-pointer rounded text-left'>
          <span className='flex flex-wrap items-center gap-2 text-xs font-medium text-brand-700'>
            {chatNode && (
              <span
                role='img'
                aria-label={t('messages.fromSourceChatLabel')}
                title={t('messages.fromSourceChatLabel')}
                className='inline-flex text-brand-700'>
                <ChatFromSourceIcon />
              </span>
            )}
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

        <div className='flex shrink-0 items-center justify-end gap-2'>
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
  'message' | 'topicId' | 'summarySources' | 'onSave' | 'onSaveError' | 'editNotice' | 'onCancel'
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
  onSaveError,
  editNotice,
  onCancel,
  onStateChange,
}: MessageEditorProps) {
  const { t } = useTranslation()
  const [savedValue] = useState<TopicMessageInput>(() => ({
    title: message.title,
    content: message.content,
  }))
  const [draft, setDraft] = useState<TopicMessageInput>(savedValue)
  // The editor stays mounted when the message gets finalized or shared elsewhere.
  const locked = message.status !== 'draft'
  const assistant = useMessageAIAssistant({
    topicId,
    sources: summarySources,
    value: draft,
    onChange: setDraft,
    disabled: locked,
  })

  // Tied to the retained buffer itself (not to whether the editable form is
  // still mounted), so the warning survives the switch to the frozen,
  // read-only view once the message gets finalized/shared elsewhere.
  const retainedDirty = (draft.title ?? '') !== (savedValue.title ?? '') || draft.content !== savedValue.content

  useEffect(() => {
    if (!retainedDirty) return

    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = ''
    }

    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [retainedDirty])

  if (locked) {
    return (
      <div className='mt-3 flex flex-col gap-3'>
        <p role='alert' className='text-sm text-red-700'>
          {t('messages.editFrozenHint')}
        </p>
        <TextAreaInput
          label={t('messages.entryTitle')}
          value={draft.title ?? ''}
          onChange={() => {}}
          readOnly
        />
        <TextAreaInput
          label={t('messages.entryContent')}
          value={draft.content}
          onChange={() => {}}
          readOnly
        />
        <div className='flex justify-end'>
          <Button type='button' variant='secondary' onClick={onCancel}>
            {t('messages.cancel')}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <>
      <PreparationEntryComposer
        value={draft}
        onChange={setDraft}
        savedValue={savedValue}
        onSave={onSave}
        onSaveError={onSaveError}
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

      {editNotice && (
        <p role='alert' className='mt-2 text-sm text-red-700'>
          {editNotice}
        </p>
      )}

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

type ActionIconButtonProps = {
  label: string
  visible?: boolean
  compact?: boolean
  disabled: boolean
  onClick: () => void
  children: ReactNode
}

function ActionIconButton({
  label,
  visible = true,
  compact = false,
  disabled,
  onClick,
  children,
}: ActionIconButtonProps) {
  return (
    <Button
      type='button'
      variant='secondary'
      className={`inline-flex h-10 w-10 shrink-0 items-center justify-center enabled:hover:bg-brand-200 ${
        compact ? 'p-2.5 [&>svg]:h-5 [&>svg]:w-5' : 'p-2 [&>svg]:h-6 [&>svg]:w-6'
      } ${visible ? 'visible' : 'invisible'}`}
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}>
      {children}
    </Button>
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
  onSaveError,
  editNotice,
  onEditorStateChange,
  onDelete,
  onSend,
  sendDisabled = false,
  sourceControl,
  chatActions,
  onReply,
  replyDisabled = false,
}: MessageCardProps) {
  const styles = useParticipantStyles()
  const { t } = useTranslation()
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [confirmingSend, setConfirmingSend] = useState(false)

  const chatNode = Boolean(chatActions?.sourceHref)

  const chatButtons = chatActions ? (
    <>
      {isOwn &&
        message.status === 'draft' &&
        (chatActions.attached ? (
          <ActionIconButton
            label={t('messages.continueAIChat')}
            visible={selected}
            disabled={chatActions.disabled}
            onClick={chatActions.onContinue}>
            <ChatContinueIcon />
          </ActionIconButton>
        ) : (
          <ActionIconButton
            label={t('messages.startAIChat')}
            visible={selected}
            disabled={chatActions.disabled}
            onClick={chatActions.onStart}>
            <ChatStartIcon />
          </ActionIconButton>
        ))}

      {isOwn && message.status !== 'draft' && chatActions.attached && (
        <ActionIconButton
          label={t('messages.viewAIConversation')}
          visible={selected}
          disabled={chatActions.disabled}
          onClick={chatActions.onView}>
          <ChatViewIcon />
        </ActionIconButton>
      )}

      {message.status !== 'draft' && (
        <ActionIconButton
          label={t('messages.newAIChatFromMessage')}
          visible={selected}
          disabled={chatActions.disabled}
          onClick={chatActions.onNewFromSource}>
          <ChatNewFromSourceIcon />
        </ActionIconButton>
      )}
    </>
  ) : null

  return (
    <div
      className={`flex w-full items-start gap-2 ${
        isSource ? 'max-w-full' : 'max-w-[95%]'
      } ${isOwn ? 'ml-auto' : 'mr-auto'}`}>
      <div className='min-w-0 flex-1'>
        <div
          style={isOwn ? styles.viewer : styles.counterpart}
          className={`text-brand-950 ${messageFrameClassName({ chatNode, isOwn, selected })}`}>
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
                onSaveError={onSaveError}
                editNotice={editNotice}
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
                chatNode={chatNode}
              />

              {selected && chatActions?.disabled && (
                <p className='px-4 pt-1 text-sm text-brand-700'>
                  {t('messages.aiChatFinishEditingFirst')}
                </p>
              )}

              <div className='flex flex-col gap-2 px-4 pb-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3'>
                <MessageTimestamp message={message} showReadReceipt={isOwn} />

                {(selected || message.status !== 'draft') && (
                  <div className='flex min-h-10 w-full min-w-0 flex-wrap items-center justify-end gap-2 sm:w-auto sm:flex-nowrap'>
                    {selected && chatButtons}

                    {selected && !isOwn && onReply && (
                      <ActionIconButton
                        label={t('messages.reply')}
                        compact
                        disabled={replyDisabled || editDisabled}
                        onClick={onReply}>
                        <ReplyIcon />
                      </ActionIconButton>
                    )}

                    {selected && isOwn && message.status !== 'shared' && (
                      <ActionIconButton
                        label={t('messages.send')}
                        compact
                        disabled={!onSend || sendDisabled || editDisabled}
                        onClick={() => setConfirmingSend(true)}>
                        <SendIcon />
                      </ActionIconButton>
                    )}
                    {selected && isOwn && message.status === 'draft' ? (
                      <div className='flex shrink-0 gap-2'>
                        <ActionIconButton
                          label={t('messages.edit')}
                          compact
                          disabled={editDisabled}
                          onClick={onEdit}>
                          <EditIcon />
                        </ActionIconButton>

                        <ActionIconButton
                          label={t('messages.delete')}
                          compact
                          disabled={editDisabled}
                          onClick={() => setConfirmingDelete(true)}>
                          <DeleteIcon />
                        </ActionIconButton>
                      </div>
                    ) : message.status !== 'draft' ? (
                      <MessageLockIcon />
                    ) : null}
                  </div>
                )}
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

        {chatActions?.sourceHref && (
          <div className='mt-2 flex justify-end'>
            {chatActions.disabled ? (
              <span aria-disabled='true' className='text-sm text-brand-700'>
                {t('messages.openSourceMessage')}
              </span>
            ) : (
              <AppLink to={chatActions.sourceHref} className='text-sm'>
                {t('messages.openSourceMessage')}
              </AppLink>
            )}
          </div>
        )}
      </div>

      {sourceControl}
    </div>
  )
}
