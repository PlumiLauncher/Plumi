import { create } from 'zustand'
import { api, desktop, subscribe } from '../services/native'
import {
  defaults,
  type TransferEvent,
  type Collection,
  type Config,
  type Game,
  type Job,
  type Modal,
  type Preferences,
  type Request,
  type Route,
  type Scan,
  type Snapshot,
} from '../types'
import { t, setLanguage } from '../locales'
import { wire } from '../utils/library'
type Popup = { type: Modal; game?: Game; collection?: Collection; detail?: string; task?: () => void }
type State = Omit<Snapshot, 'prefs'> & {
  p: Preferences
  config: Config
  ready: boolean
  problem: string
  route: Route
  past: Route[]
  future: Route[]
  popup?: Popup
  scanning: boolean
  toast?: { text: string; error: boolean }
  menu?: { x: number; y: number; game: Game }
  popover: string
  transfer?: TransferEvent
  jobs: Job[]
  setupStep: number
}
export const useApp = create<State>(() => ({
  games: [],
  collections: [],
  notices: [],
  platforms: [],
  dirs: [],
  running: {},
  p: defaults,
  config: { autostart: false, updates: false, shortcut: '', version: '0.2.1' },
  ready: false,
  problem: '',
  route: 'Home',
  past: [],
  future: [],
  scanning: false,
  popover: '',
  jobs: [],
  setupStep: 0,
}))
export const get = useApp.getState,
  set = useApp.setState
let toastTimer = 0,
  saveTimer = 0
let pending = Promise.resolve()
export function toast(text: string, error = false) {
  clearTimeout(toastTimer)
  set({ toast: { text: t(text), error } })
  toastTimer = window.setTimeout(() => set({ toast: undefined }), error ? 5500 : 2900)
}
export const fail = (e: unknown) => toast(String(e), true)
export const modal = (type: Modal, options: Partial<Popup> = {}) =>
  set({ popup: { type, ...options }, popover: '', menu: undefined })
