/** This machine: agent status, telemetry, pods, logs and sharing limits. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { bridge, unwrapIpc } from '@/lib/bridge'
import type { SharingConfig, Telemetry } from '@/types/kinetic'
import { queryKeys } from './query-keys'

export function useAgentHealth(enabled = true) {
  return useQuery({
    queryKey: queryKeys.agentHealth,
    queryFn: () => unwrapIpc(bridge.agent.health()),
    refetchInterval: 2000,
    enabled,
  })
}

/**
 * Live GPU/CPU/RAM numbers: from the agent when it runs (includes what renters
 * use), otherwise read straight from the OS.
 */
export function useTelemetry(): { telemetry: Telemetry | null; fromAgent: boolean } {
  const health = useAgentHealth()
  const agentData = health.data?.online ? health.data.data : null
  const fallback = useQuery({
    queryKey: queryKeys.telemetry,
    queryFn: () => unwrapIpc(bridge.agent.telemetry()),
    refetchInterval: 4000,
    enabled: health.isFetched && !agentData,
  })
  if (agentData) return { telemetry: { gpu: agentData.gpu, cpu: agentData.cpu, ram: agentData.ram }, fromAgent: true }
  return { telemetry: fallback.data ?? null, fromAgent: false }
}

/** This machine's record and sessions as the server sees them. */
export function useClusterStatus(enabled = true) {
  return useQuery({
    queryKey: queryKeys.clusterStatus,
    queryFn: () => unwrapIpc(bridge.agent.clusterStatus()),
    refetchInterval: 5000,
    enabled,
  })
}

export function useContainerLogs(enabled = true) {
  return useQuery({
    queryKey: queryKeys.containerLogs,
    queryFn: () => unwrapIpc(bridge.agent.containerLogs()),
    refetchInterval: 1500,
    enabled,
  })
}

/** The agent's own output (start-up, heartbeats, errors), streamed from the main process. */
export function useAgentLogs() {
  const [lines, setLines] = useState<string[]>([])
  useEffect(() => {
    let alive = true
    unwrapIpc(bridge.agent.logs()).then((initial) => alive && setLines(initial)).catch(() => {})
    const off = bridge.agent.onLog((line) => setLines((prev) => [...prev.slice(-499), line]))
    return () => {
      alive = false
      off()
    }
  }, [])
  return lines
}

export function useSharingConfig() {
  return useQuery({ queryKey: queryKeys.sharingConfig, queryFn: () => unwrapIpc(bridge.agent.getConfig()) })
}

export function useSaveSharingConfig() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (config: SharingConfig) => unwrapIpc(bridge.agent.saveConfig(config)),
    onSuccess: (config) => {
      qc.setQueryData(queryKeys.sharingConfig, config)
      qc.invalidateQueries({ queryKey: queryKeys.agentHealth })
    },
  })
}

export function useAgentControl() {
  const qc = useQueryClient()
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['agent'] })
  }
  return {
    start: useMutation({ mutationFn: () => unwrapIpc(bridge.agent.start()), onSettled: refresh }),
    stop: useMutation({ mutationFn: () => unwrapIpc(bridge.agent.stop()), onSettled: refresh }),
    restart: useMutation({ mutationFn: () => unwrapIpc(bridge.agent.restart()), onSettled: refresh }),
  }
}

export function useStopPod() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (name: string) => unwrapIpc(bridge.agent.stopContainer(name)),
    onSettled: () => qc.invalidateQueries({ queryKey: ['agent'] }),
  })
}

export function useRegisterMachine() {
  return useMutation({ mutationFn: () => unwrapIpc(bridge.agent.register()) })
}
