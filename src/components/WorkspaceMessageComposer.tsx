import { generateAIMessage, type GeneratedAIMessage } from '@/db/messageAI'
import type { TopicMessage } from '@/db/topicMessages'
import { Button } from '@/ui/Button'
import { CheckboxPill } from '@/ui/CheckboxPill'
import { TextAreaInput } from '@/ui/TextAreaInput'
import { getMessageLabel } from '@/util/messageText'
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MessageProposalDialog } from './MessageProposalDialog'
import {
  PreparationEntryComposer,
  type PreparationEntryComposerProps,
} from './PreparationEntryComposer'

type WorkspaceMessageComposerProps = Omit<PreparationEntryComposerProps, 'afterActions'> & {
  topicId: string
  sources: Pick<TopicMessage, 'id' | 'title' | 'content'>[]
}

export function WorkspaceMessageComposer({
  topicId,
  sources,
  value,
  onChange,
  actions,
  disabled = false,
  ...composerProps
}: WorkspaceMessageComposerProps) {
  const { t } = useTranslation()
  const id = useId()
  const [aiEnabled, setAIEnabled] = useState(false)
  const [instructions, setInstructions] = useState('')
  const [proposal, setProposal] = useState<GeneratedAIMessage | null>(null)
  const [generating, setGenerating] = useState(false)
  const [failed, setFailed] = useState(false)
  const requestRef = useRef<{ cancelled: boolean } | null>(null)

  const busy = disabled || generating || proposal !== null
  const hasMaterial =
    sources.length > 0 || value.content.trim().length > 0 || instructions.trim().length > 0

  useEffect(() => {
    return () => {
      if (requestRef.current) {
        requestRef.current.cancelled = true
      }
    }
  }, [])

  async function handleGenerate() {
    if (!aiEnabled || busy || requestRef.current || !hasMaterial) return

    const request = { cancelled: false }
    requestRef.current = request
    setGenerating(true)
    setFailed(false)

    try {
      const result = await generateAIMessage({
        topicId,
        sourceIds: sources.map((source) => source.id),
        instructions,
        draft: value.content.trim() ? { ...value } : null,
      })

      if (!request.cancelled) {
        setProposal(result)
      }
    } catch {
      if (!request.cancelled) {
        setFailed(true)
      }
    } finally {
      if (requestRef.current === request) {
        requestRef.current = null
      }

      if (!request.cancelled) {
        setGenerating(false)
      }
    }
  }

  function acceptProposal() {
    if (disabled || generating || proposal === null) return

    onChange({ ...value, content: proposal.content })
    setProposal(null)
  }

  return (
    <>
      {actions && (
        <fieldset disabled={busy} className='mt-2 flex min-w-0 justify-end'>
          {actions}
        </fieldset>
      )}
      <PreparationEntryComposer
        {...composerProps}
        value={value}
        onChange={onChange}
        disabled={busy}
        afterActions={
          aiEnabled ? (
            <section
              aria-label={t('messageAI.assistance')}
              aria-busy={generating}
              className='space-y-4 rounded-xl border border-brand-200 bg-brand-50 p-4'>
              <p className='text-sm text-brand-700'>{t('messageAI.help')}</p>

              {sources.length > 0 && (
                <div>
                  <p className='text-sm font-medium'>
                    {t('messageAI.selectedSources', { count: sources.length })}
                  </p>

                  <ul className='mt-2 max-h-32 list-disc space-y-1 overflow-y-auto pl-5 text-sm'>
                    {sources.map((source) => (
                      <li key={source.id} className='break-words'>
                        {getMessageLabel(source, t('messages.untitled'))}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <TextAreaInput
                id={`${id}-instructions`}
                label={t('messageAI.instructions')}
                rows={3}
                maxLength={4000}
                disabled={busy}
                value={instructions}
                onChange={setInstructions}
                placeholder={t('messageAI.instructionsPlaceholder')}
                className='min-h-24 max-h-48'
              />

              {!hasMaterial && (
                <p className='text-sm text-brand-700'>{t('messageAI.noMaterial')}</p>
              )}

              {failed && (
                <p role='alert' className='text-sm'>
                  {t('messageAI.generateFailed')}
                </p>
              )}

              <div className='flex justify-end'>
                <Button
                  type='button'
                  variant='secondary'
                  disabled={busy || !hasMaterial}
                  onClick={() => void handleGenerate()}>
                  {t(generating ? 'messageAI.generating' : 'messageAI.generate')}
                </Button>
              </div>
            </section>
          ) : undefined
        }
        actions={
          <div className='mr-auto self-center'>
            <CheckboxPill checked={aiEnabled} onChange={setAIEnabled} disabled={busy}>
              {t('messageAI.assistance')}
            </CheckboxPill>
          </div>
        }
      />

      {proposal && (
        <MessageProposalDialog
          currentContent={value.content}
          proposal={proposal}
          disabled={disabled || generating}
          onClose={() => setProposal(null)}
          onAccept={acceptProposal}
        />
      )}
    </>
  )
}
