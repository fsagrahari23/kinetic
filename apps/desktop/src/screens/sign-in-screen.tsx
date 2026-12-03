import {
  Alert, Button, Card, CardContent, Field, Input, Logo, SharingChoice, Tabs, TabsContent, TabsList, TabsTrigger,
  ThemeToggle, type SharingValue,
} from '@kinetic/ui'
import { useState, type FormEvent, type ReactNode } from 'react'
import { bridge, unwrapIpc } from '@/lib/bridge'
import { useLoadedAppState } from '@/state/app-state'

type Mode = 'sign-in' | 'register'

/**
 * Sign in, or create a provider account. Providers share their GPU and add their
 * own people; renters who only want sessions sign up on the website instead.
 * Each community runs its own server, so its address comes first.
 */
export function SignInScreen() {
  const { state, apply } = useLoadedAppState()
  const [mode, setMode] = useState<Mode>('sign-in')
  const [serverUrl, setServerUrl] = useState(state.settings.serverUrl)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [sharing, setSharing] = useState<SharingValue | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const switchMode = (next: string) => {
    setMode(next as Mode)
    setError(null)
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    if (mode === 'register') {
      if (password !== confirm) return setError('The passwords don’t match.')
      if (!sharing) return setError('Choose who can use your machines.')
    }
    setBusy(true)
    try {
      apply(await unwrapIpc(mode === 'register'
        ? bridge.auth.register({ serverUrl, email, password, sharing: sharing! })
        : bridge.auth.login({ serverUrl, email, password })))
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const serverField = (
    <Field label="Server address" hint="Your community’s Kinetic server. Ask its admin if you’re not sure.">
      {(props) => (
        <Input {...props} value={serverUrl} onChange={(e) => setServerUrl(e.target.value)}
          placeholder="https://kinetic.example.org" autoComplete="url" required spellCheck={false} />
      )}
    </Field>
  )
  const emailField = (
    <Field label="Email">
      {(props) => (
        <Input {...props} type="email" value={email} onChange={(e) => setEmail(e.target.value)}
          autoComplete="username" required autoFocus />
      )}
    </Field>
  )

  return (
    <div className="flex h-full flex-col bg-bg">
      <div className="drag-region flex h-12 shrink-0 items-center justify-end px-4">
        <ThemeToggle className="no-drag" />
      </div>
      <div className="flex flex-1 items-start justify-center overflow-y-auto p-6 sm:items-center">
        <div className="flex w-full max-w-lg flex-col gap-6">
          <div className="flex flex-col items-center gap-3 text-center">
            <Logo suffix="Provider" className="text-xl" />
            <h1 className="text-2xl font-semibold tracking-tight text-fg">
              {mode === 'register' ? 'Become a provider' : 'Sign in to your cluster'}
            </h1>
            <p className="text-sm text-fg-muted">
              Share this computer&apos;s GPU with your community, add the people who may use it, and watch what they run.
            </p>
          </div>
          <Card>
            <CardContent className="p-6">
              <Tabs value={mode} onValueChange={switchMode}>
                <TabsList aria-label="Account">
                  <TabsTrigger value="sign-in">Sign in</TabsTrigger>
                  <TabsTrigger value="register">Create provider account</TabsTrigger>
                </TabsList>
                <TabsContent value="sign-in">
                  <Form onSubmit={submit} error={error} busy={busy} label="Sign in">
                    {serverField}
                    {emailField}
                    <Field label="Password">
                      {(props) => (
                        <Input {...props} type="password" value={password} onChange={(e) => setPassword(e.target.value)}
                          autoComplete="current-password" required />
                      )}
                    </Field>
                  </Form>
                </TabsContent>
                <TabsContent value="register">
                  <Form onSubmit={submit} error={error} busy={busy} label="Create account">
                    {serverField}
                    {emailField}
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field label="Password" hint="At least 8 characters.">
                        {(props) => (
                          <Input {...props} type="password" value={password} minLength={8}
                            onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required />
                        )}
                      </Field>
                      <Field label="Confirm password">
                        {(props) => (
                          <Input {...props} type="password" value={confirm} minLength={8}
                            onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required />
                        )}
                      </Field>
                    </div>
                    <div className="flex flex-col gap-2">
                      <span className="text-sm font-medium text-fg">Who can use your machines?</span>
                      <SharingChoice value={sharing} onChange={setSharing} />
                      <span className="text-xs text-fg-subtle">You can change this any time in Settings.</span>
                    </div>
                  </Form>
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>
          <div className="flex flex-col gap-1 text-center text-xs text-fg-subtle">
            {mode === 'sign-in' ? (
              <p>New here? Create a provider account to share a GPU, or ask a provider to add you.</p>
            ) : (
              <p>Only want to rent GPUs? Sign up on your cluster&apos;s website instead.</p>
            )}
            <p>Setting up a new cluster? The first admin password is printed in the server&apos;s logs on first start.</p>
            {!state.keychain && (
              <p className="text-warning">No system keychain found, so you&apos;ll sign in each time the app starts.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function Form({ onSubmit, error, busy, label, children }: {
  onSubmit: (e: FormEvent) => void
  error: string | null
  busy: boolean
  label: string
  children: ReactNode
}) {
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      {children}
      {error && <Alert tone="danger">{error}</Alert>}
      <Button type="submit" size="lg" loading={busy}>{label}</Button>
    </form>
  )
}
