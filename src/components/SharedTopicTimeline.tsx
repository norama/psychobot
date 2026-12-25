import { getSharedTopicMessages, type SharedTopicMessage } from '@/db/topicMessages'
import { Button } from '@/ui/Button'
import { useMessageRead } from '@/util/useMessageRead'
import { useMessageRoute } from '@/util/useMessageRoute'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SharedMessageCard } from './SharedMessageCard'

type TimelineState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; messages: SharedTopicMessage[] }

type SharedTopicTimelineProps = {
  topicId: string
  userId: string
  therapistId: string
  clientId: string
  therapistName: string | null
  clientName: string | null
}

// Mount with a key that includes the workspace, topic and account so no state
// from a previous selection can ever be shown.
export function SharedTopicTimeline({
  topicId,
  userId,
  therapistId,
  clientId,
  therapistName,
  clientName,
}: SharedTopicTimelineProps) {
  const { t } = useTranslation()
  const { messageId, chooseMessage } = useMessageRoute()
  const [state, setState] = useState<TimelineState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    async function load() {
      try {
        const messages = await getSharedTopicMessages(topicId, controller.signal)
        if (controller.signal.aborted) return
        setState({ status: 'ready', messages })
      } catch (error) {
        if (controller.signal.aborted) return
        console.error('Failed to load shared messages', error)
        setState({ status: 'error' })
      }
    }

    void load()
    return () => controller.abort()
  }, [topicId, attempt])

  function refresh() {
    setState({ status: 'loading' })
    setAttempt((value) => value + 1)
  }

  // Resolved only against the loaded shared messages of this topic.
  const selected = useMemo(
    () =>
      state.status === 'ready' && messageId
        ? (state.messages.find((message) => message.id === messageId) ?? null)
        : null,
    [state, messageId],
  )

  const readTarget = useMemo(
    () =>
      selected
        ? {
            id: selected.id,
            topic_id: selected.topic_id,
            title: selected.title,
            content: selected.content,
            created_by: selected.created_by,
            read_at: selected.read_at,
            shared_at: selected.shared_at,
            status: 'shared' as const,
            created_at: selected.shared_at,
            updated_at: selected.shared_at,
          }
        : null,
    [selected],
  )

  const onRead = useCallback((id: string, readAt: string) => {
    setState((current) =>
      current.status === 'ready'
        ? {
            status: 'ready',
            messages: current.messages.map((message) =>
              message.id === id ? { ...message, read_at: readAt } : message,
            ),
          }
        : current,
    )
  }, [])

  // Failures are logged only; reading is never blocked.
  useMessageRead(readTarget, userId, onRead)

  function authorOf(createdBy: string) {
    if (createdBy === therapistId) return { name: therapistName, role: 'therapist' as const }
    if (createdBy === clientId) return { name: clientName, role: 'client' as const }
    return { name: null, role: null }
  }

  return (
    <div className='mt-6'>
      {state.status === 'loading' && (
        <p role='status' className='mt-4'>
          {t('shared.timelineLoading')}
        </p>
      )}

      {state.status === 'error' && (
        <div className='mt-4'>
          <p role='alert'>{t('shared.timelineLoadFailed')}</p>
          <Button className='mt-3' onClick={refresh}>
            {t('shared.retry')}
          </Button>
        </div>
      )}

      {state.status === 'ready' && (
        <>
          {messageId && !selected ? (
            // An unresolved message id (private, nonexistent, malformed, or
            // from another topic) replaces the timeline entirely, so the
            // existence or content of any non-matching message is never
            // revealed through the surrounding list.
            <p role='alert' className='mt-4 text-brand-700'>
              {t('shared.messageUnavailable')}
            </p>
          ) : state.messages.length === 0 ? (
            <p className='mt-4 text-brand-700'>{t('shared.timelineEmpty')}</p>
          ) : (
            <ul className='mt-4 space-y-3'>
              {state.messages.map((message) => {
                const author = authorOf(message.created_by)

                return (
                  <SharedMessageCard
                    key={message.id}
                    message={message}
                    authorName={author.name}
                    authorRole={author.role}
                    isOwn={message.created_by === userId}
                    expanded={message.id === selected?.id}
                    onToggle={() => chooseMessage(message.id === selected?.id ? null : message.id)}
                  />
                )
              })}
            </ul>
          )}
        </>
      )}
    </div>
  )
}
