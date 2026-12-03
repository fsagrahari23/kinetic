import { Alert, Button, PageHeader, toast } from '@kinetic/ui'
import { Play } from 'lucide-react'
import { LogsPanel } from '@/components/logs-panel'
import { PodList } from '@/components/pod-list'
import { useAgentControl, useAgentHealth, useAgentLogs, useClusterStatus, useContainerLogs } from '@/hooks'

/** Renter sessions running on this machine, with live usage and logs. */
export function PodsScreen() {
  const health = useAgentHealth()
  const online = Boolean(health.data?.online)
  const containerLogs = useContainerLogs(online)
  const cluster = useClusterStatus()
  const agentLogs = useAgentLogs()
  const control = useAgentControl()

  const agent = health.data?.data
  const pods = [...new Set([...(agent?.active_containers ?? []), ...(containerLogs.data?.containers.map((c) => c.name) ?? [])])]

  const start = async () => {
    try {
      await control.start.mutateAsync()
    } catch (err) {
      toast.error('The agent did not start', { description: err instanceof Error ? err.message : String(err) })
    }
  }

  return (
    <>
      <PageHeader title="Pods" description="Each renter session runs in its own container on this machine." />
      {health.isFetched && !online && (
        <Alert tone="warning" title="Sharing is paused"
          action={<Button size="sm" onClick={start} loading={control.start.isPending}><Play />Resume</Button>}>
          The agent isn&apos;t running, so no one can start a session here. Its last output is in the logs below.
        </Alert>
      )}
      <PodList
        pods={pods}
        containers={containerLogs.data?.containers ?? []}
        jobs={cluster.data?.jobs ?? []}
        usage={agent?.active_containers_telemetry ?? {}}
      />
      <LogsPanel agentLogs={agentLogs} containerLogs={containerLogs.data} />
    </>
  )
}
