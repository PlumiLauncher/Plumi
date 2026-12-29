// Only used in the explicitly built offline WebView2 test host. Release builds import i18next.
type Text = Record<string, { translation: Record<string, string> }>
let lng = 'en',
  table: Text = {}
export default {
  init(options: { lng: string; resources: Text; [k: string]: unknown }) {
    lng = options.lng
    table = options.resources
  },
  changeLanguage(language: string) {
    lng = language
  },
  t(key: string, options: { defaultValue: string }) {
    return table[lng]?.translation[key] ?? options.defaultValue
  },
}
