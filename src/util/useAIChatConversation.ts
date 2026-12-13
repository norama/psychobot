import { generateAIChatReply, getAIChatTurns, type AIChatTurn } from '@/db/aiChats'
import { getAccessibleMessage, type TopicMessage, type TopicMessageInput } from '@/db/topicMessages'
import { useCallback, useEffect, useRef, useState } from 'react'

// Matches the backend limit, which counts UTF-16 code units.
export const AI_CHAT_MESSAGE_MAX_LENGTH = 20_000

const POLL_INTERVAL_MS = 4000

type Request = { requestId: string; content: string }
type UserTurn = Extract<AIChatTurn, { role: 'user' }>

function normalizeTurns(turns: AIChatTurn[]) {
  const byId = new Map(turns.map((turn) => [turn.id, turn]))
  return [...byId.values()].sort((a, b) => a.position - b.position)
}

function findUnanswered(turns: AIChatTurn[], completedId: string | null): UserTurn | null {
  for (const turn of turns) {
    if (
      turn.role === 'user' &&
      turn.request_id.toLowerCase() !== completedId &&
      (turn.reply_status === 'pending' || turn.reply_status === 'failed')
    ) {
      return turn
    }
  }
  return null
}

function parseTime(value: string | null) {
  const time = value === null ? NaN : Date.parse(value)
  return Number.isFinite(time) ? time : 0
}

