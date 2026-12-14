import type { TopicMessageInput } from '@/db/topicMessages'
import { Button } from '@/ui/Button'
import { CheckboxPill } from '@/ui/CheckboxPill'
import { Dialog } from '@/ui/Dialog'
import { SelectAllCheckbox } from '@/ui/SelectAllCheckbox'
import { getMessageLabel } from '@/util/messageText'
import type { MessageTree } from '@/util/messageTree'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MessageCard, type MessageChatActions } from './MessageCard'

export type TopicChatActions = {
  attachedChatIds: ReadonlySet<string>
  sourceHrefs: ReadonlyMap<string, string>
  disabled: boolean
  onStart: (messageId: string) => void
  onContinue: (messageId: string) => void
  onNewFromSource: (messageId: string) => void
  onView: (messageId: string) => void
}

type MessageTreeViewProps = {
  tree: MessageTree
  topicId: string
  userId: string
  selectedMessageId: string | null
  onSelect: (messageId: string | null) => void
  onUpdate: (messageId: string, input: TopicMessageInput) => Promise<void>
  onSaveError?: (messageId: string, error: unknown) => void
  editNotice?: { messageId: string; text: string } | null
  onDelete: (messageId: string) => Promise<void>
  onSend?: (messageId: string) => Promise<void>
  onWriteMessage: () => void
  onReply?: (messageId: string) => void
  replyDisabled?: boolean
  actionsDisabled?: boolean
  sendDisabled?: boolean
  chatActions?: TopicChatActions
  sourceSelection?: {
    ids: string[]
    disabled: boolean
    onToggle: (messageId: string) => void
    onSelectAll: () => void
    onClear: () => void
  }
}

type MessageViewProps = MessageTreeViewProps & {
  messageId: string
  expanded: Set<string>
  ancestors: Set<string>
  onToggle: (id: string) => void
  editingMessageId: string | null
  onEdit: (messageId: string | null) => void
  onEditorStateChange: (state: { dirty: boolean; saving: boolean }) => void
  onCancelEdit: () => void
}

function chatActionsFor(
  messageId: string,
  chatActions: TopicChatActions | undefined,
  editorOpen: boolean,
): MessageChatActions | undefined {
  if (!chatActions) return undefined

  return {
    attached: chatActions.attachedChatIds.has(messageId),
    disabled: chatActions.disabled || editorOpen,
    onStart: () => chatActions.onStart(messageId),
    onContinue: () => chatActions.onContinue(messageId),
    onNewFromSource: () => chatActions.onNewFromSource(messageId),
    onView: () => chatActions.onView(messageId),
    sourceHref: chatActions.sourceHrefs.get(messageId),
  }
}

