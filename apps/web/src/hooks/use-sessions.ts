'use client'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ACTIVE_SESSION_STATES, api, ApiError, unwrap, type Schemas } from '@/lib/api/client'
import { queryKeys } from './query-keys'

/** Machines with their free capacity (for the rent form). */
export function useMachines(enabled = true) {
  return useQuery({
    queryKey: queryKeys.machines,
    queryFn: () => unwrap(api.GET('/machines')),
    refetchInterval: 10_000,
    enabled,
  })
}

export function useRent() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: Schemas['RentRequest']) => unwrap(api.POST('/rent', { body })),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.me })
      qc.invalidateQueries({ queryKey: queryKeys.machines })
      qc.invalidateQueries({ queryKey: ['sessions'] })
      qc.invalidateQueries({ queryKey: queryKeys.credits })
    },
  })
}

function isSettled(status: string | undefined) {
  return !!status && status !== 'stopping' && !(ACTIVE_SESSION_STATES as readonly string[]).includes(status)
}

/** Polls a session: every 3s while starting/stopping, 15s while running, never once it's over. */
export function useSession(jobId: number) {
  return useQuery({
    queryKey: queryKeys.session(jobId),
    queryFn: () => unwrap(api.GET('/session-status/{job_id}', { params: { path: { job_id: jobId } } })),
    enabled: Number.isInteger(jobId) && jobId > 0,
    refetchInterval: (q) => {
      const s = q.state.data?.status
      if (s === 'running') return 15_000
      return isSettled(s) ? false : 3_000
    },
    retry: (count, err) => !(err instanceof ApiError && err.status === 404) && count < 3,
  })
}

/** Resolves a legacy session access token (old /jupyter?token= links) to its session. */
export function useSessionByToken(token: string | null) {
  return useQuery({
    queryKey: ['session-token', token],
    queryFn: () => unwrap(api.POST('/start-jupyter', { body: { token: token! } })),
    enabled: !!token,
    retry: false,
  })
}

export function useStopSession() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (jobId: number) => unwrap(api.POST('/stop-session', { body: { job_id: jobId } })),
    onSuccess: (_d, jobId) => {
      qc.invalidateQueries({ queryKey: queryKeys.session(jobId) })
      qc.invalidateQueries({ queryKey: queryKeys.me })
      qc.invalidateQueries({ queryKey: ['sessions'] })
      qc.invalidateQueries({ queryKey: queryKeys.credits })
    },
  })
}
