import type { Game } from '../types/index.ts'
export const sorts = [
  'Alphabetical',
  'Recently played',
  'Recently added',
  'Most played',
  'Release date',
  'Installation size',
  'Platform',
]
export const smart = ['Recently played', 'Installed', 'Never played', 'Most played', 'Recently added']
export const norm = (s: string) =>
  s
    .toLocaleLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
export function score(s: string, key: string) {
  const a = norm(s),
    b = norm(key.trim())
  if (!b) return 1
  const match = a.indexOf(b)
  if (match >= 0) return 2000 - match - a.length / 100
  let last = -1,
    gaps = 0
  for (const ch of b) {
    const idx = a.indexOf(ch, last + 1)
    if (idx < 0) return 0
    gaps += idx - last - 1
    last = idx
  }
  return Math.max(1, 500 - gaps)
}
export function ordered(games: Game[], sort: string) {
  const coll = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
  const order = (g: Game) => {
    switch (sort) {
      case 'Recently played':
        return g.last
      case 'Recently added':
        return g.added
      case 'Most played':
        return g.played
      case 'Release date':
        return Date.parse(g.info.release) || 0
      case 'Installation size':
        return g.size
      default:
        return 0
    }
  }
  return [...games].sort(
    (a, b) =>
      (sort === 'Platform' ? coll.compare(a.platform, b.platform) : order(b) - order(a)) ||
      coll.compare(a.info.title, b.info.title),
  )
}
export function grouped(games: Game[], name: string) {
  const keep = (g: Game) => {
    switch (name) {
      case 'Recently played':
        return g.last > 0
      case 'Installed':
        return g.installed
      case 'Never played':
        return !g.last
      case 'Most played':
        return g.played > 0
      case 'Favorites':
        return g.favorite
      default:
        return true
    }
  }
  return ordered(games.filter(keep), name)
}
export function wire(g: Game) {
  const { info, id, source, platform, target, folder, exe, cwd, args, size, installed } = g
  return { info, id, source, platform, target, folder, exe, cwd, args, size, installed }
}
export function size(bytes: number) {
  if (!bytes) return '—'
  const scale = Math.max(0, Math.min(4, Math.floor(Math.log2(bytes) / 10)))
  return (bytes / 1024 ** scale).toFixed(1) + ' ' + ['B', 'KB', 'MB', 'GB', 'TB'][scale]
}
export function time(s: number) {
  return s < 3600
    ? Math.floor(s / 60) + 'm'
    : Math.floor(s / 3600) + 'h ' + Math.floor((s % 3600) / 60) + 'm'
}
export function windowed(total: number, cols: number, height: number, scroll: number, viewport: number) {
  const start = Math.max(0, Math.min(Math.floor(scroll / height) - 2, Math.ceil(total / cols) - 1))
  const stop = Math.min(Math.ceil(total / cols), Math.ceil((scroll + viewport) / height) + 2)
  return {
    from: start * cols,
    to: stop * cols,
    offset: start * height,
    full: Math.ceil(total / cols) * height,
  }
}
export function duplicates(games: Game[]) {
  const groups = new Map<string, Game[]>()
  for (const g of games) {
    const k = norm(g.info.title.trim())
    groups.set(k, [...(groups.get(k) || []), g])
  }
  return [...groups.values()].filter((set) => set.length > 1).flat()
}
