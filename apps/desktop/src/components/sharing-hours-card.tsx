import { Badge, Button, Card, CardContent, describeSchedule } from '@kinetic/ui'
import { Clock } from 'lucide-react'
import type { Schemas } from '@/lib/api'
import { weekdayTime } from '@/lib/format'
import { ScheduleDialog } from './schedule-dialog'

/** This machine's sharing hours and whether renters can use it right now. */
export function SharingHoursCard({ machine }: { machine: Schemas['ProviderMachineView'] | undefined }) {
  if (!machine) return null
  const schedule = machine.schedule
  return (
    <Card>
      <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="flex min-w-0 items-center gap-3">
          <Clock className="size-5 shrink-0 text-accent-text" aria-hidden />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium uppercase tracking-wide text-fg-subtle">Sharing hours</span>
              {schedule && (machine.available_now
                ? <Badge tone="success" dot>Open{machine.available_until ? ` until ${weekdayTime(machine.available_until)}` : ''}</Badge>
                : <Badge tone="neutral" dot>Closed{machine.next_available_at ? ` · opens ${weekdayTime(machine.next_available_at)}` : ''}</Badge>)}
            </div>
            <div className="truncate text-sm font-semibold text-fg" title={describeSchedule(schedule)}>
              {schedule ? describeSchedule(schedule) : 'Always, whenever sharing is on'}
            </div>
            {schedule && (
              <p className="text-xs text-fg-muted">
                {schedule.on_end === 'finish'
                  ? 'Sessions already running may finish after the hours end.'
                  : 'Running sessions are stopped when the hours end.'}
              </p>
            )}
          </div>
        </div>
        <ScheduleDialog machineId={machine.id} current={schedule}
          trigger={<Button variant="outline">{schedule ? 'Change hours' : 'Set hours'}</Button>} />
      </CardContent>
    </Card>
  )
}
