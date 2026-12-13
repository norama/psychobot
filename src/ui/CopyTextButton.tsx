import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from './Button'
import { CopyIcon } from './icons/CopyIcon'

type CopyTextButtonProps = {
  text: string | (() => string)
  variant?: 'secondary' | 'quiet'
  icon?: ReactNode
  label?: string
  copiedMessage?: string
  errorMessage?: string
}

export function CopyTextButton({
  text,
  variant = 'secondary',
  icon = <CopyIcon />,
  label,
  copiedMessage,
  errorMessage,
}: CopyTextButtonProps) {
  const { t } = useTranslation()
  const [status, setStatus] = useState<'idle' | 'copying' | 'copied' | 'error'>('idle')
  const resetTimerRef = useRef<number | undefined>(undefined)

  useEffect(() => () => window.clearTimeout(resetTimerRef.current), [])

  async function copyText() {
    if (status === 'copying') return

    window.clearTimeout(resetTimerRef.current)
    setStatus('copying')

    try {
      await navigator.clipboard.writeText(typeof text === 'function' ? text() : text)
      setStatus('copied')

      resetTimerRef.current = window.setTimeout(() => setStatus('idle'), 2000)
    } catch (error) {
      console.error('Failed to copy text', error)
      setStatus('error')
    }
  }

  const buttonLabel = label ?? t('common.copyText')
  const feedback =
    status === 'copied'
      ? (copiedMessage ?? t('common.textCopied'))
      : status === 'error'
        ? (errorMessage ?? t('common.copyTextFailed'))
        : null

  return (
    <div className='relative inline-flex'>
      <Button
        type='button'
        variant={variant}
        className='inline-flex h-10 w-10 items-center justify-center p-2'
        title={buttonLabel}
        aria-label={buttonLabel}
        disabled={status === 'copying'}
        onClick={() => void copyText()}
        onBlur={() => {
          if (status !== 'copying') setStatus('idle')
        }}>
        {icon}
      </Button>

      {feedback && (
        <span
          role={status === 'error' ? 'alert' : 'status'}
          className='absolute top-full right-0 z-10 mt-2 w-max max-w-64 rounded-lg border border-brand-200 bg-white px-3 py-2 text-sm shadow-sm'>
          {feedback}
        </span>
      )}
    </div>
  )
}
