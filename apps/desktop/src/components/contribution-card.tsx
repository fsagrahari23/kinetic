import { BarChart, Card, CardContent, CardDescription, CardHeader, CardTitle, Skeleton, Stat } from '@kinetic/ui'
import { Clock, HeartHandshake, MemoryStick } from 'lucide-react'
import { useCredits, useMyUsage } from '@/hooks'
import { credits as fmtCredits, hours, shortDate } from '@/lib/format'

const DAYS = 30

/** What this person's machines gave the community over the last 30 days. */
export function ContributionCard() {
  const { data, isLoading, isError } = useMyUsage(DAYS)
  const wallet = useCredits().data

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Your contribution</CardTitle>
        <CardDescription>
          Time renters spent on your machines over the last {DAYS} days. Only running sessions count.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {isError ? (
          <p className="text-sm text-fg-muted">Couldn&apos;t load usage from the server.</p>
        ) : isLoading || !data ? (
          <Skeleton className="h-40" />
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <Stat label="Hours served" value={hours(data.provided.hours)} icon={<Clock />} />
              <Stat label="Sessions served" value={data.provided.sessions} icon={<HeartHandshake />} />
              <Stat label="GPU memory lent" value={`${Number(data.provided.vram_gb_hours.toFixed(1))} GB·h`}
                icon={<MemoryStick />} hint="GB reserved × hours" />
            </div>
            {wallet?.enabled && (
              <p className="rounded-lg bg-surface-2 px-4 py-3 text-sm text-fg-muted">
                Your balance is <span className="font-mono font-semibold text-fg">{fmtCredits(wallet.balance)}</span> credits.
                You earn {fmtCredits(wallet.earn_per_vram_gb_hour)} for every GB of GPU memory renters use for an hour,
                and can spend them to rent GPUs on the website.
              </p>
            )}
            <BarChart
              title="Hours served per day"
              data={data.daily.map((d) => ({ label: shortDate(d.date), value: d.provided_hours }))}
              format={hours}
            />
          </>
        )}
      </CardContent>
    </Card>
  )
}
