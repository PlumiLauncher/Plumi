import { useState } from 'react'
import { Plus, Trash2, Heart } from '../../icons'
import { symbols, CategoryIcon } from './categories'
import { t } from '../../locales'
import {
  confirmAction,
  dismiss,
  fail,
  modal,
  mutate,
  useApp,
  flag,
  get,
  jump,
  toast,
} from '../../stores/app'
import { Button, Dialog, Field, IconBtn, Toggle } from '../ui'
export function Organization() {
  const { popup, collections, games } = useApp(),
    g = popup?.game && games.find((game) => game.id === popup.game!.id),
    c = popup?.collection
  const [name, change] = useState(c?.name || ''),
    [icon, choose] = useState(c?.icon || 'Folder'),
    [busy, wait] = useState(false)
  const taken =
    name.trim().toLocaleLowerCase() === t('Favorites').toLocaleLowerCase() ||
    collections.some(
      (v) => v.id !== c?.id && v.name.trim().toLocaleLowerCase() === name.trim().toLocaleLowerCase(),
    )
  if (popup?.type === 'membership' && g)
    return (
      <Dialog title="Add to collection">
        <div className="stack scroll category-picker">
          <b>{g.info.title}</b>
          <div className="row">
            <span>
              <Heart />
              {t('Favorites')}
            </span>
            <Toggle value={g.favorite} label="Favorites" onChange={() => flag(g, 'favorite')} />
          </div>
          {collections.map((v) => (
            <div className="row" key={v.id}>
              <span>
                <CategoryIcon name={v.icon} />
                {v.name}
              </span>
              <Toggle
                value={v.ids.includes(g.id)}
                onChange={(add) => void mutate({ op: 'member', id: v.id, game: g.id, add }).catch(fail)}
                label={v.name}
              />
            </div>
          ))}
          <Button onClick={() => modal('collection', { game: g })}>
            <Plus />
            {t('New collection')}
          </Button>
        </div>
      </Dialog>
    )
  async function submit() {
    if (busy || taken || !name.trim()) return
    wait(true)
    try {
      const id = await mutate<string>({ op: 'collection', id: c?.id, name, icon })
      if (g) await mutate({ op: 'member', id, game: g.id, add: true })
      dismiss()
      toast('Saved')
      if (!c && !g) jump(('list/' + id) as `list/${string}`)
    } finally {
      wait(false)
    }
  }
  return (
    <Dialog title={c ? 'Edit collection' : 'New collection'}>
      <div className="stack">
        {g && <p className="truncate">{g.info.title}</p>}
        <Field label="Collection name">
          <input
            autoFocus
            value={name}
            maxLength={72}
            onChange={(e) => change(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && name.trim()) void submit().catch(fail)
            }}
          />
        </Field>
        {taken && <small role="alert">{t('This name is already in use.')}</small>}
        <div className="category-icons">
          {Object.entries(symbols).map(([k, Icon]) => (
            <IconBtn label={k} key={k} aria-pressed={icon === k} onClick={() => choose(k)}>
              <Icon />
            </IconBtn>
          ))}
        </div>
      </div>
      <footer>
        {c && (
          <IconBtn
            className="danger mr-auto"
            label="Delete collection"
            onClick={() =>
              confirmAction(
                t('Delete collection') + ' · ' + c.name + '?',
                () =>
                  void mutate({ op: 'deleteCollection', id: c.id })
                    .then(() => {
                      if (get().route === 'list/' + c.id) jump('Collections')
                    })
                    .catch(fail),
              )
            }
          >
            <Trash2 />
          </IconBtn>
        )}
        <Button onClick={dismiss}>{t('Cancel')}</Button>
        <Button
          className="primary"
          disabled={!name.trim() || taken || busy}
          onClick={() => void submit().catch(fail)}
        >
          {t('Save changes')}
        </Button>
      </footer>
    </Dialog>
  )
}
