import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Grid2X2, List, Rows3, Search, SlidersHorizontal, Plus, RefreshCw, Heart, Check } from '../icons'
import { Brand, Button, Empty, IconBtn, Select, Spinner } from '../components/ui'
import { Card } from '../components/library/Card'
import { useDeal } from '../hooks/useDeal'
import { CategoryIcon } from '../components/library/categories'
import { jump, modal, pref, scan, useApp } from '../stores/app'
import { platforms, platformIds, type PlatformId, type Game } from '../types'
import { t } from '../locales'
import { grouped, ordered, sorts, score, windowed } from '../utils/library'
import { useDebounce } from '../hooks/useDebounce'
export function AddControls() {
  const { scanning } = useApp()
  return (
    <>
      <Button className="primary" onClick={() => modal('game')}>
        <Plus />
        {t('Add game')}
      </Button>
      <Button disabled={scanning} onClick={() => void scan()}>
        {scanning ? <Spinner /> : <RefreshCw />}
        {t('Scan for games')}
      </Button>
    </>
  )
}
export function Virtual({ games }: { games: Game[] }) {
  const p = useApp((s) => s.p)
  const ref = useRef<HTMLDivElement>(null)
  const [bounds, measure] = useState({ w: 0, h: 0, scroll: 0 })
  useDeal(ref, bounds.w > 0)
  useLayoutEffect(() => {
    const el = ref.current!
    const resize = () => measure({ w: el.clientWidth - 4, h: el.clientHeight, scroll: el.scrollTop })
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    resize()
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    if (ref.current) ref.current.scrollTop = 0
  }, [p.view, p.cardSize])
  const grid = p.view === 'Grid',
    gap = grid ? (p.density === 'Compact' ? 12 : 20) : 4
  const cols = grid ? Math.max(1, Math.floor((bounds.w + gap) / (p.cardSize + gap))) : 1
  const width = (bounds.w - gap * (cols - 1)) / cols
  const height = grid ? Math.ceil(width * 1.46 + 4.25 * p.font + gap) : p.view === 'List' ? 86 : 56
  const range = windowed(games.length, cols, height, bounds.scroll, bounds.h)
  return (
    <div
      ref={ref}
      className="virtual"
      onScroll={(e) => {
        const scroll = e.currentTarget.scrollTop
        measure((prev) => ({ ...prev, scroll }))
      }}
    >
      {bounds.w > 0 && (
        <div style={{ height: range.full, position: 'relative' }}>
          <div
            className="virtual-grid"
            style={{
              gridTemplateColumns: 'repeat(' + cols + ',minmax(0,1fr))',
              gridAutoRows: height - gap,
              gap,
              top: range.offset,
            }}
          >
            {games.slice(range.from, range.to).map((g) => (
              <Card g={g} view={p.view} key={g.id} />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
export function Library() {
  const { games, p, route, collections, scanning } = useApp()
  const direct = route.startsWith('platform/') ? route.slice(9) : ''
  const collection = route.startsWith('list/') ? route.slice(5) : ''
  const custom = collections.find((c) => c.id === collection)
  const platform = direct && direct !== 'all' ? (direct as PlatformId) : null
  const title = platform
    ? platforms[platform]
    : custom?.name || collection || (direct ? 'All platforms' : route)
  const [q, search] = useState(''),
    query = useDebounce(q)
  const remember = p.remember && route === 'Library'
  const [filters, show] = useState(
    remember && !!(p.filterGenre || p.filterPlatform || p.favoritesOnly || p.installedOnly),
  )
  const [options, update] = useState({
    filterPlatform: remember ? p.filterPlatform : '',
    filterGenre: remember ? p.filterGenre : '',
    installedOnly: remember && p.installedOnly,
    favoritesOnly: remember && p.favoritesOnly,
  })
  function edit(value: Partial<typeof options>) {
    update((o) => ({ ...o, ...value }))
    if (remember) pref(value)
  }
  const all = useMemo(() => games.filter((g) => p.showHidden || !g.hidden), [games, p.showHidden])
  const genres = useMemo(
    () => Object.fromEntries([...new Set(all.flatMap((g) => g.info.genres))].sort().map((v) => [v, v])),
    [all],
  )
  const choices = useMemo(
    () =>
      Object.fromEntries(
        platformIds.filter((k) => all.some((g) => g.platform === k)).map((k) => [k, platforms[k]]),
      ),
    [all],
  )
  const results = useMemo(() => {
    const ids = custom && new Set(custom.ids)
    const list = all.filter(
      (g) =>
        (!platform || g.platform === platform) &&
        (!ids || ids.has(g.id)) &&
        (route !== 'Favorites' || g.favorite) &&
        (!options.installedOnly || g.installed) &&
        (!options.favoritesOnly || g.favorite) &&
        (platform || !options.filterPlatform || g.platform === options.filterPlatform) &&
        (!options.filterGenre || g.info.genres.includes(options.filterGenre)) &&
        (!query || score(g.info.title, query)),
    )
    return collection && !custom ? grouped(list, collection) : ordered(list, p.sort)
  }, [all, custom, collection, p.sort, route, query, platform, options])
  return (
    <div className="library-page page">
      <header className="row">
        <h1>
          {platform && <Brand id={platform} size={22} />}
          {route === 'Favorites' && <Heart className="title-heart" />}
          {custom && <CategoryIcon name={custom.icon} />}
          <span className="truncate">{custom ? title : t(title)}</span>
          <span className="count">{results.length}</span>
        </h1>
        <div className="flex gap-2">
          <IconBtn
            label="Refresh library"
            disabled={scanning}
            onClick={() => void scan(platform ?? undefined)}
          >
            {scanning ? <Spinner /> : <RefreshCw />}
          </IconBtn>
          {custom ? (
            <Button onClick={() => modal('collection', { collection: custom })}>
              {t('Edit collection')}
            </Button>
          ) : (
            <Button onClick={() => modal('game')}>
              <Plus />
              {t('Add game')}
            </Button>
          )}
        </div>
      </header>
      <div className="toolbar">
        <label className="search">
          <Search />
          <input placeholder={t('Search games')} value={q} onChange={(e) => search(e.target.value)} />
        </label>
        <Button className={filters ? 'active' : ''} onClick={() => show(!filters)}>
          <SlidersHorizontal />
          {t('Filters')}
          {Object.values(options).some(Boolean) && <i className="dot" />}
        </Button>
        <div className="grow" />
        {(!collection || custom) && (
          <Select value={p.sort} options={sorts} onChange={(sort) => pref({ sort })} label="Sort by" />
        )}
        {p.view === 'Grid' && (
          <input
            className="card-slider"
            type="range"
            aria-label={t('Card size')}
            min="138"
            max="275"
            value={p.cardSize}
            onChange={(e) => pref({ cardSize: +e.target.value })}
          />
        )}
        <div className="segments">
          {[Grid2X2, List, Rows3].map((Icon, i) => {
            const view = ['Grid', 'List', 'Compact'][i]
            return (
              <IconBtn
                key={i}
                label={view}
                className={p.view === view ? 'active' : ''}
                onClick={() => pref({ view })}
              >
                <Icon />
              </IconBtn>
            )
          })}
        </div>
      </div>
      {filters && (
        <div className="toolbar filters">
          {!platform && (
            <Select
              label="Platform"
              value={options.filterPlatform}
              options={{ '': 'All platforms', ...choices }}
              onChange={(filterPlatform) => edit({ filterPlatform })}
            />
          )}
          <Select
            label="Genre"
            value={options.filterGenre}
            options={{ '': 'All genres', ...genres }}
            onChange={(filterGenre) => edit({ filterGenre })}
          />
          <Button
            aria-pressed={options.installedOnly}
            onClick={() => edit({ installedOnly: !options.installedOnly })}
          >
            <Check />
            {t('Installed')}
          </Button>
          <Button
            aria-pressed={options.favoritesOnly}
            onClick={() => edit({ favoritesOnly: !options.favoritesOnly })}
          >
            <Heart />
            {t('Favorites')}
          </Button>
          <button
            className="link"
            onClick={() => {
              edit({ filterGenre: '', filterPlatform: '', installedOnly: false, favoritesOnly: false })
              search('')
            }}
          >
            {t('Clear')}
          </button>
        </div>
      )}
      {results.length ? (
        <Virtual games={results} />
      ) : scanning ? (
        <div className="skeleton tall" />
      ) : q.trim() || Object.values(options).some(Boolean) ? (
        <Empty title="No matching games">
          <Button
            onClick={() => {
              edit({ filterGenre: '', filterPlatform: '', installedOnly: false, favoritesOnly: false })
              search('')
            }}
          >
            {t('Clear')}
          </Button>
        </Empty>
      ) : route === 'Favorites' || !!custom ? (
        <Empty
          title={custom ? 'This category is empty' : 'No favorites yet'}
          body={
            custom
              ? 'Drag a game onto a category in the sidebar, or open its menu to organize it.'
              : 'Select the heart on any game to save it here.'
          }
        >
          <Button className="primary" onClick={() => jump('Library')}>
            {t('Browse library')}
          </Button>
        </Empty>
      ) : (
        <Empty title="Your library is empty" body="Scan for installed games or add a game manually.">
          <AddControls />
        </Empty>
      )}
    </div>
  )
}
