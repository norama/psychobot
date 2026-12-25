import i18next from 'i18next'
import { initReactI18next } from 'react-i18next'
import cs from './locales/cs.json'
import en from './locales/en.json'

const resources = { cs: { translation: cs }, en: { translation: en } }
const languageKey = 'psychobot.language'

function initialLanguage() {
  try {
    const saved = localStorage.getItem(languageKey)
    if (saved === 'cs' || saved === 'en') return saved
  } catch {
    // Storage may be disabled.
  }

  for (const tag of navigator.languages?.length ? navigator.languages : [navigator.language]) {
    const language = tag.split('-')[0].toLowerCase()
    if (language === 'cs' || language === 'en') return language
  }
  return 'cs'
}

export function selectLanguage(language: string) {
  if (language !== 'cs' && language !== 'en') return
  void i18next.changeLanguage(language)
  try {
    localStorage.setItem(languageKey, language)
  } catch {
    // The selection still applies to the current page.
  }
}

declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation'
    resources: { translation: typeof cs }
  }
}

i18next.on('languageChanged', (language) => {
  document.documentElement.lang = language
  document.title = i18next.t('app.pageTitle')
})

i18next.use(initReactI18next).init({
  resources,
  lng: initialLanguage(),
  fallbackLng: 'cs',
  supportedLngs: ['cs', 'en'],
  interpolation: { escapeValue: false },
})

export default i18next
