import { Transfer } from '../ui/Transfer'
import { useState, useEffect } from 'react'
import { FolderOpen, ImagePlus, Search, Plus, X, Check } from '../../icons'
import { blankGame, platforms, type Game, type Info } from '../../types'
import { api } from '../../services/native'
import { dismiss, fail, save, startJob, useApp } from '../../stores/app'
import { t } from '../../locales'
import { Artwork, Button, Dialog, Field, IconBtn, Select, Spinner } from '../ui'
type Match = { appid: number; name: string }
export function Editor() {
  const active = useApp((s) => s.jobs.some((j) => j.state === 'active'))
  const popup = useApp((s) => s.popup)!
  const [g, update] = useState<Game>(popup.game ?? blankGame),
    [tab, show] = useState(popup.detail === 'lookup' ? 'General' : popup.detail || 'General')
  const [candidates, setMatches] = useState<Match[]>([]),
    [busy, wait] = useState(false),
    [message, problem] = useState('')
  const set = (patch: Partial<Game>) => update((prev) => ({ ...prev, ...patch }))
  const info = (patch: Partial<Info>) =>
    update((prev) => ({ ...prev, info: { ...prev.info, ...patch } }))
  const manual = g.source === 'manual'
  async function perform(job: () => Promise<void>) {
    wait(true)
    problem('')
    try {
      await job()
    } catch (e) {
      problem(String(e))
    } finally {
      wait(false)
    }
  }
  async function pick(key: 'exe' | 'cwd' | 'cover' | 'background' | 'logo' | 'screenshots') {
    const result = await api<string | null>({
      op: 'pick',
      kind: key === 'cwd' ? 'folder' : key === 'exe' ? 'exe' : 'image',
    })
    if (!result) return
    if (key === 'exe') {
      set({ exe: result })
      if (!g.info.title)
        info({
          title:
            result
              .split(/[\\/]/)
              .pop()
              ?.replace(/\.exe$/i, '') || '',
        })
    } else if (key === 'cwd') set({ cwd: result })
    else if (key === 'screenshots') info({ screenshots: [...g.info.screenshots, result] })
    else info({ [key]: result })
  }
  function searchDetails() {
    void perform(async () => {
      const matches = await api<Match[]>({ op: 'lookup', title: g.info.title })
      if (!matches.length) problem(t('No matching games'))
      setMatches(matches)
    })
  }
  useEffect(() => {
    if (popup.detail === 'lookup') searchDetails()
  }, [])
  function match(m: Match) {
    void perform(async () => {
      const done = startJob(m.name)
      try {
        const v = await api<Info>({ op: 'match', appid: m.appid })
        info({
          ...v,
          cover: v.cover || g.info.cover,
          background: v.background || g.info.background,
          logo: v.logo || g.info.logo,
          notes: g.info.notes,
          screenshots: v.screenshots.length ? v.screenshots : g.info.screenshots,
        })
        done(!!(v.cover || v.background || v.logo || v.screenshots.length))
        setMatches([])
      } catch (e) {
        done(false)
        throw e
      }
    })
  }
  function path(k: 'exe' | 'cwd', label: string) {
    return (
      <Field label={label}>
        <span className="file">
          <input
            value={g[k]}
            placeholder={t('Choose a file or folder')}
            onChange={(e) => set({ [k]: e.target.value })}
          />
          <IconBtn label={label} onClick={() => void perform(() => pick(k))}>
            <FolderOpen />
          </IconBtn>
        </span>
      </Field>
    )
  }
  const close = () => {
    if (active) void api({ op: 'transfer', action: 'cancel' }).catch(fail)
    dismiss()
  }
  return (
    <Dialog title={g.id ? 'Edit game information' : 'Add game'} wide="editor" onClose={close}>
      <nav className="tabs">
        {['General', 'Details', 'Artwork'].map((v) => (
          <button key={v} aria-pressed={tab === v} onClick={() => show(v)}>
            {t(v)}
          </button>
        ))}
      </nav>
      <fieldset disabled={busy} className="scroll form-body">
        {tab === 'General' && (
          <>
            <Field label="Game name">
              <input
                value={g.info.title}
                maxLength={180}
                autoFocus
                onChange={(e) => info({ title: e.target.value })}
              />
            </Field>
            <div className="row">
              <Button disabled={g.info.title.trim().length < 2} onClick={searchDetails}>
                <Search />
                {t('Find metadata')}
              </Button>
              <small>{t('Search the Steam Store by title')}</small>
            </div>
            {!!candidates.length && (
              <div className="matches">
                <small>{t('Select a match to preview its details before saving.')}</small>
                {candidates.map((m) => (
                  <button key={m.appid} onClick={() => match(m)}>
                    {m.name}
                    <small>Steam · {m.appid}</small>
                  </button>
                ))}
              </div>
            )}
            <Field label="Platform">
              {manual ? (
                <Select
                  label="Platform"
                  value={g.platform}
                  options={platforms}
                  onChange={(v) => set({ platform: v as Game['platform'] })}
                />
              ) : (
                <b>{platforms[g.platform]}</b>
              )}
            </Field>
            {manual || !['steam', 'epic', 'xbox'].includes(g.source) ? (
              path('exe', 'Executable path')
            ) : (
              <small className="path">{g.folder}</small>
            )}
            {(manual || g.exe !== popup.game?.exe) && (
              <>
                {path('cwd', 'Working directory')}
                <Field label="Launch arguments">
                  <textarea
                    rows={2}
                    placeholder={t('One argument per line')}
                    value={g.args.join('\n')}
                    onChange={(e) => set({ args: e.target.value ? e.target.value.split('\n') : [] })}
                  />
                </Field>
              </>
            )}
          </>
        )}
        {tab === 'Details' && (
          <>
            <Field label="Description">
              <textarea
                value={g.info.description}
                onChange={(e) => info({ description: e.target.value })}
              />
            </Field>
            {(['developer', 'publisher', 'release'] as const).map((k, i) => (
              <Field key={k} label={['Developer', 'Publisher', 'Release date'][i]}>
                <input value={g.info[k]} onChange={(e) => info({ [k]: e.target.value })} />
              </Field>
            ))}
            <Field label="Genres">
              <input
                placeholder={t('Comma separated')}
                value={g.info.genres.join(',')}
                onChange={(e) => info({ genres: e.target.value.split(',') })}
              />
            </Field>
            <Field label="System requirements">
              <textarea
                value={g.info.requirements}
                onChange={(e) => info({ requirements: e.target.value })}
              />
            </Field>
          </>
        )}
        {tab === 'Artwork' && (
          <>
            {(['cover', 'background', 'logo'] as const).map((k, i) => (
              <div className="row art-row" key={k}>
                <Artwork game={g} kind={k} />
                <b className="grow">{t(['Cover', 'Background', 'Logo'][i])}</b>
                <IconBtn label="Change artwork" onClick={() => void perform(() => pick(k))}>
                  <ImagePlus />
                </IconBtn>
                {g.info[k] && (
                  <IconBtn label="Remove" onClick={() => info({ [k]: '' })}>
                    <X />
                  </IconBtn>
                )}
              </div>
            ))}
            <div className="shots">
              {g.info.screenshots.map((id, i) => (
                <button
                  key={id + i}
                  title={t('Remove')}
                  onClick={() => info({ screenshots: g.info.screenshots.filter((_, j) => j !== i) })}
                >
                  <Artwork id={id} />
                  <X size={14} />
                </button>
              ))}
            </div>
            <Button onClick={() => void perform(() => pick('screenshots'))}>
              <Plus />
              {t('Screenshots')}
            </Button>
          </>
        )}
      </fieldset>
      {active && <Transfer />}
      {message && <p role="alert">{message}</p>}
      <footer>
        <Button onClick={close}>{t('Cancel')}</Button>
        <Button
          className="primary"
          disabled={busy || !g.info.title.trim() || (manual && !g.exe)}
          onClick={() =>
            void perform(async () => {
              await save({
                ...g,
                info: { ...g.info, genres: g.info.genres.map((v) => v.trim()).filter(Boolean) },
              })
              dismiss()
            })
          }
        >
          {busy ? <Spinner /> : <Check />}
          {t(g.id ? 'Save changes' : 'Add game')}
        </Button>
      </footer>
    </Dialog>
  )
}
