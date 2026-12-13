import type { TopicMessageInput } from '@/db/topicMessages'
import { Button } from '@/ui/Button'
import { TextAreaInput } from '@/ui/TextAreaInput'
import { useEffect, useId, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

export type PreparationEntryComposerProps = {
  value: TopicMessageInput
  onChange: (value: TopicMessageInput) => void
  savedValue?: TopicMessageInput
  titleLabel?: string
  contentLabel?: string
  onSave: (input: TopicMessageInput) => Promise<void>
  onSaveError?: (error: unknown) => void
  onStateChange: (state: { dirty: boolean; saving: boolean }) => void
  onCancel?: () => void
  mode?: 'create' | 'edit'
  actions?: ReactNode
  disabled?: boolean
  afterActions?: ReactNode
}

export function PreparationEntryComposer({
  value,
  onChange,
  savedValue,
  titleLabel,
  contentLabel,
  onSave,
  onSaveError,
  onStateChange,
  onCancel,
  mode = 'create',
  actions,
  disabled = false,
  afterActions,
}: PreparationEntryComposerProps) {
  const { t } = useTranslation()
  const id = useId()
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)

  const title = value.title ?? ''
  const savedTitle = mode === 'edit' ? (savedValue?.title ?? '') : ''
  const savedContent = mode === 'edit' ? (savedValue?.content ?? '') : ''
  const dirty = title !== savedTitle || value.content !== savedContent

  const busy = saving || disabled

  useEffect(() => {
    onStateChange({ dirty, saving })
  }, [dirty, saving, onStateChange])

  useEffect(() => {
    if (!dirty && !saving) return

    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = ''
    }

    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [dirty, saving])

  async function handleSave() {
    if (busy || !value.content.trim()) return

    setSaving(true)
    setFailed(false)

    try {
      await onSave({
        title: title.trim() || null,
        content: value.content.trim(),
      })
    } catch (error) {
      console.error('Failed to save preparation entry', error)
      setFailed(true)
      // Recovery is best effort and must never replace the original save error.
      try {
        onSaveError?.(error)
      } catch (recoveryError) {
        console.error('Failed to start recovery after save error', recoveryError)
      }
    } finally {
      setSaving(false)
    }
  }

  const fieldClass = 'mt-1 block w-full rounded-lg border border-brand-300 bg-white px-3 py-2'

  return (
    <form
      className='mt-6'
      onSubmit={(event) => {
        event.preventDefault()
        void handleSave()
      }}>
      <fieldset disabled={busy} className='space-y-3'>
        <div>
          <label htmlFor={`${id}-title`} className='text-sm font-medium'>
            {titleLabel ?? t('messages.entryTitle')}
          </label>
          <input
            id={`${id}-title`}
            value={title}
            onChange={(event) => onChange({ ...value, title: event.target.value })}
            className={fieldClass}
          />
        </div>

        <TextAreaInput
          id={`${id}-content`}
          label={contentLabel ?? t('messages.entryContent')}
          required
          disabled={busy}
          value={value.content}
          onChange={(content) => onChange({ ...value, content })}
        />

        {failed && (
          <p role='alert' className='text-sm'>
            {t('messages.saveFailed')}
          </p>
        )}

        <div className='flex flex-wrap justify-end gap-2'>
          {actions}
          {onCancel && (
            <Button type='button' variant='secondary' onClick={onCancel}>
              {t('messages.cancel')}
            </Button>
          )}

          <Button
            type='submit'
            disabled={busy || !value.content.trim()}
            pending={saving}
            pendingLabel={t('messages.saving')}>
            {t('messages.save')}
          </Button>
        </div>
        {afterActions}
      </fieldset>
    </form>
  )
}
