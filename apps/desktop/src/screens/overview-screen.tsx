import { Alert, Badge, Button, Card, CardContent, describeSchedule, PageHeader, Skeleton, StatusBadge, Table, TBody, TD, TH, THead, TR } from '@kinetic/ui'
import { Globe2, Lock, ShieldAlert, SlidersHorizontal } from 'lucide-react'
import { ContributionCard } from '@/components/contribution-card'
import { CpuRamUsageCard } from '@/components/cpu-ram-usage-card'
import { GpuUsageCard } from '@/components/gpu-usage-card'
import { MachineCard } from '@/components/machine-card'
import { SharingDialog } from '@/components/sharing-dialog'
import { SharingHoursCard } from '@/components/sharing-hours-card'
import { useAgentHealth, useClusterStatus, useMyMachines, useSharing, useSharingConfig, useTelemetry } from '@/hooks'
import { mbToGb } from '@/lib/format'
import { useLoadedAppState } from '@/state/app-state'
import { useNavigation } from '@/state/navigation'

/** Live analytics for this machine: GPU, CPU/RAM, sharing limits, safety alerts. */
export function OverviewScreen() {
  const { state } = useLoadedAppState()
  const health = useAgentHealth()
  const { telemetry, fromAgent } = useTelemetry()
  const cluster = useClusterStatus()
  const savedConfig = useSharingConfig()
  const myMachines = useMyMachines()
  const sharing = useSharing()
  const { navigate } = useNavigation()
  const priv = sharing.data?.sharing === 'private'

  const agent = health.data?.online ? health.data.data : null
  const config = agent?.provider_config ?? savedConfig.data ?? null
  const pods = agent?.active_containers.length ?? 0
  const latestAlert = agent?.overload_alerts.at(-1)
  const thisMachine = myMachines.data?.find((m) => m.id === state.machine.machineId)

  return (
    <>
      <PageHeader
        title="Overview"
        description={fromAgent ? 'Live from the Kinetic agent, refreshed every 2 seconds.' : 'Sharing is paused; showing readings from this computer.'}
        actions={
          <SharingDialog
            hardware={telemetry}
            current={config}
            trigger={<Button variant="outline"><SlidersHorizontal />Change limits</Button>}
          />
        }
      />

      {latestAlert && (
        <Alert tone="danger" title="Kinetic protected your computer">
          {latestAlert.message || latestAlert.reason}. Sessions using too much were stopped to keep your machine safe.
        </Alert>
      )}

      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="flex items-center gap-3">
            <ShieldAlert className="size-5 text-accent-text" aria-hidden />
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium uppercase tracking-wide text-fg-subtle">Shared with renters</span>
                {sharing.data?.sharing && (
                  <button type="button" onClick={() => navigate(priv ? 'users' : 'settings')}
                    className="cursor-pointer rounded-full focus-visible:outline-2 focus-visible:outline-accent"
                    title={priv ? 'Only people you added. Manage them in Users.' : 'Anyone in this cluster. Change in Settings.'}>
                    <Badge tone={priv ? 'accent' : 'neutral'}>
                      {priv ? <Lock className="size-3" aria-hidden /> : <Globe2 className="size-3" aria-hidden />}
                      {priv ? `Private · ${sharing.data.people} ${sharing.data.people === 1 ? 'person' : 'people'}` : 'Public'}
                    </Badge>
                  </button>
                )}
              </div>
              <div className="font-mono text-sm font-semibold text-fg">
                {config
                  ? `${config.shared_vram_gb} GB GPU memory · ${config.shared_cpus} CPU cores · ${config.shared_ram_gb} GB RAM`
                  : 'Not set'}
              </div>
            </div>
          </div>
          <p className="max-w-md text-xs text-fg-muted">
            Renters can&apos;t go over these limits; everything else on this computer stays private to you.
          </p>
        </CardContent>
      </Card>

      <SharingHoursCard machine={thisMachine} />

      {telemetry ? (
        <div className="grid gap-6 xl:grid-cols-2">
          <GpuUsageCard gpu={telemetry.gpu} config={config} podCount={pods} live={fromAgent} />
          <CpuRamUsageCard cpu={telemetry.cpu} ram={telemetry.ram} config={config} podCount={pods} />
        </div>
      ) : (
        <div className="grid gap-6 xl:grid-cols-2"><Skeleton className="h-80" /><Skeleton className="h-80" /></div>
      )}

      <ContributionCard />

      <MachineCard
        machineId={state.machine.machineId}
        serverUrl={state.settings.serverUrl}
        agentOnline={Boolean(health.data?.online)}
        cluster={cluster.data}
      />

      {(myMachines.data?.length ?? 0) > 1 && (
        <Card>
          <CardContent className="p-0">
            <Table>
              <THead>
                <TR><TH>Your machines</TH><TH>Status</TH><TH>Sharing hours</TH><TH>GPU memory free</TH><TH>CPUs</TH><TH>GPU load</TH></TR>
              </THead>
              <TBody>
                {myMachines.data!.map((m) => (
                  <TR key={m.id}>
                    <TD className="font-mono text-xs">
                      {m.id}{m.id === state.machine.machineId && <span className="ml-2 text-fg-subtle">(this one)</span>}
                    </TD>
                    <TD><StatusBadge status={m.status} /></TD>
                    <TD className="max-w-56 truncate text-fg-muted" title={describeSchedule(m.schedule)}>{describeSchedule(m.schedule)}</TD>
                    <TD>{mbToGb(m.vram_free_mb)} / {mbToGb(m.vram_total_mb)}</TD>
                    <TD>{m.cpus ?? '—'}</TD>
                    <TD>{m.gpu_utilization_percent != null ? `${Math.round(m.gpu_utilization_percent)}%` : '—'}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </>
  )
}
