import { selectLanguage } from '@/i18n'
import { useTranslation } from 'react-i18next'

export function LanguageSelector() {
  const { t, i18n } = useTranslation()

  return (
    <select
      className='cursor-pointer rounded-lg border border-brand-200 bg-white px-2 py-2 text-sm text-brand-900 hover:bg-brand-50'
      aria-label={t('app.language')}
      value={i18n.resolvedLanguage}
      onChange={(event) => selectLanguage(event.target.value)}>
      <option lang='cs' value='cs'>Čeština</option>
      <option lang='en' value='en'>English</option>
    </select>
  )
}
