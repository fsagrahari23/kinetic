'use client'
import { Alert, Button, Card, CardContent, Field, Input, LogoMark } from '@kinetic/ui'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useState, type FormEvent } from 'react'
import { errorMessage } from '@/lib/api/client'
import { usePublicConfig, useSignIn } from '@/hooks'

/** Only allow redirects to paths on this site (no open redirects). */
function safeNext(next: string | null) {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard'
}

export function AuthForm({ mode }: { mode: 'login' | 'register' }) {
  const router = useRouter()
  const params = useSearchParams()
  const signIn = useSignIn(mode)
  const config = usePublicConfig()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const isSignup = mode === 'register'
  const signupClosed = isSignup && config.data && !config.data.signup_enabled

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    try {
      await signIn.mutateAsync({ email, password })
      router.replace(safeNext(params.get('next')))
      router.refresh()
    } catch {
      /* shown below */
    }
  }

  return (
    <div className="flex min-h-[calc(100dvh-3.5rem)] items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <LogoMark className="size-10" />
          <h1 className="text-xl font-semibold tracking-tight">
            {isSignup ? 'Create your Kinetic account' : 'Sign in to Kinetic'}
          </h1>
          <p className="text-sm text-fg-muted">
            {isSignup ? 'Rent GPU time on the community’s public machines.' : 'Welcome back.'}
          </p>
        </div>

        <Card>
          <CardContent className="p-6">
            {signupClosed ? (
              <Alert tone="info" title="Sign-up is closed on this cluster">
                Ask a provider or an administrator to add you. They create your account in the Kinetic Provider app.
              </Alert>
            ) : (
              <form onSubmit={submit} className="flex flex-col gap-4" noValidate={false}>
                <Field label="Email">
                  {(p) => (
                    <Input {...p} type="email" autoComplete="email" required value={email}
                      onChange={(e) => setEmail(e.target.value)} placeholder="you@example.org" autoFocus />
                  )}
                </Field>
                <Field label="Password" hint={isSignup ? 'At least 8 characters.' : undefined}>
                  {(p) => (
                    <Input {...p} type="password" required minLength={isSignup ? 8 : 1}
                      autoComplete={isSignup ? 'new-password' : 'current-password'}
                      value={password} onChange={(e) => setPassword(e.target.value)} />
                  )}
                </Field>
                {signIn.error && <Alert tone="danger">{errorMessage(signIn.error)}</Alert>}
                <Button type="submit" size="lg" loading={signIn.isPending} className="w-full">
                  {isSignup ? 'Create account' : 'Sign in'}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>

        <p className="mt-6 text-center text-sm text-fg-muted">
          {isSignup ? (
            <>
              Already have an account? <Link href="/login" className="font-medium text-accent-text hover:underline">Sign in</Link>
              <span className="mt-2 block text-xs text-fg-subtle">
                Want to share a GPU or add your own people? Create a provider account in the{' '}
                <Link href="/download" className="underline">desktop app</Link>.
              </span>
            </>
          ) : config.data?.signup_enabled !== false ? (
            <>New to Kinetic? <Link href="/signup" className="font-medium text-accent-text hover:underline">Create an account</Link></>
          ) : (
            <>Need an account? Ask a provider or your cluster administrator to add you.</>
          )}
        </p>
      </div>
    </div>
  )
}
