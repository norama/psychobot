import {
  attachAIChat,
  createAIChatFromSource,
  getAIChatMessageIds,
  getAIChatSourcesForMessages,
} from '@/db/aiChats'
import {
  getSummarySourcesForMessages,
  setSummarySources,
  type SummarySource,
} from '@/db/summarySources'
import {
  createTopicMessage,
  deleteTopicMessage,
  getTopicMessages,
  shareTopicMessage,
  updateTopicMessage,
  type MessageReadReceipt,
  type TopicMessage,
  type TopicMessageInput,
} from '@/db/topicMessages'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'
import { SelectAllCheckbox } from '@/ui/SelectAllCheckbox'
import { getStoredMessage, storeMessage } from '@/util/messagePreference'
import { formatMessageText, getMessageLabel } from '@/util/messageText'
import { buildMessageTree } from '@/util/messageTree'
import { useMessageRead } from '@/util/useMessageRead'
import { useMessageReadReceipts } from '@/util/useMessageReadReceipts'
import { useMessageRoute } from '@/util/useMessageRoute'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate } from 'react-router'
import {
  AI_CHAT_INSTRUCTIONS_MAX_LENGTH,
  AIChatStartDialog,
  countInstructionCharacters,
} from './AIChatStartDialog'
import { MessageTreeView, type TopicChatActions } from './MessageTreeView'
import { SharedMessageList } from './SharedMessageList'
import { WorkspaceMessageComposer } from './WorkspaceMessageComposer'

type WorkspacePreparationProps = {
  topicId: string
  userId: string
}

type EntriesState =
  | { status: 'loading' }
  | { status: 'error' }
  | {
      status: 'ready'
      entries: TopicMessage[]
      sources: SummarySource[]
      attachedChatIds: ReadonlySet<string>
      chatSourceIds: ReadonlyMap<string, string>
    }

type ChatDialogState = {
  mode: 'attach' | 'fromSource'
  messageId: string
}

const EMPTY_DRAFT: TopicMessageInput = { title: '', content: '' }
const NO_CHAT_IDS: ReadonlySet<string> = new Set()
const NO_CHAT_SOURCE_HREFS: ReadonlyMap<string, string> = new Map()

async function loadTopicMessages(
  topicId: string,
  signal: AbortSignal,
): Promise<{
  entries: TopicMessage[]
  sources: SummarySource[]
  attachedChatIds: ReadonlySet<string>
  chatSourceIds: ReadonlyMap<string, string>
}> {
  const messages = await getTopicMessages(topicId, signal)
  if (messages === null) throw new Error('Missing message list')

  signal.throwIfAborted()

  const messageIds = messages.map((message) => message.id)
  const sources = await getSummarySourcesForMessages(messageIds, signal)
  if (sources === null) throw new Error('Missing summary relationships')

  signal.throwIfAborted()

  // One lookup per load; a failure is an error, not an absence of chats.
  const chatIds = await getAIChatMessageIds(messageIds, signal)
  const attachedChatIds = new Set(chatIds)

  signal.throwIfAborted()

  const chatSourceRows = await getAIChatSourcesForMessages(chatIds, signal)
  const chatSourceIds = new Map(
    chatSourceRows.map((row) => [row.chat_message_id, row.source_message_id]),
  )

  const entries = [...messages].sort((a, b) => {
    const dateA = new Date(a.shared_at ?? a.created_at).getTime()
    const dateB = new Date(b.shared_at ?? b.created_at).getTime()

    return dateA - dateB || a.id.localeCompare(b.id)
  })

  return { entries, sources, attachedChatIds, chatSourceIds }
}

