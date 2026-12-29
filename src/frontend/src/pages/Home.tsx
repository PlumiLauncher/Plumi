import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  Heart,
  LibraryBig,
  Plus,
  Flame,
  History,
  Check,
  Clock3,
  DownloadCloud,
  PackageOpen,
} from '../icons'
import { CategoryIcon, dropProps } from '../components/library/categories'
import { Transfer } from '../components/ui/Transfer'
import { useMemo, useState } from 'react'
import { Brand, Button, Empty, IconBtn, Spinner, Artwork } from '../components/ui'
import { menuFor, PlayButton, Shelf } from '../components/library/Card'
import { api } from '../services/native'
import { date, fail, flag, jump, modal, set, useApp } from '../stores/app'
import { artName } from '../utils/navigation'
import { time, grouped, smart, ordered } from '../utils/library'
import { type Route, platforms } from '../types'
import { t } from '../locales'
import { AddControls } from './Library'
export function Home() {
  const { games, p, platforms: found, scanning } = useApp()
  const all = useMemo(() => games.filter((g) => p.showHidden || !g.hidden), [games, p.showHidden])
  const installed = grouped(all, 'Installed'),
    recent = grouped(all, 'Recently played'),
    added = grouped(all, 'Recently added')
  const picks = Array.from(
    new Set([...recent.filter((g) => g.installed), ...added.filter((g) => g.installed), ...added]),
  ).slice(0, 6)
  const [slide, move] = useState(0),
    g = picks[slide % picks.length]
  if (!g)
    return (
      <div className="page home">
        <h1>{t('Home')}</h1>
        {scanning ? (
          <div className="skeleton tall" />
        ) : (
          <Empty
            title={'Your games belong here'}
            body="Scan for installed games or add a game manually."
          >
            <AddControls />
          </Empty>
        )}
      </div>
    )
  return (
    <div className="page home">
      <header className="row">
        <h1>{t('Home')}</h1>
        <button className="quiet" onClick={() => jump('Library')}>
          <LibraryBig />
          {t('Library')}
          <ChevronRight />
        </button>
      </header>
      <div className="hero" key={g.id}>
        {p.backgrounds && <Artwork game={g} kind="background" />}
        <div className="shade" />
        <div className="hero-copy">
          <span className="eyebrow">
            <Brand id={g.platform} />
            {t(g.last ? 'Continue playing' : 'Recently added')}
          </span>
          <button className="hero-title" onClick={() => jump(('game/' + g.id) as Route)}>
            {g.info.title}
          </button>
          <small>
            {platforms[g.platform]} ·{' '}
            {g.last
              ? time(g.played) + ' · ' + date(g.last)
              : t(g.installed ? 'Installed' : 'Not installed')}
          </small>
          <div className="flex gap-2">
            <PlayButton g={g} />
            <IconBtn
              className="hero-fav"
              aria-pressed={g.favorite}
              label={g.favorite ? 'Remove from favorites' : 'Add to favorites'}
              onClick={() => flag(g, 'favorite')}
            >
              <Heart />
            </IconBtn>
            <IconBtn label="More options" onClick={(e) => menuFor(e, g)}>
              <Ellipsis />
            </IconBtn>
          </div>
        </div>
        {picks.length > 1 && (
          <div className="slide-controls">
            <IconBtn label="Previous" onClick={() => move((slide + picks.length - 1) % picks.length)}>
              <ChevronLeft />
            </IconBtn>
            <small>
              {(slide % picks.length) + 1} / {picks.length}
            </small>
            <IconBtn label="Next" onClick={() => move((slide + 1) % picks.length)}>
              <ChevronRight />
            </IconBtn>
          </div>
        )}
      </div>
      <Shelf title="Recently played" items={recent} target="list/Recently played" />
      <Shelf title="Recently added" items={added} target="list/Recently added" />
      <Shelf title="Favorites" items={all.filter((g) => g.favorite)} target="Favorites" />
      <Shelf title="Installed" items={installed} target="list/Installed" />
      <Shelf
        title="Recently released"
        items={ordered(
          all.filter(
            (g) =>
              Date.parse(g.info.release) <= Date.now() &&
              Date.parse(g.info.release) > Date.now() - 180 * 86400000,
          ),
          'Release date',
        )}
        target="Discover"
      />
      <section className="stats">
        {[
          [all.length, 'Total games'],
          [installed.length, 'Installed'],
          [time(all.reduce((n, g) => n + g.played, 0)), 'Playtime'],
          [found.filter((v) => v.detected).length, 'Detected platforms'],
        ].map(([n, l]) => (
          <div key={l}>
            <b>{n}</b>
            <small>{t(String(l))}</small>
          </div>
        ))}
      </section>
    </div>
  )
}
export function Collections() {
  const { collections, games, p } = useApp()
  const visible = games.filter((g) => p.showHidden || !g.hidden)
  const byId = new Map(visible.map((g) => [g.id, g]))
  return (
    <div className="page collections">
      <header className="row">
        <h1>{t('Collections')}</h1>
        <Button className="primary" onClick={() => modal('collection')}>
          <Plus />
          {t('New collection')}
        </Button>
      </header>
      <h2>{t('Smart collections')}</h2>
      <div className="smart">
        <button className="built-in" onClick={() => jump('Favorites')} {...dropProps('Favorites')}>
          <Heart />
          {t('Favorites')}
          <small>{visible.filter((g) => g.favorite).length}</small>
        </button>
        {smart.map((name, i) => {
          const Icon = [History, Check, Clock3, Flame, PackageOpen][i]
          return (
            <button key={name} onClick={() => jump(('list/' + name) as Route)}>
              <Icon />
              {t(name)}
              <small>{grouped(visible, name).length}</small>
            </button>
          )
        })}
      </div>
      <h2>{t('My collections')}</h2>
      {!collections.length && (
        <Empty
          title="Create your first collection"
          body="Group games by genre, mood, or who you play with."
        >
          <Button onClick={() => modal('collection')}>
            <Plus />
            {t('New collection')}
          </Button>
        </Empty>
      )}
      <div className="collection-grid">
        {collections.map((c) => {
          const members = c.ids.flatMap((id) => byId.get(id) ?? [])
          return (
            <article key={c.id} {...dropProps(c.id)}>
              <button className="grow" onClick={() => jump(('list/' + c.id) as Route)}>
                <CategoryIcon name={c.icon} />
                <b>{c.name}</b>
                <small>
                  {members.length} {t(members.length === 1 ? 'game' : 'games')}
                </small>
              </button>
              {!!members.length && (
                <div className="sample-covers">
                  {members.slice(0, 3).map((g) => (
                    <Artwork key={g.id} game={g} />
                  ))}
                </div>
              )}
              <IconBtn label="Edit collection" onClick={() => modal('collection', { collection: c })}>
                <Ellipsis />
              </IconBtn>
            </article>
          )
        })}
      </div>
      {!!collections.length && (
        <p>{t('Drag a game onto a category in the sidebar, or open its menu to organize it.')}</p>
      )}
    </div>
  )
}
export function Discover() {
  const games = useApp((s) => s.games).filter((g) => !g.hidden)
  return (
    <div className="page">
      <h1>{t('Discover')}</h1>
      <h2 className="spaced">{t('Browse stores')}</h2>
      <div className="stores">
        {(['steam', 'epic', 'gog'] as const).map((id) => (
          <button
            key={id}
            onClick={() => void api({ op: 'open', kind: id === 'steam' ? 'store' : id }).catch(fail)}
          >
            <Brand id={id} size={29} />
            {platforms[id]}
            <ArrowUpRight />
          </button>
        ))}
      </div>
      <Shelf title="Never played" target="list/Never played" items={grouped(games, 'Never played')} />
      <Shelf
        title="Release date"
        target="Library"
        items={ordered(
          games.filter((g) => g.info.release),
          'Release date',
        )}
      />
      <Shelf title="Most played" target="list/Most played" items={grouped(games, 'Most played')} />
    </div>
  )
}
export function Downloads() {
  const { jobs, platforms: found } = useApp()
  return (
    <div className="page">
      <header className="row">
        <h1>{t('Downloads')}</h1>
        <Button
          disabled={!jobs.some((j) => j.state !== 'active')}
          onClick={() => set({ jobs: jobs.filter((j) => j.state === 'active') })}
        >
          {t('Clear completed')}
        </Button>
      </header>
      {jobs.length ? (
        jobs.map((job) => (
          <div className="row job" key={job.id}>
            {job.state === 'active' ? <Spinner /> : <DownloadCloud />}
            <b className="grow">{artName(job.name)}</b>
            {t(job.state)}
            {job.state === 'active' && <Transfer />}
          </div>
        ))
      ) : (
        <Empty
          title="No active downloads"
          body="Game downloads are managed in each platform’s own app."
        />
      )}
      <div className="platform-list">
        {found
          .filter((v) => v.canOpen)
          .map((v) => (
            <Button key={v.id} onClick={() => void api({ op: 'client', platform: v.id }).catch(fail)}>
              <Brand id={v.id} />
              {platforms[v.id]}
              <ArrowUpRight />
            </Button>
          ))}
      </div>
    </div>
  )
}
