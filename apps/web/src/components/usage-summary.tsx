'use client'
import { BarChart, Card, CardContent, CardDescription, CardHeader, CardTitle, Skeleton, Stat } from '@kinetic/ui'
import { Clock, MemoryStick, Server } from 'lucide-react'
import { useMyUsage } from '@/hooks'
import { hours, shortDate } from '@/lib/format'

const DAYS = 30

/** Your last 30 days: hours rented (chart), GPU-memory hours, and hours your machines served. */
export function UsageSummary() {
  const { data, isLoading } = useMyUsage(DAYS)

  return (
    <Card>
      <CardHeader>
        <CardTitle>Your usage</CardTitle>
        <CardDescription>Last {DAYS} days. Only time a session was running counts.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {isLoading || !data ? (
          <Skeleton className="h-40" />
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <Stat label="Hours rented" value={hours(data.rented.hours)} icon={<Clock />}
                hint={`${data.rented.sessions} session${data.rented.sessions === 1 ? '' : 's'}`} />
              <Stat label="GPU memory used" value={`${Number(data.rented.vram_gb_hours.toFixed(1))} GB·h`} icon={<MemoryStick />}
                hint="GB reserved × hours" />
              <Stat label="Hours your machines served" value={hours(data.provided.hours)} icon={<Server />}
                hint={data.provided.sessions ? `${data.provided.sessions} session${data.provided.sessions === 1 ? '' : 's'} for others` : 'Share a GPU to help others'} />
            </div>
            <BarChart
              title="Hours rented per day"
              data={data.daily.map((d) => ({ label: shortDate(d.date), value: d.rented_hours }))}
              format={hours}
            />
          </>
        )}
      </CardContent>
    </Card>
  )
}
