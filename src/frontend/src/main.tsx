import { Component, Suspense, lazy, useEffect, useLayoutEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { MotionConfig, motion } from 'motion/react'
import { CheckCircle2, TriangleAlert } from './icons'
import { TitleBar, Shell } from './components/layout/Shell'
import { GameMenu } from './components/library/Card'
import { Artwork, Button, Dialog, Empty, Plumi } from './components/ui'
import { Welcome } from './pages/Welcome'
import { Home, Collections, Discover, Downloads } from './pages/Home'
import { Library } from './pages/Library'
import { Details } from './pages/Details'
const Settings = lazy(() =>
  import('./components/settings/Settings').then((m) => ({ default: m.Settings })),
)
import { Palette } from './components/layout/Palette'
const Editor = lazy(() => import('./components/library/Editor').then((m) => ({ default: m.Editor })))
import { Organization } from './components/library/Organization'
import { apply } from './themes'
import { queueDetails } from './services/details'
import { t } from './locales'
import {
  useApp,
  connect,
  get,
  set,
  dismiss,
  refresh,
  modal,
  back,
  fail,
  jump,
  flush,
} from './stores/app'
import './styles.css'
import './themes/polish.css'
function Overlay() {
  const popup = useApp((s) => s.popup)
  switch (popup?.type) {
    case 'settings':
      return <Settings />
    case 'search':
      return <Palette />
    case 'game':
      return <Editor />
    case 'membership':
    case 'collection':
      return <Organization />
    case 'image':
      return (
        <Dialog title="Screenshots" wide="lightbox">
          <Artwork id={popup.detail} />
        </Dialog>
      )
    case 'confirm':
      return (
        <Dialog title="Confirm">
          <p>{popup.detail}</p>
          <footer>
            <Button autoFocus onClick={dismiss}>
              {t('Cancel')}
            </Button>
            <Button
              className="primary"
              onClick={() => {
                dismiss()
                popup.task?.()
              }}
            >
              {t('Confirm')}
            </Button>
          </footer>
        </Dialog>
      )
    default:
      return null
  }
}
function Page() {
  const { games, route } = useApp()
  switch (route) {
    case 'Home':
      return <Home />
    case 'Collections':
      return <Collections />
    case 'Discover':
      return <Discover />
    case 'Downloads':
      return <Downloads />
  }
  if (route.startsWith('game/')) {
    const g = games.find((v) => v.id === route.slice(5))
    return g ? (
      <Details g={g} />
    ) : (
      <Empty title="Game not found">
        <Button onClick={() => jump('Library')}>{t('Library')}</Button>
      </Empty>
    )
  }
  return <Library key={route} />
}
function Toast() {
  const toast = useApp((s) => s.toast)
  if (!toast) return null
  const node = (
    <div className={'toast ' + (toast.error ? 'bad' : '')} role="status">
      {toast.error ? <TriangleAlert /> : <CheckCircle2 />}
      {toast.text}
    </div>
  )
  const dialog = [...document.querySelectorAll('dialog[open]')].at(-1)
  return dialog ? createPortal(node, dialog) : node
}
function App() {
  const { p, ready, problem, route, scanning, games } = useApp()
  useEffect(() => {
    if (!p.setup || !p.onlineDetails || scanning || !ready) return
    const stop = queueDetails()
    const online = () => {
      stop()
      restart?.()
      restart = queueDetails(true)
    }
    let restart: (() => void) | undefined
    window.addEventListener('online', online)
    return () => {
      stop()
      restart?.()
      window.removeEventListener('online', online)
    }
  }, [p.setup, p.onlineDetails, ready, scanning, games.length])
  useLayoutEffect(() => apply(p), [p])
  useEffect(() => {
    const off = connect()
    void refresh(true).catch((e) => set({ problem: String(e) }))
    const key = (e: KeyboardEvent) => {
      const s = get()
      if (e.key === 'Escape') {
        if (!document.querySelector('dialog[open]')) dismiss()
        return
      }
      if (e.ctrlKey && e.key.toLowerCase() === 'k' && s.p.setup) {
        e.preventDefault()
        if (!s.popup) modal('search')
        return
      }
      if (s.popup) return
      if (e.altKey && e.key === 'ArrowLeft') back()
      if (e.altKey && e.key === 'ArrowRight') back(1)
      if (e.ctrlKey && e.key === ',' && s.p.setup) {
        e.preventDefault()
        modal('settings')
      }
    }
    const reject = (e: PromiseRejectionEvent) => {
      e.preventDefault()
      fail(e.reason)
    }
    document.addEventListener('keydown', key)
    window.addEventListener('unhandledrejection', reject)
    return () => {
      off()
      document.removeEventListener('keydown', key)
      window.removeEventListener('unhandledrejection', reject)
    }
  }, [])
  useEffect(() => {
    if (ready && p.setup) void flush()
  }, [ready, p.setup])
  return (
    <MotionConfig reducedMotion={p.reduced || !p.animations ? 'always' : 'user'}>
      <TitleBar />
      {problem ? (
        <Empty title="Could not open the library" body={problem}>
          <Button onClick={() => location.reload()}>{t('Retry')}</Button>
        </Empty>
      ) : !ready ? (
        <div className="loading">
          <Plumi size={72} />
          <div className="skeleton" />
        </div>
      ) : !p.setup ? (
        <Welcome />
      ) : (
        <Shell>
          <motion.div
            className="route"
            key={route}
            initial={{ opacity: 0.55 }}
            animate={{ opacity: 1 }}
            transition={{ duration: p.animations && !p.reduced ? 0.14 : 0 }}
          >
            <Page />
          </motion.div>
        </Shell>
      )}
      <Suspense fallback={<div className="veil" />}>
        <Overlay />
      </Suspense>
      <GameMenu />
      <Toast />
    </MotionConfig>
  )
}
class Boundary extends Component<{ children: ReactNode }, { error: string }> {
  state = { error: '' }
  static getDerivedStateFromError(e: Error) {
    return { error: e.message }
  }
  render() {
    return this.state.error ? (
      <Empty title="Could not open the library" body={this.state.error}>
        <Button onClick={() => location.reload()}>{t('Retry')}</Button>
      </Empty>
    ) : (
      this.props.children
    )
  }
}
createRoot(document.getElementById('root')!).render(
  <Boundary>
    <App />
  </Boundary>,
)