// Owns the saved conversation, the unsent draft and every explicit generation
// request of one chat. Mount it keyed by account and chat so that async results
// can never cross over to another chat. Generation runs only from send/retry.
export function useAIChatConversation(
  chatId: string,
  initial: { message: TopicMessage; turns: AIChatTurn[] },
) {
  const [message, setMessage] = useState(initial.message)
  const [turns, setTurns] = useState(() => normalizeTurns(initial.turns))
  const [draft, setDraft] = useState('')
  const [submission, setSubmission] = useState<Request | null>(null)
  const [busy, setBusy] = useState<{ requestId: string; until: number } | null>(null)
  const [generating, setGenerating] = useState(false)
  const [failedRequestId, setFailedRequestId] = useState<string | null>(null)
  // A completion acknowledged by the backend outranks stale saved rows until a refresh succeeds.
  const [completedId, setCompletedId] = useState<string | null>(null)
  const [refreshFailed, setRefreshFailed] = useState(false)
  const [inputError, setInputError] = useState<'blank' | 'tooLong' | null>(null)
  const [now, setNow] = useState(() => Date.now())

  const controllerRef = useRef<AbortController | null>(null)
  const inFlightRef = useRef(false)
  const refreshingRef = useRef(false)
  const refreshSeqRef = useRef(0)
  // Coordinates ordinary refreshes, node recovery reads and acknowledged node
  // saves: each bumps this before writing `message`, so a write only applies
  // if no newer one has started meanwhile (an older read cannot win).
  const messageSeqRef = useRef(0)
  const submissionRef = useRef<Request | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    controllerRef.current = controller
    return () => controller.abort()
  }, [])

  const locked = message.status !== 'draft'
  const unanswered = findUnanswered(turns, completedId)

  const active: Request | null = unanswered
    ? { requestId: unanswered.request_id, content: unanswered.content }
    : submission

  // A busy result bridges the gap until the saved lease has been loaded.
  const busyUntil = active && busy?.requestId === active.requestId ? busy.until : 0
  let leaseUntil = 0
  if (!unanswered) leaseUntil = busyUntil
  else if (unanswered.reply_status === 'pending') {
    leaseUntil = Math.max(parseTime(unanswered.lease_expires_at), busyUntil)
  }

  const generationFailed =
    !locked && active !== null && failedRequestId === active.requestId

  const waiting = !locked && !generating && leaseUntil > now
  const canRetry = !locked && !generating && !waiting && active !== null
  const canSend =
    !locked &&
    !generating &&
    !refreshFailed &&
    active === null &&
    draft.trim() !== '' &&
    draft.length <= AI_CHAT_MESSAGE_MAX_LENGTH

  const setSubmissionValue = useCallback((value: Request | null) => {
    submissionRef.current = value
    setSubmission(value)
  }, [])

  // A submission is settled once its turn is saved: the draft may then be cleared,
  // but only if the user has not replaced it with other text.
  const settleSubmission = useCallback(
    (requestId: string) => {
      const current = submissionRef.current
      if (!current || current.requestId !== requestId) return
      setSubmissionValue(null)
      setDraft((value) => (value === current.content ? '' : value))
    },
    [setSubmissionValue],
  )

  const refresh = useCallback(async () => {
    const signal = controllerRef.current?.signal
    if (!signal || signal.aborted) return

    const callSeq = ++refreshSeqRef.current
    const messageSeq = ++messageSeqRef.current
    refreshingRef.current = true

    try {
      const [accessible, nextTurns] = await Promise.all([
        getAccessibleMessage(chatId, signal),
        getAIChatTurns(chatId, signal),
      ])
      if (signal.aborted || callSeq !== refreshSeqRef.current) return
      if (!accessible) throw new Error('Chat is no longer accessible')

      const normalized = normalizeTurns(nextTurns)
      // A concurrent node recovery/save may have started after this read: if so,
      // it owns the message state and this older read must not overwrite it.
      if (messageSeq === messageSeqRef.current) setMessage(accessible.message)
      setTurns(normalized)
      setNow(Date.now())
      setRefreshFailed(false)
      setCompletedId(null)

      const pending = submissionRef.current
      if (
        pending &&
        normalized.some(
          (turn) =>
            turn.role === 'user' && turn.request_id.toLowerCase() === pending.requestId,
        )
      ) {
        settleSubmission(pending.requestId)
      }
    } catch (error) {
      if (signal.aborted || callSeq !== refreshSeqRef.current) return
      console.error('Failed to refresh AI chat', error)
      setRefreshFailed(true)
    } finally {
      if (callSeq === refreshSeqRef.current) refreshingRef.current = false
    }
  }, [chatId, settleSubmission])

  // The node's title/content are edited separately from the chat draft. Applying
  // a successful save here reflects it immediately; the following best-effort
  // refresh only reconciles other fields and must never turn an already
  // acknowledged save into a reported failure.
  const applyMessageUpdate = useCallback(
    (input: TopicMessageInput) => {
      // Bumping first means this acknowledged save always wins over any
      // in-flight recovery/refresh read that started earlier.
      messageSeqRef.current++
      setMessage((previous) => ({
        ...previous,
        title: input.title ?? null,
        content: input.content,
      }))
      void refresh()
    },
    [refresh],
  )

  // Re-reads only the node itself after a failed node save, so it can neither
  // touch the turns or chat draft nor mark the chat refresh as failed. Never writes.
  const recoverMessage = useCallback(async (): Promise<'ok' | 'unavailable' | 'failed' | 'stale'> => {
    const signal = controllerRef.current?.signal
    if (!signal || signal.aborted) return 'stale'

    const seq = ++messageSeqRef.current

    try {
      const accessible = await getAccessibleMessage(chatId, signal)
      if (signal.aborted || seq !== messageSeqRef.current) return 'stale'
      if (!accessible) return 'unavailable'

      setMessage(accessible.message)
      return 'ok'
    } catch (error) {
      if (signal.aborted || seq !== messageSeqRef.current) return 'stale'
      console.error('Failed to refresh chat message after a failed save', error)
      return 'failed'
    }
  }, [chatId])

  const run = useCallback(
    async (request: Request) => {
      if (inFlightRef.current) return
      inFlightRef.current = true
      setGenerating(true)
      setFailedRequestId(null)
      setInputError(null)

      const signal = controllerRef.current?.signal

      try {
        const reply = await generateAIChatReply({
          chatMessageId: chatId,
          requestId: request.requestId,
          content: request.content,
        })
        if (signal?.aborted) return

        if (reply.status === 'busy') {
          setBusy({
            requestId: request.requestId,
            until: Date.parse(reply.lease_expires_at),
          })
        } else {
          setCompletedId(request.requestId.toLowerCase())
          settleSubmission(request.requestId)
        }
      } catch (error) {
        if (signal?.aborted) return
        console.error('Failed to generate AI chat reply', error)
        setFailedRequestId(request.requestId)
      } finally {
        inFlightRef.current = false
        if (!signal?.aborted) setGenerating(false)
      }

      // Reconcile with saved state; a failed refresh never invalidates the result.
      await refresh()
    },
    [chatId, refresh, settleSubmission],
  )

  function changeDraft(value: string) {
    if (generating || submission !== null) return
    setInputError(null)
    setDraft(value)
  }

  function send() {
    if (inFlightRef.current || locked || refreshFailed || active !== null) return

    if (draft.trim() === '') {
      setInputError('blank')
      return
    }
    if (draft.length > AI_CHAT_MESSAGE_MAX_LENGTH) {
      setInputError('tooLong')
      return
    }

    const request = { requestId: crypto.randomUUID(), content: draft }
    setSubmissionValue(request)
    void run(request)
  }

  // Reuses the saved or unconfirmed request's ID and text unchanged.
  function retry() {
    if (inFlightRef.current || !canRetry || active === null) return
    void run(active)
  }

  // Poll read-only status only while another attempt holds an active lease.
  useEffect(() => {
    if (!waiting) return

    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible' && !refreshingRef.current) void refresh()
    }, POLL_INTERVAL_MS)
    return () => window.clearInterval(id)
  }, [waiting, refresh])

  // Re-evaluate once the lease expires so that retry becomes available.
  useEffect(() => {
    const delay = leaseUntil - Date.now()
    if (locked || delay <= 0) return

    const id = window.setTimeout(() => {
      setNow(Date.now())
      void refresh()
    }, delay + 250)
    return () => window.clearTimeout(id)
  }, [leaseUntil, locked, refresh])

  useEffect(() => {
    function refreshOnReturn() {
      if (document.visibilityState === 'visible' && !inFlightRef.current) void refresh()
    }

    window.addEventListener('focus', refreshOnReturn)
    document.addEventListener('visibilitychange', refreshOnReturn)
    return () => {
      window.removeEventListener('focus', refreshOnReturn)
      document.removeEventListener('visibilitychange', refreshOnReturn)
    }
  }, [refresh])

  return {
    message,
    applyMessageUpdate,
    recoverMessage,
    turns,
    locked,
    draft,
    changeDraft,
    draftReadOnly: generating || submission !== null,
    send,
    retry,
    refresh: () => void refresh(),
    canSend,
    canRetry,
    generating,
    waiting,
    generationFailed,
    completedId,
    unsentText: submission?.content ?? draft,
    refreshFailed,
    inputError,
    hasUnsentText: (draft !== '' || submission !== null || generating),
  }
}
