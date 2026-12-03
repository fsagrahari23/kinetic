/** System checks and the fixes they offer, with streamed output. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { bridge, unwrapIpc } from '@/lib/bridge'
import { queryKeys } from './query-keys'

export function useChecks(enabled = true) {
  return useQuery({
    queryKey: queryKeys.checks,
    queryFn: () => unwrapIpc(bridge.setup.checks()),
    enabled,
    staleTime: Infinity,
    retry: false,
  })
}

/** Output lines of the running maintenance task (pip install / docker pull). */
export function useMaintenanceLog() {
  const [lines, setLines] = useState<string[]>([])
  useEffect(() => bridge.setup.onLog((line) => setLines((prev) => [...prev.slice(-299), line])), [])
  return { lines, clear: () => setLines([]) }
}

export function useMaintenance() {
  const qc = useQueryClient()
  const recheck = () => qc.invalidateQueries({ queryKey: queryKeys.checks })
  return {
    installDeps: useMutation({ mutationFn: () => unwrapIpc(bridge.setup.installDeps()), onSuccess: recheck }),
    pullImage: useMutation({ mutationFn: () => unwrapIpc(bridge.setup.pullImage()) }),
  }
}