export const dismiss = () => set({ popup: undefined, menu: undefined, popover: '' })
export const confirmAction = (detail: string, task: () => void) => modal('confirm', { detail, task })
export function jump(route: Route, offset = 0) {
  const s = get()
  if (!offset && s.route === route) {
    dismiss()
    return
  }
  const past = offset < 0 ? s.past.slice(0, -1) : [...s.past, s.route].slice(-60)
  const future = offset < 0 ? [s.route, ...s.future] : offset > 0 ? s.future.slice(1) : []
  set({
    route,
    past: s.p.history ? past : [],
    future: s.p.history ? future : [],
    popup: undefined,
    popover: '',
    menu: undefined,
  })
  if (s.p.setup) pref({ lastPage: route })
}
export function back(n = -1) {
  const s = get(),
    target = n < 0 ? s.past.at(-1) : s.future[0]
  if (target) jump(target, n)
}
export function flush() {
  clearTimeout(saveTimer)
  const values = get().p
  const saving = pending.then(() => api({ op: 'preferences', values }))
  pending = saving.catch(fail)
  return saving
}
export function pref(delta: Partial<Preferences>) {
  if (delta.language) {
    setLanguage(delta.language)
    document.documentElement.lang = delta.language
  }
  set((s) => ({ p: { ...s.p, ...delta } }))
  clearTimeout(saveTimer)
  saveTimer = window.setTimeout(() => void flush().catch(() => {}), 160)
}
export async function refresh(initial = false) {
  const { prefs, ...state } = await api<Snapshot>({ op: 'snapshot' })
  if (initial) {
    const config = await desktop<Config>('config')
    const p = { ...defaults, ...prefs }
    setLanguage(p.language)
    document.documentElement.lang = p.language
    const start = (p.restore || p.startPage === 'Last visited page' ? p.lastPage : p.startPage) as Route
    set({ ...state, config, p, ready: true, problem: '', route: start || 'Home' })
    if (p.setup) {
      if (config.shortcut) shortcut(config.shortcut)
      if (p.refresh) void scan(undefined, true)
      if (p.updates && config.updates)
        void desktop('update').catch((e) => {
          if (p.updateNotifications) fail(e)
        })
    }
  } else set(state)
}
export async function mutate<T = void>(request: Request, success = '') {
  const v = await api<T>(request)
  await refresh()
  if (success) toast(success)
  return v
}
export function flag(g: Game, field: 'favorite' | 'hidden') {
  const value = !g[field]
  set((s) => ({
    games: s.games.map((row) => (row.id === g.id ? { ...row, [field]: value } : row)),
    menu: undefined,
  }))
  void api({ op: 'flag', id: g.id, field, value }).catch((e) => {
    fail(e)
    void refresh()
  })
}
export const save = (g: Game) => mutate<string>({ op: 'save', game: wire(g) }, 'Saved')
export function remove(g: Game) {
  const run = () =>
    void mutate({ op: 'remove', id: g.id }, 'Removed from library')
      .then(() => {
        if (get().route === 'game/' + g.id) jump('Library')
      })
      .catch(fail)
  if (get().p.confirmRemove)
    confirmAction(
      t('Remove from library') + ' · ' + g.info.title + '? ' + t('Game files will stay on disk.'),
      run,
    )
  else run()
}
export async function scan(platform?: string, silent = false, setup = false) {
  if (get().scanning) return
  set({ scanning: true })
  try {
    const result = await api<Scan>({ op: 'scan', platform })
    const before = get().platforms
    await refresh()
    if (!setup && result.added && get().p.gameNotifications)
      notify(result.added + ' ' + t('games added'))
    else if (!setup && !silent) toast('Library refreshed')
    if (
      silent &&
      get().p.platformNotifications &&
      before.length &&
      result.platforms.some((p) => p.detected && !before.some((q) => q.id === p.id && q.detected))
    )
      toast('New platform detected')
  } catch (e) {
    fail(e)
  } finally {
    set({ scanning: false })
  }
}
export function notify(text: string) {
  const s = get()
  if (!s.p.notifications || (s.p.silence && Object.keys(s.running).length)) return
  toast(text)
  if (s.p.desktop) void desktop('notify', text).catch(fail)
  if (s.p.sound) {
    const c = new AudioContext()
    const osc = c.createOscillator(),
      vol = c.createGain()
    vol.gain.value = 0.035
    vol.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.12)
    osc.connect(vol).connect(c.destination)
    osc.start()
    osc.stop(c.currentTime + 0.12)
    osc.onended = () => void c.close()
  }
}
export function launch(g: Game) {
  dismiss()
  if (!g.installed) {
    if (g.source === 'steam') void api({ op: 'manage', action: 'install', id: g.id }).catch(fail)
    return
  }
  void api({ op: 'launch', id: g.id })
    .then(() => {
      if (get().p.minimize) void desktop('minimize')
    })
    .catch(fail)
}
function shortcut(route: string) {
  const g = get().games.find((v) => 'game/' + v.id === route)
  if (g) {
    jump(route as Route)
    confirmAction(t('Play') + ' ' + g.info.title + '?', () => launch(g))
  }
}
export async function close(exit = false) {
  if (!exit && get().p.closeTray) {
    await flush()
    return desktop('hide')
  }
  const quit = () => void flush().then(() => desktop('exit'))
  if (get().p.confirmExit) confirmAction(t('Exit Plumi?'), quit)
  else quit()
}
export function connect() {
  return subscribe((event) => {
    if (event.event === 'transfer' && get().jobs.some((j) => j.state === 'active'))
      set({ transfer: event })
    if (event.event === 'error') fail(event.message)
    if (event.event === 'process') {
      const running = { ...get().running }
      if (event.status) running[event.id] = event.status
      else {
        delete running[event.id]
        void refresh().catch(fail)
      }
      set({ running })
    }
    if (event.event === 'navigate') {
      const a = event.action
      if (a === 'exit' || a === 'close') void close(a === 'exit')
      else if (a === 'settings') modal('settings')
      else if (a === 'recent') jump('list/Recently played')
      else if (a.startsWith('game/')) shortcut(a)
    }
  })
}
export function date(n: number, withTime = false) {
  const p = get().p
  if (!n) return t('Never')
  return new Date(n * 1000).toLocaleString(p.region || p.language, {
    dateStyle: p.dateStyle as 'medium',
    timeStyle: withTime ? 'short' : undefined,
    hour12: p.clock === 'auto' ? undefined : p.clock === '12',
  })
}
export function startJob(name: string) {
  const job: Job = { id: crypto.randomUUID(), name, time: Date.now(), state: 'active' }
  set((s) => ({ transfer: undefined, jobs: [job, ...s.jobs].slice(0, 30) }))
  return (ok: boolean) => {
    set((s) => ({
      jobs: s.jobs.map((v) => (v.id === job.id ? { ...v, state: ok ? 'done' : 'failed' } : v)),
    }))
    if (ok && get().p.downloadNotifications) notify(t('Artwork downloaded') + ' · ' + name)
  }
}
