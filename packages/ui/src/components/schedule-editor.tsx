import { Plus, Trash2 } from 'lucide-react'
import { useId } from 'react'
import { cn } from '../lib/cn'
import {
  DAY_SHORT, SCHEDULE_PRESETS, describeSchedule, localTimeZone, scheduleProblems, timeZones,
  type ScheduleValue, type ScheduleWindow,
} from '../lib/schedule'
import { Button } from './button'
import { Input, Label } from './field'
import { Switch } from './switch'

/**
 * Edit when a machine is shared. `value` null means "always shared".
 * Used by the desktop app (this machine) and the website (headless machines).
 */
export function ScheduleEditor({ value, onChange, className }: {
  value: ScheduleValue | null
  onChange: (next: ScheduleValue | null) => void
  className?: string
}) {
  const id = useId()
  const limited = value !== null
  const zones = timeZones()

  const set = (patch: Partial<ScheduleValue>) => value && onChange({ ...value, ...patch })
  const setWindow = (index: number, next: ScheduleWindow) =>
    set({ windows: value!.windows.map((w, i) => (i === index ? next : w)) })

  return (
    <div className={cn('flex flex-col gap-4', className)}>
      <div className="flex items-center justify-between gap-4 rounded-lg border border-border bg-surface-2 p-3">
        <div>
          <Label htmlFor={`${id}-limited`} className="text-sm font-medium text-fg">Share only at certain times</Label>
          <p className="text-xs text-fg-muted">
            {limited ? describeSchedule(value) : 'Off: renters can use this machine whenever it is online.'}
          </p>
        </div>
        <Switch
          id={`${id}-limited`}
          checked={limited}
          onCheckedChange={(on) => onChange(on ? {
            timezone: localTimeZone(), windows: SCHEDULE_PRESETS[0].windows, on_end: 'stop',
          } : null)}
        />
      </div>

      {value && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-fg-subtle">Presets</span>
            {SCHEDULE_PRESETS.map((p) => (
              <Button key={p.id} type="button" size="sm" variant="outline"
                onClick={() => set({ windows: p.windows.map((w) => ({ ...w, days: [...w.days] })) })}>
                {p.label}
              </Button>
            ))}
          </div>

          <ul className="flex flex-col gap-3">
            {value.windows.map((w, i) => (
              <li key={i} className="flex flex-col gap-3 rounded-lg border border-border p-3">
                <div className="flex flex-wrap items-center gap-1" role="group" aria-label={`Days for window ${i + 1}`}>
                  {DAY_SHORT.map((label, day) => {
                    const on = w.days.includes(day)
                    return (
                      <button
                        key={label} type="button" aria-pressed={on}
                        onClick={() => setWindow(i, { ...w, days: on ? w.days.filter((d) => d !== day) : [...w.days, day].sort() })}
                        className={cn(
                          'h-8 min-w-11 rounded-md border px-2 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent',
                          on ? 'border-accent bg-accent text-accent-fg' : 'border-border bg-surface text-fg-muted hover:bg-surface-2',
                        )}
                      >{label}</button>
                    )
                  })}
                </div>
                <div className="flex flex-wrap items-end gap-3">
                  <TimeInput label="From" value={w.start} onChange={(start) => setWindow(i, { ...w, start })} />
                  <TimeInput label="Until" value={w.end === '24:00' ? '00:00' : w.end}
                    onChange={(end) => setWindow(i, { ...w, end: end === '00:00' ? '24:00' : end })} />
                  <label className="flex h-9 items-center gap-2 text-xs text-fg-muted">
                    <input type="checkbox" className="size-4 accent-[var(--color-accent)]"
                      checked={w.start === '00:00' && w.end === '24:00'}
                      onChange={(e) => setWindow(i, e.target.checked ? { ...w, start: '00:00', end: '24:00' } : { ...w, start: '09:00', end: '17:00' })} />
                    All day
                  </label>
                  {value.windows.length > 1 && (
                    <Button type="button" size="sm" variant="ghost" aria-label={`Remove window ${i + 1}`} className="ml-auto"
                      onClick={() => set({ windows: value.windows.filter((_, j) => j !== i) })}>
                      <Trash2 />
                    </Button>
                  )}
                </div>
                {timeToMinutes(w.end) <= timeToMinutes(w.start) && w.end !== '24:00' && (
                  <p className="text-xs text-fg-subtle">Runs past midnight into the next day.</p>
                )}
              </li>
            ))}
          </ul>
          <div>
            <Button type="button" size="sm" variant="outline"
              onClick={() => set({ windows: [...value.windows, { days: [5, 6], start: '09:00', end: '17:00' }] })}>
              <Plus />Add time window
            </Button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`${id}-tz`}>Time zone</Label>
              <Input id={`${id}-tz`} list={`${id}-tzs`} value={value.timezone}
                onChange={(e) => set({ timezone: e.target.value })} />
              <datalist id={`${id}-tzs`}>{zones.map((z) => <option key={z} value={z} />)}</datalist>
            </div>
            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1.5 text-sm font-medium text-fg">When a time window ends</legend>
              {([['stop', 'Stop running sessions'], ['finish', 'Let running sessions finish']] as const).map(([v, label]) => (
                <label key={v} className="flex items-center gap-2 text-sm text-fg-muted">
                  <input type="radio" name={`${id}-on-end`} className="size-4 accent-[var(--color-accent)]"
                    checked={(value.on_end ?? 'stop') === v} onChange={() => set({ on_end: v })} />
                  {label}
                </label>
              ))}
            </fieldset>
          </div>

          {scheduleProblems(value).map((p) => <p key={p} className="text-xs text-danger">{p}</p>)}
        </>
      )}
    </div>
  )
}

function TimeInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const id = useId()
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} className="text-xs">{label}</Label>
      <Input id={id} type="time" step={900} value={value} className="w-32"
        onChange={(e) => e.target.value && onChange(e.target.value)} />
    </div>
  )
}

function timeToMinutes(t: string) {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + m
}
