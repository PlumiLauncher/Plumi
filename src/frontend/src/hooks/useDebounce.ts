import { useState, useEffect } from 'react'
export function useDebounce<T>(value: T, ms = 110) {
  const [delayed, set] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => set(value), ms)
    return () => clearTimeout(timer)
  }, [value, ms])
  return delayed
}
