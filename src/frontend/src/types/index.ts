export const platforms = {
  steam: 'Steam',
  epic: 'Epic Games',
  xbox: 'Xbox',
  ubisoft: 'Ubisoft Connect',
  ea: 'EA app',
  battle: 'Battle.net',
  gog: 'GOG',
  rockstar: 'Rockstar Games',
  riot: 'Riot Games',
  roblox: 'Roblox',
  amazon: 'Amazon Games',
  osu: 'osu!',
  other: 'Other Games',
} as const
export type PlatformId = keyof typeof platforms
export const platformIds = Object.keys(platforms) as PlatformId[]
export interface Info {
  title: string
  description: string
  developer: string
  publisher: string
  release: string
  genres: string[]
  notes: string
  cover: string
  background: string
  logo: string
  screenshots: string[]
  features: string[]
  requirements: string
  credit: string
}
export interface Game {
  id: string
  platform: PlatformId
  source: PlatformId | 'manual'
  target: string
  exe: string
  folder: string
  args: string[]
  cwd: string
  size: number
  installed: boolean
  info: Info
  favorite: boolean
  hidden: boolean
  played: number
  last: number
  added: number
}
export interface Platform {
  id: PlatformId
  detected: boolean
  path: string
  method: string
  count: number
  canOpen: boolean
  canInstall: boolean
}
export interface Collection {
  id: string
  name: string
  icon: string
  ids: string[]
}
export interface Notice {
  id: number
  kind: string
  text: string
  time: number
  read: boolean
}
export interface Session {
  start: number
  end: number
  active: boolean
}
export interface Directory {
  path: string
  platform: PlatformId
}
export interface Scan {
  added: number
  platforms: Platform[]
}
export type Snapshot = {
  games: Game[]
  platforms: Platform[]
  prefs: Partial<Preferences>
  dirs: Directory[]
  notices: Notice[]
  collections: Collection[]
  running: Record<string, string>
}
export interface Config {
  autostart: boolean
  updates: boolean
  preview?: boolean
  version: string
  shortcut: string
}
export const defaults = {
  language: 'en',
  region: '',
  dateStyle: 'medium',
  clock: 'auto',
  confirmExit: false,
  confirmRemove: true,
  updates: true,
  startMinimized: false,
  startTray: false,
  startPage: 'Home',
  restore: false,
  refresh: true,
  theme: 'Midnight',
  accent: '',
  density: 'Comfortable',
  cardSize: 174,
  width: 220,
  collapsed: false,
  animations: true,
  reduced: false,
  backgrounds: true,
  brightness: 85,
  font: 14,
  view: 'Grid',
  sort: 'Alphabetical',
  showIcons: true,
  showNames: true,
  showTitles: true,
  showPlaytime: true,
  showHidden: false,
  remember: false,
  history: true,
  concurrent: 2,
  bandwidth: 0,
  pausePlaying: false,
  notifications: true,
  onlineDetails: true,
  silence: true,
  gameNotifications: true,
  downloadNotifications: true,
  updateNotifications: true,
  platformNotifications: true,
  sound: false,
  desktop: false,
  minimize: false,
  closeTray: true,
  logs: false,
  setup: false,
  lastPage: 'Home',
  username: '',
  avatar: '',
  enabled: [] as string[],
  recent: [] as string[],
  filterPlatform: '',
  filterGenre: '',
  installedOnly: false,
  favoritesOnly: false,
}
export type Preferences = typeof defaults
export type Pref = keyof Preferences
export type Modal =
  | 'settings'
  | 'search'
  | 'game'
  | 'collection'
  | 'membership'
  | 'confirm'
  | 'image'
  | 'about'
  | 'duplicates'
  | 'hidden'
export type Route =
  | 'Home'
  | 'Library'
  | 'Favorites'
  | 'Collections'
  | 'Discover'
  | 'Downloads'
  | `game/${string}`
  | `list/${string}`
  | `platform/${string}`
export type Job = { id: string; name: string; state: 'active' | 'done' | 'failed'; time: number }
export type TransferEvent = {
  event: 'transfer'
  done: number
  total: number
  bytes: number
  rate: number
  eta: number
  paused: boolean
  auto: boolean
}
export type EventData =
  | TransferEvent
  | { event: 'navigate'; action: string }
  | { event: 'process'; id: string; status: string }
  | { event: 'error'; message: string }
export const blankInfo: Info = {
  title: '',
  description: '',
  developer: '',
  publisher: '',
  release: '',
  genres: [],
  notes: '',
  cover: '',
  background: '',
  logo: '',
  screenshots: [],
  features: [],
  requirements: '',
  credit: '',
}
export const blankGame: Game = {
  id: '',
  source: 'manual',
  platform: 'other',
  target: '',
  exe: '',
  args: [],
  cwd: '',
  folder: '',
  installed: true,
  info: blankInfo,
  size: 0,
  added: 0,
  favorite: false,
  hidden: false,
  played: 0,
  last: 0,
}
export type WireGame = Omit<Game, 'added' | 'favorite' | 'hidden' | 'played' | 'last'>
export type Request =
  | { op: 'transfer'; action: string }
  | { op: 'snapshot' | 'cancel' }
  | { op: 'preferences'; values: Preferences }
  | { op: 'avatar'; data: string }
  | { op: 'scan'; platform?: string }
  | { op: 'pick' | 'clear' | 'open'; kind: string }
  | {
      op: 'art' | 'launch' | 'folder' | 'shortcut' | 'remove' | 'history' | 'deleteCollection'
      id: string
    }
  | { op: 'save'; game: WireGame }
  | { op: 'flag'; id: string; field: 'hidden' | 'favorite'; value: boolean }
  | { op: 'manage'; id: string; action: 'install' | 'uninstall' }
  | { op: 'client'; platform: string }
  | { op: 'collection'; id?: string; name: string; icon: string }
  | { op: 'member'; id: string; game: string; add: boolean }
  | { op: 'notifications'; action: 'read' | 'clear' }
  | { op: 'backup'; restore: boolean }
  | { op: 'directory'; platform: string; remove?: string }
  | { op: 'lookup'; title: string }
  | { op: 'match'; appid: number }
  | { op: 'enrich'; id: string; media: boolean }
