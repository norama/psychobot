import type { TopicMessage } from '@/db/topicMessages'
import { CopyTextButton } from '@/ui/CopyTextButton'
import { CopyLinkIcon } from '@/ui/icons/CopyLinkIcon'
import { getMessageLabel } from '@/util/messageText'
import { getMessageUrl } from '@/util/messageUrl'
import { useTranslation } from 'react-i18next'

type CopyMessageLinkButtonProps = {
  message: TopicMessage
  variant?: 'secondary' | 'quiet'
}

export function CopyMessageLinkButton({
  message,
  variant = 'secondary',
}: CopyMessageLinkButtonProps) {
  const { t } = useTranslation()

  function getLinkText() {
    const url = getMessageUrl(message.id)
    const label = getMessageLabel(message, t('messages.openMessage'))

    // Escape Markdown formatting characters in the title.
    const escapedLabel = ['\\', '`', '*', '_', '[', ']', '<', '>', '~'].reduce(
      (text, character) => text.replaceAll(character, `\\${character}`),
      label.replaceAll('\r', ' ').replaceAll('\n', ' '),
    )

    return `[${escapedLabel}](${url})`
  }

  return (
    <CopyTextButton
      text={getLinkText}
      variant={variant}
      icon={<CopyLinkIcon />}
      label={t('messages.copyLink')}
      copiedMessage={t('messages.linkCopied')}
      errorMessage={t('messages.copyLinkFailed')}
    />
  )
}
