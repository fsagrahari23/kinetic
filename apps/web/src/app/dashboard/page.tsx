'use client'
import {
  Button, Card, CardContent, CardDescription, CardHeader, CardTitle, EmptyState, PageHeader, SectionTitle, Skeleton,
  Stat, StatusBadge,
} from '@kinetic/ui'
import { ArrowRight, Cpu, MemoryStick, Server, Zap } from 'lucide-react'
import Link from 'next/link'
import { PageShell } from '@/components/page-shell'
import { PRESETS } from '@/components/rent/presets'
import { CreditsCard } from '@/components/credits/credits-card'
import { SessionHistory } from '@/components/session/session-history'
import { UsageSummary } from '@/components/usage-summary'
import { useElapsed, useMe, useMyMachines } from '@/hooks'
import { duration } from '@/lib/format'
import type { Me } from '@/lib/api/client'

export default function DashboardPage() {
  const { data: me, isLoading } = useMe()

  return (
    <PageShell>
      <div className="flex flex-col gap-8">
        <PageHeader
          title="Dashboard"
          description={me ? `Signed in as ${me.email}` : undefined}
          actions={
            me && !me.active_session ? (
              <Button asChild><Link href="/rent"><Zap />Rent a GPU</Link></Button>
            ) : undefined
          }
        />
        {isLoading || !me ? (
          <div className="flex flex-col gap-4"><Skeleton className="h-28" /><Skeleton className="h-40" /></div>
        ) : (
          <>
            <ActiveSession me={me} />
            <Quota me={me} />
            <CreditsCard vramGb={me.max_vram_gb} />
            {!me.active_session && <QuickStart me={me} />}
            <UsageSummary />
            <RecentSessions />
            <Hosting />
          </>
        )}
      </div>
    </PageShell>
  )
}

function ActiveSession({ me }: { me: Me }) {
  const session = me.active_session
  const elapsed = useElapsed(session?.started_at)

  if (!session) {
    return (
      <Card>
        <EmptyState
          icon={<Zap />}
          title="No session running"
          description="Rent a slice of a community GPU and get JupyterLab with PyTorch and CUDA in about a minute."
          action={<Button asChild><Link href="/rent">Rent a GPU <ArrowRight /></Link></Button>}
        />
      </Card>
    )
  }

  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold">Session #{session.job_id}</span>
            <StatusBadge status={session.status} />
          </div>
          <p className="font-mono text-xs text-fg-muted">
            {session.vram_required_mb != null && `${(session.vram_required_mb / 1024).toFixed(1).replace(/\.0$/, '')} GB VRAM`}
            {session.cpu_cores != null && ` · ${session.cpu_cores} CPU`}
            {session.ram_gb != null && ` · ${session.ram_gb} GB RAM`}
            {elapsed != null && ` · running ${duration(elapsed)}`}
          </p>
        </div>
        <Button asChild>
          <Link href={`/sessions/${session.job_id}`}>Open session <ArrowRight /></Link>
        </Button>
      </CardContent>
    </Card>
  )
}

function Quota({ me }: { me: Me }) {
  return (
    <section aria-labelledby="quota" className="flex flex-col gap-3">
      <SectionTitle><span id="quota">Your quota</span></SectionTitle>
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="GPU memory" value={`${me.max_vram_gb} GB`} icon={<MemoryStick />} hint="Per session" />
        <Stat label="CPU cores" value={me.max_cpu_cores} icon={<Cpu />} hint="Per session" />
        <Stat label="System RAM" value={`${me.max_ram_gb} GB`} icon={<Server />} hint="Per session" />
      </div>
    </section>
  )
}

function QuickStart({ me }: { me: Me }) {
  return (
    <section aria-labelledby="quick-start" className="flex flex-col gap-3">
      <SectionTitle><span id="quick-start">Quick start</span></SectionTitle>
      <div className="grid gap-3 sm:grid-cols-3">
        {PRESETS.map((p) => {
          const fits = p.vram <= me.max_vram_gb && p.cpus <= me.max_cpu_cores && p.ram <= me.max_ram_gb
          return (
            <Link
              key={p.id}
              href={`/rent?preset=${p.id}`}
              className="group flex flex-col gap-2 rounded-lg border border-border bg-surface p-4 shadow-card transition-colors hover:border-border-strong"
            >
              <p.icon className="size-5 text-accent-text" aria-hidden />
              <span className="text-sm font-semibold text-fg">{p.name}</span>
              <span className="font-mono text-xs text-fg-muted">{p.vram} GB VRAM · {p.cpus} CPU · {p.ram} GB RAM</span>
              <span className="text-xs text-fg-subtle">{fits ? p.blurb : 'Above your quota; it will be scaled down.'}</span>
            </Link>
          )
        })}
      </div>
    </section>
  )
}

function RecentSessions() {
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-4">
        <CardTitle>Recent sessions</CardTitle>
        <Button asChild variant="ghost" size="sm"><Link href="/sessions">All sessions <ArrowRight /></Link></Button>
      </CardHeader>
      <CardContent className="p-0">
        <SessionHistory pageSize={5} paged={false} />
      </CardContent>
    </Card>
  )
}

function Hosting() {
  const { data: machines, isLoading } = useMyMachines()
  const online = (machines ?? []).filter((m) => m.status === 'online').length

  return (
    <Card>
      <CardHeader>
        <CardTitle>Your machines</CardTitle>
        <CardDescription>Share an idle GPU with the community.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        {isLoading ? (
          <Skeleton className="h-6 w-48" />
        ) : machines && machines.length > 0 ? (
          <p className="text-sm text-fg-muted">
            <span className="font-semibold text-fg">{online}</span> of {machines.length} machine{machines.length === 1 ? '' : 's'} online
          </p>
        ) : (
          <p className="text-sm text-fg-muted">You haven&apos;t connected a machine yet.</p>
        )}
        <Button asChild variant="outline">
          <Link href="/host">{machines?.length ? 'Manage machines' : 'Host a node'} <ArrowRight /></Link>
        </Button>
      </CardContent>
    </Card>
  )
}
