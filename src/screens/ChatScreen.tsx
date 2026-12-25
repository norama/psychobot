import { getAIChat, getAIChatSources, getAIChatTurns, type AIChat, type AIChatSource, type AIChatTurn } from '@/db/aiChats'
import {
  getTopicMessages,
  getAccessibleMessage,
  updateTopicMessage,
  type TopicMessage,
  type TopicMessageInput,
} from '@/db/topicMessages'
import { getWorkspaceParticipants } from '@/db/workspaces'
import type { Topic } from '@/db/topics'
import { useFixedTheme, useWorkspaceTheme, type useThemeCatalog } from '@/db/theme'
import { AIChatComposer } from '@/components/AIChatComposer'
import { MessageDetailCard } from '@/components/MessageCard'
import { WorkspaceMessageComposer } from '@/components/WorkspaceMessageComposer'
import { AppLink } from '@/ui/AppLink'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'
import { useNavigationLock } from '@/ui/Layout'
import { TextAreaInput } from '@/ui/TextAreaInput'
import { MarkdownContent } from '@/ui/MarkdownContent'
import type { Role } from '@/util/roleRoute'
import { getMessageLabel } from '@/util/messageText'
import { useAIChatConversation } from '@/util/useAIChatConversation'
import { isUuid } from '@/util/uuid'
import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router'

// Stable empty reference: AI assistance for the chat node editor works on the
// current edit buffer only, never on the conversation's turns or origins.
const NO_SOURCES: Pick<TopicMessage, 'id' | 'title' | 'content'>[] = []

type ChatPageData = {
  message: TopicMessage
  topic: Topic
  workspaceId: string
  role: Role
  chat: AIChat
  turns: AIChatTurn[]
  origins: { source: AIChatSource; message: TopicMessage }[]
}

type ThemeTarget = { workspaceId: string; role: Role }

type ChatState =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'error' }
  | { status: 'ready'; data: ChatPageData }

// RLS limits every read to the caller's own attached chat, so a null result
// means the chat is not visible rather than that it is absent.
async function loadChatPage(
  messageId: string,
  userId: string,
  signal: AbortSignal,
  onWorkspace: (target: ThemeTarget) => void,
): Promise<ChatPageData | null> {
  const accessible = await getAccessibleMessage(messageId, signal)
  if (!accessible) return null

  const chat = await getAIChat(messageId, signal)
  if (!chat) return null

  const workspace = await getWorkspaceParticipants(accessible.topic.workspace_id, signal)
  if (!workspace) return null

  // Lets the workspace theme apply while the rest of the page still loads.
  onWorkspace({
    workspaceId: workspace.id,
    role: workspace.therapist_id === userId ? 'therapist' : 'client',
  })

  const [turns, sources, topicMessages] = await Promise.all([
    getAIChatTurns(messageId, signal),
    getAIChatSources(messageId, signal),
    getTopicMessages(accessible.topic.id, signal),
  ])
  if (topicMessages === null) throw new Error('Missing message list')

  const messagesById = new Map(topicMessages.map((message) => [message.id, message]))
  const origins = sources.flatMap((source) => {
    const message = messagesById.get(source.source_message_id)
    return message ? [{ source, message }] : []
  })

  return {
    message: accessible.message,
    topic: accessible.topic,
    workspaceId: workspace.id,
    role: workspace.therapist_id === userId ? 'therapist' : 'client',
    chat,
    turns,
    origins,
  }
}

