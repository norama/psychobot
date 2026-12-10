import type { ButtonHTMLAttributes, ReactNode } from 'react'

type PillButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'> & {
  children: ReactNode
}

export function PillButton({ className = '', disabled = false, children, ...props }: PillButtonProps) {
  return (
    <button
      type='button'
      disabled={disabled}
      className={`inline-flex max-w-full items-center gap-2 rounded-full border border-brand-200 bg-brand-50 px-3 py-2 text-left text-sm text-brand-800 ${
        disabled ? 'cursor-default opacity-65' : 'cursor-pointer hover:bg-brand-100'
      } ${className}`.trim()}
      {...props}>
      {children}
    </button>
  )
}
