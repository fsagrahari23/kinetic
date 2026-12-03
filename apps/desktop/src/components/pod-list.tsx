import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, ConfirmDialog, EmptyState, toast } from '@kinetic/ui'
import { Box, Square } from 'lucide-react'
import { useStopPod } from '@/hooks'
import { duration, memory } from '@/lib/format'
import type { ClusterJob, ContainerInfo, ContainerUsage } from '@/types/kinetic'
import { UsageBar } from './bars'

/**
 * Renter containers running on this machine with live usage against what each
 * one reserved. Usage is measured, so it drops to 0 when a kernel stops.
 */
export function PodList({ pods, containers, jobs, usage }: {
  pods: string[]
  containers: ContainerInfo[]
  jobs: ClusterJob[]
  usage: Record<string, ContainerUsage>
}) {
  const stop = useStopPod()

  const stopPod = async (name: string) => {
    try {
      await stop.mutateAsync(name)
      toast.success(`Stopped ${name}`, { description: 'The renter has been told their session ended.' })
    } catch (err) {
      toast.error(`Could not stop ${name}`, { description: err instanceof Error ? err.message : String(err) })
    }
  }

  const stopAll = async () => {
    for (const name of pods) await stopPod(name)
  }

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-3">
        <div>
          <CardTitle className="text-base">Renter pods</CardTitle>
          <CardDescription>Live GPU memory, RAM and CPU per pod against what it reserved.</CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone={pods.length ? 'accent' : 'neutral'}>{pods.length} running</Badge>
          {pods.length > 1 && (
            <ConfirmDialog
              trigger={<Button size="sm" variant="danger-outline"><Square />Stop all</Button>}
              title="Stop every pod on this machine?"
              description="All renters lose their running sessions and any unsaved work."
              confirmLabel="Stop all pods"
              destructive
              onConfirm={stopAll}
            />
          )}
        </div>
      </CardHeader>
      <CardContent>
        {pods.length === 0 ? (
          <EmptyState
            icon={<Box />}
            title="No one is using your GPU right now"
            description="When someone rents a session on this machine, it shows up here with live usage."
          />
        ) : (
          <ul className="flex flex-col gap-3">
            {pods.map((name) => (
              <PodRow
                key={name}
                name={name}
                container={containers.find((c) => c.name === name)}
                job={jobs.find((j) => j.container_name === name)}
                usage={usage[name]}
                stopping={stop.isPending && stop.variables === name}
                onStop={() => stopPod(name)}
              />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

function PodRow({ name, container, job, usage, stopping, onStop }: {
  name: string
  container?: ContainerInfo
  job?: ClusterJob
  usage?: ContainerUsage
  stopping: boolean
  onStop: () => void
}) {
  const vramMb = usage?.vram_mb ?? 0
  const cpu = usage?.cpu_cores ?? 0
  const ramGb = usage?.ram_gb ?? 0
  const capVramMb = job?.vram_required_mb ?? 0
  const capCpu = job?.cpu_cores ?? 0
  const capRam = job?.ram_gb ?? 0
  const startedAt = job?.started_at || container?.created
  const age = startedAt ? (Date.now() - Date.parse(startedAt)) / 1000 : null

  return (
    <li className="rounded-lg border border-border bg-surface-2 p-4">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-mono text-sm font-semibold text-fg">{name}</span>
            {job && <Badge tone="neutral">session #{job.id}</Badge>}
          </div>
          <div className="mt-0.5 truncate font-mono text-xs text-fg-subtle">
            {container?.image ?? 'jupyter'}{age != null && ` · up ${duration(age)}`}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone={stopping ? 'warning' : 'success'} dot pulse>{stopping ? 'Stopping…' : 'Running'}</Badge>
          {!usage && <Badge tone="neutral">waiting for metrics</Badge>}
          <ConfirmDialog
            trigger={<Button size="sm" variant="danger-outline" loading={stopping}>Stop</Button>}
            title={`Stop ${name}?`}
            description="The renter's session ends immediately and unsaved work in it is lost."
            confirmLabel="Stop pod"
            destructive
            onConfirm={onStop}
          />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <PodMeter label="GPU memory" value={vramMb / 1024} cap={capVramMb / 1024}
          text={`${memory(vramMb)} / ${capVramMb ? memory(capVramMb) : '—'}`} />
        <PodMeter label="RAM" value={ramGb} cap={capRam} text={`${ramGb.toFixed(2)} / ${capRam || '—'} GB`} tone="info" />
        <PodMeter label="CPU" value={cpu} cap={capCpu} text={`${cpu.toFixed(2)} / ${capCpu || '—'} cores`} tone="success" />
      </div>
    </li>
  )
}

function PodMeter({ label, value, cap, text, tone = 'accent' }: {
  label: string; value: number; cap: number; text: string; tone?: 'accent' | 'info' | 'success'
}) {
  const ofCap = cap > 0 ? Math.min(100, (value / cap) * 100) : 0
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex justify-between text-xs">
        <span className="font-medium text-fg-muted">{label}</span>
        <span className="font-mono tabular-nums text-fg">{text}</span>
      </div>
      <UsageBar label={`${label} used`} value={value} max={cap || 1} tone={tone} />
      <span className="font-mono text-[11px] text-fg-subtle">{ofCap.toFixed(0)}% of reservation</span>
    </div>
  )
}
