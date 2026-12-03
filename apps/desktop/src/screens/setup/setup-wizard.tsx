import {
  Alert, Button, Card, CardContent, CodeBlock, Logo, SharingChoice, Skeleton, Switch, cn, toast, type SharingValue,
} from '@kinetic/ui'
import { Check, LogOut } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { CheckList, OutputLog } from '@/components/check-list'
import { defaultSharing, SharingLimitsForm } from '@/components/sharing-limits-form'
import {
  useAgentControl, useChecks, useMaintenance, useMaintenanceLog, useRegisterMachine, useSaveSharingConfig, useSetSharing,
  useSharing,
} from '@/hooks'
import { useLoadedAppState } from '@/state/app-state'
import type { Screen } from '@/state/navigation'
import type { Check as CheckItem, SharingConfig } from '@/types/kinetic'

const STEPS = [
  { id: 'check', title: 'Check this computer' },
  { id: 'access', title: 'Who can use it' },
  { id: 'register', title: 'Register this machine' },
  { id: 'share', title: 'Choose what to share' },
  { id: 'finish', title: 'Preferences' },
] as const
type StepId = (typeof STEPS)[number]['id']

/**
 * First run after signing in: make sure the computer can host, link it to the
 * account, pick sharing limits, set app preferences. Admins on a computer
 * without a usable GPU can skip hosting and just manage the cluster.
 */
export function SetupWizard({ onDone }: { onDone: (first: Screen) => void }) {
  const { state, signOut } = useLoadedAppState()
  const [step, setStep] = useState<StepId>('check')
  const index = STEPS.findIndex((s) => s.id === step)
  const isAdmin = Boolean(state.user?.is_admin)

  return (
    <div className="flex h-full flex-col bg-bg">
      <header className="drag-region flex h-14 shrink-0 items-center justify-between border-b border-border bg-surface px-6">
        <Logo suffix="Provider" className={cn('no-drag', state.platform === 'darwin' && 'pl-16')} />
        <div className="no-drag flex items-center gap-3 text-sm text-fg-muted">
          <span>{state.user?.email}</span>
          <Button size="sm" variant="ghost" onClick={() => signOut()}><LogOut />Sign out</Button>
        </div>
      </header>
      <div className="flex flex-1 overflow-hidden">
        <ol className="w-64 shrink-0 border-r border-border bg-surface p-6" aria-label="Setup steps">
          {STEPS.map((s, i) => (
            <li key={s.id} className="flex items-center gap-3 py-2" aria-current={i === index ? 'step' : undefined}>
              <span className={cn(
                'flex size-7 items-center justify-center rounded-full border text-xs font-semibold',
                i < index && 'border-accent bg-accent text-accent-fg',
                i === index && 'border-accent bg-accent-soft text-accent-text',
                i > index && 'border-border text-fg-subtle',
              )}>
                {i < index ? <Check className="size-3.5" /> : i + 1}
              </span>
              <span className={cn('text-sm', i === index ? 'font-semibold text-fg' : 'text-fg-muted')}>{s.title}</span>
            </li>
          ))}
        </ol>
        <main className="flex-1 overflow-y-auto">
          <div className="mx-auto flex max-w-3xl flex-col gap-6 p-8">
            {step === 'check' && (
              <CheckStep isAdmin={isAdmin} onNext={() => setStep('access')} onManageOnly={() => onDone('cluster')} />
            )}
            {step === 'access' && <AccessStep onBack={() => setStep('check')} onNext={() => setStep('register')} />}
            {step === 'register' && <RegisterStep onBack={() => setStep('access')} onNext={() => setStep('share')} />}
            {step === 'share' && <ShareStep onBack={() => setStep('register')} onNext={() => setStep('finish')} />}
            {step === 'finish' && (
              <FinishStep onBack={() => setStep('share')} onDone={(first) => onDone(first)} />
            )}
          </div>
        </main>
      </div>
    </div>
  )
}

function StepHeader({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <h1 className="text-2xl font-semibold tracking-tight text-fg">{title}</h1>
      <p className="text-sm text-fg-muted">{children}</p>
    </div>
  )
}

function Nav({ onBack, next }: { onBack?: () => void; next: ReactNode }) {
  return (
    <div className="flex items-center justify-between border-t border-border pt-5">
      {onBack ? <Button variant="ghost" onClick={onBack}>Back</Button> : <span />}
      <div className="flex items-center gap-2">{next}</div>
    </div>
  )
}

// --- 1. checks --------------------------------------------------------------------