function MessageView(props: MessageViewProps) {
  const {
    tree,
    topicId,
    userId,
    selectedMessageId,
    onSelect,
    onUpdate,
    onSaveError,
    editNotice,
    onDelete,
    onCancelEdit,
    messageId,
    expanded,
    ancestors,
    onToggle,
    editingMessageId,
    onEdit,
    onEditorStateChange,
    onSend,
    sendDisabled = false,
    sourceSelection,
    chatActions,
    onReply,
    replyDisabled = false,
  } = props

  const { t } = useTranslation()
  const message = tree.messagesById.get(messageId)!
  const children = tree.childrenById.get(messageId)!
  const open = expanded.has(messageId) || ancestors.has(messageId)

  const cardRef = useRef<HTMLDivElement>(null)
  const selectedByClickRef = useRef(false)
  const selected = messageId === selectedMessageId
  const sourceSelectionDisabled = sourceSelection?.disabled === true || editingMessageId !== null

  const isSource = tree.parentById.has(messageId)
  const summarySources = children.map((sourceId) => tree.messagesById.get(sourceId)!)

  const hasSourceCheckbox =
    sourceSelection !== undefined && message.created_by === userId && !isSource

  useEffect(() => {
    if (!selected) return

    if (selectedByClickRef.current) {
      selectedByClickRef.current = false
      return
    }

    const frame = window.requestAnimationFrame(() => {
      cardRef.current?.scrollIntoView({
        behavior: 'auto',
        block: 'center',
        inline: 'nearest',
      })
    })

    return () => window.cancelAnimationFrame(frame)
  }, [selected])

  return (
    <li className='min-w-0'>
      <div ref={cardRef}>
        <MessageCard
          message={message}
          topicId={topicId}
          isOwn={message.created_by === userId}
          isSummary={children.length > 0}
          summarySources={summarySources}
          selected={selected}
          onSelect={() => {
            selectedByClickRef.current = true
            onSelect(messageId)
          }}
          editing={editingMessageId === messageId}
          editDisabled={props.actionsDisabled || editingMessageId !== null}
          isSource={isSource}
          onEdit={() => onEdit(messageId)}
          onDelete={() => onDelete(messageId)}
          onCancel={onCancelEdit}
          onSave={async (input) => {
            await onUpdate(messageId, input)
            onEdit(null)
          }}
          onSaveError={onSaveError ? (error) => onSaveError(messageId, error) : undefined}
          editNotice={editNotice?.messageId === messageId ? editNotice.text : null}
          onEditorStateChange={onEditorStateChange}
          onSend={onSend ? () => onSend(messageId) : undefined}
          sendDisabled={sendDisabled}
          onReply={onReply ? () => onReply(messageId) : undefined}
          replyDisabled={replyDisabled}
          chatActions={chatActionsFor(messageId, chatActions, editingMessageId !== null)}
          sourceControl={
            sourceSelection && message.created_by === userId && !tree.parentById.has(messageId) ? (
              <label
                title={t('messages.selectAsSourceNamed', {
                  title: getMessageLabel(message, t('messages.untitled')),
                })}
                className={`flex h-11 w-10 shrink-0 items-center justify-center rounded-lg ${
                  sourceSelectionDisabled ? 'cursor-default' : 'cursor-pointer hover:bg-brand-100'
                }`}>
                <input
                  type='checkbox'
                  aria-label={t('messages.selectAsSourceNamed', {
                    title: getMessageLabel(message, t('messages.untitled')),
                  })}
                  checked={sourceSelection.ids.includes(messageId)}
                  disabled={sourceSelectionDisabled}
                  onChange={() => sourceSelection.onToggle(messageId)}
                  className='h-5 w-5 cursor-pointer accent-brand-700 disabled:cursor-default'
                />
              </label>
            ) : undefined
          }
        />
      </div>

      {children.length > 0 && (
        <div
          className={`w-full ${isSource ? '' : 'max-w-[95%]'} ${
            message.created_by === userId ? 'ml-auto' : 'mr-auto'
          } ${hasSourceCheckbox ? 'pr-12' : ''}`}>
          <div className='mt-2 flex justify-end'>
            <button
              type='button'
              aria-expanded={open}
              onClick={() => onToggle(messageId)}
              className='cursor-pointer rounded px-2 py-1 text-sm text-brand-700 hover:bg-brand-100'>
              <span aria-hidden='true'>{open ? '▾' : '▸'} </span>
              {t(open ? 'messages.hideSources' : 'messages.showSources', {
                count: children.length,
              })}
            </button>
          </div>

          {open && (
            <ol className='mt-3 space-y-4 border-l-2 border-brand-200 pl-[4%]'>
              {children.map((childId) => (
                <MessageView {...props} key={childId} messageId={childId} />
              ))}
            </ol>
          )}
        </div>
      )}
    </li>
  )
}

