import type { ReactNode } from 'react'

type CheckboxPillProps = {
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
  children: ReactNode
}

export function CheckboxPill({ checked, onChange, disabled = false, children }: CheckboxPillProps) {
  return (
    <label
      className={`inline-flex items-center gap-2 rounded-full border border-brand-200 bg-brand-50 px-3 py-2 text-sm text-brand-800 ${
        disabled ? 'cursor-default opacity-65' : 'cursor-pointer hover:bg-brand-100'
      }`}>
      <input
        type='checkbox'
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className='h-4 w-4 shrink-0 cursor-pointer accent-brand-700 disabled:cursor-default'
      />

      <span>{children}</span>
    </label>
  )
}
