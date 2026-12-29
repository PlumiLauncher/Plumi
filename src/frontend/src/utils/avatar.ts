export function initial(name: string, locale: string) {
  const first = (s: string) =>
    typeof Intl.Segmenter === 'function'
      ? new Intl.Segmenter(locale, { granularity: 'grapheme' }).segment(s)[Symbol.iterator]().next()
          .value?.segment
      : Array.from(s)[0]
  return first((first(name.trim()) ?? '').toLocaleUpperCase(locale)) || '?'
}

export type Crop = { zoom: number; x: number; y: number }
export const centered: Crop = { zoom: 1, x: 0.5, y: 0.5 }
const within = (v: number, a: number, b: number) => Math.max(a, Math.min(v, b))
// Normalized focus and zoom stay independent of the screen size and DPI.
export function frame(w: number, h: number, crop: Crop) {
  const zoom = within(crop.zoom, 1, 4)
  const size = Math.min(w, h) / zoom
  const x = within(crop.x * w - size / 2, 0, w - size)
  const y = within(crop.y * h - size / 2, 0, h - size)
  const focus = { x: (x + size / 2) / w, y: (y + size / 2) / h, zoom }
  return { x, y, size, focus }
}
export function moveCrop(w: number, h: number, crop: Crop, dx: number, dy: number): Crop {
  const { size, focus } = frame(w, h, crop)
  return frame(w, h, { zoom: focus.zoom, x: focus.x - (dx * size) / w, y: focus.y - (dy * size) / h })
    .focus
}
