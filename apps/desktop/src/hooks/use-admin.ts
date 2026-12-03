/**
 * Managing people. Admins manage everyone (/admin/...); providers manage the people
 * they added (/provider/...). The server enforces both; the screen and dialogs are the same.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, unwrap, type Schemas } from '@/lib/api'
import { useLoadedAppState } from '@/state/app-state'
import { queryKeys } from './query-keys'

export type PeopleScope = 'admin' | 'provider'

/** Admins see the whole cluster; everyone else sees the people they added. */
export function usePeopleScope(): PeopleScope {
  const { state } = useLoadedAppState()
  return state.user?.is_admin ? 'admin' : 'provider'
}

export function useAdminDashboard(enabled = true) {
  return useQuery({
    queryKey: queryKeys.adminDashboard,
    queryFn: () => unwrap(api.GET('/admin/dashboard')),
    refetchInterval: 5000,
    enabled,
  })
}

/** Everyone (admins) or the people you added (providers). */
export function usePeople(enabled = true) {
  const scope = usePeopleScope()
  return useQuery({
    queryKey: queryKeys.people(scope),
    queryFn: () => unwrap(scope === 'admin' ? api.GET('/admin/users') : api.GET('/provider/users')),
    refetchInterval: 15_000,
    enabled,
  })
}

/** Hours each person rented and served over the last `days` days. */
export function usePeopleUsage(days = 30, enabled = true) {
  const scope = usePeopleScope()
  return useQuery({
    queryKey: queryKeys.peopleUsage(scope, days),
    queryFn: () => unwrap(scope === 'admin'
      ? api.GET('/admin/usage', { params: { query: { days } } })
      : api.GET('/provider/usage', { params: { query: { days } } })),
    refetchInterval: 60_000,
    enabled,
  })
}

function usePeopleMutation<TArgs, TResult>(fn: (scope: PeopleScope, args: TArgs) => Promise<TResult>) {
  const qc = useQueryClient()
  const scope = usePeopleScope()
  return useMutation({
    mutationFn: (args: TArgs) => fn(scope, args),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.admin })
      qc.invalidateQueries({ queryKey: queryKeys.sharing })
    },
  })
}

export const useCreateUser = () =>
  usePeopleMutation((scope, body: Schemas['CreateUserRequest']) =>
    unwrap(scope === 'admin' ? api.POST('/admin/users', { body }) : api.POST('/provider/users', { body })))

export type UpdateUserArgs = Schemas['UpdateUserRequest'] & { id: string }

export const useUpdateUser = () =>
  usePeopleMutation((scope, { id, ...body }: UpdateUserArgs) => {
    const params = { path: { user_id: id } }
    return unwrap(scope === 'admin'
      ? api.PATCH('/admin/users/{user_id}', { params, body })
      : api.PATCH('/provider/users/{user_id}', { params, body }))
  })

export const useDeleteUser = () =>
  usePeopleMutation((scope, id: string) => {
    const params = { path: { user_id: id } }
    return unwrap(scope === 'admin'
      ? api.DELETE('/admin/users/{user_id}', { params })
      : api.DELETE('/provider/users/{user_id}', { params }))
  })

export type GrantCreditsArgs = Schemas['GrantCreditsRequest'] & { id: string }

/** Admins only. */
export const useGrantCredits = () =>
  usePeopleMutation((_scope, { id, ...body }: GrantCreditsArgs) =>
    unwrap(api.POST('/admin/users/{user_id}/credits', { params: { path: { user_id: id } }, body })))

export const useTerminateSession = () =>
  usePeopleMutation((_scope, jobId: number) =>
    unwrap(api.POST('/admin/sessions/{job_id}/terminate', { params: { path: { job_id: jobId } } })))
