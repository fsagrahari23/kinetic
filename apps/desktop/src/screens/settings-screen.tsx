import {
  Alert, Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, ConfirmDialog, Field, Input,
  PageHeader, SharingChoice, Skeleton, Switch, ThemeToggle, toast, type SharingValue,
} from '@kinetic/ui'
import { Download, Play, RefreshCw, RotateCw, Square } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { CheckList, OutputLog } from '@/components/check-list'
import { SharingDialog } from '@/components/sharing-dialog'
import {
  useAgentControl, useAgentHealth, useChangePassword, useChecks, useMaintenance, useMaintenanceLog,
  useSetSharing, useSharing, useSharingConfig, useTelemetry, useUpdates,
} from '@/hooks'
import { roleOf } from '@/components/app-shell'
import { bridge } from '@/lib/bridge'
import { useLoadedAppState } from '@/state/app-state'
import type { Settings, UpdateStatus } from '@/types/kinetic'

export function SettingsScreen() {
  const { state } = useLoadedAppState()
  return (
    <>
      <PageHeader title="Settings" />
      <AccountSection />
      {roleOf(state).isProvider && <WhoCanUseSection />}
      {state.settings.mode === 'host' && <SharingSection />}
      <AppSection />
      <ServerSection />
      <AboutSection />
    </>
  )
}

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">{children}</CardContent>
    </Card>
  )
}

function Row({ title, desc, children }: { title: string; desc?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border pt-4 first:border-0 first:pt-0">
      <div className="min-w-0">
        <div className="text-sm font-medium text-fg">{title}</div>
        {desc && <div className="text-sm text-fg-muted">{desc}</div>}
      </div>
      <div className="flex items-center gap-2">{children}</div>
    </div>
  )
}

// --- account ----------------------------------------------------------------------

function AccountSection() {
  const { state, signOut } = useLoadedAppState()
  const change = useChangePassword()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const mismatch = confirm.length > 0 && next !== confirm

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (mismatch) return
    try {
      await change.mutateAsync({ current_password: current, new_password: next })
      toast.success('Password changed')
      setCurrent('')
      setNext('')
      setConfirm('')
    } catch {
      // shown inline
    }
  }

  return (
    <Section title="Account">
      <Row title={state.user?.email ?? ''} desc={state.user?.is_admin ? 'Admin' : roleOf(state).isProvider ? 'Provider' : 'Member'}>
        <Button variant="outline" onClick={() => signOut()}>Sign out</Button>
      </Row>
      <form onSubmit={submit} className="flex flex-col gap-3 border-t border-border pt-4">
        <div className="text-sm font-medium text-fg">Change password</div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Current password">
            {(p) => <Input {...p} type="password" required autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />}
          </Field>
          <Field label="New password" hint="At least 8 characters">
            {(p) => <Input {...p} type="password" required minLength={8} autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />}
          </Field>
          <Field label="Repeat new password" error={mismatch ? "Doesn't match" : null}>
            {(p) => <Input {...p} type="password" required autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />}
          </Field>
        </div>
        {change.error && <Alert tone="danger">{change.error.message}</Alert>}
        <div><Button type="submit" variant="secondary" loading={change.isPending} disabled={mismatch}>Change password</Button></div>
      </form>
    </Section>
  )
}

// --- who can use your machines ----------------------------------------------------

function WhoCanUseSection() {
  const sharing = useSharing()
  const save = useSetSharing()

  const change = async (value: SharingValue) => {
    try {
      await save.mutateAsync(value)
      toast.success(value === 'private' ? 'Your machines are now private' : 'Your machines are now public', {
        description: 'New sessions follow this right away. Running sessions keep going.',
      })
    } catch (err) {
      toast.error('Could not change it', { description: err instanceof Error ? err.message : String(err) })
    }
  }

  return (
    <Section title="Who can use your machines"
      description="Applies to every machine on your account. Admins can always use any machine.">
      {sharing.isLoading ? (
        <Skeleton className="h-28" />
      ) : sharing.error ? (
        <Alert tone="danger">{sharing.error.message}</Alert>
      ) : (
        <>
          <SharingChoice value={sharing.data?.sharing ?? null} onChange={change} disabled={save.isPending} />
          <p className="text-xs text-fg-subtle">
            You&apos;ve added {sharing.data?.people ?? 0} {sharing.data?.people === 1 ? 'person' : 'people'}. Manage them in Users.
          </p>
        </>
      )}
    </Section>
  )
}

