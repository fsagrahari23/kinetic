'use client'
import { useState, type KeyboardEvent } from 'react'
import { cn } from '../lib/cn'

export interface BarDatum {
  /** Category shown on hover and in the table, e.g. "Mar 3" */
  label: string
  value: number
}

interface BarChartProps {
  data: BarDatum[]
  /** Names the series: used as the accessible name and the table caption. */
  title: string
  format?: (v: number) => string
  /** Plot height in px */
  height?: number
  className?: string
}

/** Rounds the axis maximum up to 1, 2 or 5 × 10ⁿ so the top gridline reads cleanly. */
function niceMax(max: number): number {
  if (max <= 0) return 1
  const pow = 10 ** Math.floor(Math.log10(max))
  const step = [1, 2, 5, 10].find((s) => s * pow >= max) ?? 10
  return step * pow
}

/**
 * Single-series column chart (one value per category, e.g. hours per day).
 * Hover or focus a bar for its value; arrow keys move between bars. A visually
 * hidden table carries the same data for screen readers.
 */
export function BarChart({ data, title, format = (v) => String(v), height = 120, className }: BarChartProps) {
  const [active, setActive] = useState<number | null>(null)
  const top = niceMax(Math.max(0, ...data.map((d) => d.value)))
  const current = active != null ? data[active] : null

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!data.length) return
    const last = data.length - 1
    const moves: Record<string, number> = {
      ArrowLeft: Math.max(0, (active ?? last) - 1),
      ArrowRight: Math.min(last, (active ?? -1) + 1),
      Home: 0,
      End: last,
    }
    if (e.key in moves) {
      e.preventDefault()
      setActive(moves[e.key])
    } else if (e.key === 'Escape') {
      setActive(null)
    }
  }

  return (
    <figure className={cn('flex flex-col gap-1.5', className)}>
      <div className="relative pt-5">
        <span className="absolute right-0 top-0 font-mono text-[11px] tabular-nums text-fg-subtle" aria-hidden>
          {format(top)}
        </span>
        <div
          className="relative rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-accent-ring"
          style={{ height }}
          tabIndex={0}
          role="group"
          aria-label={`${title}. Use the left and right arrow keys to read each value.`}
          onKeyDown={onKeyDown}
          onFocus={() => setActive((a) => a ?? data.length - 1)}
          onBlur={() => setActive(null)}
          onPointerLeave={() => setActive(null)}
        >
          {/* Recessive grid: top line at the axis maximum, solid baseline. */}
          <div className="absolute inset-x-0 top-0 border-t border-dashed border-border" aria-hidden />
          <div className="absolute inset-0 flex items-end gap-[2px] border-b border-border-strong" aria-hidden>
            {data.map((d, i) => (
              <div
                key={`${d.label}-${i}`}
                className="flex h-full flex-1 items-end"
                onPointerEnter={() => setActive(i)}
              >
                <div
                  className={cn(
                    'w-full rounded-t-[4px] bg-accent transition-opacity duration-150',
                    active != null && active !== i && 'opacity-55',
                  )}
                  style={{ height: d.value > 0 ? `max(2px, ${(d.value / top) * 100}%)` : 0 }}
                />
              </div>
            ))}
          </div>
          {current && active != null && (
            <div
              className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md border border-border bg-surface px-2 py-1 text-xs shadow-card"
              style={{ left: `${((active + 0.5) / data.length) * 100}%` }}
              aria-live="polite"
            >
              <span className="text-fg-muted">{current.label}</span>{' '}
              <span className="font-mono font-medium tabular-nums text-fg">{format(current.value)}</span>
            </div>
          )}
        </div>
      </div>
      {data.length > 0 && (
        <div className="flex justify-between text-[11px] text-fg-subtle" aria-hidden>
          <span>{data[0].label}</span>
          <span>{data[data.length - 1].label}</span>
        </div>
      )}
      <table className="sr-only">
        <caption>{title}</caption>
        <tbody>
          {data.map((d, i) => (
            <tr key={`${d.label}-${i}`}><th scope="row">{d.label}</th><td>{format(d.value)}</td></tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}
