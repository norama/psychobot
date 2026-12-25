import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'

export function Menu({ label, children, compact = false, ariaLabel }: {
  label: string
  children: ReactNode
  compact?: boolean
  ariaLabel?: string
}) {
  const ref = useRef<HTMLDetailsElement>(null)

  useEffect(() => {
    function closeOnOutsidePointer(event: PointerEvent) {
      const details = ref.current
      if (details?.open && !details.contains(event.target as Node)) details.open = false
    }
    document.addEventListener('pointerdown', closeOnOutsidePointer)
    return () => document.removeEventListener('pointerdown', closeOnOutsidePointer)
  }, [])

  return (
    <details ref={ref} className={compact ? 'relative' : 'sm:relative'}>
      <summary aria-label={ariaLabel} className='cursor-pointer list-none rounded-lg border border-brand-200 bg-white px-4 py-2 max-sm:px-2 text-sm font-semibold text-brand-900'>
        {label}
      </summary>
      <div
        className={`absolute right-0 z-10 mt-2 flex flex-col rounded-xl border border-brand-200 bg-white shadow-lg ${
          compact ? 'min-w-full p-1' : 'min-w-[14rem] gap-3 p-4 max-sm:w-full max-sm:min-w-0 max-sm:break-words'
        }`}>
        {children}
      </div>
    </details>
  )
}
