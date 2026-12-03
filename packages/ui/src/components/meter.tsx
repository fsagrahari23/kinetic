import { cn } from '../lib/cn'

interface MeterProps {
  label: string
  value: number
  max: number
  /** Formats numbers for display, e.g. (v) => `${v.toFixed(1)} GB` */
  format?: (v: number) => string
  /** Secondary text under the bar */
  caption?: string
  className?: string
}

/** Usage bar: neutral below 75%, warning to 90%, danger above. */
export function Meter({ label, value, max, format = (v) => String(v), caption, className }: MeterProps) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0
  const tone = pct >= 90 ? 'bg-danger' : pct >= 75 ? 'bg-warning' : 'bg-accent'
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-medium text-fg">{label}</span>
        <span className="font-mono text-xs tabular-nums text-fg-muted">
          {format(value)} <span className="text-fg-subtle">/ {format(max)}</span>
        </span>
      </div>
      <div
        className="h-2 overflow-hidden rounded-full bg-surface-3"
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={value}
      >
        <div className={cn('h-full rounded-full transition-[width] duration-500', tone)} style={{ width: `${pct}%` }} />
      </div>
      {caption && <p className="text-xs text-fg-subtle">{caption}</p>}
    </div>
  )
}
