'use client'
import { Alert, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Field, Input, PageHeader, Skeleton, toast } from '@kinetic/ui'
import { useState, type FormEvent } from 'react'
import { CreditsLedger } from '@/components/credits/credits-ledger'
import { PageShell } from '@/components/page-shell'
import { useChangePassword, useCredits, useMe } from '@/hooks'

export default function AccountPage() {
  const { data: me, isLoading } = useMe()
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
    <PageShell>
      <div className="mx-auto flex max-w-2xl flex-col gap-6">
        <PageHeader title="Account" />
        <Card>
          <CardHeader>
            <CardTitle>Profile</CardTitle>
          </CardHeader>
          <CardContent>
            {isLoading || !me ? <Skeleton className="h-16" /> : (
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <dt className="text-fg-muted">Email</dt><dd className="text-fg">{me.email}</dd>
                <dt className="text-fg-muted">Role</dt>
                <dd className="text-fg">{me.is_admin ? 'Admin' : me.is_provider ? 'Provider' : 'Member'}</dd>
                {me.added_by_email && (
                  <><dt className="text-fg-muted">Added by</dt><dd className="text-fg">{me.added_by_email}</dd></>
                )}
                <dt className="text-fg-muted">Machines you can use</dt>
                <dd className="text-fg">
                  {me.is_admin
                    ? 'Every machine'
                    : me.added_by_email
                      ? `${me.added_by_email}'s machines and every public machine`
                      : 'Every public machine'}
                </dd>
                {me.is_provider && me.sharing && (
                  <><dt className="text-fg-muted">Your machines</dt>
                  <dd className="text-fg">{me.sharing === 'private' ? 'Private: only people you added' : 'Public: anyone in this cluster'}</dd></>
                )}
                <dt className="text-fg-muted">Quota per session</dt>
                <dd className="font-mono text-xs text-fg">{me.max_vram_gb} GB GPU · {me.max_cpu_cores} CPU · {me.max_ram_gb} GB RAM</dd>
              </dl>
            )}
          </CardContent>
        </Card>
        <CreditsSection />
        <Card>
          <CardHeader>
            <CardTitle>Change password</CardTitle>
            <CardDescription>If an admin gave you a temporary password, replace it here.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={submit} className="flex flex-col gap-4">
              <Field label="Current password">
                {(p) => <Input {...p} type="password" required autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />}
              </Field>
              <Field label="New password" hint="At least 8 characters">
                {(p) => <Input {...p} type="password" required minLength={8} autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />}
              </Field>
              <Field label="Repeat new password" error={mismatch ? "Doesn't match" : null}>
                {(p) => <Input {...p} type="password" required autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />}
              </Field>
              {change.error && <Alert tone="danger">{change.error.message}</Alert>}
              <div><Button type="submit" loading={change.isPending} disabled={mismatch}>Change password</Button></div>
            </form>
          </CardContent>
        </Card>
      </div>
    </PageShell>
  )
}

function CreditsSection() {
  const { data } = useCredits()
  if (!data?.enabled) return null
  return (
    <Card id="credits">
      <CardHeader>
        <CardTitle>Credits</CardTitle>
        <CardDescription>Every change to your balance, newest first.</CardDescription>
      </CardHeader>
      <CardContent className="p-0 pb-2">
        <CreditsLedger />
      </CardContent>
    </Card>
  )
}
