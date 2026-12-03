import {
  Alert, Button, Card, CardContent, CardHeader, CardTitle, ConfirmDialog, EmptyState, PageHeader, Skeleton, Stat,
  StatusBadge, Table, TBody, TD, TH, THead, TR, toast,
} from '@kinetic/ui'
import { Activity, Cpu, MemoryStick, Server, Users } from 'lucide-react'
import { useAdminDashboard, useTerminateSession } from '@/hooks'
import { duration, mbToGb } from '@/lib/format'

/** Admins: every machine and session on the cluster. */
export function ClusterScreen() {
  const dashboard = useAdminDashboard()
  const terminate = useTerminateSession()

  const stop = async (jobId: number, email: string) => {
    try {
      await terminate.mutateAsync(jobId)
      toast.success(`Stopping ${email}'s session`)
    } catch (err) {
      toast.error('Could not stop the session', { description: err instanceof Error ? err.message : String(err) })
    }
  }

  if (dashboard.isLoading) return <><PageHeader title="Cluster" /><Skeleton className="h-96" /></>
  if (dashboard.error || !dashboard.data) {
    return <><PageHeader title="Cluster" /><Alert tone="danger">{dashboard.error?.message ?? 'No data'}</Alert></>
  }
  const { stats, machines, active_sessions: sessions } = dashboard.data

  return (
    <>
      <PageHeader title="Cluster" description="All machines and sessions, refreshed every 5 seconds." />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Machines online" value={`${stats.online_machines} / ${stats.total_machines}`} icon={<Server />} />
        <Stat label="Active sessions" value={stats.active_sessions} icon={<Activity />} />
        <Stat label="People" value={stats.total_users} icon={<Users />} />
        <Stat label="GPU memory in use" value={`${mbToGb(stats.used_vram_mb)} / ${mbToGb(stats.total_vram_mb)}`} icon={<MemoryStick />}
          hint={`${mbToGb(stats.free_vram_mb)} free`} />
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Machines</CardTitle></CardHeader>
        <CardContent className="p-0">
          {machines.length === 0 ? (
            <EmptyState icon={<Cpu />} title="No machines yet" description="Machines appear here once someone registers one." />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <THead>
                  <TR><TH>Machine</TH><TH>Status</TH><TH>GPU memory</TH><TH>CPUs</TH><TH>RAM</TH><TH>GPU load</TH><TH>Last seen</TH></TR>
                </THead>
                <TBody>
                  {machines.map((m) => (
                    <TR key={m.id}>
                      <TD className="font-mono text-xs">{m.id}</TD>
                      <TD><StatusBadge status={m.status} /></TD>
                      <TD className="font-mono text-xs">{mbToGb(m.vram_used_mb ?? 0)} used / {mbToGb(m.vram_total_mb)}</TD>
                      <TD>{m.cpus ?? '—'}</TD>
                      <TD>{m.shared_ram_gb != null ? `${m.shared_ram_gb} GB` : '—'}</TD>
                      <TD>{m.gpu_utilization_percent != null ? `${Math.round(m.gpu_utilization_percent)}%` : '—'}</TD>
                      <TD className="text-fg-muted">
                        {m.last_heartbeat_seconds_ago != null ? `${duration(m.last_heartbeat_seconds_ago)} ago` : 'never'}
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Sessions</CardTitle></CardHeader>
        <CardContent className="p-0">
          {sessions.length === 0 ? (
            <EmptyState icon={<Activity />} title="No sessions running" />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <THead>
                  <TR><TH>Person</TH><TH>Machine</TH><TH>Resources</TH><TH>Status</TH><TH>Running for</TH><TH className="text-right" /></TR>
                </THead>
                <TBody>
                  {sessions.map((s) => (
                    <TR key={s.job_id}>
                      <TD>{s.user_email}</TD>
                      <TD className="font-mono text-xs">{s.machine_id ?? '—'}</TD>
                      <TD className="font-mono text-xs">
                        {mbToGb(s.vram_required_mb)} · {s.cpu_cores ?? '—'} CPU · {s.ram_gb ?? '—'} GB
                      </TD>
                      <TD><StatusBadge status={s.status} /></TD>
                      <TD>{duration(s.started_seconds_ago)}</TD>
                      <TD className="text-right">
                        {s.status !== 'stopping' && (
                          <ConfirmDialog
                            trigger={<Button size="sm" variant="danger-outline">Stop</Button>}
                            title={`Stop ${s.user_email}'s session?`}
                            description="Their container is deleted along with unsaved work."
                            confirmLabel="Stop session"
                            destructive
                            onConfirm={() => stop(s.job_id, s.user_email)}
                          />
                        )}
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </>
  )
}
