/** Which screen is showing. Small enough that a router would be overkill. */
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'

export type Screen = 'overview' | 'pods' | 'users' | 'cluster' | 'settings'

interface NavigationValue {
  screen: Screen
  navigate: (screen: Screen) => void
}

const NavigationContext = createContext<NavigationValue | null>(null)

export function NavigationProvider({ initial, children }: { initial: Screen; children: ReactNode }) {
  const [screen, setScreen] = useState<Screen>(initial)
  const navigate = useCallback((next: Screen) => setScreen(next), [])
  const value = useMemo(() => ({ screen, navigate }), [screen, navigate])
  return <NavigationContext.Provider value={value}>{children}</NavigationContext.Provider>
}

export function useNavigation() {
  const ctx = useContext(NavigationContext)
  if (!ctx) throw new Error('useNavigation must be used inside <NavigationProvider>')
  return ctx
}
