import {
  Folder,
  Star,
  Gamepad2,
  Flame,
  Crown,
  Orbit,
  Music2,
  Heart,
  Rocket,
  Headset,
  Flash,
  Moon,
  Diamond,
  People,
  Leaf,
  Skull,
} from '../../icons'
import { type DragEvent } from 'react'
import { fail, flag, get, mutate } from '../../stores/app'

export const symbols = {
  Folder,
  Star,
  Gamepad2,
  Flame,
  Crown,
  Orbit,
  Music2,
  Heart,
  Rocket,
  Headset,
  Flash,
  Moon,
  Diamond,
  People,
  Leaf,
  Skull,
}
export function CategoryIcon({ name }: { name: string }) {
  const Icon = Object.hasOwn(symbols, name) ? symbols[name as keyof typeof symbols] : Folder
  return <Icon />
}
export function dropProps(id: string) {
  return {
    onDragOver(e: DragEvent<HTMLElement>) {
      if (!e.dataTransfer.types.includes('application/x-plumi')) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'copy'
      e.currentTarget.classList.add('target')
    },
    onDragLeave(e: DragEvent<HTMLElement>) {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null))
        e.currentTarget.classList.remove('target')
    },
    onDrop(e: DragEvent<HTMLElement>) {
      e.preventDefault()
      e.currentTarget.classList.remove('target')
      const game = get().games.find((g) => g.id === e.dataTransfer.getData('application/x-plumi'))
      if (!game) return
      if (id === 'Favorites') {
        if (!game.favorite) flag(game, 'favorite')
        return
      }
      void mutate({ op: 'member', id, game: game.id, add: true }, 'Saved').catch(fail)
    },
  }
}
