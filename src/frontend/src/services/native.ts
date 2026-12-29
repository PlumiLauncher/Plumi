import type { EventData, Request } from '../types'
type Listener = (e: EventData) => void
type Reply = { id: number; error?: string; data?: unknown; push?: EventData }
type Webview = {
  postMessage(data: object): void
  addEventListener(type: 'message', fn: (ev: { data: Reply }) => void): void
}
declare global {
  interface Window {
    __TAURI__?: {
      core: { invoke<T>(cmd: string, params: object): Promise<T> }
      event: { listen(name: string, callback: (e: { payload: EventData }) => void): Promise<() => void> }
    }
    chrome?: { webview?: Webview }
  }
}
const tauri = window.__TAURI__,
  host = window.chrome?.webview
let next = 0
const handlers = new Set<Listener>()
const handle = (ev: EventData) => handlers.forEach((f) => f(ev))
const requests = new Map<number, { ok: (v: unknown) => void; fail: (s: string) => void }>()
if (tauri) void tauri.event.listen('plumi', (e) => handle(e.payload))
else
  host?.addEventListener('message', ({ data: r }) => {
    if (r.push) return handle(r.push)
    const pending = requests.get(r.id)
    requests.delete(r.id)
    if (r.error) pending?.fail(r.error)
    else pending?.ok(r.data)
  })
export const subscribe = (fn: Listener) => {
  handlers.add(fn)
  return () => {
    handlers.delete(fn)
  }
}
function send<T>(message: object): Promise<T> {
  return new Promise((ok, fail) => {
    if (!host) return fail('Open Plumi from the desktop application.')
    const id = ++next
    requests.set(id, { ok: (v) => ok(v as T), fail })
    host.postMessage({ id, ...message })
  })
}
export const api = <T = void>(request: Request): Promise<T> =>
  tauri ? tauri.core.invoke<T>('dispatch', { request }) : send<T>({ request })
export const desktop = <T = void>(action: string, value = ''): Promise<T> =>
  tauri ? tauri.core.invoke<T>('desktop', { action, value }) : send<T>({ desktop: action, value })
export const onHost = !!host && !tauri
export const drag = () => {
  if (onHost) void desktop('drag')
}
