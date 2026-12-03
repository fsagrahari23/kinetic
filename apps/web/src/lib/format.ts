/** Display helpers shared by pages. */

export function gbFromMb(mb: number | null | undefined, digits = 1): string {
  if (mb == null) return '—'
  return `${(mb / 1024).toFixed(digits).replace(/\.0+$/, '')} GB`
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

/** "Mar 3" from an ISO date or timestamp (UTC calendar date). */
export function shortDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  return new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso)
    .toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })
}

/** "Mar 3, 14:05" in the reader's time zone. */
export function dateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

/** "3m ago" from an ISO timestamp. */
export function since(iso: string | null | undefined): string {
  if (!iso) return 'never'
  const seconds = (Date.now() - new Date(iso).getTime()) / 1000
  return seconds < 5 ? 'just now' : `${duration(seconds)} ago`
}

/** "Mon 22:00" in the viewer's time zone, or just "22:00" when it is today. */
export function weekdayTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const date = new Date(iso)
  const time = date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
  if (date.toDateString() === new Date().toDateString()) return time
  return `${date.toLocaleDateString(undefined, { weekday: 'short' })} ${time}`
}
