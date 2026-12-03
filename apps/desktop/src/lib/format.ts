export function gb(value: number | null | undefined, digits = 1): string {
  if (value == null || Number.isNaN(value)) return '—'
  return `${value.toFixed(digits).replace(/\.0+$/, '')} GB`
}

export function mbToGb(mb: number | null | undefined, digits = 1): string {
  return mb == null ? '—' : gb(mb / 1024, digits)
}

/** 512 MB / 1.25 GB, whichever reads better. */
export function memory(mb: number): string {
  return mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${Math.round(mb)} MB`
}

export function duration(seconds: number | null | undefined): string {
  if (seconds == null || seconds < 0) return '—'
  if (seconds < 60) return `${Math.floor(seconds)}s`
  const m = Math.floor(seconds / 60)
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  if (h < 48) return `${h}h ${m % 60}m`
  return `${Math.floor(h / 24)}d ${h % 24}h`
}

export function pct(value: number, max: number): number {
  return max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0
}

/** "12.5" credits, without trailing zeros */
export function credits(value: number | null | undefined): string {
  if (value == null) return '—'
  return Number(value.toFixed(Math.abs(value) >= 10_000 ? 0 : 1)).toLocaleString()
}

/** "1.5 h", "40 min", "0 h" */
export function hours(h: number | null | undefined): string {
  if (h == null) return '—'
  if (h > 0 && h < 1) return `${Math.round(h * 60)} min`
  return `${h >= 100 ? Math.round(h) : Number(h.toFixed(1))} h`
}

/** "Mar 3" from a YYYY-MM-DD date (UTC calendar date). */
export function shortDate(isoDate: string): string {
  return new Date(`${isoDate.slice(0, 10)}T00:00:00Z`)
    .toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })
}

/** "Mon 22:00" in the viewer's time zone, or just "22:00" when it is today. */
export function weekdayTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const date = new Date(iso)
  const time = date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
  if (date.toDateString() === new Date().toDateString()) return time
  return `${date.toLocaleDateString(undefined, { weekday: 'short' })} ${time}`
}
