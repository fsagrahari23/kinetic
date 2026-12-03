import { cn } from '@kinetic/ui'

/** A single horizontal bar; `tone` picks the colour, high values turn amber/red automatically. */
export function UsageBar({ value, max, tone = 'accent', marker, label, className }: {
  value: number
  max: number
  tone?: 'accent' | 'info' | 'success' | 'neutral'
  /** draw a thin line at this value (e.g. the sharing cap) */
  marker?: number
  label: string
  className?: string
}) {
  const percent = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0
  const markerPct = marker != null && max > 0 ? Math.min(100, (marker / max) * 100) : null
  const color = percent >= 90 ? 'bg-danger' : percent >= 75 ? 'bg-warning'
    : { accent: 'bg-accent', info: 'bg-info', success: 'bg-success', neutral: 'bg-fg-muted' }[tone]
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.round(value * 100) / 100}
      className={cn('relative h-2.5 w-full overflow-hidden rounded-full bg-surface-3', className)}
    >
      <div className={cn('h-full rounded-full transition-[width] duration-500', color)} style={{ width: `${percent}%` }} />
      {markerPct != null && <div className="absolute inset-y-0 w-px bg-fg-subtle" style={{ left: `${markerPct}%` }} />}
    </div>
  )
}

export interface Segment { value: number; className: string; label: string }

/** Several segments in one bar (e.g. renters / free to share / private). */
export function StackedBar({ total, segments, label }: { total: number; segments: Segment[]; label: string }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex h-4 w-full overflow-hidden rounded-full bg-surface-3" role="img"
        aria-label={`${label}: ${segments.map((s) => `${s.label} ${s.value.toFixed(1)}`).join(', ')}`}>
        {segments.map((s) => (
          <div key={s.label} title={s.label} className={cn('h-full transition-[width] duration-500', s.className)}
            style={{ width: `${total > 0 ? Math.max(0, Math.min(100, (s.value / total) * 100)) : 0}%` }} />
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fg-muted">
        {segments.map((s) => (
          <span key={s.label} className="flex items-center gap-1.5">
            <span className={cn('size-2.5 rounded-sm', s.className)} aria-hidden />
            {s.label}: <span className="font-mono tabular-nums text-fg">{s.value.toFixed(1)} GB</span>
          </span>
        ))}
      </div>
    </div>
  )
}

/** Small stat tile used inside cards. */
export function MiniStat({ label, value, hint, highlight }: { label: string; value: string; hint?: string; highlight?: boolean }) {
  return (
    <div className={cn('rounded-lg border p-3 text-center', highlight ? 'border-accent/30 bg-accent-soft' : 'border-border bg-surface-2')}>
      <div className={cn('text-[11px] font-medium uppercase tracking-wide', highlight ? 'text-accent-text' : 'text-fg-subtle')}>{label}</div>
      <div className={cn('mt-0.5 font-mono text-xl font-semibold tabular-nums', highlight ? 'text-accent-text' : 'text-fg')}>{value}</div>
      {hint && <div className="text-[11px] text-fg-subtle">{hint}</div>}
    </div>
  )
}
