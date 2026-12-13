import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from './Button'
import { CopyIcon } from './icons/CopyIcon'

type CopyTextButtonProps = {
  text: string
  variant?: 'secondary' | 'quiet'
}

export function CopyTextButton({ text, variant = 'secondary' }: CopyTextButtonProps) {
  const { t } = useTranslation()
  const [status, setStatus] = useState<'idle' | 'copying' | 'copied' | 'error'>('idle')

  async function copyText() {
    if (status === 'copying') return

    setStatus('copying')

    try {
      await navigator.clipboard.writeText(text)
      setStatus('copied')

      window.setTimeout(() => setStatus('idle'), 2000)
    } catch (error) {
      console.error('Failed to copy text', error)
      setStatus('error')
    }
  }

  const feedback =
    status === 'copied'
      ? t('common.textCopied')
      : status === 'error'
        ? t('common.copyTextFailed')
        : null

  return (
    <div className='relative inline-flex'>
      <Button
        type='button'
        variant={variant}
        className='inline-flex h-10 w-10 items-center justify-center p-2'
        title={t('common.copyText')}
        aria-label={t('common.copyText')}
        disabled={status === 'copying'}
        onClick={() => void copyText()}
        onBlur={() => {
          if (status !== 'copying') setStatus('idle')
        }}>
        <CopyIcon />
      </Button>

      {feedback && (
        <span
          role={status === 'error' ? 'alert' : 'status'}
          className='absolute right-0 bottom-full z-10 mb-2 w-max max-w-64 rounded-lg border border-brand-200 bg-white px-3 py-2 text-sm shadow-sm'>
          {feedback}
        </span>
      )}
    </div>
  )
}
