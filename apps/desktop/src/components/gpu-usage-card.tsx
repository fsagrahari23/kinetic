import { Badge, Card, CardContent, CardHeader, CardTitle } from '@kinetic/ui'
import { memory } from '@/lib/format'
import type { GpuTelemetry, SharingConfig } from '@/types/kinetic'
import { MiniStat, StackedBar } from './bars'

/**
 * GPU analytics: live load and temperature, VRAM used by renters (measured, so
 * it drops back to 0 when a renter's kernel stops) and how the card's memory is
 * split between renters, the free shared pool and what stays private.
 */
export function GpuUsageCard({ gpu, config, podCount, live }: {
  gpu: GpuTelemetry | null
  config: SharingConfig | null
  podCount: number
  live: boolean
}) {
  const totalMb = gpu?.total_vram_mb || 0
  const sharedMb = (config?.shared_vram_gb ?? 0) * 1024
  const renterMb = podCount === 0 ? 0 : gpu?.client_used_vram_mb ?? 0
  const freeSharedMb = Math.max(0, sharedMb - renterMb)
  const privateMb = Math.max(0, totalMb - Math.max(sharedMb, renterMb))
  const util = Math.round(gpu?.gpu_util_pct ?? 0)
  const inUse = podCount > 0 || renterMb > 0
  const ofCap = sharedMb > 0 ? Math.min(100, (renterMb / sharedMb) * 100) : 0

  return (
    <Card className="flex flex-col">
      <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
        <div className="min-w-0">
          <div className="text-xs font-medium uppercase tracking-wide text-fg-subtle">GPU</div>
          <CardTitle className="truncate text-lg">{gpu?.model || 'Detecting…'}</CardTitle>
        </div>
        {gpu && !gpu.has_nvidia ? (
          <Badge tone="warning">No NVIDIA GPU</Badge>
        ) : (
          <Badge tone={inUse ? 'accent' : 'success'} dot pulse={inUse}>{inUse ? 'In use by renters' : 'Idle'}</Badge>
        )}
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-5">
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <MiniStat label="GPU load" value={`${util}%`} hint={live ? 'live' : 'local reading'} />
          <MiniStat label="Renter VRAM" value={memory(renterMb)} hint={`${ofCap.toFixed(0)}% of cap`} highlight />
          <MiniStat label="Temperature" value={gpu?.temp_c ? `${Math.round(gpu.temp_c)}°C` : '—'} hint="GPU die" />
          <MiniStat label="Active pods" value={String(podCount)} hint="renters" />
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium text-fg">GPU memory</span>
            <span className="font-mono text-xs text-fg-muted">
              {(renterMb / 1024).toFixed(2)} GB renters / {(sharedMb / 1024).toFixed(1)} GB shared
            </span>
          </div>
          <StackedBar
            label="GPU memory"
            total={totalMb / 1024}
            segments={[
              { label: 'Renters', value: renterMb / 1024, className: 'bg-accent' },
              { label: 'Free to share', value: freeSharedMb / 1024, className: 'bg-success' },
              { label: 'Private', value: privateMb / 1024, className: 'bg-fg-subtle/40' },
            ]}
          />
        </div>

        <div className="mt-auto flex flex-wrap justify-between gap-2 border-t border-border pt-3 font-mono text-xs text-fg-muted">
          <span>In use on the card: {((gpu?.used_vram_mb ?? 0) / 1024).toFixed(2)} / {(totalMb / 1024).toFixed(1)} GB</span>
          <span className="text-accent-text">Shared cap {(sharedMb / 1024).toFixed(1)} GB</span>
        </div>
      </CardContent>
    </Card>
  )
}
