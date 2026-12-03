import { Alert, Button, Logo, Spinner } from '@kinetic/ui'
import { useState } from 'react'
import { AppShell, roleOf, visibleScreens } from '@/components/app-shell'
import { ClusterScreen } from '@/screens/cluster-screen'
import { OverviewScreen } from '@/screens/overview-screen'
import { PodsScreen } from '@/screens/pods-screen'
import { SettingsScreen } from '@/screens/settings-screen'
import { SetupWizard } from '@/screens/setup/setup-wizard'
import { SignInScreen } from '@/screens/sign-in-screen'
import { UsersScreen } from '@/screens/users-screen'
import { useAppState, useLoadedAppState } from '@/state/app-state'
import { NavigationProvider, useNavigation, type Screen } from '@/state/navigation'

/**
 * Signed out → sign in. Signed in but not set up → setup wizard.
 * Otherwise the main app (sidebar + screens).
 */
export function App() {
  const { state, error, refresh } = useAppState()
  const [landing, setLanding] = useState<Screen | null>(null)

  if (!state) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 bg-bg">
        <Logo suffix="Provider" />
        {error ? (
          <Alert tone="danger" title="The app could not start" action={<Button size="sm" onClick={refresh}>Retry</Button>}>
            {error}
          </Alert>
        ) : (
          <Spinner />
        )}
      </div>
    )
  }
  if (!state.signedIn) return <SignInScreen />
  if (!state.settings.setupComplete) return <SetupWizard onDone={setLanding} />

  const allowed = visibleScreens(roleOf(state), state.settings.mode === 'host')
  const initial = landing && allowed.includes(landing) ? landing : allowed[0]
  return (
    <NavigationProvider initial={initial}>
      <Main />
    </NavigationProvider>
  )
}

function Main() {
  const { state } = useLoadedAppState()
  const { screen } = useNavigation()
  const allowed = visibleScreens(roleOf(state), state.settings.mode === 'host')
  const current = allowed.includes(screen) ? screen : allowed[0]

  return (
    <AppShell>
      {current === 'overview' && <OverviewScreen />}
      {current === 'pods' && <PodsScreen />}
      {current === 'users' && <UsersScreen />}
      {current === 'cluster' && <ClusterScreen />}
      {current === 'settings' && <SettingsScreen />}
    </AppShell>
  )
}