export function ChatScreen({
  onRoleResolved,
  userId,
  themes,
}: {
  userId: string
  themes: ReturnType<typeof useThemeCatalog>
  onRoleResolved: (role: Role | null) => void
}) {
  const { t } = useTranslation()
  const { messageId } = useParams<{ messageId: string }>()
  const [state, setState] = useState<ChatState>({ status: 'loading' })
  const [themeTarget, setThemeTarget] = useState<ThemeTarget | null>(null)

  useEffect(() => {
    onRoleResolved(themeTarget?.role ?? null)
  }, [themeTarget, onRoleResolved])

  // Uses the viewer's saved theme for the chat's workspace as soon as it is known.
  useWorkspaceTheme(
    themes,
    userId,
    themeTarget?.workspaceId ?? '',
    themeTarget?.role ?? 'client',
  )
  // Signed-in fallback only when no workspace theme can apply; while loading,
  // the current theme stays to avoid flashing a neutral one.
  useFixedTheme(themes, state.status === 'loading' || themeTarget ? null : 'signed_in')

  useEffect(() => {
    const controller = new AbortController()

    async function load() {
      setState({ status: 'loading' })
      setThemeTarget(null)

      if (!messageId || !isUuid(messageId)) {
        setState({ status: 'unavailable' })
        return
      }

      try {
        const data = await loadChatPage(messageId, userId, controller.signal, (target) => {
          if (!controller.signal.aborted) setThemeTarget(target)
        })
        if (controller.signal.aborted) return

        setState(data ? { status: 'ready', data } : { status: 'unavailable' })
      } catch (error) {
        if (controller.signal.aborted) return

        console.error('Failed to load AI chat', error)
        setState({ status: 'error' })
      }
    }

    void load()
    return () => controller.abort()
  }, [messageId, userId])

  if (state.status !== 'ready') {
    return (
      <p role={state.status === 'loading' ? 'status' : 'alert'} className='p-6'>
        {t(
          state.status === 'loading'
            ? 'aiChat.loading'
            : state.status === 'unavailable'
              ? 'aiChat.unavailable'
              : 'aiChat.loadFailed',
        )}
      </p>
    )
  }

  // Keyed so that conversation state and async results never cross accounts or chats.
  return <ChatView key={`${userId}:${state.data.message.id}`} data={state.data} userId={userId} />
}

