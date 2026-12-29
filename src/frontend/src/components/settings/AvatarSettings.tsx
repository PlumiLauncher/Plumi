import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Camera, Trash2, ZoomIn, ZoomOut, Undo, PenLine } from '../../icons'
import { t } from '../../locales'
import { api } from '../../services/native'
import { useApp, fail, pref, flush, toast } from '../../stores/app'
import { frame, centered, moveCrop } from '../../utils/avatar'
import { Button, IconBtn, Dialog, readArt, Spinner } from '../ui'
import { Avatar } from '../ui/Avatar'

async function decode(src: string) {
  const img = new Image()
  img.src = src
  await img.decode()
  if (!img.naturalWidth || !img.naturalHeight || img.naturalWidth * img.naturalHeight > 50_000_000)
    throw new Error(t('Choose a smaller picture.'))
  return img
}
async function load(file: File) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 12_000_000)
    throw new Error(t('Choose a PNG, JPEG or WebP under 12 MB'))
  const reader = new FileReader()
  const data = await new Promise<string>((resolve, reject) => {
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
  return decode(data)
}

export function AvatarSettings() {
  const avatar = useApp((s) => s.p.avatar)
  const input = useRef<HTMLInputElement>(null)
  const [image, setImage] = useState<HTMLImageElement>()
  const [loading, wait] = useState(false)
  async function choose(task: Promise<HTMLImageElement>) {
    wait(true)
    try {
      setImage(await task)
    } catch (e) {
      fail(e instanceof DOMException ? t('Could not read this image.') : e)
    } finally {
      wait(false)
    }
  }
  async function apply(id: string) {
    pref({ avatar: id })
    try {
      await flush()
    } catch (e) {
      pref({ avatar })
      throw e
    }
    setImage(undefined)
    toast('Saved')
  }
  return (
    <div className="portrait-settings" data-name={t('Profile picture')}>
      <button
        className="avatar-button"
        aria-label={t(avatar ? 'Crop picture' : 'Upload picture')}
        disabled={loading}
        onClick={() => (avatar ? void choose(readArt(avatar).then(decode)) : input.current?.click())}
      >
        <Avatar />
        <span className="camera">
          <Camera />
        </span>
      </button>
      <div className="grow">
        <h3>{t('Profile picture')}</h3>
        <small>PNG, JPG, WebP · 12 MB</small>
      </div>
      <div className="portrait-actions">
        <input
          type="file"
          hidden
          ref={input}
          accept="image/png,image/jpeg,image/webp"
          aria-label={t('Upload picture')}
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) void choose(load(file))
          }}
        />
        <Button disabled={loading} onClick={() => input.current?.click()}>
          {loading ? <Spinner /> : <Camera />}
          {t(avatar ? 'Change' : 'Upload picture')}
        </Button>
        {avatar && (
          <>
            <IconBtn
              disabled={loading}
              label="Crop picture"
              onClick={() => void choose(readArt(avatar).then(decode))}
            >
              <PenLine />
            </IconBtn>
            <IconBtn
              disabled={loading}
              label="Remove picture"
              className="danger"
              onClick={() => void apply('')}
            >
              <Trash2 />
            </IconBtn>
          </>
        )}
      </div>
      {image &&
        createPortal(
          <CropPicture image={image} close={() => setImage(undefined)} apply={apply} />,
          document.body,
        )}
    </div>
  )
}

function CropPicture({
  image,
  close,
  apply,
}: {
  image: HTMLImageElement
  close: () => void
  apply: (id: string) => Promise<void>
}) {
  const w = image.naturalWidth,
    h = image.naturalHeight
  const [crop, setCrop] = useState(centered)
  const drag = useRef<{ id: number; x: number; y: number }>(null)
  const [busy, wait] = useState(false)
  const { x, y, size, focus } = frame(w, h, crop)
  function zoom(by: number) {
    setCrop(frame(w, h, { ...focus, zoom: by }).focus)
  }
  function shift(dx: number, dy: number) {
    setCrop((c) => moveCrop(w, h, c, dx, dy))
  }
  async function save() {
    if (busy) return
    wait(true)
    try {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 384
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error(t('Could not read this image.'))
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(image, x, y, size, size, 0, 0, 384, 384)
      const data = canvas.toDataURL('image/png').split(',')[1]
      const id = await api<string>({ op: 'avatar', data })
      await apply(id)
    } catch (e) {
      fail(e)
      wait(false)
    }
  }
  return (
    <Dialog
      title="Crop picture"
      wide="crop-dialog"
      onClose={() => {
        if (!busy) close()
      }}
    >
      <div className="crop-stage">
        <div
          className="crop-frame"
          tabIndex={0}
          role="group"
          aria-label={t('Drag or use arrow keys to position your picture.')}
          onPointerDown={(e) => {
            if (busy || !e.isPrimary || e.button !== 0) return
            e.currentTarget.setPointerCapture(e.pointerId)
            drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
          }}
          onPointerMove={(e) => {
            const last = drag.current
            if (!last || last.id !== e.pointerId) return
            const width = e.currentTarget.getBoundingClientRect().width
            shift((e.clientX - last.x) / width, (e.clientY - last.y) / width)
            last.x = e.clientX
            last.y = e.clientY
          }}
          onLostPointerCapture={() => {
            drag.current = null
          }}
          onKeyDown={(e) => {
            const step = e.shiftKey ? 0.1 : 0.025
            if (e.key === 'ArrowLeft') shift(-step, 0)
            else if (e.key === 'ArrowRight') shift(step, 0)
            else if (e.key === 'ArrowUp') shift(0, -step)
            else if (e.key === 'ArrowDown') shift(0, step)
            else return
            e.preventDefault()
          }}
        >
          <img
            draggable={false}
            src={image.src}
            alt=""
            style={{
              width: (100 * w) / size + '%',
              height: (100 * h) / size + '%',
              left: (-100 * x) / size + '%',
              top: (-100 * y) / size + '%',
            }}
          />
        </div>
      </div>
      <div className="zoom-control">
        <IconBtn label="Zoom out" disabled={crop.zoom <= 1} onClick={() => zoom(crop.zoom - 0.2)}>
          <ZoomOut />
        </IconBtn>
        <input
          type="range"
          min={1}
          max={4}
          step={0.01}
          value={crop.zoom}
          aria-label={t('Zoom')}
          onChange={(e) => zoom(+e.target.value)}
        />
        <IconBtn label="Zoom in" disabled={crop.zoom >= 4} onClick={() => zoom(crop.zoom + 0.2)}>
          <ZoomIn />
        </IconBtn>
        <small>{Math.round(crop.zoom * 100)}%</small>
        <IconBtn label="Reset" onClick={() => setCrop(centered)}>
          <Undo />
        </IconBtn>
      </div>
      <small>{t('Drag or use arrow keys to position your picture.')}</small>
      <footer>
        <Button disabled={busy} onClick={close}>
          {t('Cancel')}
        </Button>
        <Button disabled={busy} className="primary" onClick={() => void save()}>
          {busy && <Spinner />}
          {t('Save changes')}
        </Button>
      </footer>
    </Dialog>
  )
}
