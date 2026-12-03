'use client'
import { useEffect, useState } from 'react'

/** Whole seconds since an ISO timestamp, ticking once a second. Null when there's no timestamp. */
export function useElapsed(startIso: string | null | undefined) {
  const [now, setNow] = useState<number | null>(null)

  useEffect(() => {
    if (!startIso) return
    const tick = () => setNow(Date.now())
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [startIso])

  if (!startIso || now == null) return null
  const start = Date.parse(startIso)
  return Number.isNaN(start) ? null : Math.max(0, Math.floor((now - start) / 1000))
}
