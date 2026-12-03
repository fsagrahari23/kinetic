import { cn } from '@kinetic/ui'
import { Check, X } from 'lucide-react'

const STEPS = [
  { id: 'pending', label: 'Reserved', hint: 'A machine has been picked for you' },
  { id: 'provisioning', label: 'Starting', hint: 'Pulling the image and opening a secure tunnel' },
  { id: 'running', label: 'Ready', hint: 'JupyterLab is reachable' },
] as const

const ORDER: Record<string, number> = { pending: 0, provisioning: 1, running: 2, stopping: 3, stopped: 3, failed: -1 }

/** Progress through pending → provisioning → running. */
export function SessionTimeline({ status }: { status: string }) {
  const current = ORDER[status] ?? 0
  const failed = status === 'failed'

  return (
    <ol className="flex flex-col gap-4 sm:flex-row sm:gap-0" aria-label="Session progress">
      {STEPS.map((step, i) => {
        const done = current > i || (status === 'running' && i === 2)
        const active = current === i && status !== 'running'
        return (
          <li key={step.id} className="flex flex-1 items-start gap-3 sm:flex-col sm:items-center sm:text-center"
            aria-current={active ? 'step' : undefined}>
            <div className="flex w-full items-center sm:justify-center">
              <span className={cn('hidden h-px flex-1 sm:block', i === 0 ? 'invisible' : done || active ? 'bg-accent' : 'bg-border')} />
              <span
                className={cn(
                  'flex size-8 shrink-0 items-center justify-center rounded-full border text-xs font-semibold',
                  failed && 'border-danger/40 bg-danger-soft text-danger',
                  !failed && done && 'border-accent bg-accent text-accent-fg',
                  !failed && active && 'border-accent bg-accent-soft text-accent-text animate-pulse',
                  !failed && !done && !active && 'border-border bg-surface-2 text-fg-subtle',
                )}
              >
                {failed ? <X className="size-4" /> : done ? <Check className="size-4" /> : i + 1}
              </span>
              <span className={cn('hidden h-px flex-1 sm:block', i === STEPS.length - 1 ? 'invisible' : done ? 'bg-accent' : 'bg-border')} />
            </div>
            <div className="flex flex-col gap-0.5 sm:mt-2">
              <span className="text-sm font-medium text-fg">{step.label}</span>
              <span className="text-xs text-fg-subtle">{step.hint}</span>
            </div>
          </li>
        )
      })}
    </ol>
  )
}
