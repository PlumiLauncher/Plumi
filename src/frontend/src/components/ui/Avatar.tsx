import { useState, useEffect } from 'react'
import { useApp } from '../../stores/app'
import { profile } from '../../utils/navigation'
import { initial } from '../../utils/avatar'
import { readArt } from './index'

function Portrait({ id }: { id: string }) {
  const [src, update] = useState('')
  useEffect(() => {
    let live = true
    void readArt(id)
      .then((data) => {
        if (live) update(data)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [id])
  return src ? <img src={src} alt="" draggable={false} onError={() => update('')} /> : null
}
export function Avatar({ name }: { name?: string }) {
  const { avatar, language } = useApp((s) => s.p)
  return (
    <span className="avatar" aria-hidden="true">
      {initial(name?.trim() || profile(), language)}
      {avatar && <Portrait key={avatar} id={avatar} />}
    </span>
  )
}
