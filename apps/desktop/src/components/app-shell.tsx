import { Avatar, Badge, Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger, Logo, cn, toast } from '@kinetic/ui'
import { Box, Gauge, LogOut, Network, Pause, Play, Settings, Users } from 'lucide-react'
import type { ReactNode } from 'react'
import { useAgentControl, useAgentHealth } from '@/hooks'
import { useLoadedAppState } from '@/state/app-state'
import { useNavigation, type Screen } from '@/state/navigation'
import type { AppState } from '@/types/kinetic'
import { UpdateBanner } from './update-banner'

interface NavItem {
  id: Screen
  label: string
  icon: typeof Gauge
  adminOnly?: boolean
  /** Admins and providers (who manage the people they added). */
  peopleOnly?: boolean
  hostOnly?: boolean
}

const NAV: NavItem[] = [
  { id: 'overview', label: 'Overview', icon: Gauge, hostOnly: true },
  { id: 'pods', label: 'Pods', icon: Box, hostOnly: true },
  { id: 'users', label: 'Users', icon: Users, peopleOnly: true },
  { id: 'cluster', label: 'Cluster', icon: Network, adminOnly: true },
  { id: 'settings', label: 'Settings', icon: Settings },
]

export interface Role { isAdmin: boolean; isProvider: boolean }

/** Who the signed-in person is, for navigation. Anyone sharing this computer is a provider. */
export function roleOf(state: AppState): Role {
  const isAdmin = Boolean(state.user?.is_admin)
  return { isAdmin, isProvider: isAdmin || Boolean(state.user?.is_provider) || state.settings.mode === 'host' }
}

export function visibleScreens(role: Role, hosting: boolean): Screen[] {
  return NAV.filter((n) => (!n.adminOnly || role.isAdmin) && (!n.peopleOnly || role.isProvider) && (!n.hostOnly || hosting))
    .map((n) => n.id)
}

export function AppShell({ children }: { children: ReactNode }) {
  const { state, signOut } = useLoadedAppState()
  const { screen, navigate } = useNavigation()
  const hosting = state.settings.mode === 'host'
  const health = useAgentHealth(hosting)
  const control = useAgentControl()
  const online = Boolean(health.data?.online)
  const pods = health.data?.data?.active_containers.length ?? 0
  const role = roleOf(state)
  const allowed = visibleScreens(role, hosting)
  const mac = state.platform === 'darwin'

  const toggleSharing = async () => {
    try {
      if (online) {
        await control.stop.mutateAsync()
        toast('Sharing paused', { description: 'Running sessions on this machine were stopped.' })
      } else {
        await control.start.mutateAsync()
        toast.success('Sharing resumed')
      }
    } catch (err) {
      toast.error('Could not change sharing', { description: err instanceof Error ? err.message : String(err) })
    }
  }

  return (
    <div className="flex h-full bg-bg text-fg">
      <aside className="flex w-60 shrink-0 flex-col border-r border-border bg-surface">
        <div className={cn('drag-region flex h-14 items-center px-5', mac && 'pt-6 h-20')}>
          <Logo suffix="Provider" className="no-drag" />
        </div>
        <nav aria-label="Main" className="flex flex-1 flex-col gap-0.5 px-3 py-2">
          {NAV.filter((n) => allowed.includes(n.id)).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => navigate(id)}
              aria-current={screen === id ? 'page' : undefined}
              className={cn(
                'flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                screen === id ? 'bg-accent-soft text-accent-text' : 'text-fg-muted hover:bg-surface-2 hover:text-fg',
              )}
            >
              <Icon className="size-4" aria-hidden />
              <span className="flex-1 text-left">{label}</span>
              {id === 'pods' && pods > 0 && <Badge tone="accent">{pods}</Badge>}
            </button>
          ))}
        </nav>
        <div className="border-t border-border p-3">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className="flex w-full cursor-pointer items-center gap-3 rounded-md p-2 text-left hover:bg-surface-2">
                <Avatar name={state.user?.email ?? '?'} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{state.user?.email}</span>
                  <span className="block text-xs text-fg-subtle">{role.isAdmin ? 'Admin' : role.isProvider ? 'Provider' : 'Member'}</span>
                </span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" side="top" className="w-56">
              <DropdownMenuLabel>{state.settings.serverUrl.replace(/^https?:\/\//, '')}</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => navigate('settings')}><Settings />Settings</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => signOut()}><LogOut />Sign out</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="drag-region flex h-14 shrink-0 items-center justify-between gap-4 border-b border-border bg-surface px-6">
          <div className="flex items-center gap-3 text-sm">
            {hosting ? (
              <>
                <Badge tone={online ? 'success' : 'neutral'} dot pulse={online}>{online ? 'Sharing' : 'Paused'}</Badge>
                <span className="text-fg-muted">
                  {online ? `${pods} active session${pods === 1 ? '' : 's'} on this machine` : 'Renters can’t use this machine'}
                </span>
              </>
            ) : (
              <Badge tone="info">Managing the cluster from this computer</Badge>
            )}
          </div>
          {hosting && (
            <Button size="sm" variant={online ? 'outline' : 'primary'} className="no-drag" onClick={toggleSharing}
              loading={control.start.isPending || control.stop.isPending}>
              {online ? <><Pause />Pause sharing</> : <><Play />Resume sharing</>}
            </Button>
          )}
        </header>
        <main id="main" className="flex-1 overflow-y-auto">
          <div className="mx-auto flex max-w-6xl flex-col gap-6 p-6"><UpdateBanner />{children}</div>
        </main>
      </div>
    </div>
  )
}
