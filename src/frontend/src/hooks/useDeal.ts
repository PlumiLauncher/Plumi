import { useLayoutEffect, type RefObject } from 'react'
import { useApp } from '../stores/app'

// Measure each visible card once. A recycled virtual row must never restart the deal.
export function useDeal(ref: RefObject<HTMLDivElement | null>, ready = true) {
  const motion = useApp((s) => s.p.animations && !s.p.reduced)
  useLayoutEffect(() => {
    const el = ref.current
    const media = matchMedia('(prefers-reduced-motion: reduce)')
    if (!ready || !el || !motion || media.matches) return
    const cards = [...el.querySelectorAll<HTMLElement>('.game')].slice(0, 20)
    const rect = el.getBoundingClientRect()
    const items = cards
      .map((card) => ({ card, box: card.getBoundingClientRect() }))
      .filter(({ box }) => box.left < rect.right && box.top < rect.bottom)
    const animations = items.flatMap(({ card, box }, index) => {
      const list = !card.classList.contains('Grid')
      const dx = list ? -44 : Math.max(-420, rect.x - box.x - 24)
      const dy = list ? -12 : Math.max(-160, rect.y - box.y + 18)
      const rotation = list ? 0 : -5 - (index % 4)
      const delay = 70 + index * Math.min(list ? 21 : 39, 315 / Math.max(1, items.length - 1))
      const caption = card.querySelector<HTMLElement>('.caption')
      const labels =
        !list && caption
          ? [
              caption.animate(
                [
                  { opacity: 0, transform: 'translateY(4px)' },
                  { opacity: 1, transform: 'none' },
                ],
                { delay: delay + 205, duration: 210, fill: 'backwards', easing: 'ease-out' },
              ),
            ]
          : []
      return [
        ...labels,
        card.animate(
          [
            {
              opacity: 0,
              transform:
                'translate3d(' +
                dx +
                'px,' +
                dy +
                'px,0) rotate(' +
                rotation +
                'deg) scale(' +
                (list ? 0.985 : 0.9) +
                ')',
            },
            { opacity: 1, offset: 0.54 },
            { opacity: 1, transform: 'translate3d(0,0,0) rotate(0) scale(1)' },
          ],
          { duration: list ? 335 : 465, delay, easing: 'cubic-bezier(.2,.77,.22,1)', fill: 'backwards' },
        ),
      ]
    })
    const stop = () => animations.forEach((a) => a.cancel())
    media.addEventListener('change', stop)
    el.addEventListener('scroll', stop, { passive: true, once: true })
    el.addEventListener('pointerdown', stop, { once: true })
    return () => {
      stop()
      media.removeEventListener('change', stop)
      el.removeEventListener('scroll', stop)
      el.removeEventListener('pointerdown', stop)
    }
  }, [ready, ref, motion])
}
