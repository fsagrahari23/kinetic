'use client'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, unwrap, type Schemas } from '@/lib/api/client'
import { queryKeys } from './query-keys'

/** GPU machines enrolled by the signed-in user. */
export function useMyMachines(enabled = true) {
  return useQuery({
    queryKey: queryKeys.myMachines,
    queryFn: () => unwrap(api.GET('/provider/machines')),
    refetchInterval: 5_000,
    enabled,
  })
}

/** One-time token a new GPU machine exchanges for its machine key. The first time,
 * `sharing` says who may use your machines. */
export function useCreateEnrollmentToken() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (sharing?: Schemas['SharingRequest']['sharing']) =>
      unwrap(api.POST('/provider/enrollment-tokens', { body: sharing ? { sharing } : undefined })),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.sharing }),
  })
}

/** Public or Private, and how many people you added. */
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
