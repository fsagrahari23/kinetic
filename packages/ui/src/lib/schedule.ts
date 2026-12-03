/**
 * Availability schedules: when a provider's machine is shared.
 * Same shape as the API's MachineSchedule (checked where the apps pass API data in).
 */
export interface ScheduleWindow {
  days: number[]   // 0 = Monday … 6 = Sunday
  start: string    // HH:MM local
  end: string      // HH:MM local; 24:00 = midnight; at or before start = runs past midnight
}

export interface ScheduleValue {
  timezone: string
  windows: ScheduleWindow[]
  on_end?: 'stop' | 'finish'
}

export const DAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const
const WEEKDAYS = [0, 1, 2, 3, 4]
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6]

export function localTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

export function timeZones(): string[] {
  const intl = Intl as unknown as { supportedValuesOf?: (key: string) => string[] }
  try {
    return intl.supportedValuesOf?.('timeZone') ?? ['UTC']
  } catch {
    return ['UTC']
  }
}

export const SCHEDULE_PRESETS: { id: string; label: string; windows: ScheduleWindow[] }[] = [
  { id: 'nights', label: 'Nights (22:00–08:00)', windows: [{ days: EVERY_DAY, start: '22:00', end: '08:00' }] },
  { id: 'work-hours-off', label: 'Outside work hours', windows: [
    { days: WEEKDAYS, start: '18:00', end: '09:00' },
    { days: [5], start: '18:00', end: '24:00' },
    { days: [5, 6], start: '00:00', end: '24:00' },
  ] },
  { id: 'weekends', label: 'Weekends', windows: [{ days: [5, 6], start: '00:00', end: '24:00' }] },
]

/** "Mon–Fri", "Sat, Sun", "Every day" */
export function describeDays(days: number[]): string {
  const sorted = [...new Set(days)].sort((a, b) => a - b)
  if (sorted.length === 7) return 'Every day'
  if (sorted.join() === WEEKDAYS.join()) return 'Weekdays'
  const runs: number[][] = []
  for (const d of sorted) {
    const last = runs[runs.length - 1]
    if (last && d === last[last.length - 1] + 1) last.push(d)
    else runs.push([d])
  }
  return runs
    .map((r) => (r.length >= 3 ? `${DAY_SHORT[r[0]]}–${DAY_SHORT[r[r.length - 1]]}` : r.map((d) => DAY_SHORT[d]).join(', ')))
    .join(', ')
}

export function describeWindow(w: ScheduleWindow): string {
  const hours = w.start === '00:00' && w.end === '24:00' ? 'all day' : `${w.start}–${w.end}`
  return `${describeDays(w.days)} ${hours}`
}

/** One line for lists: "Every day 22:00–08:00 (Europe/Berlin)", or "Always" when there is no schedule. */
export function describeSchedule(schedule: ScheduleValue | null | undefined): string {
  if (!schedule || schedule.windows.length === 0) return 'Always'
  return `${schedule.windows.map(describeWindow).join('; ')} (${schedule.timezone})`
}

/** Problems the API would reject, so the form can say so before saving. */
export function scheduleProblems(schedule: ScheduleValue): string[] {
  const problems: string[] = []
  if (schedule.windows.length === 0) problems.push('Add at least one time window.')
  schedule.windows.forEach((w, i) => {
    const n = schedule.windows.length > 1 ? ` ${i + 1}` : ''
    if (w.days.length === 0) problems.push(`Window${n}: pick at least one day.`)
    if (w.start === w.end) problems.push(`Window${n}: start and end are the same.`)
  })
  return problems
}
