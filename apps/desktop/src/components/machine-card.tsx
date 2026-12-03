import { Badge, Card, CardContent, CardHeader, CardTitle } from '@kinetic/ui'
import { duration } from '@/lib/format'
import type { ClusterStatus } from '@/types/kinetic'

/** This machine's identity and its connection to the Kinetic server. */
export function MachineCard({ machineId, serverUrl, agentOnline, cluster }: {
  machineId: string | null
  serverUrl: string
  agentOnline: boolean
  cluster: ClusterStatus | undefined
}) {
  const last = cluster?.machine?.last_heartbeat ? (Date.now() - Date.parse(cluster.machine.last_heartbeat)) / 1000 : null
  const serverSees = cluster?.machine?.status
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle className="text-base">This machine</CardTitle>
        <Badge tone={cluster?.connected ? 'success' : 'danger'} dot>
          {cluster?.connected ? 'Connected to server' : cluster?.enrolled === false ? 'Not registered' : 'Server unreachable'}
        </Badge>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <Item label="Machine ID" value={machineId ?? '—'} mono />
          <Item label="Server" value={serverUrl.replace(/^https?:\/\//, '')} mono />
          <Item label="Agent" value={agentOnline ? 'Running' : 'Stopped'} />
          <Item
            label="Server sees it as"
            value={serverSees ? `${serverSees}${last != null ? ` · ${duration(last)} ago` : ''}` : '—'}
          />
        </dl>
        {cluster?.error && <p className="mt-3 text-xs text-danger">{cluster.error}</p>}
      </CardContent>
    </Card>
  )
}

function Item({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="min-w-0 rounded-lg border border-border bg-surface-2 p-3">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-fg-subtle">{label}</dt>
      <dd className={`mt-0.5 truncate text-fg ${mono ? 'font-mono text-xs' : 'font-medium'}`} title={value}>{value}</dd>
    </div>
  )
}
