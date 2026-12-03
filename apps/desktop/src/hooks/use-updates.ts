import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { bridge, unwrapIpc } from '@/lib/bridge'
import { queryKeys } from './query-keys'

export function useUpdates() {
  const qc = useQueryClient()
  const status = useQuery({ queryKey: queryKeys.updates, queryFn: () => unwrapIpc(bridge.updates.status()) })
  useEffect(() => bridge.updates.onStatus((s) => qc.setQueryData(queryKeys.updates, s)), [qc])
  return {
    status: status.data,
    check: useMutation({ mutationFn: () => unwrapIpc(bridge.updates.check()) }),
    install: useMutation({ mutationFn: () => unwrapIpc(bridge.updates.install()) }),
  }
}
