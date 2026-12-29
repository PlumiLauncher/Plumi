import type { Preferences } from '../types'
export const themes = {
  Midnight: [
    '#121214',
    '#18181b',
    '#202024',
    '#27272b',
    '#303035',
    '#343438',
    '#f4f4f5',
    '#a1a1aa',
    '#71717a',
    '#38bdf8',
  ],
  OLED: [
    '#000000',
    '#0a0a0a',
    '#101010',
    '#1c1c1c',
    '#282828',
    '#303030',
    '#ffffff',
    '#ababab',
    '#838383',
    '#ffffff',
  ],
  Graphite: [
    '#222326',
    '#2c2d31',
    '#323338',
    '#3c3d42',
    '#45464c',
    '#4c4d53',
    '#fafafa',
    '#c3c4cd',
    '#9a9ba6',
    '#babcc6',
  ],
  Frost: [
    '#131d29',
    '#1c2938',
    '#223246',
    '#2a3b4f',
    '#34485f',
    '#3e536b',
    '#f4f8ff',
    '#bbcbe1',
    '#8ca4bd',
    '#93c5fd',
  ],
  Amethyst: [
    '#18131f',
    '#251c30',
    '#2e223c',
    '#382a47',
    '#453357',
    '#533f67',
    '#faf6ff',
    '#c9b7db',
    '#a693ba',
    '#c084fc',
  ],
  Crimson: [
    '#1c1215',
    '#2b1b20',
    '#362128',
    '#40272e',
    '#533037',
    '#643740',
    '#fff6f6',
    '#d8b3b8',
    '#b08e93',
    '#f87171',
  ],
  Emerald: [
    '#101c18',
    '#192b24',
    '#1e352b',
    '#263e33',
    '#2f4c3e',
    '#39594a',
    '#f1fff8',
    '#b2d1c5',
    '#88ac9c',
    '#34d399',
  ],
  Mocha: [
    '#211b18',
    '#302721',
    '#3a3028',
    '#47382e',
    '#594538',
    '#624d3e',
    '#fff9ef',
    '#d9bfa8',
    '#b09783',
    '#d6a77a',
  ],
  Arctic: [
    '#f4f4f5',
    '#e4e4e7',
    '#ffffff',
    '#e8e8eb',
    '#d4d4d8',
    '#cfcfd4',
    '#18181b',
    '#51515f',
    '#60606e',
    '#2563eb',
  ],
}
export const names = [...Object.keys(themes), 'System']
export const previews = import.meta.glob('../assets/themes/*.svg', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>
const query = matchMedia('(prefers-color-scheme: light)')
export function luminance(hex: string) {
  const v = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((n) => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4))
  return v[0] * 0.2126 + v[1] * 0.7152 + v[2] * 0.0722
}
export function apply(p: Preferences) {
  const root = document.documentElement
  const update = () => {
    const theme = p.theme === 'System' ? (query.matches ? 'Arctic' : 'Midnight') : p.theme
    const palette = themes[theme as keyof typeof themes] ?? themes.Midnight
    const accent = /^#[a-f0-9]{6}$/i.test(p.accent) ? p.accent : palette[9]
    const light = theme === 'Arctic'
    root.dataset.mode = light ? 'light' : 'dark'
    const style = root.style
    ;['bg', 'side', 'surface', 'elev', 'hover', 'border', 'text', 'sub', 'muted', 'accent'].forEach(
      (key, i) => style.setProperty('--' + key, palette[i]),
    )
    style.setProperty('--accent', accent)
    style.setProperty('--ink', luminance(accent) > 0.18 ? '#000000' : '#ffffff')
    const legible = light ? luminance(accent) < 0.13 : luminance(accent) > 0.37
    style.setProperty('--link', legible ? accent : palette[6])
    style.setProperty('--sidebar', (p.collapsed ? 68 : p.width) + 'px')
    style.setProperty('--font', p.font + 'px')
    style.setProperty('--lightness', p.brightness + '%')
    root.dataset.motion = p.animations && !p.reduced ? 'on' : 'off'
    root.dataset.density = p.density
  }
  update()
  query.addEventListener('change', update)
  return () => query.removeEventListener('change', update)
}