function CheckStep({ isAdmin, onNext, onManageOnly }: { isAdmin: boolean; onNext: () => void; onManageOnly: () => void }) {
  const { updateSettings } = useLoadedAppState()
  const checks = useChecks()
  const { installDeps, pullImage } = useMaintenance()
  const log = useMaintenanceLog()
  const [fixing, setFixing] = useState<string | null>(null)

  const fix = async (what: NonNullable<CheckItem['fix']>) => {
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

  const manageOnly = async () => {
    onManageOnly()
    await updateSettings({ mode: 'manage', setupComplete: true })
  }

  const data = checks.data
  return (
    <>
      <StepHeader title="Check this computer">
        Renters get a container with GPU access on your machine, so Kinetic needs an NVIDIA GPU, Docker and Python.
      </StepHeader>
      {checks.isLoading ? (
        <Card><CardContent className="p-6 text-sm text-fg-muted">Checking your GPU, Docker and Python…</CardContent></Card>
      ) : checks.error ? (
        <Alert tone="danger" title="Checks failed to run">{checks.error.message}</Alert>
      ) : data ? (
        <>
          <CheckList checks={data.checks} onFix={fix} fixing={fixing} />
          <OutputLog lines={log.lines} />
          {!data.canHost && (
            <Alert tone={data.hasGpu ? 'warning' : 'info'} title={data.hasGpu ? 'Fix the items above to share this GPU' : 'This computer can’t share a GPU'}>
              {isAdmin
                ? 'You can still use the app to manage people and watch the cluster from here.'
                : 'Use this app on a computer with an NVIDIA GPU to share it.'}
            </Alert>
          )}
        </>
      ) : null}
      <Nav
        next={
          <>
            <Button variant="outline" onClick={() => checks.refetch()} loading={checks.isFetching}>Run again</Button>
            {isAdmin && data && !data.canHost && <Button variant="secondary" onClick={manageOnly}>Manage only</Button>}
            <Button onClick={onNext} disabled={!data?.canHost}>Continue</Button>
          </>
        }
      />
    </>
  )
}

// --- 2. who can use it ------------------------------------------------------------

function AccessStep({ onBack, onNext }: { onBack: () => void; onNext: () => void }) {
  const sharing = useSharing()
  const save = useSetSharing()
  const [choice, setChoice] = useState<SharingValue | null>(null)
  const value = choice ?? sharing.data?.sharing ?? null

  const next = async () => {
    if (!value) return
    try {
      if (value !== sharing.data?.sharing) await save.mutateAsync(value)
      onNext()
    } catch (err) {
      toast.error('Could not save', { description: err instanceof Error ? err.message : String(err) })
    }
  }

  return (
    <>
      <StepHeader title="Who can use it">
        Decide who may rent sessions on your machines. You can add your own people next, from Users, and change this
        any time in Settings.
      </StepHeader>
      {sharing.isLoading ? (
        <Skeleton className="h-36" />
      ) : sharing.error ? (
        <Alert tone="danger">{sharing.error.message}</Alert>
      ) : (
        <SharingChoice value={value} onChange={setChoice} />
      )}
      <Alert tone="info">
        Either way, you decide how much of this computer is shared, and you can give each person you add their own quota.
      </Alert>
      <Nav onBack={onBack} next={<Button onClick={next} disabled={!value} loading={save.isPending}>Continue</Button>} />
    </>
  )
}

// --- 3. register ------------------------------------------------------------------

function RegisterStep({ onBack, onNext }: { onBack: () => void; onNext: () => void }) {
  const { state, apply } = useLoadedAppState()
  const register = useRegisterMachine()

  const run = async () => {
    try {
      const result = await register.mutateAsync()
      apply(result.state)
      toast.success('Machine registered', { description: result.machineId })
    } catch (err) {
      toast.error('Registration failed', { description: err instanceof Error ? err.message : String(err) })
    }
  }

  return (
    <>
      <StepHeader title="Register this machine">
        This links the computer to <strong className="text-fg">{state.user?.email}</strong>. The app starts the Kinetic
        agent and gets it a private machine key. Nothing to copy or paste.
      </StepHeader>
      {state.machine.enrolled ? (
        <Alert tone="success" title="This machine is registered">
          <span className="font-mono">{state.machine.machineId}</span>
        </Alert>
      ) : (
        <Card>
          <CardContent className="flex flex-col gap-4 p-6">
            <p className="text-sm text-fg-muted">
              The machine key is stored only on this computer and can be revoked from the server at any time.
            </p>
            {register.isPending && <p className="text-sm text-fg-muted">Starting the agent and registering… (up to 20 seconds)</p>}
            {register.error && <Alert tone="danger">{register.error.message}</Alert>}
            <div><Button onClick={run} loading={register.isPending}>Register this machine</Button></div>
          </CardContent>
        </Card>
      )}
      <Nav onBack={onBack} next={<Button onClick={onNext} disabled={!state.machine.enrolled}>Continue</Button>} />
    </>
  )
}

// --- 4. sharing -------------------------------------------------------------------

function ShareStep({ onBack, onNext }: { onBack: () => void; onNext: () => void }) {
  const checks = useChecks()
  const hardware = checks.data?.hardware ?? null
  const [config, setConfig] = useState<SharingConfig>(() => defaultSharing(hardware))
  const save = useSaveSharingConfig()

  const next = async () => {
    try {
      await save.mutateAsync(config)
      onNext()
    } catch (err) {
      toast.error('Could not save limits', { description: err instanceof Error ? err.message : String(err) })
    }
  }

  return (
    <>
      <StepHeader title="Choose what to share">
        Renters can never use more than this. Everything else stays yours, and you can change it any time in Settings.
      </StepHeader>
      <SharingLimitsForm hardware={hardware} value={config} onChange={setConfig} />
      <Nav onBack={onBack} next={<Button onClick={next} loading={save.isPending}>Save limits</Button>} />
    </>
  )
}

// --- 5. preferences ---------------------------------------------------------------

function FinishStep({ onBack, onDone }: { onBack: () => void; onDone: (first: Screen) => void }) {
  const { state, updateSettings } = useLoadedAppState()
  const control = useAgentControl()
  const { pullImage } = useMaintenance()
  const [prefs, setPrefs] = useState({
    startAtLogin: true,
    runInBackground: state.settings.runInBackground,
    notifications: state.settings.notifications,
  })
  const [prefetch, setPrefetch] = useState(true)
  const [busy, setBusy] = useState(false)
  const sharing = useSharing()
  // Private providers (and admins) usually want to add people first.
  const peopleFirst = Boolean(state.user?.is_admin) || (sharing.data?.sharing === 'private' && sharing.data.people === 0)

  const finish = async () => {
    setBusy(true)
    try {
      await control.start.mutateAsync()
      if (prefetch) pullImage.mutate()
      onDone(peopleFirst ? 'users' : 'overview')
      await updateSettings({ ...prefs, mode: 'host', setupComplete: true })
      toast.success('You’re sharing your GPU', { description: 'Kinetic keeps running in the background.' })
    } catch (err) {
      toast.error('Could not start sharing', { description: err instanceof Error ? err.message : String(err) })
    } finally {
      setBusy(false)
    }
  }

  const toggle = (key: keyof typeof prefs) => (checked: boolean) => setPrefs((p) => ({ ...p, [key]: checked }))

  return (
    <>
      <StepHeader title="Preferences">How Kinetic should behave on this computer. All of these can be changed later.</StepHeader>
      <Card>
        <CardContent className="flex flex-col divide-y divide-border p-0">
          <Pref title="Start when I sign in to my computer" desc="Keep sharing after a restart without opening the app."
            checked={prefs.startAtLogin} onChange={toggle('startAtLogin')} />
          <Pref title="Keep running when the window is closed" desc="Kinetic stays in the system tray / menu bar."
            checked={prefs.runInBackground} onChange={toggle('runInBackground')} />
          <Pref title="Notifications" desc="When someone starts or ends a session, or the safety guard steps in."
            checked={prefs.notifications} onChange={toggle('notifications')} />
          <Pref title="Download the session image now" desc="Several GB, so the first renter doesn't wait for it."
            checked={prefetch} onChange={setPrefetch} />
        </CardContent>
      </Card>
      {peopleFirst && (
        <Alert tone="info" title="Next: add your people">
          You&apos;ll land on Users, where you can create accounts and give each person a quota. They sign in on the
          website with:
          <CodeBlock className="mt-2" code={state.settings.serverUrl} />
        </Alert>
      )}
      <Nav onBack={onBack} next={<Button onClick={finish} loading={busy}>Start sharing</Button>} />
    </>
  )
}

function Pref({ title, desc, checked, onChange }: { title: string; desc: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-6 p-5">
      <span>
        <span className="block text-sm font-medium text-fg">{title}</span>
        <span className="block text-sm text-fg-muted">{desc}</span>
      </span>
      <Switch checked={checked} onCheckedChange={onChange} />
    </label>
  )
}