export function MessageTreeView({
  tree,
  topicId,
  userId,
  selectedMessageId,
  onSelect,
  onUpdate,
  onSaveError,
  editNotice,
  onDelete,
  onSend,
  onWriteMessage,
  onReply,
  replyDisabled = false,
  actionsDisabled = false,
  sendDisabled = false,
  sourceSelection,
  chatActions,
}: MessageTreeViewProps) {
  const { t } = useTranslation()
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null)
  const [editorState, setEditorState] = useState({
    dirty: false,
    saving: false,
  })
  const [pendingDiscard, setPendingDiscard] = useState<(() => void) | null>(null)
  const [showReceived, setShowReceived] = useState(true)

  function changeEditor(id: string | null) {
    setEditorState({ dirty: false, saving: false })
    setEditingMessageId(id)
  }

  function requestCloseEditor(action: () => void) {
    if (editingMessageId !== null && editorState.saving) return

    const proceed = () => {
      changeEditor(null)
      action()
    }

    if (editingMessageId !== null && editorState.dirty) {
      setPendingDiscard(() => proceed)
    } else {
      proceed()
    }
  }

  // Always reveal the selected message's ancestors.
  const ancestors = new Set<string>()
  let parentId = selectedMessageId === null ? undefined : tree.parentById.get(selectedMessageId)

  while (parentId !== undefined) {
    ancestors.add(parentId)
    parentId = tree.parentById.get(parentId)
  }

  const atOverview = tree.rootIds.every((id) => !expanded.has(id) && !ancestors.has(id))

  function toggle(id: string) {
    const open = expanded.has(id) || ancestors.has(id)

    function applyToggle() {
      setExpanded((previous) => {
        const next = new Set(previous)
        if (open) next.delete(id)
        else next.add(id)
        return next
      })

      if (open && ancestors.has(id)) onSelect(id)
    }

    // Closing this branch would unmount a descendant editor.
    let parentId = editingMessageId === null ? undefined : tree.parentById.get(editingMessageId)

    while (parentId !== undefined) {
      if (open && parentId === id) {
        requestCloseEditor(applyToggle)
        return
      }

      parentId = tree.parentById.get(parentId)
    }

    applyToggle()
  }

  const selectableSourceIds = tree.rootIds.filter(
    (id) => tree.messagesById.get(id)?.created_by === userId,
  )

  const selectionDisabled = sourceSelection?.disabled === true || editingMessageId !== null

  const visibleRootIds = tree.rootIds.filter(
    (id) => showReceived || tree.messagesById.get(id)?.created_by === userId,
  )

  return (
    <div className='mt-6'>
      <div className='mb-4 flex flex-wrap items-center gap-4'>
        <Button
          type='button'
          variant='secondary'
          disabled={atOverview}
          onClick={() =>
            requestCloseEditor(() => {
              setExpanded(new Set())
              onSelect(null)
            })
          }>
          {t('messages.overview')}
        </Button>

        <button
          type='button'
          onClick={onWriteMessage}
          className='cursor-pointer rounded text-brand-700 underline decoration-brand-300 underline-offset-4 hover:text-brand-900 hover:decoration-brand-700'>
          {t('messages.writeMessage')}
        </button>
      </div>

      <div className='mb-4 flex flex-wrap items-center gap-4'>
        <CheckboxPill checked={showReceived} onChange={setShowReceived}>
          {t('messages.showReceived')}
        </CheckboxPill>
      </div>

      {visibleRootIds.length === 0 && (
        <p className='text-brand-700'>
          {t(tree.rootIds.length === 0 ? 'messages.empty' : 'messages.noVisibleMessages')}
        </p>
      )}

      {sourceSelection && selectableSourceIds.length > 0 && (
        <div className='mb-4 flex items-center justify-end gap-4'>
          <p className='mr-auto hidden min-w-0 text-sm text-brand-700 md:block'>
            {t('messages.sourceSelectionHint')}
          </p>

          <SelectAllCheckbox
            checked={sourceSelection.ids.length > 0}
            disabled={selectionDisabled}
            indeterminate={
              sourceSelection.ids.length > 0 &&
              sourceSelection.ids.length < selectableSourceIds.length
            }
            onChange={(checked) => {
              if (checked) {
                sourceSelection.onSelectAll()
              } else {
                sourceSelection.onClear()
              }
            }}
          />
        </div>
      )}

      <ol className='space-y-4'>
        {visibleRootIds.map((id) => (
          <MessageView
            key={id}
            messageId={id}
            tree={tree}
            topicId={topicId}
            userId={userId}
            selectedMessageId={selectedMessageId}
            onSelect={onSelect}
            onUpdate={onUpdate}
            onSaveError={onSaveError}
            editNotice={editNotice}
            onDelete={onDelete}
            expanded={expanded}
            ancestors={ancestors}
            onToggle={toggle}
            editingMessageId={editingMessageId}
            onEdit={changeEditor}
            onCancelEdit={() => requestCloseEditor(() => {})}
            onEditorStateChange={setEditorState}
            onSend={onSend}
            onWriteMessage={onWriteMessage}
            onReply={onReply}
            replyDisabled={replyDisabled}
            actionsDisabled={actionsDisabled}
            sendDisabled={sendDisabled}
            chatActions={chatActions}
            sourceSelection={sourceSelection}
          />
        ))}
      </ol>
      {pendingDiscard !== null && (
        <Dialog
          title={t('messages.discardTitle')}
          onClose={() => setPendingDiscard(null)}
          showCloseButton={false}>
          <p>{t('messages.discardHint')}</p>

          <div className='mt-6 flex justify-end gap-2'>
            <Button type='button' variant='secondary' onClick={() => setPendingDiscard(null)}>
              {t('messages.keepEditing')}
            </Button>

            <Button
              type='button'
              onClick={() => {
                const proceed = pendingDiscard
                setPendingDiscard(null)
                proceed()
              }}>
              {t('messages.discardChanges')}
            </Button>
          </div>
        </Dialog>
      )}
    </div>
  )
}
