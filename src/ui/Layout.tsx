import type { ReactNode } from 'react'
import { createContext, useContext, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { LanguageSelector } from './LanguageSelector'
import logoUrl from './psychobot.svg'

type HeaderSlots = { menus: HTMLElement | null; details: HTMLElement | null }

const HeaderSlotContext = createContext<HeaderSlots>({ menus: null, details: null })

const NavigationLockContext = createContext<(locked: boolean) => void>(() => {})

// While locked, the header's home link is disabled (e.g. during a server request).
export function useNavigationLock(locked: boolean) {
  const setLocked = useContext(NavigationLockContext)

  useEffect(() => {
    if (!locked) return
    setLocked(true)
    return () => setLocked(false)
  }, [locked, setLocked])
}

// Renders its children into the header row, before the account actions.
export function HeaderMenus({ children }: { children: ReactNode }) {
  const { menus } = useContext(HeaderSlotContext)
  return menus ? createPortal(children, menus) : null
}

// Renders its children into the second header row, under the menus.
export function HeaderDetails({ children }: { children: ReactNode }) {
  const { details } = useContext(HeaderSlotContext)
  return details ? createPortal(children, details) : null
}

export function Layout({
  children,
  actions,
  roleLabel,
  narrow = true,
  wideHeader = !narrow,
  homeTo,
}: {
  children: ReactNode
  actions?: ReactNode
  roleLabel?: string
  // Workspace screens (with their chat) need the full available width;
  // every other screen stays narrow and readable.
  narrow?: boolean
  wideHeader?: boolean
  // Overrides the logo's destination. Undefined keeps the default '/',
  // which may restore a remembered private workspace. Null disables the
  // link, for contexts where that restoration would be unsafe (e.g. while
  // a shared workspace's membership is still unresolved or unavailable).
  homeTo?: string | null
}) {
  const { t } = useTranslation()
  const appName = t('app.name')
  const suffix = appName.endsWith('Bot') ? 'Bot' : ''
  const [menus, setMenus] = useState<HTMLDivElement | null>(null)
  const [details, setDetails] = useState<HTMLDivElement | null>(null)
  const [navigationLocked, setNavigationLocked] = useState(false)
  const homeDisabled = navigationLocked || homeTo === null
  return (
    <NavigationLockContext.Provider value={setNavigationLocked}>
    <HeaderSlotContext.Provider value={{ menus, details }}>
      <div className='min-h-screen bg-brand-50 text-brand-950'>
        <div className={`mx-auto w-[calc(100%-2rem)] pb-8 ${wideHeader ? '' : 'max-w-[42rem]'}`}>
          <header className='sticky top-0 z-20 mb-4 bg-brand-50 py-4'>
            <div className='flex min-h-10 items-center justify-between gap-4 max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:gap-x-2 max-sm:gap-y-0'>
              <Link
                className={`inline-flex flex-wrap items-center gap-x-2 font-bold text-brand-900 no-underline ${
                  homeDisabled ? 'pointer-events-none opacity-65' : ''
                }`}
                to={homeTo === null ? '#' : (homeTo ?? '/')}
                aria-disabled={homeDisabled || undefined}
                tabIndex={homeDisabled ? -1 : undefined}
                onClick={(event) => {
                  if (homeDisabled) event.preventDefault()
                }}>
                <span className='inline-flex items-center gap-1 text-lg'>
                  <img src={logoUrl} alt='' width={32} height={32} />
                  <span className='text-[#11645D]'>
                    {appName.slice(0, appName.length - suffix.length)}<span className='text-[#96452C]'>{suffix}</span>
                  </span>
                </span>
                {roleLabel && <span>{roleLabel}</span>}
              </Link>
              <div className='relative sm:hidden'>
                <LanguageSelector />
              </div>
              <div className='relative ml-auto flex flex-wrap items-center justify-end gap-2 max-sm:col-span-2 max-sm:w-full max-sm:gap-1 max-sm:[&_summary]:mt-2'>
                <div ref={setMenus} className='contents' />
                <div className='hidden sm:block'>
                  <LanguageSelector />
                </div>
                {actions}
              </div>
            </div>
            <div ref={setDetails} className='mt-3' />
          </header>
          <main
            className={`overflow-hidden rounded-2xl border border-brand-200 bg-white ${
              narrow ? 'mx-auto max-w-[42rem] p-6 sm:p-10' : ''
            }`}>
            {children}
          </main>
        </div>
      </div>
    </HeaderSlotContext.Provider>
    </NavigationLockContext.Provider>
  )
}
