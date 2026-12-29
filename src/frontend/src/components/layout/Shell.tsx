import { CategoryIcon, dropProps } from '../library/categories'
import { Transfer } from '../ui/Transfer'
import { type ReactNode } from 'react'
import {
  ArrowDownToLine,
  Bell,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Compass,
  Download,
  Folders,
  Heart,
  House,
  Layers3,
  LibraryBig,
  Minus,
  PanelLeft,
  Plus,
  Search,
  Settings,
  Square,
  Trash2,
  UserRound,
  X,
  RefreshCw,
} from '../../icons'
import { artName, nav, profile } from '../../utils/navigation'
import { t } from '../../locales'
import { api, desktop, drag, onHost } from '../../services/native'
import {
  back,
  close,
  date,
  dismiss,
  fail,
  jump,
  modal,
  mutate,
  pref,
  scan,
  set,
  useApp,
} from '../../stores/app'
import { Avatar } from '../ui/Avatar'
import { Brand, IconBtn, Plumi, Spinner } from '../ui'
import { platformIds, platforms, type Route } from '../../types'
const nIcons = [House, LibraryBig, Heart, Folders, Compass, Download]
function Popover() {
  const { popover: which, notices, jobs } = useApp()
  if (!which) return null
  return (
    <>
      <div className="veil" onClick={dismiss} />
      <div className={'popover ' + which}>
        {which === 'profile' ? (
          <>
            <div className="row">
              <Avatar />
              <div className="grow truncate">
                <strong>{profile()}</strong>
                <small>{t('Local profile')}</small>
              </div>
            </div>
            <button onClick={() => modal('settings', { detail: 'Account' })}>
              <UserRound />
              {t('Manage profile')}
            </button>
            <button
              onClick={() => {
                dismiss()
                void close(true)
              }}
            >
              <X />
              {t('Exit Plumi')}
            </button>
          </>
        ) : which === 'notifications' ? (
          <>
            <div className="row">
              <h3>{t('Notifications')}</h3>
              <span className="flex">
                <IconBtn
                  label="Mark all as read"
                  onClick={() => void mutate({ op: 'notifications', action: 'read' }).catch(fail)}
                >
                  <Check />
                </IconBtn>
                <IconBtn
                  label="Clear notifications"
                  onClick={() => void mutate({ op: 'notifications', action: 'clear' }).catch(fail)}
                >
                  <Trash2 />
                </IconBtn>
              </span>
            </div>
            {!notices.length && <p>{t('You’re all caught up.')}</p>}
            {notices.map((v) => (
              <button
                key={v.id}
                onClick={() => {
                  void mutate({ op: 'notifications', action: 'read' }).catch(fail)
                  jump('Library')
                }}
              >
                {!v.read && <i className="dot" />}
                <span>
                  {v.kind === 'import' ? v.text + ' ' + t('games added') : v.text}
                  <small>{date(v.time, true)}</small>
                </span>
              </button>
            ))}
          </>
        ) : (
          <>
            <h3>{t('Downloads')}</h3>
            {!jobs.length && <p>{t('No active downloads')}</p>}
            {jobs.slice(0, 3).map((j) => (
              <div className="row" key={j.id}>
                {artName(j.name)}
                {j.state === 'active' ? <Transfer /> : <small>{t(j.state)}</small>}
              </div>
            ))}
            <button onClick={() => jump('Downloads')}>
              {t('View downloads')}
              <ChevronRight />
            </button>
          </>
        )}
      </div>
    </>
  )
}
export function TitleBar() {
  const { p, past, future, popover, notices, jobs } = useApp()
  const pop = (name: string) => set({ popover: popover === name ? '' : name, menu: undefined })
  return (
    <header
      className={'titlebar ' + (!p.setup ? 'first' : '')}
      onMouseDown={(e) => {
        if (e.button === 0 && !(e.target as Element).closest('button')) drag()
      }}
      onDoubleClick={(e) => {
        if (onHost && !(e.target as Element).closest('button')) void desktop('maximize')
      }}
      data-tauri-drag-region
    >
      <div className="wordmark" data-tauri-drag-region>
        <Plumi size={29} />
        {(!p.collapsed || !p.setup) && <b>Plumi</b>}
        {p.setup && !p.collapsed && (
          <IconBtn label="Collapse sidebar" onClick={() => pref({ collapsed: true })}>
            <PanelLeft />
          </IconBtn>
        )}
      </div>
      {p.setup && (
        <>
          {p.collapsed && (
            <IconBtn label="Expand sidebar" onClick={() => pref({ collapsed: false })}>
              <PanelLeft />
            </IconBtn>
          )}
          <IconBtn label="Back" disabled={!past.length} onClick={() => back()}>
            <ChevronLeft />
          </IconBtn>
          <IconBtn label="Forward" disabled={!future.length} onClick={() => back(1)}>
            <ChevronRight />
          </IconBtn>
          <button className="searchBar" onClick={() => modal('search')}>
            <Search size={16} />
            {t('Search Plumi')}
            <kbd>Ctrl K</kbd>
          </button>
          <div className="grow self-stretch" data-tauri-drag-region />
          <IconBtn label="Downloads" onClick={() => pop('downloads')}>
            <ArrowDownToLine />
            {jobs.some((j) => j.state === 'active') && <i className="dot" />}
          </IconBtn>
          <IconBtn label="Notifications" onClick={() => pop('notifications')}>
            <Bell />
            {notices.some((n) => !n.read) && <i className="dot" />}
          </IconBtn>
          <button className="profile-btn" aria-label={t('Profile')} onClick={() => pop('profile')}>
            <Avatar />
            <ChevronDown size={13} />
          </button>
        </>
      )}
      <div className="window-actions">
        <IconBtn label="Minimize" onClick={() => void desktop('minimize')}>
          <Minus />
        </IconBtn>
        <IconBtn label="Maximize or restore" onClick={() => void desktop('maximize')}>
          <Square size={13} />
        </IconBtn>
        <IconBtn label="Close" onClick={() => void close(!p.setup)}>
          <X />
        </IconBtn>
      </div>
    </header>
  )
}
export function Sidebar() {
  const { p, route, platforms: found, games, scanning, collections } = useApp()
  const visible = new Set(games.filter((g) => p.showHidden || !g.hidden).map((g) => g.id))
  const favorites = games.filter((g) => visible.has(g.id) && g.favorite).length
  function item(
    label: string,
    icon: ReactNode,
    action: Route | (() => void),
    active = false,
    extra?: ReactNode,
  ) {
    return (
      <button
        key={label}
        {...(action === 'Favorites' ? dropProps('Favorites') : {})}
        className={'navitem ' + (active ? 'active' : '')}
        aria-current={active ? 'page' : undefined}
        title={t(label)}
        onClick={() => (typeof action === 'string' ? jump(action) : action())}
      >
        {icon}
        {!p.collapsed && (
          <>
            <span className="truncate">{t(label)}</span>
            {extra}
          </>
        )}
      </button>
    )
  }
  return (
    <aside className="sidebar">
      <nav>
        {nav.map((n, i) => {
          const Icon = nIcons[i]
          return item(
            n,
            <Icon />,
            n,
            n === route,
            n === 'Library' ? (
              <small>{visible.size}</small>
            ) : n === 'Favorites' ? (
              <small>{favorites}</small>
            ) : null,
          )
        })}
      </nav>
      <div className="sidebar-scroll">
        <div className="navhead">
          {!p.collapsed && t('My collections')}
          <IconBtn label="New collection" onClick={() => modal('collection')}>
            <Plus />
          </IconBtn>
        </div>
        <nav className="category-nav">
          {collections.map((c) => {
            const selected = route === 'list/' + c.id
            return (
              <button
                className={'navitem ' + (selected ? 'active' : '')}
                key={c.id}
                title={c.name}
                aria-current={selected ? 'page' : undefined}
                {...dropProps(c.id)}
                onClick={() => jump(('list/' + c.id) as Route)}
                onContextMenu={(e) => {
                  e.preventDefault()
                  modal('collection', { collection: c })
                }}
              >
                <CategoryIcon name={c.icon} />
                {!p.collapsed && (
                  <>
                    <span className="truncate">{c.name}</span>
                    <small>{c.ids.filter((id) => visible.has(id)).length}</small>
                  </>
                )}
              </button>
            )
          })}
          {!collections.length && !p.collapsed && (
            <button className="navitem new-category" onClick={() => modal('collection')}>
              <Plus />
              <span>{t('New collection')}</span>
            </button>
          )}
        </nav>
        <div className="navhead">
          {!p.collapsed && t('Platforms')}
          <IconBtn
            label={scanning ? 'Cancel' : 'Refresh library'}
            onClick={() => (scanning ? void api({ op: 'cancel' }) : void scan())}
          >
            {scanning ? <Spinner /> : <RefreshCw />}
          </IconBtn>
        </div>
        <nav className="platform-nav">
          {item('All platforms', <Layers3 />, 'platform/all', route === 'platform/all')}
          {platformIds
            .filter(
              (id) =>
                found.some((v) => v.id === id && v.detected) ||
                games.some((g) => g.platform === id) ||
                p.enabled.includes(id),
            )
            .map((id) =>
              item(
                platforms[id],
                <Brand id={id} />,
                ('platform/' + id) as Route,
                route === 'platform/' + id,
                <small>{games.filter((g) => visible.has(g.id) && g.platform === id).length}</small>,
              ),
            )}
        </nav>
      </div>
      <nav className="nav-foot">
        {item('Add game', <Plus />, () => modal('game'))}
        {item('Settings', <Settings />, () => modal('settings'))}
        <button
          className="navitem me"
          title={profile()}
          onClick={() => modal('settings', { detail: 'Account' })}
        >
          <Avatar />
          {!p.collapsed && (
            <>
              <span className="truncate">
                {profile()}
                <small>{t('Profile')}</small>
              </span>
              <ChevronsUpDown />
            </>
          )}
        </button>
      </nav>
    </aside>
  )
}
export function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="shell">
      <Sidebar />
      <main className="content">{children}</main>
      <Popover />
    </div>
  )
}
