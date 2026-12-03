import { Badge, Card, CardContent, CardHeader, CardTitle } from '@kinetic/ui'
import type { CpuTelemetry, RamTelemetry, SharingConfig } from '@/types/kinetic'
import { UsageBar } from './bars'

/**
 * CPU and RAM analytics: how much you share versus what the computer has, and
 * how much renters are actually using right now (measured per container).
 */
export function CpuRamUsageCard({ cpu, ram, config, podCount }: {
  cpu: CpuTelemetry | null
  ram: RamTelemetry | null
  config: SharingConfig | null
  podCount: number
}) {
  const totalCpus = cpu?.cores || 0
  const sharedCpus = config?.shared_cpus ?? 0
  const renterCpus = podCount === 0 ? 0 : cpu?.client_used_cores ?? 0
  const totalRam = ram?.totalGb || 0
  const sharedRam = config?.shared_ram_gb ?? 0
  const renterRam = podCount === 0 ? 0 : ram?.client_used_gb ?? 0

  return (
    <Card className="flex flex-col">
      <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
        <div className="min-w-0">
          <div className="text-xs font-medium uppercase tracking-wide text-fg-subtle">CPU &amp; memory</div>
          <CardTitle className="truncate text-lg">{cpu?.brand || 'Detecting…'}</CardTitle>
        </div>
        <Badge tone={podCount > 0 ? 'accent' : 'neutral'} dot pulse={podCount > 0}>
          {podCount > 0 ? `${podCount} active renter${podCount > 1 ? 's' : ''}` : 'No renters'}
        </Badge>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-6">
        <Resource
          title="CPU cores"
          live={`Computer load ${cpu?.loadPct ?? 0}%`}
          shared={sharedCpus}
          total={totalCpus}
          used={renterCpus}
          unit="cores"
          format={(v) => (Number.isInteger(v) ? String(v) : v.toFixed(2))}
          tone="success"
        />
        <Resource
          title="System RAM"
          live={`Computer using ${ram?.usedGb?.toFixed(1) ?? '0'} / ${totalRam.toFixed(1)} GB (${ram?.usedPct ?? 0}%)`}
          shared={sharedRam}
          total={totalRam}
          used={renterRam}
          unit="GB"
          format={(v) => v.toFixed(1)}
          tone="info"
        />
        <div className="mt-auto flex flex-wrap justify-between gap-2 border-t border-border pt-3 font-mono text-xs text-fg-muted">
          <span>This computer: {totalCpus} cores · {totalRam.toFixed(0)} GB RAM</span>
          <span>Limits enforced by Docker cgroups</span>
        </div>
      </CardContent>
    </Card>
  )
}

function Resource({ title, live, shared, total, used, unit, format, tone }: {
  title: string
  live: string
  shared: number
  total: number
  used: number
  unit: string
  format: (v: number) => string
  tone: 'success' | 'info'
}) {
  const sharedPct = total > 0 ? Math.min(100, (shared / total) * 100) : 0
  const usedPct = shared > 0 ? Math.min(100, (used / shared) * 100) : 0
  return (
    <section className="flex flex-col gap-3" aria-label={title}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-fg">{title}</h3>
        <span className="font-mono text-xs text-fg-subtle">{live}</span>
      </div>
      <div className="flex flex-col gap-1.5">
        <div className="flex justify-between text-xs">
          <span className="text-fg-muted">Shared with renters</span>
          <span className="font-mono tabular-nums text-fg">{format(shared)} / {format(total)} {unit} ({sharedPct.toFixed(0)}%)</span>
        </div>
        <UsageBar label={`${title} shared`} value={shared} max={total} tone="neutral" />
        <span className="text-xs text-fg-subtle">{format(Math.max(0, total - shared))} {unit} kept private for you</span>
      </div>
      <div className="flex flex-col gap-1.5">
        <div className="flex justify-between text-xs">
          <span className="text-fg-muted">Renters using now</span>
          <span className="font-mono tabular-nums text-fg">{format(used)} {unit} ({usedPct.toFixed(0)}% of shared)</span>
        </div>
        <UsageBar label={`${title} used by renters`} value={used} max={total} marker={shared} tone={tone} />
        <span className="text-xs text-fg-subtle">
          {used > 0 ? `${format(Math.max(0, shared - used))} ${unit} still free to share` : `All shared ${unit} free`}
        </span>
      </div>
    </section>
  )
}
