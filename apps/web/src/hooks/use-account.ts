'use client'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, ApiError, authRequest, unwrap, type Schemas } from '@/lib/api/client'
import { queryKeys } from './query-keys'

/** The signed-in user, or null when signed out. Polls while a session is active. */
export function useMe() {
  return useQuery({
    queryKey: queryKeys.me,
    queryFn: async () => {
      try {
        return await unwrap(api.GET('/auth/me'))
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return null
        throw err
      }
    },
    staleTime: 15_000,
    refetchInterval: (q) => (q.state.data?.active_session ? 5_000 : false),
  })
}

/** Server settings the UI needs before sign-in (e.g. whether signup is open). */
export function usePublicConfig() {
  return useQuery({ queryKey: queryKeys.config, queryFn: () => unwrap(api.GET('/auth/config')), staleTime: 300_000 })
}

export function useSignIn(mode: 'login' | 'register') {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: { email: string; password: string }) => authRequest(mode, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.me }),
  })
}

export function useSignOut() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => authRequest('logout'),
    onSuccess: () => qc.clear(),
  })
}

export function useChangePassword() {
  return useMutation({
    mutationFn: (body: Schemas['ChangePasswordRequest']) => unwrap(api.POST('/auth/change-password', { body })),
  })
}
