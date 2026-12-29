import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, ChevronRight, FolderOpen, Plus, RefreshCw, Search, X } from '../../icons'
import { api, desktop } from '../../services/native'
import { defaults, platformIds, platforms, type PlatformId, type Preferences } from '../../types'
import {
  dismiss,
  flush,
  fail,
  mutate,
  pref,
  scan,
  set,
  toast,
  useApp,
  confirmAction,
  flag,
} from '../../stores/app'
import { duplicates, score } from '../../utils/library'
import { t } from '../../locales'
import { AvatarSettings } from './AvatarSettings'
import { Brand, Button, Dialog, IconBtn, Plumi, Select, Spinner, Toggle } from '../ui'
import { Themes } from '../ui/Themes'
import { categories, categoryIcons, settingsIndex, rows, type Row } from './schema'
import { themes } from '../../themes'
function Line({ name, hint, children }: { name: string; hint?: string; children: ReactNode }) {
  return (
    <div className="setting" data-name={t(name)}>
      <div>
        <span>{t(name)}</span>
        {hint && <small>{t(hint)}</small>}
      </div>
      {children}
    </div>
  )
}
function Action({ name, click, danger = false }: { name: string; click: () => void; danger?: boolean }) {
  return (
    <button className={'action-row ' + (danger ? 'danger' : '')} data-name={t(name)} onClick={click}>
      {t(name)}
      <ChevronRight size={16} />
    </button>
  )
}
function Control({ row: [key, label, options] }: { row: Row }) {
  const { p, config } = useApp(),
    v = p[key]
  const unavailable =
    ((key === 'updates' || key === 'updateNotifications') && !config.updates) ||
    (config.preview && (key === 'startTray' || key === 'startMinimized'))
  const range = options && 'min' in options && typeof options.min === 'number'
  const apply = (value: string | number | boolean) => pref({ [key]: value })
  return (
    <Line name={label} hint={unavailable ? 'Unavailable in this build' : undefined}>
      {options ? (
        range ? (
          <span className="range">
            <input
              type="range"
              min={options.min}
              max={options.max}
              aria-label={t(label)}
              value={Number(v)}
              onChange={(e) => apply(+e.target.value)}
            />
            <small>{String(v)}</small>
          </span>
        ) : (
          <Select
            value={String(v)}
            label={label}
            options={options as string[] | Record<string, string>}
            onChange={apply}
          />
        )
      ) : (
        <Toggle label={label} disabled={unavailable} value={!unavailable && !!v} onChange={apply} />
      )}
    </Line>
  )
}
function Accent() {
  const p = useApp((s) => s.p),
    base = (themes[p.theme as keyof typeof themes] || themes.Midnight)[9]
  const [value, edit] = useState(p.accent || base)
  useEffect(() => edit(p.accent || base), [p.accent, base])
  return (
    <Line name="Accent color">
      <div className="flex gap-2 items-center">
        <input
          aria-label={t('Accent color')}
          type="color"
          value={p.accent || base}
          onChange={(e) => pref({ accent: e.target.value })}
        />
        <input
          className="hex"
          aria-label="Hex"
          value={value}
          onChange={(e) => {
            const s = e.target.value
            edit(s)
            if (/^#[a-f\d]{6}$/i.test(s)) pref({ accent: s })
          }}
          onBlur={() => edit(p.accent || base)}
        />
        <IconBtn label="Reset" onClick={() => pref({ accent: '' })}>
          <RefreshCw />
        </IconBtn>
      </div>
    </Line>
  )
}
function Platforms() {
  const { platforms: found, p, games, scanning } = useApp()
  return (
    <>
      <p>{t('Detection is local. Each platform manages its own sign-in and downloads.')}</p>
      {platformIds.map((id) => {
        const v = found.find((a) => a.id === id),
          enabled = p.enabled.includes(id),
          installed = games.filter((g) => g.platform === id).length
        return (
          <section className="platform-setting" key={id}>
            <div className="row">
              <Brand id={id} size={22} />
              <b className="grow">{platforms[id]}</b>
              <IconBtn label="Refresh library" disabled={scanning} onClick={() => void scan(id)}>
                <RefreshCw />
              </IconBtn>
              {v?.canOpen && (
                <Button onClick={() => void api({ op: 'client', platform: id }).catch(fail)}>
                  {t('Open')}
                </Button>
              )}
              {!v?.detected && !installed && (
                <Toggle
                  value={enabled}
                  label={platforms[id]}
                  onChange={(on) =>
                    pref({ enabled: on ? [...p.enabled, id] : p.enabled.filter((n) => n !== id) })
                  }
                />
              )}
            </div>
            <small>
              {t(v?.detected ? 'Detected' : 'Not detected')} · {v?.count || 0} {t('games found')} ·{' '}
              {t(
                id === 'steam' && v?.canInstall
                  ? 'Launch, install, uninstall'
                  : id === 'xbox'
                    ? 'Registered games'
                    : id === 'epic'
                      ? 'Launch via Epic'
                      : 'Local files',
              )}
            </small>
            {v?.path && <small className="path">{v.path}</small>}
          </section>
        )
      })}
    </>
  )
}
function ManageLibrary() {
  const { dirs, games, scanning } = useApp(),
    [platform, select] = useState<PlatformId>('other')
  const [view, show] = useState('')
  const list = view === 'Duplicates' ? duplicates(games) : games.filter((g) => g.hidden)
  return (
    <>
      <Line name="Refresh library">
        <Button disabled={scanning} onClick={() => void scan()}>
          {scanning ? <Spinner /> : <RefreshCw />}
          {t('Refresh')}
        </Button>
      </Line>
      <h3>{t('Game directories')}</h3>
      <p>{t('Choose a Steam library, Epic manifest folder, or a folder containing games.')}</p>
      <div className="row">
        <Select
          label="Platform"
          value={platform}
          options={platforms}
          onChange={(v) => select(v as PlatformId)}
        />
        <Button
          disabled={platform === 'xbox'}
          onClick={() =>
            void mutate({ op: 'directory', platform })
              .then(() => scan(platform))
              .catch(fail)
          }
        >
          <Plus />
          {t('Add folder')}
        </Button>
      </div>
      {dirs.map((d) => (
        <div className="row directory" key={d.path + d.platform}>
          <Brand id={d.platform} />
          <small className="grow">{d.path}</small>
          <IconBtn
            label="Remove"
            onClick={() =>
              void mutate({ op: 'directory', platform: d.platform, remove: d.path }).catch(fail)
            }
          >
            <X />
          </IconBtn>
        </div>
      ))}
      {['Hidden games', 'Duplicates'].map((k) => (
        <Action key={k} name={k} click={() => show(view === k ? '' : k)} />
      ))}
      {view &&
        (!list.length ? (
          <p>{t('No matching games')}</p>
        ) : (
          list.map((g) => (
            <Line key={g.id} name={g.info.title} hint={platforms[g.platform]}>
              <Button onClick={() => flag(g, 'hidden')}>
                {t(g.hidden ? 'Unhide game' : 'Hide game')}
              </Button>
            </Line>
          ))
        ))}
      <Action
        name="Detect previously removed games"
        click={() =>
          void api({ op: 'open', kind: 'rescan' })
            .then(() => scan())
            .catch(fail)
        }
      />
      {['metadata', 'art'].map((kind, i) => (
        <Action
          key={kind}
          name={i ? 'Clear artwork cache' : 'Clear metadata cache'}
          click={() =>
            void api({ op: 'clear', kind })
              .then(() => toast('Cache cleared'))
              .catch(fail)
          }
        />
      ))}
      <Action
        name="Export library"
        click={() =>
          void api<boolean>({ op: 'backup', restore: false })
            .then((ok) => {
              if (ok) toast('Saved')
            })
            .catch(fail)
        }
      />
      <Action
        name="Import library"
        click={() =>
          void mutate<number | null>({ op: 'backup', restore: true })
            .then((n) => {
              if (n !== null) toast(n + ' ' + t('games restored'))
            })
            .catch(fail)
        }
      />
    </>
  )
}
function AccountSettings() {
  const username = useApp((s) => s.p.username)
  const [name, change] = useState(username)
  const [busy, wait] = useState(false)
  async function save() {
    wait(true)
    const normalized = name.trim()
    pref({ username: normalized })
    try {
      await flush()
      change(normalized)
      toast('Saved')
    } catch {
      pref({ username })
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <AvatarSettings />
      <Line name="Display name">
        <form
          className="profile-name"
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          <input
            maxLength={48}
            aria-label={t('Display name')}
            value={name}
            placeholder={t('Guest')}
            onChange={(e) => change(e.target.value)}
          />
          <Button className="primary" type="submit" disabled={busy || username === name.trim()}>
            <Check />
            {t('Save changes')}
          </Button>
        </form>
      </Line>
      <p className="profile-hint">{t('Your profile and library are saved on this PC.')}</p>
    </>
  )
}
function About() {
  const { config } = useApp()
  return (
    <>
      <div className="about">
        <Plumi size={68} />
        <div>
          <h2>Plumi</h2>
          <small>
            {config.version}
            {config.preview ? ' · Windows Preview' : ''}
          </small>
        </div>
      </div>
      <Line
        name="Check for updates"
        hint={!config.updates ? 'No signed update feed configured.' : undefined}
      >
        <Button
          disabled={!config.updates}
          onClick={() =>
            void desktop<boolean>('update')
              .then((v) => {
                if (!v) toast('Up to date')
              })
              .catch(fail)
          }
        >
          {t('Check now')}
        </Button>
      </Line>
      <h3>{t('Changelog')}</h3>
      <p>{t('Local game discovery, collections, playtime tracking, and ten theme choices.')}</p>
      <h3>{t('Privacy')}</h3>
      <p>
        {t(
          'Your profile, notes and play history stay on this PC. Steam lookups send the app ID or search title to Steam.',
        )}
      </p>
      <h3>{t('Credits')}</h3>
      <p>
        Plumi · Rust · Tauri · React · Tailwind CSS · Motion · Ionicons · Simple Icons · Font Awesome ·
        SQLite · Tokio · Serde · Reqwest · i18next · Zustand
      </p>
      <p>{t('Artwork and trademarks belong to their respective owners.')}</p>
    </>
  )
}
export function Settings() {
  const { popup, config, jobs } = useApp()
  const [category, select] = useState(popup?.detail || 'General'),
    [query, search] = useState(''),
    [target, focus] = useState('')
  const body = useRef<HTMLDivElement>(null)
  const results = settingsIndex
    .filter((v) => score(t(v.label), query) > 0)
    .sort((a, b) => score(t(b.label), query) - score(t(a.label), query))
  useEffect(() => {
    const el = body.current
    if (!el) return
    el.scrollTop = 0
    if (target) {
      const field = Array.from(el.querySelectorAll<HTMLElement>('[data-name]')).find(
        (v) => v.dataset.name === t(target),
      )
      field?.scrollIntoView({ block: 'center' })
      field?.querySelector<HTMLElement>('button,input')?.focus({ preventScroll: true })
    }
  }, [category, query, target])
  function reset() {
    const values: Partial<Preferences> = {}
    for (const [key] of rows[category] || []) Object.assign(values, { [key]: defaults[key] })
    if (category === 'Appearance') Object.assign(values, { theme: 'Midnight', accent: '' })
    pref(values)
    toast('Preferences reset')
  }
  return (
    <Dialog title="Settings" wide="settings">
      <div className="settings-main">
        <aside>
          <label className="search">
            <Search />
            <input
              placeholder={t('Search settings')}
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <nav>
            {categories.map((n, i) => {
              const Icon = categoryIcons[i]
              return (
                <button
                  key={n}
                  className={'navitem ' + (n === category && !query ? 'active' : '')}
                  onClick={() => {
                    search('')
                    focus('')
                    select(n)
                  }}
                >
                  <Icon />
                  {t(n)}
                </button>
              )
            })}
          </nav>
        </aside>
        <div ref={body} className="settings-body">
          {query ? (
            <>
              <h2>{t('Search results')}</h2>
              {!results.length && <p>{t('No results')}</p>}
              {results.map((o) => (
                <button
                  key={o.category + o.label}
                  className="action-row"
                  onClick={() => {
                    select(o.category)
                    search('')
                    focus(o.label)
                  }}
                >
                  {t(o.label)}
                  <small>{t(o.category)}</small>
                </button>
              ))}
            </>
          ) : (
            <>
              <h2>{t(category)}</h2>
              {category === 'Appearance' && (
                <>
                  <h3 data-name={t('Theme')}>{t('Theme')}</h3>
                  <Themes />
                  <Accent />
                </>
              )}
              {category === 'Startup' && (
                <Line name="Run on Windows startup">
                  <Toggle
                    label="Run on Windows startup"
                    value={config.autostart}
                    onChange={(v) =>
                      void desktop('autostart', String(v))
                        .then(() => set({ config: { ...config, autostart: v } }))
                        .catch(fail)
                    }
                  />
                </Line>
              )}
              {(rows[category] || []).map((row) => (
                <Control row={row} key={row[0]} />
              ))}
              {['General', 'Appearance'].includes(category) && (
                <Action name="Reset preferences" click={reset} />
              )}
              {category === 'Library' && <ManageLibrary />}
              {category === 'Platforms' && <Platforms />}
              {category === 'Downloads' && (
                <>
                  <p>{t('Game downloads are managed in each platform’s own app.')}</p>
                  <Button
                    disabled={!jobs.some((j) => j.state !== 'active')}
                    onClick={() => set({ jobs: jobs.filter((j) => j.state === 'active') })}
                  >
                    {t('Clear completed')}
                  </Button>
                </>
              )}
              {category === 'System' && (
                <>
                  <Line name="Hardware acceleration" hint="Managed by WebView2">
                    <span>WebView2</span>
                  </Line>
                  {['data', 'logs'].map((kind, i) => (
                    <Line key={kind} name={i ? 'Open logs folder' : 'Open data folder'}>
                      <IconBtn label="Open" onClick={() => void api({ op: 'open', kind }).catch(fail)}>
                        <FolderOpen />
                      </IconBtn>
                    </Line>
                  ))}
                  <Action
                    name="Clear cache"
                    click={() =>
                      void api({ op: 'clear', kind: 'all' })
                        .then(() => toast('Cache cleared'))
                        .catch(fail)
                    }
                  />
                  <Action
                    danger
                    name="Reset settings"
                    click={() =>
                      confirmAction(t('Reset all launcher preferences?'), () => {
                        pref({
                          ...defaults,
                          setup: true,
                          username: useApp.getState().p.username,
                          avatar: useApp.getState().p.avatar,
                        })
                        dismiss()
                      })
                    }
                  />
                </>
              )}
              {category === 'Account' && <AccountSettings />}
              {category === 'About' && <About />}
            </>
          )}
        </div>
      </div>
    </Dialog>
  )
}