// --- sharing ----------------------------------------------------------------------

function SharingSection() {
  const { state, updateSettings } = useLoadedAppState()
  const health = useAgentHealth()
  const control = useAgentControl()
  const config = useSharingConfig()
  const { telemetry } = useTelemetry()
  const [checking, setChecking] = useState(false)
  const online = Boolean(health.data?.online)

  const run = (fn: () => Promise<unknown>, ok: string) => async () => {
    try {
      await fn()
      toast.success(ok)
    } catch (err) {
      toast.error('That didn’t work', { description: err instanceof Error ? err.message : String(err) })
    }
  }

  return (
    <Section title="Sharing" description="What renters can use on this computer and the agent that serves them.">
      <Row
        title="Limits"
        desc={config.data
          ? `${config.data.shared_vram_gb} GB GPU memory · ${config.data.shared_cpus} CPU cores · ${config.data.shared_ram_gb} GB RAM`
          : 'Not set'}
      >
        <SharingDialog hardware={telemetry} current={config.data ?? null} trigger={<Button variant="outline">Change</Button>} />
      </Row>
      <Row title="Agent" desc={<Badge tone={online ? 'success' : 'neutral'} dot>{online ? 'Running' : 'Stopped'}</Badge>}>
        {online ? (
          <>
            <Button variant="outline" onClick={run(() => control.restart.mutateAsync(), 'Agent restarted')} loading={control.restart.isPending}>
              <RotateCw />Restart
            </Button>
            <ConfirmDialog
              trigger={<Button variant="danger-outline"><Square />Stop</Button>}
              title="Stop sharing?"
              description="Sessions running on this machine end now."
              confirmLabel="Stop sharing"
              destructive
              onConfirm={run(() => control.stop.mutateAsync(), 'Sharing stopped')}
            />
          </>
        ) : (
          <Button onClick={run(() => control.start.mutateAsync(), 'Sharing resumed')} loading={control.start.isPending}>
            <Play />Start
          </Button>
        )}
      </Row>
      <Row title="Machine ID" desc={<span className="font-mono text-xs">{state.machine.machineId ?? '—'}</span>}>
        <Button variant="outline" onClick={() => setChecking((c) => !c)}>{checking ? 'Hide checks' : 'Run system checks'}</Button>
      </Row>
      {checking && <Maintenance />}
      <Row title="Stop hosting on this computer" desc="Keep using the app to manage the cluster without sharing this GPU.">
        <ConfirmDialog
          trigger={<Button variant="ghost">Switch to manage only</Button>}
          title="Stop hosting on this computer?"
          description="The agent stops and running sessions here end. You can turn hosting back on in Settings."
          confirmLabel="Stop hosting"
          destructive
          onConfirm={async () => {
            await control.stop.mutateAsync()
            await updateSettings({ mode: 'manage' })
          }}
        />
      </Row>
    </Section>
  )
}

function Maintenance() {
  const checks = useChecks()
  const { installDeps, pullImage } = useMaintenance()
  const log = useMaintenanceLog()
  const [fixing, setFixing] = useState<string | null>(null)

  const run = async (what: 'install-agent-deps' | 'pull-image') => {
    setFixing(what)
    log.clear()
    try {
      await (what === 'install-agent-deps' ? installDeps : pullImage).mutateAsync()
      toast.success('Done')
    } catch (err) {
      toast.error('That didn’t work', { description: err instanceof Error ? err.message : String(err) })
    } finally {
      setFixing(null)
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface-2 p-4">
      {checks.data ? <CheckList checks={checks.data.checks} onFix={run} fixing={fixing} /> : <p className="text-sm text-fg-muted">Checking…</p>}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => checks.refetch()} loading={checks.isFetching}><RefreshCw />Run again</Button>
        <Button size="sm" variant="outline" onClick={() => run('install-agent-deps')} loading={fixing === 'install-agent-deps'}>
          Reinstall agent packages
        </Button>
        <Button size="sm" variant="outline" onClick={() => run('pull-image')} loading={fixing === 'pull-image'}>
          <Download />Download session image
        </Button>
      </div>
      <OutputLog lines={log.lines} />
    </div>
  )
}

