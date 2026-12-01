import { useTranslation } from 'react-i18next'

type SelectAllCheckboxProps = {
  checked: boolean
  disabled?: boolean
  indeterminate?: boolean
  onChange: (checked: boolean) => void
}

export function SelectAllCheckbox({
  checked,
  disabled = false,
  indeterminate = false,
  onChange,
}: SelectAllCheckboxProps) {
  const { t } = useTranslation()

  return (
    <label
      className={`ml-auto flex h-11 w-44 shrink-0 items-center gap-2 rounded-lg text-sm text-brand-700 ${
        disabled ? 'cursor-default' : 'cursor-pointer hover:bg-brand-100'
      }`}>
      <span className='min-w-0 flex-1 whitespace-nowrap text-right'>
        {t(checked ? 'common.clearSelection' : 'common.selectAll')}
      </span>

      <span className='flex h-11 w-10 shrink-0 items-center justify-center'>
        <input
          type='checkbox'
          checked={checked}
          ref={(el) => {
            if (el) el.indeterminate = indeterminate
          }}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
          className='h-5 w-5 cursor-pointer accent-brand-700 disabled:cursor-default'
        />
      </span>
    </label>
  )
}