export function WorkspacePreparation({ topicId, userId }: WorkspacePreparationProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const location = useLocation()
  const { messageId, chooseMessage } = useMessageRoute()

  const [lastSavedMessageId, setLastSavedMessageId] = useState<string | null>(null)
  const [state, setState] = useState<EntriesState>({ status: 'loading' })
  const [composerState, setComposerState] = useState({
    dirty: false,
    saving: false,
  })
  const [draft, setDraft] = useState<TopicMessageInput>(EMPTY_DRAFT)
  const [sendNotice, setSendNotice] = useState<string | null>(null)
  const [sendRefreshFailed, setSendRefreshFailed] = useState(false)
  const [refreshFailed, setRefreshFailed] = useState(false)
  const controllerRef = useRef<AbortController | null>(null)
  const selectionRestoredRef = useRef(false)
  const [summarySourceIds, setSummarySourceIds] = useState<string[]>([])
  const pendingSummaryIdRef = useRef<string | null>(null)
  const composerRef = useRef<HTMLDivElement>(null)
  const [pendingDraftContent, setPendingDraftContent] = useState<string | null>(null)
  const [chatDialog, setChatDialog] = useState<ChatDialogState | null>(null)
  const [chatInstructions, setChatInstructions] = useState('')
  const [chatError, setChatError] = useState<string | null>(null)
  const [chatPending, setChatPending] = useState(false)
  const chatRequestRef = useRef<object | null>(null)

  const tree = useMemo(
    () => (state.status === 'ready' ? buildMessageTree(state.entries, state.sources) : null),
    [state],
  )

  const summaryCandidates = tree
    ? tree.rootIds
        .map((id) => tree.messagesById.get(id)!)
        .filter((message) => message.created_by === userId)
    : []

  const selectedSummarySources = summaryCandidates.filter((message) =>
    summarySourceIds.includes(message.id),
  )

  useEffect(() => {
    chatRequestRef.current = null
    setChatDialog(null)
    setChatInstructions('')
    setChatError(null)
    setChatPending(false)
  }, [topicId, userId])

  useEffect(() => {
    const controller = new AbortController()
    controllerRef.current = controller

    async function load() {
      setState({ status: 'loading' })

      try {
        const loaded = await loadTopicMessages(topicId, controller.signal)
        if (controller.signal.aborted) return

        setState({ status: 'ready', ...loaded })
      } catch (error) {
        if (controller.signal.aborted) return

        console.error('Failed to load messages', error)
        setState({ status: 'error' })
      }
    }

    void load()

    return () => controller.abort()
  }, [topicId, userId])

  const selectedEntry =
    state.status === 'ready' ? state.entries.find((entry) => entry.id === messageId) : undefined

  const messageUnavailable =
    state.status === 'ready' &&
    messageId !== null &&
    !selectedEntry &&
    lastSavedMessageId !== messageId

  const handleRead = useCallback((id: string, readAt: string) => {
    setState((current) => {
      if (current.status !== 'ready') return current

      return {
        ...current,
        entries: current.entries.map((entry) =>
          entry.id === id ? { ...entry, read_at: entry.read_at ?? readAt } : entry,
        ),
      }
    })
  }, [])

  useMessageRead(tree !== null && !messageUnavailable ? selectedEntry : null, userId, handleRead)

  const handleRefreshReadReceipts = useCallback((receipts: MessageReadReceipt[]) => {
    setState((current) => {
      if (current.status !== 'ready') return current

      const receiptsById = new Map(receipts.map((receipt) => [receipt.id, receipt.read_at]))

      let changed = false

      const entries = current.entries.map((entry) => {
        const readAt = receiptsById.get(entry.id)

        // A recorded first-display timestamp never needs replacing.
        if (entry.read_at !== null || !readAt) return entry

        changed = true
        return { ...entry, read_at: readAt }
      })

      return changed ? { ...current, entries } : current
    })
  }, [])

  useMessageReadReceipts(
    state.status === 'ready' ? topicId : null,
    userId,
    handleRefreshReadReceipts,
  )

  useEffect(() => {
    if (state.status !== 'ready' || selectionRestoredRef.current) return
    selectionRestoredRef.current = true

    // Explicit URL selection always wins.
    if (messageId !== null) return

    const storedMessageId = getStoredMessage(userId, topicId)
    if (storedMessageId === null) return

    if (state.entries.some((entry) => entry.id === storedMessageId)) {
      chooseMessage(storedMessageId, { replace: true })
    } else {
      storeMessage(userId, topicId, null)
    }
  }, [state, messageId, userId, topicId, chooseMessage])

  useEffect(() => {
    const validSelection = selectedEntry?.id === messageId || lastSavedMessageId === messageId

    if (messageId !== null && validSelection) {
      storeMessage(userId, topicId, messageId)
    }
  }, [messageId, selectedEntry?.id, lastSavedMessageId, userId, topicId])

  async function handleSave(input: TopicMessageInput) {
    const controller = controllerRef.current
    if (
      tree === null ||
      !controller ||
      controller.signal.aborted ||
      state.status !== 'ready' ||
      messageUnavailable
    ) {
      throw new Error('Message list is not ready')
    }

    setRefreshFailed(false)

    let savedMessageId = pendingSummaryIdRef.current

    if (savedMessageId === null) {
      savedMessageId = await createTopicMessage(topicId, input)
      if (savedMessageId === null) throw new Error('Missing message ID')

      if (summarySourceIds.length > 0) {
        pendingSummaryIdRef.current = savedMessageId
      }
    } else {
      // Retry an incomplete summary save, including any text corrections.
      await updateTopicMessage(savedMessageId, input)
    }

    if (controller.signal.aborted) return

    if (summarySourceIds.length > 0 || pendingSummaryIdRef.current !== null) {
      await setSummarySources(savedMessageId, summarySourceIds)
      if (controller.signal.aborted) return
    }

    pendingSummaryIdRef.current = null
    setSummarySourceIds([])

    setLastSavedMessageId(savedMessageId)
    chooseMessage(savedMessageId, { replace: true })

    setDraft(EMPTY_DRAFT)

    // Creation succeeded. A refresh failure must not turn it into a failed save,
    // because retrying creation would produce another entry.
    try {
      const loaded = await loadTopicMessages(topicId, controller.signal)
      if (controller.signal.aborted) return

      setState({ status: 'ready', ...loaded })
    } catch (error) {
      if (controller.signal.aborted) return

      console.error('Failed to refresh messages after saving', error)
      setRefreshFailed(true)
      setState({ status: 'error' })
    }
  }

  async function handleUpdate(id: string, input: TopicMessageInput) {
    const controller = controllerRef.current
    const message =
      state.status === 'ready' ? state.entries.find((entry) => entry.id === id) : undefined

    if (
      !controller ||
      controller.signal.aborted ||
      message?.created_by !== userId ||
      message.status !== 'draft'
    ) {
      throw new Error('Message is not editable')
    }

    setRefreshFailed(false)

    await updateTopicMessage(id, input)
    if (controller.signal.aborted) return

    // Reflect the successful save even if the following refresh fails.
    setState((previous) =>
      previous.status !== 'ready'
        ? previous
        : {
            ...previous,
            entries: previous.entries.map((entry) =>
              entry.id === id
                ? { ...entry, content: input.content, title: input.title ?? null }
                : entry,
            ),
          },
    )

    try {
      const loaded = await loadTopicMessages(topicId, controller.signal)
      if (controller.signal.aborted) return

      setState({ status: 'ready', ...loaded })
    } catch (error) {
      if (controller.signal.aborted) return

      console.error('Failed to refresh messages after editing', error)
      setRefreshFailed(true)
      setState({ status: 'error' })
    }
  }

  async function handleDelete(id: string) {
    const controller = controllerRef.current
    const message =
      state.status === 'ready' ? state.entries.find((entry) => entry.id === id) : undefined

    if (
      !controller ||
      controller.signal.aborted ||
      message?.created_by !== userId ||
      message.status !== 'draft'
    ) {
      throw new Error('Message is not deletable')
    }

    await deleteTopicMessage(id)
    if (controller.signal.aborted) return

    setSummarySourceIds((current) => current.filter((sourceId) => sourceId !== id))

    setState((previous) =>
      previous.status !== 'ready'
        ? previous
        : {
            ...previous,
            entries: previous.entries.filter((entry) => entry.id !== id),
            sources: previous.sources.filter(
              (source) => source.summary_id !== id && source.source_id !== id,
            ),
          },
    )

    setLastSavedMessageId((previous) => (previous === id ? null : previous))

    if (getStoredMessage(userId, topicId) === id) {
      storeMessage(userId, topicId, null)
    }

    if (messageId === id) {
      chooseMessage(null, { replace: true })
    }
  }

  async function handleSend(id: string) {
    const controller = controllerRef.current
    const message =
      state.status === 'ready' ? state.entries.find((entry) => entry.id === id) : undefined

    if (
      !controller ||
      controller.signal.aborted ||
      tree === null ||
      message?.created_by !== userId ||
      message.status === 'shared' ||
      composerState.saving ||
      pendingSummaryIdRef.current !== null
    ) {
      throw new Error('Message is not ready to send')
    }

    setSendNotice(null)
    setSendRefreshFailed(false)

    let result: Awaited<ReturnType<typeof shareTopicMessage>> = null

    try {
      result = await shareTopicMessage(id)
    } finally {
      // Even a failed send may have frozen the message and its sources.
      if (!controller.signal.aborted) {
        try {
          const loaded = await loadTopicMessages(topicId, controller.signal)
          if (!controller.signal.aborted) {
            setState({ status: 'ready', ...loaded })
          }
        } catch (error) {
          if (!controller.signal.aborted) {
            console.error('Failed to refresh messages after sending', error)
            setSendRefreshFailed(true)
            setState({ status: 'error' })
          }
        }
      }
    }

    if (controller.signal.aborted) return

    if (!result?.shared) {
      throw new Error('Message sharing was not confirmed')
    }

    setSendNotice(
      result.emailSubmitted === false
        ? t('messages.sentWithoutEmail')
        : t('messages.sentSuccessfully'),
    )
  }

  function handleToggleSummarySource(id: string) {
    if (composerState.saving || !summaryCandidates.some((message) => message.id === id)) {
      return
    }

    setSummarySourceIds((current) =>
      current.includes(id) ? current.filter((sourceId) => sourceId !== id) : [...current, id],
    )
  }

  function handleSelectAllSources() {
    if (composerState.saving) return

    setSummarySourceIds(summaryCandidates.map((message) => message.id))
  }

  function handleClearSources() {
    if (composerState.saving) return

    setSummarySourceIds([])
  }

  function replaceDraftContent(content: string) {
    if (composerState.saving) return

    setDraft((current) => ({ ...current, content }))
    setPendingDraftContent(null)
  }

  function requestDraftReplacement(content: string) {
    if (composerState.saving || content === draft.content) return

    if (draft.content.length > 0) {
      setPendingDraftContent(content)
    } else {
      replaceDraftContent(content)
    }
  }

  function handleFillFromSources() {
    if (composerState.saving || summarySourceIds.length === 0) return

    const selectedMessages = summaryCandidates.filter((message) =>
      summarySourceIds.includes(message.id),
    )

    if (selectedMessages.length === 0) return

    const content = selectedMessages.map(formatMessageText).join('\n\n---\n\n')

    if (content === draft.content) return

    requestDraftReplacement(content)
  }

  const chatBlocked = composerState.dirty || composerState.saving || chatPending
  const attachedChatIds = state.status === 'ready' ? state.attachedChatIds : NO_CHAT_IDS
  const chatSourceHrefs = useMemo(() => {
    if (state.status !== 'ready') return NO_CHAT_SOURCE_HREFS

    const loadedIds = new Set(state.entries.map((entry) => entry.id))
    const hrefs = new Map<string, string>()

    for (const [chatId, sourceId] of state.chatSourceIds) {
      if (!loadedIds.has(sourceId)) continue

      const params = new URLSearchParams(location.search)
      params.set('topic', topicId)
      params.set('message', sourceId)
      hrefs.set(chatId, `${location.pathname}?${params.toString()}`)
    }

    return hrefs
  }, [state, topicId, location.pathname, location.search])
  const chatSourceMessage =
    chatDialog && state.status === 'ready'
      ? state.entries.find((entry) => entry.id === chatDialog.messageId)
      : undefined
  const chatSource = chatSourceMessage
    ? {
        title: getMessageLabel(chatSourceMessage, t('messages.untitled')),
        content: chatSourceMessage.content,
      }
    : null

  function openChatDialog(mode: ChatDialogState['mode'], id: string) {
    if (chatBlocked) return

    setChatError(null)
    setChatInstructions('')
    setChatDialog({ mode, messageId: id })
  }

  function handleChatCancel() {
    if (chatPending) return

    setChatDialog(null)
    setChatError(null)
  }

  async function handleChatConfirm() {
    const dialog = chatDialog
    const controller = controllerRef.current

    if (
      !dialog ||
      !controller ||
      controller.signal.aborted ||
      chatRequestRef.current !== null ||
      countInstructionCharacters(chatInstructions) > AI_CHAT_INSTRUCTIONS_MAX_LENGTH
    ) {
      return
    }

    const request = {}
    chatRequestRef.current = request
    setChatPending(true)
    setChatError(null)

    try {
      // The returned ID is kept and navigated to directly; no follow-up read runs first.
      const chatId =
        dialog.mode === 'attach'
          ? await attachAIChat(dialog.messageId, chatInstructions)
          : await createAIChatFromSource(dialog.messageId, chatInstructions)

      if (controller.signal.aborted || chatRequestRef.current !== request) return

      setChatDialog(null)
      navigate(`/chat/${chatId}`)
    } catch (error) {
      if (controller.signal.aborted || chatRequestRef.current !== request) return

      console.error('Failed to start AI chat', error)
      setChatError(t('aiChat.startFailed'))
    } finally {
      if (chatRequestRef.current === request) {
        chatRequestRef.current = null
        setChatPending(false)
      }
    }
  }

  const chatActions: TopicChatActions | undefined =
    state.status === 'ready'
      ? {
          attachedChatIds,
          sourceHrefs: chatSourceHrefs,
          disabled: chatBlocked,
          onStart: (id) => openChatDialog('attach', id),
          onContinue: (id) => navigate(`/chat/${id}`),
          onNewFromSource: (id) => openChatDialog('fromSource', id),
          onView: (id) => navigate(`/chat/${id}`),
        }
      : undefined

  const errorMessage =
    state.status === 'loading'
      ? null
      : state.status === 'error'
        ? t(
            sendRefreshFailed
              ? 'messages.sendRefreshFailed'
              : refreshFailed
                ? 'messages.refreshFailed'
                : 'messages.loadFailed',
          )
        : tree === null
          ? t('messages.invalidTree')
          : messageUnavailable
            ? t('messages.messageUnavailable')
            : null

  return (
    <section className='mt-6'>
      <h3 className='text-lg font-semibold'>{t('messages.title')}</h3>
      <p className='mt-2 text-sm text-brand-700'>{t('messages.privacyHint')}</p>

      {sendNotice && (
        <p role='status' className='mt-3 text-sm text-brand-700'>
          {sendNotice}
        </p>
      )}

      {state.status === 'ready' && (
        <div className='mt-4 grid grid-cols-1 items-start gap-3 md:grid-cols-2'>
          <SharedMessageList
            title={t('messages.received')}
            emptyText={t('messages.noReceived')}
            messages={state.entries.filter(
              (message) => message.status === 'shared' && message.created_by !== userId,
            )}
            isOwn={false}
          />

          <SharedMessageList
            title={t('messages.sent')}
            emptyText={t('messages.noSent')}
            messages={state.entries.filter(
              (message) => message.status === 'shared' && message.created_by === userId,
            )}
            isOwn={true}
          />
        </div>
      )}

      {state.status === 'loading' ? (
        <p role='status' className='mt-4'>
          {t('messages.loading')}
        </p>
      ) : errorMessage ? (
        <p role='alert' className='mt-4'>
          {errorMessage}
        </p>
      ) : (
        tree !== null && (
          <MessageTreeView
            tree={tree}
            topicId={topicId}
            userId={userId}
            selectedMessageId={messageId}
            onSelect={(id: string | null) => {
              if (id === null) storeMessage(userId, topicId, null)
              chooseMessage(id)
            }}
            onUpdate={handleUpdate}
            onDelete={handleDelete}
            onSend={handleSend}
            sendDisabled={composerState.saving || pendingSummaryIdRef.current !== null}
            chatActions={chatActions}
            onWriteMessage={() => {
              composerRef.current?.scrollIntoView({
                behavior: 'auto',
                block: 'center',
              })
            }}
            sourceSelection={{
              ids: summarySourceIds,
              disabled: composerState.saving,
              onToggle: handleToggleSummarySource,
              onSelectAll: handleSelectAllSources,
              onClear: handleClearSources,
            }}
          />
        )
      )}

      {state.status === 'ready' && tree !== null && !messageUnavailable && (
        <div className='ml-auto w-full max-w-[95%]'>
          <div className='mt-6 flex flex-wrap items-center justify-between gap-3'>
            <p role='status' className='font-medium'>
              {summarySourceIds.length === 0
                ? t('messages.newMessage')
                : t('messages.writingSummary', {
                    count: summarySourceIds.length,
                  })}
            </p>
            {summaryCandidates.length > 0 && (
              <SelectAllCheckbox
                checked={summarySourceIds.length > 0}
                disabled={composerState.saving}
                indeterminate={
                  summarySourceIds.length > 0 && summarySourceIds.length < summaryCandidates.length
                }
                onChange={(checked) => {
                  if (checked) {
                    handleSelectAllSources()
                  } else {
                    handleClearSources()
                  }
                }}
              />
            )}
          </div>
          <div ref={composerRef}>
            <WorkspaceMessageComposer
              topicId={topicId}
              sources={selectedSummarySources}
              value={draft}
              onChange={setDraft}
              onSave={handleSave}
              onStateChange={setComposerState}
              disabled={composerState.saving}
              titleLabel={summarySourceIds.length > 0 ? t('messages.summaryTitleLabel') : undefined}
              contentLabel={
                summarySourceIds.length > 0 ? t('messages.summaryContentLabel') : undefined
              }
              actions={
                summarySourceIds.length > 0 ? (
                  <Button
                    type='button'
                    variant='secondary'
                    disabled={composerState.saving}
                    onClick={handleFillFromSources}>
                    {t('messages.fillFromSources')}
                  </Button>
                ) : undefined
              }
            />
          </div>
        </div>
      )}
      {chatDialog && (
        <AIChatStartDialog
          title={
            chatDialog.mode === 'attach'
              ? t('messages.startAIChat')
              : t('messages.newAIChatFromMessage')
          }
          source={chatSource}
          value={chatInstructions}
          onChange={setChatInstructions}
          onCancel={handleChatCancel}
          onConfirm={() => void handleChatConfirm()}
          pending={chatPending}
          error={chatError}
        />
      )}
      {pendingDraftContent !== null && (
        <Dialog
          title={t('messages.replaceDraftTitle')}
          onClose={() => setPendingDraftContent(null)}
          showCloseButton={false}>
          <p>{t('messages.replaceDraftHint')}</p>

          <div className='mt-6 flex flex-wrap justify-end gap-2'>
            <Button type='button' variant='secondary' onClick={() => setPendingDraftContent(null)}>
              {t('messages.cancel')}
            </Button>

            <Button
              type='button'
              disabled={composerState.saving}
              onClick={() => {
                if (pendingDraftContent !== null) {
                  replaceDraftContent(pendingDraftContent)
                }
              }}>
              {t('messages.replaceText')}
            </Button>
          </div>
        </Dialog>
      )}
    </section>
  )
}
