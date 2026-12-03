import type { ReactNode } from 'react'
import { cn } from '../lib/cn'

/** A labelled KPI tile. */
export function Stat({ label, value, hint, icon, className }: {
  label: string
  value: ReactNode
  hint?: ReactNode
  icon?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('rounded-lg border border-border bg-surface p-4 shadow-card', className)}>
      <div className="flex items-center justify-between gap-2 text-xs font-medium text-fg-muted">
        <span>{label}</span>
        {icon && <span className="text-fg-subtle [&_svg]:size-4">{icon}</span>}
      </div>
      <div className="mt-2 text-2xl font-semibold tracking-tight text-fg tabular-nums">{value}</div>
      {hint && <div className="mt-1 text-xs text-fg-subtle">{hint}</div>}
    </div>
  )
}