function ChatView({ data, userId }: { data: ChatPageData; userId: string }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { topic, workspaceId, role, origins } = data
  const conversation = useAIChatConversation(data.message.id, {
    message: data.message,
    turns: data.turns,
  })
  const { message, turns, locked, hasUnsentText } = conversation
  const navigationBlocked = conversation.generating
  useNavigationLock(navigationBlocked)
  const [pendingPath, setPendingPath] = useState<string | null>(null)
  const [messageExpanded, setMessageExpanded] = useState(false)

  // The node's own title/content editor is separate from the chat draft above:
  // its buffer, dirty/saving state and save/cancel never touch `conversation`'s
  // unsent chat text, and vice versa.
  const [nodeEditing, setNodeEditing] = useState(false)
  const [nodeValue, setNodeValue] = useState<TopicMessageInput>({ title: '', content: '' })
  const [nodeSavedValue, setNodeSavedValue] = useState<TopicMessageInput>({
    title: '',
    content: '',
  })
  const topRef = useRef<HTMLElement>(null)
  const [nodeNotice, setNodeNotice] = useState<string | null>(null)
  const [nodeEditorState, setNodeEditorState] = useState({ dirty: false, saving: false })

  const isOwn = message.created_by === userId
  // Starting or saving a node edit is blocked while the chat itself is busy, to
  // avoid a node save racing a chat submission/retry (and vice versa).
  const chatBusy = conversation.draftReadOnly
  const blocksLeaving = hasUnsentText || nodeEditorState.dirty || nodeEditorState.saving

  function startNodeEdit() {
    if (chatBusy) return
    const saved: TopicMessageInput = { title: message.title, content: message.content }
    setNodeSavedValue(saved)
    setNodeValue(saved)
    setNodeEditorState({ dirty: false, saving: false })
    setNodeNotice(null)
    setNodeEditing(true)
  }

  function summarizeConversation() {
    if (!nodeEditing) startNodeEdit()
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  function cancelNodeEdit() {
    setNodeNotice(null)
    setNodeEditing(false)
    setNodeEditorState({ dirty: false, saving: false })
  }

  async function saveNodeEdit(input: TopicMessageInput) {
    setNodeNotice(null)
    await updateTopicMessage(message.id, input)
    // Reflect the successful save immediately; a later refresh failure must
    // not turn this acknowledged save into a reported failure.
    conversation.applyMessageUpdate(input)
    setNodeEditing(false)
    // The composer unmounts on success without reporting a final dirty:false,
    // so clear it here to avoid the leave-guard thinking edits are unsaved.
    setNodeEditorState({ dirty: false, saving: false })
  }

  // After a failed save the buffer stays as is; only the node's status is re-read.
  async function recoverNodeEdit() {
    setNodeNotice(null)
    const result = await conversation.recoverMessage()
    if (result === 'unavailable') setNodeNotice(t('messages.editUnavailable'))
    else if (result === 'failed') setNodeNotice(t('messages.editRecoveryFailed'))
  }

  useEffect(() => {
    if (!blocksLeaving) return

    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = ''
    }

    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [blocksLeaving])

  // Plain clicks on this page's links ask before discarding unsent text or edits.
  function guardNavigation(event: MouseEvent<HTMLAnchorElement>, path: string) {
    if (
      !blocksLeaving ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return
    }

    event.preventDefault()
    setPendingPath(path)
  }

  const originPath = (id: string) =>
    `/${role}?workspace=${workspaceId}&topic=${topic.id}&message=${id}`
  const topicPath = `/${role}?workspace=${workspaceId}&topic=${topic.id}&message=${message.id}`

  const backLink = (
    <AppLink
      to={topicPath}
      onClick={(event) => {
        if (navigationBlocked) event.preventDefault()
        else guardNavigation(event, topicPath)
      }}
      aria-disabled={navigationBlocked || undefined}
      tabIndex={navigationBlocked ? -1 : undefined}
      className={`break-words ${navigationBlocked ? 'pointer-events-none opacity-65' : ''}`}>
      {t('aiChat.backToTopic', { topic: topic.title })}
    </AppLink>
  )

  return (
    <section ref={topRef} className='scroll-mt-24 p-4 sm:p-6'>
      <MessageDetailCard
        message={message}
        isOwn={isOwn}
        chatNode={origins.length > 0}
        expanded={messageExpanded}
        onToggle={setMessageExpanded}
        editing={nodeEditing}
        editDisabled={chatBusy}
        onEdit={startNodeEdit}
        editor={
          locked ? (
            <div className='flex flex-col gap-3'>
              <p role='alert' className='text-sm text-red-700'>
                {t('messages.editFrozenHint')}
              </p>
              <TextAreaInput
                label={t('messages.entryTitle')}
                value={nodeValue.title ?? ''}
                onChange={() => {}}
                readOnly
              />
              <TextAreaInput
                label={t('messages.entryContent')}
                value={nodeValue.content}
                onChange={() => {}}
                readOnly
              />
              <div className='flex justify-end'>
                <Button type='button' variant='secondary' onClick={cancelNodeEdit}>
                  {t('messages.cancel')}
                </Button>
              </div>
            </div>
          ) : (
            <WorkspaceMessageComposer
              topicId={topic.id}
              chatMessageId={message.id}
              sources={NO_SOURCES}
              mode='edit'
              value={nodeValue}
              onChange={setNodeValue}
              savedValue={nodeSavedValue}
              disabled={chatBusy}
              onSave={saveNodeEdit}
              onSaveError={() => void recoverNodeEdit()}
              onCancel={cancelNodeEdit}
              onStateChange={setNodeEditorState}
            />
          )
        }
      />

      {nodeEditing && !locked && nodeNotice && (
        <p role='alert' className='mt-3 text-sm text-red-700'>
          {nodeNotice}
        </p>
      )}

      {locked && <p className='mt-3 text-sm text-brand-700'>{t('aiChat.locked')}</p>}

      {origins.length > 0 && (
        <section className='mt-6'>
          <h2 className='font-semibold'>{t('aiChat.originsTitle')}</h2>
          <ul className='mt-2 flex flex-col gap-2'>
            {origins.map(({ source, message: origin }) => (
              <li key={source.source_message_id}>
                <AppLink
                  to={originPath(origin.id)}
                  onClick={(event) => guardNavigation(event, originPath(origin.id))}
                  className='break-words'>
                  {getMessageLabel(origin, t('messages.untitled'))}
                </AppLink>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className='mt-6'>
        <h2 className='font-semibold'>{t('aiChat.conversationTitle')}</h2>

        {turns.length === 0 ? (
          <p className='mt-2 text-brand-700'>{t('aiChat.emptyConversation')}</p>
        ) : (
          <ol className='mt-3 flex flex-col gap-3'>
            {turns.map((turn) => (
              <li
                key={turn.id}
                className={`rounded-2xl border border-brand-200 p-4 ${
                  turn.role === 'user' ? 'ml-6 bg-brand-100 sm:ml-16' : 'mr-6 bg-white sm:mr-16'
                }`}>
                <p className='text-sm font-medium text-brand-700'>
                  {t(turn.role === 'user' ? 'aiChat.roles.user' : 'aiChat.roles.assistant')}
                </p>
                <div className='mt-2 min-w-0'>
                  <MarkdownContent>{turn.content}</MarkdownContent>
                </div>
                {turn.role === 'user' &&
                  turn.reply_status === 'pending' &&
                  !locked &&
                  turn.request_id.toLowerCase() !== conversation.completedId && (
                  <p className='mt-2 text-sm text-brand-700'>
                    {t(conversation.waiting || conversation.generating ? 'aiChat.replyPending' : 'aiChat.replyFailed')}
                  </p>
                )}
                {turn.role === 'user' &&
                  turn.reply_status === 'failed' &&
                  turn.request_id.toLowerCase() !== conversation.completedId && (
                  <p className='mt-2 text-sm text-red-700'>{t('aiChat.replyFailed')}</p>
                )}
              </li>
            ))}
          </ol>
        )}

        {locked ? (
          <div className='mt-4 flex flex-col gap-3'>
            {conversation.unsentText !== '' && (
              <>
                <p role='alert' className='text-sm text-red-700'>
                  {t('aiChat.lockedUnsent')}
                </p>
                <TextAreaInput
                  label={t('aiChat.composerLabel')}
                  value={conversation.unsentText}
                  onChange={() => {}}
                  readOnly
                />
              </>
            )}
            <div className='text-left'>{backLink}</div>
          </div>
        ) : (
          <AIChatComposer
            backLink={backLink}
            value={conversation.draft}
            onChange={conversation.changeDraft}
            onSend={conversation.send}
            onRetry={conversation.retry}
            onRefresh={conversation.refresh}
            onSummarize={summarizeConversation}
            summarizeDisabled={chatBusy || nodeEditorState.saving}
            readOnly={conversation.draftReadOnly}
            canSend={conversation.canSend && !nodeEditorState.saving}
            canRetry={conversation.canRetry && !nodeEditorState.saving}
            generating={conversation.generating}
            waiting={conversation.waiting}
            generationFailed={conversation.generationFailed}
            refreshFailed={conversation.refreshFailed}
            inputError={conversation.inputError}
          />
        )}
      </section>

      {pendingPath !== null && (
        <Dialog title={t('aiChat.discardTitle')} onClose={() => setPendingPath(null)}>
          <p>{t(locked ? 'aiChat.discardLockedHint' : 'aiChat.discardHint')}</p>

          <div className='mt-6 flex flex-wrap justify-end gap-2'>
            <Button type='button' variant='secondary' onClick={() => setPendingPath(null)}>
              {t('messages.keepEditing')}
            </Button>
            <Button
              type='button'
              onClick={() => {
                const path = pendingPath
                setPendingPath(null)
                void navigate(path)
              }}>
              {t('messages.discardChanges')}
            </Button>
          </div>
        </Dialog>
      )}
    </section>
  )
}
