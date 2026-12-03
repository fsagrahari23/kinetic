import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, unwrap, type Schemas } from '@/lib/api'
import { queryKeys } from './query-keys'

export function useMe(enabled = true) {
  return useQuery({ queryKey: queryKeys.me, queryFn: () => unwrap(api.GET('/auth/me')), staleTime: 30_000, enabled })
}

/** Machines the signed-in user has registered (any computer). */
export function useMyMachines(enabled = true) {
  return useQuery({
    queryKey: queryKeys.myMachines,
    queryFn: () => unwrap(api.GET('/provider/machines')),
    refetchInterval: 10_000,
    enabled,
  })
}

/** Hours you rented and hours your machines served, per day, over the last `days` days. */
export function useMyUsage(days = 30, enabled = true) {
  return useQuery({
    queryKey: queryKeys.usage(days),
    queryFn: () => unwrap(api.GET('/usage/me', { params: { query: { days } } })),
    refetchInterval: 60_000,
    enabled,
  })
}

/** Balance, rates and latest ledger entries. `enabled` is false when the cluster doesn't use credits. */
export function useCredits(enabled = true) {
  return useQuery({
    queryKey: queryKeys.credits,
    queryFn: () => unwrap(api.GET('/credits/me', { params: { query: { limit: 20 } } })),
    refetchInterval: 30_000,
    enabled,
  })
}

export function useChangePassword() {
  return useMutation({
    mutationFn: (body: Schemas['ChangePasswordRequest']) => unwrap(api.POST('/auth/change-password', { body })),
  })
}

/** Set when one of your machines is shared (null = always). */
export function useSetSchedule() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ machineId, schedule }: { machineId: string; schedule: Schemas['MachineSchedule'] | null }) =>
      unwrap(api.PUT('/provider/machines/{machine_id}/schedule', {
        params: { path: { machine_id: machineId } }, body: { schedule },
      })),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.myMachines }),
  })
}

/** Public (anyone in the cluster) or Private (only people you added), and how many people you added. */
export function useSharing(enabled = true) {
  return useQuery({ queryKey: queryKeys.sharing, queryFn: () => unwrap(api.GET('/provider/sharing')), enabled })
}

export function useSetSharing() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (sharing: Schemas['SharingRequest']['sharing']) => unwrap(api.PUT('/provider/sharing', { body: { sharing } })),
    onSuccess: (data) => {
      qc.setQueryData(queryKeys.sharing, data)
      qc.invalidateQueries({ queryKey: queryKeys.me })
    },
  })
}
