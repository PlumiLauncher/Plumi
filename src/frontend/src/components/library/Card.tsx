import { useEffect, useRef, type MouseEvent } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Download,
  Ellipsis,
  FolderOpen,
  FolderPlus,
  Heart,
  Info,
  PenLine,
  Play,
  Trash2,
  EyeOff,
  ImagePlus,
  Monitor,
  Eye,
  PackageMinus,
} from '../../icons'
import { type Game, platforms, type Route } from '../../types'
import { api } from '../../services/native'
import {
  date,
  dismiss,
  fail,
  flag,
  get,
  jump,
  launch,
  modal,
  remove,
  set,
  toast,
  useApp,
} from '../../stores/app'
import { useDeal } from '../../hooks/useDeal'
import { t } from '../../locales'
import { time } from '../../utils/library'
import { Artwork, Brand, Button, IconBtn, Spinner } from '../ui'
export function playState(g: Game, run: string | undefined) {
  const p = get().platforms.find((p) => p.id === g.source)
  if (run) return run === 'running' ? 'Running' : 'Launching'
  if (!g.installed) return g.source === 'steam' && p?.canInstall ? 'Install' : 'Unavailable'
  if (['steam', 'epic'].includes(g.source) && p && !p.canOpen) return 'Unavailable'
  return g.exe ||
    ['steam', 'epic', 'xbox'].includes(g.source) ||
    (g.source === 'ubisoft' && p?.canOpen && /^\d+$/.test(g.target))
    ? 'Play'
    : 'Unavailable'
}
export function PlayButton({ g }: { g: Game }) {
  const running = useApp((s) => s.running[g.id]),
    state = playState(g, running)
  const Icon =
    state === 'Install'
      ? Download
      : state === 'Launching'
        ? Spinner
        : state === 'Unavailable'
          ? CircleAlert
          : Play
  return (
    <Button
      className="primary play"
      disabled={!!running || state === 'Unavailable'}
      onClick={(e) => {
        e.stopPropagation()
        launch(g)
      }}
    >
      <Icon size={15} />
      {t(state)}
    </Button>
  )
}
export function menuFor(e: MouseEvent, g: Game) {
  e.preventDefault()
  e.stopPropagation()
  set({
    menu: {
      x: Math.min(e.clientX, innerWidth - 252),
      y: Math.max(8, Math.min(innerHeight - 462, e.clientY)),
      game: g,
    },
    popover: '',
  })
}
export function GameMenu() {
  const menu = useApp((s) => s.menu)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (menu) ref.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
  }, [menu])
  if (!menu) return null
  const { game: g, x, y } = menu
  const state = playState(g, get().running[g.id])
  const item = (
    label: string,
    icon: React.ReactNode,
    action: () => void,
    disabled = false,
    cls = '',
  ) => (
    <button
      role="menuitem"
      disabled={disabled}
      className={cls}
      onClick={() => {
        dismiss()
        action()
      }}
    >
      {icon}
      {t(label)}
    </button>
  )
  const steam = get().platforms.find((p) => p.id === 'steam')?.canInstall
  return (
    <>
      <div
        className="veil"
        onClick={dismiss}
        onContextMenu={(e) => {
          e.preventDefault()
          dismiss()
        }}
      />
      <div
        ref={ref}
        role="menu"
        className="menu context"
        style={{ left: x, top: y }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault()
            const all = Array.from(
              ref.current!.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'),
            )
            all[
              (all.indexOf(document.activeElement as HTMLButtonElement) +
                (e.key === 'ArrowDown' ? 1 : -1) +
                all.length) %
                all.length
            ]?.focus()
          }
        }}
      >
        {item(state === 'Install' ? 'Play' : state, <Play />, () => launch(g), state !== 'Play')}
        {item(
          g.installed ? 'Uninstall' : 'Install',
          g.installed ? <PackageMinus /> : <Download />,
          () =>
            void api({ op: 'manage', id: g.id, action: g.installed ? 'uninstall' : 'install' }).catch(
              fail,
            ),
          g.source !== 'steam' || !steam || !!get().running[g.id],
        )}
        {item('Game information', <Info />, () => jump(('game/' + g.id) as Route))}
        <hr />
        {item(g.favorite ? 'Remove from favorites' : 'Add to favorites', <Heart />, () =>
          flag(g, 'favorite'),
        )}
        {item('Add to collection', <FolderPlus />, () => modal('membership', { game: g }))}
        {item(
          'Open installation folder',
          <FolderOpen />,
          () => void api({ op: 'folder', id: g.id }).catch(fail),
          !g.installed || !g.folder,
        )}
        {item(
          'Create desktop shortcut',
          <Monitor />,
          () =>
            void api({ op: 'shortcut', id: g.id })
              .then(() => toast('Shortcut created'))
              .catch(fail),
          state !== 'Play',
        )}
        <hr />
        {item('Edit game information', <PenLine />, () => modal('game', { game: g }))}
        {item('Change artwork', <ImagePlus />, () => modal('game', { game: g, detail: 'Artwork' }))}
        {item(g.hidden ? 'Unhide game' : 'Hide game', g.hidden ? <Eye /> : <EyeOff />, () =>
          flag(g, 'hidden'),
        )}
        {item('Remove from library', <Trash2 />, () => remove(g), !!get().running[g.id], 'danger')}
      </div>
    </>
  )
}
export function Card({ g, view = 'Grid' }: { g: Game; view?: string }) {
  const p = useApp((s) => s.p),
    running = useApp((s) => s.running[g.id])
  const details = () => jump(('game/' + g.id) as Route)
  const list = view !== 'Grid'
  return (
    <article
      className={'game ' + view}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('application/x-plumi', g.id)
        e.dataTransfer.effectAllowed = 'copy'
      }}
      onContextMenu={(e) => menuFor(e, g)}
      onClick={details}
    >
      <div className="poster">
        <Artwork game={g} />
        {p.showIcons && (
          <span className="platform-badge">
            <Brand id={g.platform} size={16} />
          </span>
        )}
        {!list && (
          <div className="card-tools">
            <div className="tools-top">
              <IconBtn
                label="Add to collection"
                onClick={(e) => {
                  e.stopPropagation()
                  modal('membership', { game: g })
                }}
              >
                <FolderPlus />
              </IconBtn>
              <IconBtn label="Game information" onClick={details}>
                <Info />
              </IconBtn>
              <IconBtn label="More options" onClick={(e) => menuFor(e, g)}>
                <Ellipsis />
              </IconBtn>
            </div>
            <div className="card-info">
              <strong>{time(g.played)}</strong>
              <small>
                {t('Last played')} · {date(g.last)}
              </small>
            </div>
            <PlayButton g={g} />
          </div>
        )}
      </div>
      <div className="caption">
        <button
          onKeyDown={(e) => {
            if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
              e.preventDefault()
              const b = e.currentTarget.getBoundingClientRect()
              set({
                menu: {
                  x: Math.min(innerWidth - 252, b.left),
                  y: Math.max(8, Math.min(innerHeight - 462, b.top)),
                  game: g,
                },
              })
            }
          }}
          aria-label={g.info.title}
          className="game-title"
          title={g.info.title}
        >
          {(p.showTitles || list) && g.info.title}
        </button>
        <small className={running ? 'positive' : ''}>
          {running
            ? t(running === 'running' ? 'Running' : 'Launching')
            : g.hidden
              ? t('Hidden')
              : t(g.installed ? 'Installed' : 'Not installed')}
          {!list && p.showPlaytime && g.played > 0 ? ' · ' + time(g.played) : ''}
        </small>
      </div>
      {list && (
        <>
          <span className="source-name">
            {p.showIcons && <Brand id={g.platform} />}
            {p.showNames && platforms[g.platform]}
          </span>
          <small>{p.showPlaytime ? time(g.played) : null}</small>
          <small>{date(g.last)}</small>
          <PlayButton g={g} />
          <IconBtn label="More options" onClick={(e) => menuFor(e, g)}>
            <Ellipsis />
          </IconBtn>
        </>
      )}
      <IconBtn
        label={g.favorite ? 'Remove from favorites' : 'Add to favorites'}
        aria-pressed={g.favorite}
        className={'fav ' + (g.favorite ? 'saved' : '')}
        onClick={(e) => {
          e.stopPropagation()
          flag(g, 'favorite')
        }}
      >
        <Heart size={16} />
      </IconBtn>
    </article>
  )
}
export function Shelf({ title, items, target }: { title: string; items: Game[]; target: Route }) {
  const ref = useRef<HTMLDivElement>(null)
  useDeal(ref, items.length > 0)
  if (!items.length) return null
  function shift(dir: number) {
    ref.current?.scrollBy({
      left: dir * ref.current.clientWidth * 0.8,
      behavior: get().p.reduced ? 'auto' : 'smooth',
    })
  }
  return (
    <section className="shelf">
      <div className="row">
        <button className="shelf-head" onClick={() => jump(target)}>
          <h2>{t(title)}</h2>
          <ChevronRight size={17} />
        </button>
        {items.length > 4 && (
          <div className="flex">
            <IconBtn label="Previous" onClick={() => shift(-1)}>
              <ChevronLeft />
            </IconBtn>
            <IconBtn label="Next" onClick={() => shift(1)}>
              <ChevronRight />
            </IconBtn>
          </div>
        )}
      </div>
      <div className="shelf-row" ref={ref}>
        {items.slice(0, 18).map((g) => (
          <Card g={g} key={g.id} />
        ))}
      </div>
    </section>
  )
}
