import { getAIChat, getAIChatSources, getAIChatTurns, type AIChat, type AIChatSource, type AIChatTurn } from '@/db/aiChats'
import { getTopicMessages, getAccessibleMessage, type TopicMessage } from '@/db/topicMessages'
import { getWorkspaceParticipants } from '@/db/workspaces'
import type { Topic } from '@/db/topics'
import { useFixedTheme, useWorkspaceTheme, type useThemeCatalog } from '@/db/theme'
import { AppLink } from '@/ui/AppLink'
import { MarkdownContent } from '@/ui/MarkdownContent'
import type { Role } from '@/util/roleRoute'
import { getMessageLabel } from '@/util/messageText'
import { isUuid } from '@/util/uuid'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useParams } from 'react-router'

type ChatPageData = {
  message: TopicMessage
  topic: Topic
  workspaceId: string
  role: Role
  chat: AIChat
  turns: AIChatTurn[]
  origins: { source: AIChatSource; message: TopicMessage }[]
}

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
): Promise<ChatPageData | null> {
  const accessible = await getAccessibleMessage(messageId, signal)
  if (!accessible) return null

  const chat = await getAIChat(messageId, signal)
  if (!chat) return null

  const workspace = await getWorkspaceParticipants(accessible.topic.workspace_id, signal)
  if (!workspace) return null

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
  userId,
  themes,
}: {
  userId: string
  themes: ReturnType<typeof useThemeCatalog>
}) {
  const { t } = useTranslation()
  const { messageId } = useParams<{ messageId: string }>()
  const [state, setState] = useState<ChatState>({ status: 'loading' })
  const readyData = state.status === 'ready' ? state.data : null

  // Uses the viewer's saved theme for the chat's workspace; skipped until loaded.
  useWorkspaceTheme(
    themes,
    userId,
    readyData?.workspaceId ?? '',
    readyData?.role ?? 'client',
  )
  // Signed-in fallback until the chat's workspace theme takes over.
  useFixedTheme(themes, readyData ? null : 'signed_in')

  useEffect(() => {
    const controller = new AbortController()

    async function load() {
      setState({ status: 'loading' })

      if (!messageId || !isUuid(messageId)) {
        setState({ status: 'unavailable' })
        return
      }

      try {
        const data = await loadChatPage(messageId, userId, controller.signal)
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

  const { message, topic, workspaceId, role, chat, turns, origins } = state.data
  const locked = message.status !== 'draft'
  const topicPath = `/${role}?workspace=${workspaceId}&topic=${topic.id}&message=${message.id}`

  return (
    <section className='p-4 pt-0'>
      <AppLink to={topicPath} className='inline-block break-words'>
        {t('aiChat.backToTopic', { topic: topic.title })}
      </AppLink>

      <article className='mt-6 rounded-2xl border border-brand-200 bg-white p-5'>
        <h1 className='break-words text-lg font-semibold'>
          {getMessageLabel(message, t('messages.untitled'))}
        </h1>

        <div className='mt-3'>
          <MarkdownContent>{message.content}</MarkdownContent>
        </div>

        {locked && <p className='mt-3 text-sm text-brand-700'>{t('aiChat.locked')}</p>}
      </article>

      {chat.opening_instructions.trim() !== '' && (
        <section className='mt-6'>
          <h2 className='font-semibold'>{t('aiChat.openingInstructionsTitle')}</h2>
          <p className='mt-2 whitespace-pre-wrap break-words text-brand-800'>
            {chat.opening_instructions}
          </p>
        </section>
      )}

      {origins.length > 0 && (
        <section className='mt-6'>
          <h2 className='font-semibold'>{t('aiChat.originsTitle')}</h2>
          <ul className='mt-2 flex flex-col gap-2'>
            {origins.map(({ source, message: origin }) => (
              <li key={source.source_message_id}>
                <AppLink
                  to={`/${role}?workspace=${workspaceId}&topic=${topic.id}&message=${origin.id}`}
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
                className='rounded-2xl border border-brand-200 bg-white p-4'>
                <p className='text-sm font-medium text-brand-700'>
                  {t(turn.role === 'user' ? 'aiChat.roles.user' : 'aiChat.roles.assistant')}
                </p>
                <div className='mt-2 min-w-0'>
                  <MarkdownContent>{turn.content}</MarkdownContent>
                </div>
                {turn.role === 'user' && turn.reply_status === 'pending' && !locked && (
                  <p className='mt-2 text-sm text-brand-700'>{t('aiChat.replyPending')}</p>
                )}
                {turn.role === 'user' && turn.reply_status === 'failed' && (
                  <p className='mt-2 text-sm text-red-700'>{t('aiChat.replyFailed')}</p>
                )}
              </li>
            ))}
          </ol>
        )}
      </section>
    </section>
  )
}
