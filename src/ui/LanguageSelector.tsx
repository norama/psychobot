import { selectLanguage } from '@/i18n'
import { useTranslation } from 'react-i18next'
import { Menu } from './Menu'

const languages = { cs: 'Čeština', en: 'English' }

export function LanguageSelector() {
  const { t, i18n } = useTranslation()
  const current = i18n.resolvedLanguage === 'en' ? 'en' : 'cs'

  return (
    <Menu compact label={languages[current]} ariaLabel={`${t('app.language')}: ${languages[current]}`}>
      <div role='group' aria-label={t('app.language')}>
        {Object.entries(languages).map(([code, name]) => (
          <button
            key={code}
            type='button'
            lang={code}
            aria-pressed={current === code}
            className='w-full cursor-pointer rounded-lg px-3 py-2 text-left text-sm hover:bg-brand-50 aria-pressed:font-semibold'
            onClick={(event) => {
              const menu = event.currentTarget.closest('details')
              if (menu) {
                menu.open = false
                menu.querySelector('summary')?.focus()
              }
              selectLanguage(code)
            }}>
            {name}
          </button>
        ))}
      </div>
    </Menu>
  )
}
