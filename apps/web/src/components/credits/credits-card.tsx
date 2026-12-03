'use client'
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Stat } from '@kinetic/ui'
import { ArrowRight, Coins, HeartHandshake, Timer } from 'lucide-react'
import Link from 'next/link'
import { useCredits } from '@/hooks'
import { credits as fmt, hours } from '@/lib/format'

/** Balance and what it buys. Renders nothing when the cluster doesn't use credits. */
export function CreditsCard({ vramGb }: { vramGb: number }) {
  const { data } = useCredits()
  if (!data?.enabled) return null
  const perHour = vramGb * data.spend_per_vram_gb_hour
  const runway = perHour > 0 ? Math.max(0, data.available) / perHour : 0

  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <CardTitle>Credits</CardTitle>
          <CardDescription>
            Sessions cost {fmt(data.spend_per_vram_gb_hour)} credit per GB of GPU memory per hour. Share a GPU to earn{' '}
            {fmt(data.earn_per_vram_gb_hour)} per GB-hour others use.
          </CardDescription>
        </div>
        <Button asChild variant="ghost" size="sm"><Link href="/account#credits">History <ArrowRight /></Link></Button>
      </CardHeader>
      <CardContent className="grid gap-3 sm:grid-cols-3">
        <Stat label="Available" value={fmt(data.available)} icon={<Coins />}
          hint={data.running_cost > 0 ? `${fmt(data.running_cost)} used by your running session` : 'credits'} />
        <Stat label={`Time at ${vramGb} GB`} value={hours(runway)} icon={<Timer />} hint="What your balance buys" />
        <Stat label="Earn more" value={`${fmt(data.earn_per_vram_gb_hour)} / GB·h`} icon={<HeartHandshake />}
          hint={<Link href="/host" className="underline underline-offset-2">Share your GPU</Link>} />
      </CardContent>
    </Card>
  )
}
