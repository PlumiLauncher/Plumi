import { api } from './native'
import { get, set, startJob } from '../stores/app'
import type { Game, Info } from '../types'

const active = new Map<string, Promise<void>>()
let cooldown = 0
function apply(id: string, extra: Info) {
  set((s) => ({
    games: s.games.map((g) => {
      if (g.id !== id) return g
      const additions = Object.fromEntries(
        Object.entries(extra).filter(([key, value]) => {
          if (key === 'notes' || key === 'title' || !value?.length) return false
          return !g.info[key as keyof Info]?.length
        }),
      )
      return { ...g, info: { ...g.info, ...additions } }
    }),
  }))
}

export function enrich(g: Game, media: boolean) {
  const key = g.id + String(media)
  const running = active.get(key)
  if (running) return running
  const finish = media ? startJob(g.info.title) : undefined
  const task = api<Info>({ op: 'enrich', id: g.id, media })
    .then((info) => {
      apply(g.id, info)
      finish?.(!!(info.cover || info.logo || info.background || info.screenshots.length))
    })
    .catch((e) => {
      finish?.(false)
      if (/unavailable|declined|timed out|connection/i.test(String(e))) cooldown = Date.now() + 90_000
      throw e
    })
    .finally(() => active.delete(key))
  active.set(key, task)
  return task
}

// Store IDs are authoritative. Never silently upload a user's own executable names.
export function queueDetails(reconnected = false) {
  if (reconnected) cooldown = 0
  let stopped = false,
    timer = 0
  const pending = get().games.filter((g) => g.source === 'steam' && !g.hidden && !g.info.credit)
  let cursor = 0
  async function tick() {
    if (stopped || !get().p.onlineDetails || cursor >= pending.length) return
    const g = pending[cursor]
    if (cooldown > Date.now()) return
    if (
      !document.hidden &&
      !get().jobs.some((j) => j.state === 'active') &&
      !Object.keys(get().running).length
    ) {
      cursor++
      const current = get().games.find((game) => game.id === g.id)
      if (current && !current.info.credit && !current.hidden && !active.has(g.id + 'true')) {
        try {
          await enrich(current, false)
        } catch {
          if (cooldown > Date.now()) return
        }
      }
    }
    if (!stopped) timer = window.setTimeout(() => void tick(), 2900)
  }
  if (pending.length) timer = window.setTimeout(() => void tick(), 1800)
  return () => {
    stopped = true
    clearTimeout(timer)
  }
}
