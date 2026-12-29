import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { CornerDownLeft, Folder, History, Plus, RefreshCw, Search, Settings } from '../../icons'
import { Artwork, Brand, Dialog } from '../ui'
import { settingsIndex } from '../settings/schema'
import { useDebounce } from '../../hooks/useDebounce'
import { t } from '../../locales'
import { jump, launch, modal, pref, scan, useApp } from '../../stores/app'
import { score } from '../../utils/library'
import { platforms, platformIds, type Game, type Route } from '../../types'
import { nav } from '../../utils/navigation'
import { playState } from '../library/Card'
type Item = { name: string; icon: ReactNode; open: () => void; game?: Game; hint?: string }
export function Palette() {
  const { games, p, collections, platforms: found, running } = useApp()
  const [q, change] = useState(''),
    [active, select] = useState(0),
    term = useDebounce(q, 80)
  const ref = useRef<HTMLDivElement>(null)
  const entries = useMemo(() => {
    const result: (Item & { section: string })[] = []
    function group(section: string, items: Item[], max = 6) {
      const ordered = items
        .map((item) => ({ item, n: score(item.name, term) }))
        .filter((o) => o.n)
        .sort((a, b) => b.n - a.n)
      result.push(...ordered.slice(0, max).map(({ item }) => ({ ...item, section })))
    }
    if (!term)
      group(
        'Recent searches',
        p.recent.map((name) => ({
          name,
          icon: <History />,
          open: () => {
            change(name)
            select(0)
          },
        })),
        4,
      )
    group(
      'Games',
      games
        .filter((g) => (!g.hidden || p.showHidden) && (!term || score(g.info.title, term)))
        .map((g) => ({
          name: g.info.title,
          icon: <Artwork game={g} />,
          game: g,
          hint: platforms[g.platform],
          open: () => jump(('game/' + g.id) as Route),
        })),
      term ? 12 : 4,
    )
    group(
      'Platforms',
      platformIds
        .filter(
          (id) =>
            found.some((v) => v.id === id && v.detected) ||
            games.some((g) => g.platform === id) ||
            p.enabled.includes(id),
        )
        .map((id) => ({
          name: platforms[id],
          icon: <Brand id={id} />,
          open: () => jump(('platform/' + id) as Route),
        })),
    )
    group(
      'Collections',
      collections.map((c) => ({
        name: c.name,
        icon: <Folder />,
        open: () => jump(('list/' + c.id) as Route),
      })),
    )
    group(
      'Actions',
      [
        { name: t('Add game'), icon: <Plus />, open: () => modal('game') },
        { name: t('New collection'), icon: <Folder />, open: () => modal('collection') },
        {
          name: t('Refresh library'),
          icon: <RefreshCw />,
          open: () => {
            useApp.setState({ popup: undefined })
            void scan()
          },
        },
        ...nav.map((n) => ({ name: t(n), icon: <CornerDownLeft />, open: () => jump(n) })),
      ],
      8,
    )
    group(
      'Settings',
      settingsIndex.map((s) => ({
        name: t(s.label),
        icon: <Settings />,
        hint: t(s.category),
        open: () => modal('settings', { detail: s.category }),
      })),
    )
    return result
  }, [term, games, p, collections, found])
  useEffect(() => {
    ref.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' })
  }, [active])
  function run(item: Item, quick = false) {
    if (!item) return
    if (term.trim()) pref({ recent: [term, ...p.recent.filter((v) => v !== term)].slice(0, 8) })
    if (quick && item.game && playState(item.game, running[item.game.id]) === 'Play') launch(item.game)
    else item.open()
  }
  return (
    <Dialog title="Search Plumi" wide="palette">
      <label className="search">
        <Search />
        <input
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls="matches"
          aria-activedescendant={'option-' + active}
          placeholder={t('Search games, platforms, settings…')}
          value={q}
          maxLength={90}
          onChange={(e) => {
            change(e.target.value)
            select(0)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') run(entries[active], e.ctrlKey)
            if (entries.length && e.key.startsWith('Arrow')) {
              e.preventDefault()
              select((active + (e.key === 'ArrowDown' ? 1 : -1) + entries.length) % entries.length)
            }
          }}
        />
        <kbd>Esc</kbd>
      </label>
      <div className="scroll" ref={ref} role="listbox" id="matches">
        {!entries.length && <p>{t('No results')}</p>}
        {entries.map((entry, i) => (
          <div key={i}>
            {entry.section !== entries[i - 1]?.section && <h4>{t(entry.section)}</h4>}
            <button
              aria-selected={active === i}
              id={'option-' + i}
              role="option"
              onMouseMove={() => select(i)}
              onClick={() => run(entry)}
            >
              {entry.icon}
              <span className="truncate grow">{entry.name}</span>
              <small>{entry.hint}</small>
              {i === active && <CornerDownLeft />}
            </button>
          </div>
        ))}
      </div>
      <footer>
        <kbd>↑ ↓</kbd>
        {t('Navigate')}
        <kbd>Enter</kbd>
        {t('Open')}
        <kbd>Ctrl Enter</kbd>
        {t('Play')}
      </footer>
    </Dialog>
  )
}
