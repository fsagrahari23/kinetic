'use client'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { api, unwrap } from '@/lib/api/client'
import { queryKeys } from './query-keys'

/** Hours rented and served over the last `days` days, with a per-day breakdown. */
export function useMyUsage(days = 30) {
  return useQuery({
    queryKey: queryKeys.usage(days),
    queryFn: () => unwrap(api.GET('/usage/me', { params: { query: { days } } })),
    refetchInterval: 60_000,
  })
}

/** Your credit balance, the rates and your latest ledger entries. `enabled` is false when the cluster doesn't use credits. */
export function useCredits() {
  return useQuery({
    queryKey: queryKeys.credits,
    queryFn: () => unwrap(api.GET('/credits/me', { params: { query: { limit: 50 } } })),
    refetchInterval: 30_000,
  })
}

/** Your sessions, newest first, loaded `pageSize` at a time. */
export function useSessionHistory(pageSize = 20) {
  return useInfiniteQuery({
    queryKey: queryKeys.history(pageSize),
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam }) =>
      unwrap(api.GET('/sessions/history', { params: { query: { limit: pageSize, before: pageParam } } })),
    getNextPageParam: (last) => (last.length === pageSize ? last[last.length - 1].job_id : undefined),
  })
}
