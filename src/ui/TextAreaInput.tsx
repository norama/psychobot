import { CopyTextButton } from './CopyTextButton'
import { useId, useRef, type TextareaHTMLAttributes } from 'react'
import { useTranslation } from 'react-i18next'

type TextAreaInputProps = Omit<
  TextareaHTMLAttributes<HTMLTextAreaElement>,
  'value' | 'defaultValue' | 'onChange' | 'children'
> & {
  label: string
  value: string
  onChange: (value: string) => void
}

export function TextAreaInput({
  label,
  value,
  onChange,
  id,
  disabled,
  readOnly,
  rows = 4,
  className = 'min-h-32 max-h-[60vh]',
  ...props
}: TextAreaInputProps) {
  const { t } = useTranslation()
  const generatedId = useId()
  const fieldId = id ?? generatedId
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  function clearText() {
    onChange('')
    textareaRef.current?.focus()
  }

  return (
    <div className='min-w-0'>
      <div className='flex min-h-8 items-center justify-between gap-2'>
        <label htmlFor={fieldId} className='text-sm font-medium'>
          {label}
        </label>

        {value.length > 0 && readOnly && <CopyTextButton text={value} variant='quiet' />}

        {value.length > 0 && !readOnly && (
          <button
            type='button'
            disabled={disabled}
            onClick={clearText}
            title={t('common.clearText')}
            aria-label={`${t('common.clearText')}: ${label}`}
            className='inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-brand-700 enabled:hover:bg-brand-100 disabled:cursor-default disabled:opacity-65'>
            <span aria-hidden='true' className='text-2xl leading-none'>
              ×
            </span>
          </button>
        )}
      </div>

      <textarea
        {...props}
        ref={textareaRef}
        id={fieldId}
        rows={rows}
        value={value}
        disabled={disabled}
        readOnly={readOnly}
        tabIndex={readOnly ? -1 : props.tabIndex}
        onChange={(event) => onChange(event.target.value)}
        className={`mt-1 block w-full resize-y overflow-y-auto rounded-lg border px-3 py-2 field-sizing-content ${
          readOnly
            ? 'pointer-events-none border-brand-200 bg-brand-50 text-brand-800'
            : 'border-brand-300 bg-white'
        } ${className}`}
      />
    </div>
  )
}