// --- app --------------------------------------------------------------------------

function AppSection() {
  const { state, updateSettings } = useLoadedAppState()
  const set = (key: keyof Pick<Settings, 'startAtLogin' | 'runInBackground' | 'notifications'>) => async (value: boolean) => {
    try {
      await updateSettings({ [key]: value })
    } catch (err) {
      toast.error('Could not save', { description: err instanceof Error ? err.message : String(err) })
    }
  }
  return (
    <Section title="App">
      <Row title="Start when I sign in to my computer" desc="Starts in the tray and resumes sharing.">
        <Switch checked={state.settings.startAtLogin} onCheckedChange={set('startAtLogin')} aria-label="Start at login" />
      </Row>
      <Row title="Keep running when the window is closed" desc="Quit from the tray / menu bar icon.">
        <Switch checked={state.settings.runInBackground} onCheckedChange={set('runInBackground')} aria-label="Run in background" />
      </Row>
      <Row title="Notifications" desc="Sessions starting and ending, and safety-guard alerts.">
        <Switch checked={state.settings.notifications} onCheckedChange={set('notifications')} aria-label="Notifications" />
      </Row>
      <Row title="Appearance"><ThemeToggle /></Row>
      {state.settings.mode === 'manage' && (
        <Row title="Share this computer's GPU" desc="Run the setup again to start hosting here.">
          <Button variant="outline" onClick={() => updateSettings({ mode: 'host', setupComplete: false })}>Set up hosting</Button>
        </Row>
      )}
    </Section>
  )
}

// --- server -----------------------------------------------------------------------

function ServerSection() {
  const { state, updateSettings } = useLoadedAppState()
  const [url, setUrl] = useState(state.settings.serverUrl)
  const changed = url.trim() !== state.settings.serverUrl

  return (
    <Section title="Server" description="The Kinetic server this app and the agent talk to.">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Server address" className="min-w-72 flex-1">
          {(p) => <Input {...p} value={url} onChange={(e) => setUrl(e.target.value)} spellCheck={false} />}
        </Field>
        <ConfirmDialog
          trigger={<Button variant="outline" disabled={!changed}>Change server</Button>}
          title="Switch to a different server?"
          description="You'll be signed out, and this machine needs registering with the new server."
          confirmLabel="Switch"
          onConfirm={async () => {
            try {
              await updateSettings({ serverUrl: url, setupComplete: false })
            } catch (err) {
              toast.error('Invalid address', { description: err instanceof Error ? err.message : String(err) })
            }
          }}
        />
      </div>
    </Section>
  )
}

// --- about ------------------------------------------------------------------------

function updateText(s: UpdateStatus): string {
  switch (s.state) {
    case 'not-configured': return 'Updates are checked only in installed builds'
    case 'checking': return 'Checking for updates…'
    case 'downloading': return `Downloading ${s.version}${s.percent ? ` (${s.percent}%)` : ''}…`
    case 'up-to-date': return 'You have the latest version'
    case 'ready': return `Version ${s.version} is ready: restart to install it`
    case 'available': return `Version ${s.version} is available to download`
    case 'error': return `Couldn’t check for updates: ${s.error}`
    default: return 'Checks the server for a newer version every few hours'
  }
}

function AboutSection() {
  const { state } = useLoadedAppState()
  const { status, check, install } = useUpdates()
  return (
    <Section title="About">
      <Row title={`Kinetic Provider ${state.version}`} desc={status ? updateText(status) : undefined}>
        {status?.state === 'ready' ? (
          <Button onClick={() => install.mutate()} loading={install.isPending}>Restart to update</Button>
        ) : status?.state === 'available' && status.url ? (
          <Button onClick={() => bridge.app.openExternal(status.url!)}>Download</Button>
        ) : (
          <Button variant="outline" disabled={status?.state === 'not-configured' || status?.state === 'downloading'}
            onClick={() => check.mutate()} loading={status?.state === 'checking'}>
            Check for updates
          </Button>
        )}
      </Row>
      <Row title="Source code & docs" desc="Kinetic is open source under the MIT license.">
        <Button variant="link" onClick={() => bridge.app.openExternal(`${state.settings.serverUrl}/docs`)}>API docs</Button>
      </Row>
    </Section>
  )
}
