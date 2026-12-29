import i18next from 'i18next'
export const languages: Record<string, string> = {
  en: 'English',
  es: 'Español',
  fr: 'Français',
  de: 'Deutsch',
  pt: 'Português',
  ja: '日本語',
  ko: '한국어',
  'zh-CN': '简体中文',
}
const dictionaries = import.meta.glob('./*.json', { eager: true, import: 'default' }) as Record<
  string,
  Record<string, string>
>
const resources = Object.fromEntries(
  Object.keys(languages).map((k) => [k, { translation: dictionaries['./' + k + '.json'] ?? {} }]),
)
void i18next.init({
  lng: 'en',
  fallbackLng: 'en',
  resources,
  keySeparator: false,
  nsSeparator: false,
  interpolation: { escapeValue: false },
})
export const setLanguage = (code: string) => {
  void i18next.changeLanguage(code)
}
export const t = (key: string): string => String(i18next.t(key, { defaultValue: key }))
