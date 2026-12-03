/**
 * App-wide state from the main process (settings, signed-in user, machine
 * enrollment), shared through React context. Polled data (telemetry, pods,
 * users…) lives in TanStack Query hooks instead; see src/hooks.
 */
import { useQueryClient } from '@tanstack/react-query'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { bridge, unwrapIpc } from '@/lib/bridge'
import type { AppState, Settings } from '@/types/kinetic'

interface AppStateContextValue {
  state: AppState | null
  error: string | null
  refresh: () => Promise<AppState | null>
  /** Replace state with a fresh copy returned by an IPC call. */
  apply: (next: AppState) => void
  updateSettings: (patch: Partial<Settings>) => Promise<AppState>
  signOut: () => Promise<void>
}

const AppStateContext = createContext<AppStateContextValue | null>(null)

export function AppStateProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [state, setState] = useState<AppState | null>(null)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    try {
      const next = await unwrapIpc(bridge.app.state())
      setState(next)
      setError(null)
      return next
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      return null
    }
  }, [])

  const updateSettings = useCallback(async (patch: Partial<Settings>) => {
    const next = await unwrapIpc(bridge.app.updateSettings(patch))
    setState(next)
    return next
  }, [])

  const signOut = useCallback(async () => {
    const next = await unwrapIpc(bridge.auth.logout())
    queryClient.clear()
    setState(next)
  }, [queryClient])

  useEffect(() => {
    refresh()
    // The server rejected our token (expired, password changed, account disabled).
    return bridge.auth.onExpired(() => {
      queryClient.clear()
      refresh()
    })
  }, [refresh, queryClient])

  const value = useMemo(
    () => ({ state, error, refresh, apply: setState, updateSettings, signOut }),
    [state, error, refresh, updateSettings, signOut],
  )
  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>
}

export function useAppState() {
  const ctx = useContext(AppStateContext)
  if (!ctx) throw new Error('useAppState must be used inside <AppStateProvider>')
  return ctx
}

/** For screens that only render once state has loaded. */
export function useLoadedAppState() {
  const ctx = useAppState()
  if (!ctx.state) throw new Error('App state not loaded yet')
  return { ...ctx, state: ctx.state }
}
