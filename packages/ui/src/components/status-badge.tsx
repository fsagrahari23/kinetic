import { Badge, type BadgeProps } from './badge'

type Tone = NonNullable<BadgeProps['tone']>

/** Session (job) states, as returned by the API. */
const SESSION: Record<string, { label: string; tone: Tone; pulse?: boolean }> = {
  pending: { label: 'Queued', tone: 'info', pulse: true },
  provisioning: { label: 'Starting', tone: 'info', pulse: true },
  running: { label: 'Running', tone: 'success', pulse: true },
  stopping: { label: 'Stopping', tone: 'warning', pulse: true },
  stopped: { label: 'Stopped', tone: 'neutral' },
  failed: { label: 'Failed', tone: 'danger' },
  online: { label: 'Online', tone: 'success', pulse: true },
  offline: { label: 'Offline', tone: 'neutral' },
}

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const s = SESSION[status] ?? { label: status, tone: 'neutral' as Tone }
  return (
    <Badge tone={s.tone} dot pulse={s.pulse} className={className}>
      {s.label}
    </Badge>
  )
}
