import { Button, cn } from '@kinetic/ui'
import { CircleAlert, CircleCheck, CircleX } from 'lucide-react'
import type { Check } from '@/types/kinetic'

const ICONS = {
  pass: { Icon: CircleCheck, className: 'text-success', label: 'Passed' },
  warn: { Icon: CircleAlert, className: 'text-warning', label: 'Warning' },
  fail: { Icon: CircleX, className: 'text-danger', label: 'Needs attention' },
} as const

const FIX_LABELS = { 'install-agent-deps': 'Install packages', 'pull-image': 'Download image' } as const

export function CheckList({ checks, onFix, fixing }: {
  checks: Check[]
  onFix?: (fix: NonNullable<Check['fix']>) => void
  fixing?: string | null
}) {
  return (
    <ul className="flex flex-col divide-y divide-border rounded-lg border border-border bg-surface">
      {checks.map((c) => {
        const { Icon, className, label } = ICONS[c.status]
        return (
          <li key={c.id} className="flex items-start gap-3 p-4">
            <Icon className={cn('mt-0.5 size-5 shrink-0', className)} aria-label={label} />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium text-fg">{c.label}</div>
              <div className="text-sm text-fg-muted">{c.detail}</div>
              {c.help && <div className="mt-1 text-xs text-fg-subtle">{c.help}</div>}
            </div>
            {c.fix && onFix && (
              <Button size="sm" variant="outline" loading={fixing === c.fix} onClick={() => onFix(c.fix!)}>
                {FIX_LABELS[c.fix]}
              </Button>
            )}
          </li>
        )
      })}
    </ul>
  )
}

export function OutputLog({ lines }: { lines: string[] }) {
  if (lines.length === 0) return null
  return (
    <pre className="max-h-48 overflow-y-auto rounded-lg bg-[#0b0b0e] p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-zinc-300">
      {lines.join('\n')}
    </pre>
  )
}
