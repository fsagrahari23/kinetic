'use client'
import { Card, CardContent, CardDescription, CardHeader, CardTitle, EmptyState, Meter, Skeleton, StatusBadge } from '@kinetic/ui'
import { Clock, Server } from 'lucide-react'
import Link from 'next/link'
import type { Schemas } from '@/lib/api/client'
import { useMachines } from '@/hooks'
import { weekdayTime } from '@/lib/format'

type Machine = Schemas['MachineCapacityView']

const gb = (v: number) => `${v.toFixed(1).replace(/\.0$/, '')} GB`

/** Live list of shared machines and what each has free (refreshes every 10s). */
export function MachineList() {
  const { data, isLoading, isError } = useMachines()
  const machines = [...(data ?? [])].sort(
    (a, b) => Number(b.status === 'online') - Number(a.status === 'online') || (b.vram_free_mb ?? 0) - (a.vram_free_mb ?? 0),
  )

  return (
    <Card>
      <CardHeader>
        <CardTitle>Available machines</CardTitle>
        <CardDescription>
          Kinetic picks the machine that fits your request most tightly, so bigger GPUs stay free for bigger jobs.
          Machines outside their owners&apos; sharing hours aren&apos;t listed.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="grid gap-3 sm:grid-cols-2"><Skeleton className="h-32" /><Skeleton className="h-32" /></div>
        ) : isError ? (
          <p className="text-sm text-danger">Could not load machines.</p>
        ) : machines.length === 0 ? (
          <EmptyState
            icon={<Server />}
            title="No machines you can use right now"
            description={<>
              Machines appear here while they&apos;re online and inside their sharing hours. Private machines are only
              listed for people their provider added. <Link className="underline" href="/host">Share yours</Link>.
            </>}
          />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {machines.map((m) => <MachineCard key={m.id} machine={m} />)}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

function MachineCard({ machine: m }: { machine: Machine }) {
  const online = m.status === 'online'
  const vramTotal = (m.vram_total_mb ?? 0) / 1024
  const vramFree = (m.vram_free_mb ?? 0) / 1024
  const cpus = m.cpus ?? 0
  const ram = m.shared_ram_gb ?? 0

  return (
    <li className={`flex flex-col gap-3 rounded-lg border border-border bg-surface-2 p-4 ${online ? '' : 'opacity-60'}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="truncate font-mono text-xs text-fg-muted" title={m.id}>{m.id.slice(0, 12)}</span>
        <StatusBadge status={online ? 'online' : 'offline'} />
      </div>
      <Meter label="GPU memory free" value={vramFree} max={vramTotal || 1} format={gb} />
      <Meter label="CPU cores free" value={m.cpus_free ?? 0} max={cpus || 1} />
      <Meter label="RAM free" value={m.ram_free_gb ?? 0} max={ram || 1} format={gb} />
      {m.available_until && (
        <p className="flex items-center gap-1.5 text-xs text-fg-muted">
          <Clock className="size-3.5" aria-hidden />Shared until {weekdayTime(m.available_until)}; sessions stop then.
        </p>
      )}
      {m.gpu_utilization_percent != null && online && (
        <p className="text-xs text-fg-subtle">GPU busy {Math.round(m.gpu_utilization_percent)}%</p>
      )}
    </li>
  )
}
