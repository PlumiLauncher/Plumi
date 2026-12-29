import { useEffect, useRef, useState, type ReactNode, type ButtonHTMLAttributes } from 'react'
import { Check, ChevronDown, LoaderCircle, X, Gamepad2 } from '../../icons'
import {
  SiSteam,
  SiOsu,
  SiEpicgames,
  SiUbisoft,
  SiEa,
  SiBattledotnet,
  SiGogdotcom,
  SiRockstargames,
  SiRiotgames,
  SiRoblox,
} from 'react-icons/si'
import { FaXbox, FaAmazon } from 'react-icons/fa'
import { t } from '../../locales'
import { platforms, type PlatformId, type Game } from '../../types'
import { api } from '../../services/native'
import { dismiss } from '../../stores/app'
import mascot from '../../../src-tauri/icons/icon.png'
export const icons = {
  steam: SiSteam,
  osu: SiOsu,
  epic: SiEpicgames,
  xbox: FaXbox,
  ubisoft: SiUbisoft,
  ea: SiEa,
  battle: SiBattledotnet,
  gog: SiGogdotcom,
  rockstar: SiRockstargames,
  riot: SiRiotgames,
  roblox: SiRoblox,
  amazon: FaAmazon,
  other: Gamepad2,
}
export function Brand({ id, size = 17 }: { id: PlatformId; size?: number }) {
  const Icon = icons[id] || Gamepad2
  return (
    <span className="brand" title={platforms[id]} aria-label={platforms[id]}>
      <Icon size={size} />
    </span>
  )
}
export const Plumi = ({ size = 30 }: { size?: number }) => (
  <img className="mascot" src={mascot} width={size} height={size} alt="Plumi" draggable={false} />
)
export const Spinner = () => <LoaderCircle className="spin" aria-label={t('Loading')} />
export function Button({ children, className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button className={'btn ' + className} {...rest}>
      {children}
    </button>
  )
}
export function IconBtn({
  label,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button aria-label={t(label)} title={t(label)} className={'icon ' + className} {...props} />
}
export function Toggle({
  value,
  onChange,
  label,
  disabled,
}: {
  value: boolean
  onChange: (v: boolean) => void
  label: string
  disabled?: boolean
}) {
  return (
    <button
      role="switch"
      disabled={disabled}
      aria-label={t(label)}
      aria-checked={value}
      className="toggle"
      onClick={() => onChange(!value)}
    >
      <i />
    </button>
  )
}
export function Select({
  value,
  options,
  onChange,
  label,
  className = '',
}: {
  value: string
  options: readonly string[] | Record<string, string>
  onChange: (v: string) => void
  label: string
  className?: string
}) {
  const list = Array.isArray(options) ? options.map((o) => [o, o]) : Object.entries(options)
  const box = useRef<HTMLDivElement>(null)
  const [open, show] = useState(false),
    [above, up] = useState(false)
  const idx = Math.max(
    0,
    list.findIndex(([k]) => k === value),
  )
  useEffect(() => {
    if (!open) return
    const el = box.current
    const out = (e: Event) => {
      if (!el?.contains(e.target as Node)) show(false)
    }
    document.addEventListener('pointerdown', out)
    el?.querySelectorAll<HTMLButtonElement>('[role=option]')[idx]?.focus({ preventScroll: true })
    return () => document.removeEventListener('pointerdown', out)
  }, [open, idx])
  const end = () => {
    show(false)
    box.current?.querySelector('button')?.focus()
  }
  return (
    <div
      ref={box}
      className={'select ' + className}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.stopPropagation()
          end()
        }
        if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
          e.preventDefault()
          const items = Array.from(box.current!.querySelectorAll<HTMLButtonElement>('[role=option]'))
          if (!open) {
            show(true)
            return
          }
          items[
            (items.indexOf(e.target as HTMLButtonElement) +
              (e.key === 'ArrowDown' ? 1 : -1) +
              items.length) %
              items.length
          ]?.focus()
        }
        if (e.key === 'Tab') show(false)
      }}
    >
      <button
        className="btn"
        aria-label={t(label)}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={(e) => {
          up(e.currentTarget.getBoundingClientRect().bottom > innerHeight - 285)
          show(!open)
        }}
      >
        {t(list[idx]?.[1] ?? label)}
        <ChevronDown size={15} />
      </button>
      {open && (
        <div role="listbox" className={'menu ' + (above ? 'above' : '')}>
          {list.map(([k, v]) => (
            <button
              key={k}
              role="option"
              aria-selected={k === value}
              onClick={() => {
                onChange(k)
                end()
              }}
            >
              {t(v)}
              {k === value && <Check size={15} />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
export function Dialog({
  title,
  children,
  wide = '',
  onClose = dismiss,
}: {
  title: string
  children: ReactNode
  wide?: string
  onClose?: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    const focus = el.querySelector<HTMLInputElement>(
      'input:not([type=checkbox],[type=range],[type=color],[disabled])',
    )
    if (focus && (!el.classList.contains('settings') || el.classList.contains('palette'))) focus.focus()
    else if (el.classList.contains('settings')) el.focus()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      aria-label={t(title)}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          const b = e.currentTarget.getBoundingClientRect()
          if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)
            onClose()
        }
      }}
      className={'dialog ' + wide}
    >
      <div className="dialogHead">
        <h2>{t(title)}</h2>
        <IconBtn label="Close" onClick={onClose}>
          <X />
        </IconBtn>
      </div>
      {children}
    </dialog>
  )
}
export function Empty({
  title,
  body,
  children,
}: {
  title: string
  body?: string
  children?: ReactNode
}) {
  return (
    <section className="empty">
      <Plumi size={94} />
      <h2>{t(title)}</h2>
      {body && <p>{t(body)}</p>}
      <div className="flex gap-2 justify-center">{children}</div>
    </section>
  )
}
const memory = new Map<string, string>(),
  pending = new Map<string, Promise<string>>()
export async function readArt(key: string) {
  if (memory.has(key)) return memory.get(key)!
  if (pending.has(key)) return pending.get(key)!
  const job = api<string>({ op: 'art', id: key })
    .then((s) => {
      if (s.length < 2_000_000) {
        let total = s.length
        for (const item of memory.values()) total += item.length
        while (memory.size && (memory.size >= 84 || total > 25_000_000)) {
          const first = memory.keys().next().value!
          total -= memory.get(first)!.length
          memory.delete(first)
        }
        memory.set(key, s)
      }
      return s
    })
    .finally(() => pending.delete(key))
  pending.set(key, job)
  return job
}
export function Artwork({
  game,
  kind = 'cover',
  id,
  className = '',
}: {
  game?: Game
  kind?: 'cover' | 'background' | 'logo'
  id?: string
  className?: string
}) {
  const key =
    id ?? (game?.info[kind] || (game?.source === 'steam' ? 'steam/' + game.target + '/' + kind : ''))
  const fallback = game?.source === 'steam' ? 'steam/' + game.target + '/' + kind : ''
  const [url, setUrl] = useState('')
  const el = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    setUrl('')
    if (!key) return
    let live = true
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0].isIntersecting) return
        observer.disconnect()
        void readArt(key)
          .catch(() => (fallback && key !== fallback ? readArt(fallback) : ''))
          .then((src) => {
            if (live) setUrl(src)
          })
          .catch(() => {})
      },
      { rootMargin: '220px' },
    )
    if (el.current) observer.observe(el.current)
    return () => {
      live = false
      observer.disconnect()
    }
  }, [key, fallback])
  const n = [...(game?.info.title || '')].reduce((x, c) => x + c.charCodeAt(0), 0)
  return (
    <span ref={el} className={'art ' + className + ' ' + kind + ' tone' + (n % 6)}>
      {url ? (
        <img loading="lazy" src={url} alt="" />
      ) : kind === 'cover' && game ? (
        <span className="fallback">
          <Brand id={game.platform} size={34} />
          <b>{game.info.title}</b>
        </span>
      ) : null}
    </span>
  )
}
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{t(label)}</span>
      {children}
    </label>
  )
}
