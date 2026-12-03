import { cva, type VariantProps } from 'class-variance-authority'
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react'
import type { HTMLAttributes, ReactNode } from 'react'
import { cn } from '../lib/cn'

export function Skeleton({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('animate-pulse rounded-md bg-surface-3', className)} {...props} />
}

export function EmptyState({ icon, title, description, action, className }: {
  icon?: ReactNode
  title: string
  description?: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center gap-2 px-6 py-12 text-center', className)}>
      {icon && <div className="mb-1 rounded-full bg-surface-2 p-3 text-fg-subtle [&_svg]:size-5">{icon}</div>}
      <p className="text-sm font-semibold text-fg">{title}</p>
      {description && <p className="max-w-sm text-sm text-fg-muted">{description}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  )
}

const alertVariants = cva('flex gap-3 rounded-lg border p-3 text-sm', {
  variants: {
    tone: {
      info: 'border-info/30 bg-info-soft text-fg',
      success: 'border-success/30 bg-success-soft text-fg',
      warning: 'border-warning/30 bg-warning-soft text-fg',
      danger: 'border-danger/30 bg-danger-soft text-fg',
    },
  },
  defaultVariants: { tone: 'info' },
})

const ICONS = { info: Info, success: CheckCircle2, warning: AlertTriangle, danger: XCircle }
const ICON_COLOR = { info: 'text-info', success: 'text-success', warning: 'text-warning', danger: 'text-danger' }

export function Alert({ tone = 'info', title, children, action, className }: VariantProps<typeof alertVariants> & {
  title?: ReactNode
  children?: ReactNode
  action?: ReactNode
  className?: string
}) {
  const t = tone ?? 'info'
  const Icon = ICONS[t]
  return (
    <div role={t === 'danger' ? 'alert' : 'status'} className={cn(alertVariants({ tone: t }), className)}>
      <Icon className={cn('mt-0.5 size-4 shrink-0', ICON_COLOR[t])} aria-hidden />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        {title && <p className="font-medium">{title}</p>}
        {children && <div className="text-fg-muted">{children}</div>}
      </div>
      {action}
    </div>
  )
}
