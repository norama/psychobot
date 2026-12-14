import type { TopicMessage } from '@/db/topicMessages'
import { CheckboxPill } from '@/ui/CheckboxPill'
import { useMessageAIAssistant } from '@/util/useMessageAIAssistant'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { MessageAIAssistance } from './MessageAIAssistance'
import { MessageProposalDialog } from './MessageProposalDialog'
import {
  PreparationEntryComposer,
  type PreparationEntryComposerProps,
} from './PreparationEntryComposer'

type WorkspaceMessageComposerProps = Omit<PreparationEntryComposerProps, 'afterActions'> & {
  topicId: string
  chatMessageId?: string
  sources: Pick<TopicMessage, 'id' | 'title' | 'content'>[]
  // True while AI instructions, a pending generation or a proposal exist.
  onAIWorkChange?: (active: boolean) => void
}

export function WorkspaceMessageComposer({
  topicId,
  chatMessageId,
  sources,
  value,
  onChange,
  actions,
  disabled = false,
  onAIWorkChange,
  ...composerProps
}: WorkspaceMessageComposerProps) {
  const { t } = useTranslation()
  const assistant = useMessageAIAssistant({
    topicId,
    sources,
    value,
    onChange,
    disabled,
    chatMessageId,
  })

  const aiWork =
    assistant.instructions.trim().length > 0 || assistant.generating || assistant.proposal !== null

  useEffect(() => {
    onAIWorkChange?.(aiWork)
  }, [aiWork, onAIWorkChange])

  useEffect(() => () => onAIWorkChange?.(false), [onAIWorkChange])

  return (
    <>
      {actions && (
        <fieldset disabled={assistant.busy} className='mt-2 flex min-w-0 justify-end'>
          {actions}
        </fieldset>
      )}
      <PreparationEntryComposer
        {...composerProps}
        value={value}
        onChange={onChange}
        disabled={assistant.busy}
        afterActions={
          assistant.enabled ? (
            <MessageAIAssistance sources={sources} assistant={assistant} />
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
          currentContent={value.content}
          proposal={assistant.proposal}
          disabled={assistant.disabled || assistant.generating}
          onClose={assistant.closeProposal}
          onAccept={assistant.acceptProposal}
        />
      )}
    </>
  )
}
