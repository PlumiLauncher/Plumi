import { useEffect, useState } from 'react'
import { enrich } from '../services/details'
import { RefreshCw, ChevronRight, Ellipsis, Heart, FolderPlus, FolderOpen, PenLine } from '../icons'
import { Artwork, Brand, Button, IconBtn, Spinner } from '../components/ui'
import { PlayButton, menuFor } from '../components/library/Card'
import { platforms, type Game, type Session } from '../types'
import { date, flag, fail, modal, save, useApp } from '../stores/app'
import { time, size } from '../utils/library'
import { api } from '../services/native'
import { t } from '../locales'
export function Details({ g }: { g: Game }) {
  const { p, running, collections } = useApp()
  const [loading, wait] = useState(false)
  const [problem, report] = useState('')
  const [expanded, expand] = useState(false)
  const groups = collections.filter((c) => c.ids.includes(g.id))
  async function fetchDetails() {
    wait(true)
    report('')
    try {
      await enrich(g, true)
    } catch (e) {
      report(String(e))
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    if (g.source !== 'steam' || !p.onlineDetails || g.info.screenshots.length) return
    const timer = window.setTimeout(() => void fetchDetails(), 310)
    return () => clearTimeout(timer)
  }, [g.id, p.onlineDetails])

  const [tab, show] = useState('Overview'),
    [notes, edit] = useState(g.info.notes),
    [sessions, load] = useState<Session[]>([])
  useEffect(() => {
    if (tab === 'Activity') void api<Session[]>({ op: 'history', id: g.id }).then(load).catch(fail)
  }, [tab, g.id, running])
  const info = g.info
  const fields = [
    ['Platform', platforms[g.platform]],
    ['Developer', info.developer],
    ['Publisher', info.publisher],
    ['Release date', info.release],
    ['Genres', info.genres.join(', ')],
    ['Playtime', time(g.played)],
    ['Added', date(g.added)],
    ['Installation size', g.size ? size(g.size) : ''],
    ['Last played', g.last ? date(g.last, true) : t('Never')],
  ]
  return (
    <div className="details page">
      <section className="hero">
        {p.backgrounds && <Artwork kind="background" game={g} />}
        <div className="shade" />
        <div className="hero-copy">
          <span className="eyebrow">
            <Brand id={g.platform} />
            {platforms[g.platform]}
          </span>
          <Artwork game={g} kind="logo" />
          <h1>{info.title}</h1>
          <div className="detail-summary">
            <span>{t(g.installed ? 'Installed' : 'Not installed')}</span>
            {info.release && <span>{info.release}</span>}
            {g.size > 0 && <span>{size(g.size)}</span>}
            {!!g.played && <span>{time(g.played)}</span>}
          </div>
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
            <IconBtn label="Add to collection" onClick={() => modal('membership', { game: g })}>
              <FolderPlus />
            </IconBtn>
            <IconBtn label="More options" onClick={(e) => menuFor(e, g)}>
              <Ellipsis />
            </IconBtn>
          </div>
        </div>
      </section>
      <nav className="tabs">
        {['Overview', 'Screenshots', 'Activity', 'Details'].map((n) => (
          <button key={n} aria-pressed={tab === n} onClick={() => show(n)}>
            {t(n)}
          </button>
        ))}
        <div className="grow" />
        {g.source === 'steam' && (
          <IconBtn label="Refresh game details" disabled={loading} onClick={() => void fetchDetails()}>
            {loading ? <Spinner /> : <RefreshCw />}
          </IconBtn>
        )}
        <IconBtn label="Edit game information" onClick={() => modal('game', { game: g })}>
          <PenLine />
        </IconBtn>
      </nav>
      {problem && (!info.description || tab === 'Screenshots') && (
        <div className="detail-alert" role="status">
          <small>{t(problem)}</small>
          <button className="link" onClick={() => void fetchDetails()}>
            {t('Retry')}
          </button>
        </div>
      )}
      {tab === 'Overview' && (
        <div className="columns">
          <div>
            <h2>{t('About this game')}</h2>
            {info.description ? (
              <>
                <p className="description">
                  {expanded || info.description.length <= 520
                    ? info.description
                    : info.description.slice(0, 520).trimEnd() + '…'}
                </p>
                {info.description.length > 520 && (
                  <button className="link" onClick={() => expand(!expanded)}>
                    {t(expanded ? 'Show less' : 'Read more')}
                  </button>
                )}
              </>
            ) : loading ? (
              <div className="skeleton" />
            ) : (
              <p className="description">{t('No description available.')}</p>
            )}
            {!info.description && !loading && (
              <button className="link" onClick={() => modal('game', { game: g, detail: 'lookup' })}>
                {t('Find metadata')}
              </button>
            )}
            <h3 className="spaced">{t('Collections')}</h3>
            <div className="chips">
              {g.favorite && (
                <span>
                  <Heart />
                  {t('Favorites')}
                </span>
              )}
              {groups.map((c) => (
                <span key={c.id}>{c.name}</span>
              ))}
              <button onClick={() => modal('membership', { game: g })}>
                <FolderPlus />
                {t('Add to collection')}
                <ChevronRight />
              </button>
            </div>
            <h3 className="spaced">{t('Personal notes')}</h3>
            <textarea
              value={notes}
              onChange={(e) => edit(e.target.value)}
              maxLength={16000}
              placeholder={t('Write a note…')}
            />
            <Button
              disabled={notes === info.notes}
              onClick={() => void save({ ...g, info: { ...info, notes } }).catch(fail)}
            >
              {t('Save notes')}
            </Button>
          </div>
          <dl>
            {fields
              .filter(([, val]) => val)
              .map(([name, val]) => (
                <div key={name}>
                  <dt>{t(name)}</dt>
                  <dd>{val || '—'}</dd>
                </div>
              ))}
          </dl>
        </div>
      )}
      {tab === 'Screenshots' && (
        <div className="shots">
          {info.screenshots.length ? (
            info.screenshots.map((id, i) => (
              <button
                key={id}
                aria-label={t('Screenshots') + ' ' + (i + 1)}
                onClick={() => modal('image', { detail: id })}
              >
                <Artwork id={id} />
              </button>
            ))
          ) : (
            <p>{t(loading ? 'Loading' : 'No screenshots available.')}</p>
          )}
        </div>
      )}
      {tab === 'Activity' && (
        <>
          {!sessions.length && <p>{t('No tracked sessions yet.')}</p>}
          {sessions.map((s, i) => (
            <div className="row job" key={i}>
              {date(s.start, true)}
              <b>{s.active ? t('Running') : time(s.end - s.start)}</b>
            </div>
          ))}
        </>
      )}
      {tab === 'Details' && (
        <div className="stack">
          <h3>{t('Installation folder')}</h3>
          <button
            className="path"
            disabled={!g.installed}
            onClick={() => void api({ op: 'folder', id: g.id }).catch(fail)}
          >
            <FolderOpen size={16} />
            {g.folder}
          </button>
          {g.exe && (
            <>
              <h3>{t('Executable')}</h3>
              <p className="select-text path">{g.exe}</p>
            </>
          )}
          {g.source === 'steam' && <p>Steam App ID · {g.target}</p>}
          <h3>{t('Features')}</h3>
          <p>{info.features.join(' · ') || '—'}</p>
          <h3>{t('System requirements')}</h3>
          <p className="description">{info.requirements || '—'}</p>
          <small>{info.credit}</small>
        </div>
      )}
    </div>
  )
}
