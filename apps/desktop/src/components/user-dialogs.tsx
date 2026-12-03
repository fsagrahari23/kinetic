import { Alert, Button, CodeBlock, Dialog, DialogContent, DialogFooter, DialogHeader, Field, Input, Switch, toast } from '@kinetic/ui'
import { RefreshCw } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useCreateUser, useGrantCredits, usePeopleScope, useUpdateUser } from '@/hooks'
import { credits as fmtCredits } from '@/lib/format'
import type { Schemas } from '@/lib/api'

type User = Schemas['AdminUserView']

/** A readable random password: 4 groups of 4 from an unambiguous alphabet (~80 bits). */
export function generatePassword() {
  const alphabet = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  const chars = Array.from(bytes, (b) => alphabet[b % alphabet.length])
  return [0, 4, 8, 12].map((i) => chars.slice(i, i + 4).join('')).join('-')
}

interface Quota { max_vram_gb: number; max_cpu_cores: number; max_ram_gb: number }

function QuotaFields({ value, onChange }: { value: Quota; onChange: (q: Quota) => void }) {
  const num = (key: keyof Quota) => (e: React.ChangeEvent<HTMLInputElement>) =>
    onChange({ ...value, [key]: Number(e.target.value) })
  return (
    <fieldset className="grid grid-cols-3 gap-3">
      <legend className="mb-2 text-sm font-medium text-fg">Quota per session</legend>
      <Field label="GPU memory (GB)">
        {(p) => <Input {...p} type="number" min={0.5} max={80} step={0.5} value={value.max_vram_gb} onChange={num('max_vram_gb')} />}
      </Field>
      <Field label="CPU cores">
        {(p) => <Input {...p} type="number" min={1} max={128} step={1} value={value.max_cpu_cores} onChange={num('max_cpu_cores')} />}
      </Field>
      <Field label="RAM (GB)">
        {(p) => <Input {...p} type="number" min={1} max={512} step={1} value={value.max_ram_gb} onChange={num('max_ram_gb')} />}
      </Field>
    </fieldset>
  )
}

/** Shows the new credentials once, so the admin can pass them on. */
function Credentials({ email, password, serverUrl }: { email: string; password: string; serverUrl: string }) {
  return (
    <div className="flex flex-col gap-3">
      <Alert tone="success" title="Share these with them">
        They can sign in to the desktop app or the website, then change the password in Settings. This password
        won&apos;t be shown again.
      </Alert>
      <CodeBlock secret code={`Server:   ${serverUrl}\nEmail:    ${email}\nPassword: ${password}`} />
    </div>
  )
}

export function CreateUserDialog({ open, onOpenChange, serverUrl }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  serverUrl: string
}) {
  const create = useCreateUser()
  const canMakeAdmins = usePeopleScope() === 'admin'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState(generatePassword)
  const [isAdmin, setIsAdmin] = useState(false)
  const [quota, setQuota] = useState<Quota>({ max_vram_gb: 4, max_cpu_cores: 4, max_ram_gb: 8 })
  const [created, setCreated] = useState<{ email: string; password: string } | null>(null)

  const reset = () => {
    setEmail('')
    setPassword(generatePassword())
    setIsAdmin(false)
    setCreated(null)
    create.reset()
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    try {
      const result = await create.mutateAsync({ email, password, is_admin: isAdmin, ...quota })
      setCreated({ email: result.email, password })
      toast.success(`Created ${result.email}`)
    } catch {
      // shown inline
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) reset(); onOpenChange(next) }}>
      <DialogContent className="max-w-xl">
        <DialogHeader title="Add a person" description={canMakeAdmins
          ? "They'll be able to rent GPU sessions and share their own machines."
          : 'They sign in on the website and can rent sessions on your machines, up to the quota below.'} />
        {created ? (
          <>
            <Credentials email={created.email} password={created.password} serverUrl={serverUrl} />
            <DialogFooter>
              <Button variant="outline" onClick={reset}>Add another</Button>
              <Button onClick={() => { reset(); onOpenChange(false) }}>Done</Button>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-4">
            <Field label="Email">
              {(p) => <Input {...p} type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />}
            </Field>
            <Field label="Temporary password" hint="At least 8 characters. A random one is filled in for you.">
              {(p) => (
                <div className="flex gap-2">
                  <Input {...p} required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)}
                    className="font-mono" spellCheck={false} />
                  <Button type="button" variant="outline" size="icon" aria-label="Generate another password"
                    onClick={() => setPassword(generatePassword())}><RefreshCw /></Button>
                </div>
              )}
            </Field>
            <QuotaFields value={quota} onChange={setQuota} />
            {canMakeAdmins && <label className="flex items-center justify-between gap-4 rounded-lg border border-border p-3">
              <span>
                <span className="block text-sm font-medium text-fg">Admin</span>
                <span className="block text-xs text-fg-muted">Can manage people and stop anyone&apos;s session.</span>
              </span>
              <Switch checked={isAdmin} onCheckedChange={setIsAdmin} />
            </label>}
            {create.error && <Alert tone="danger">{create.error.message}</Alert>}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button type="submit" loading={create.isPending}>Create account</Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}

export function EditUserDialog({ user, onOpenChange, serverUrl }: {
  user: User | null
  onOpenChange: (open: boolean) => void
  serverUrl: string
}) {
  return (
    <Dialog open={Boolean(user)} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        {user && <EditUserForm key={user.id} user={user} serverUrl={serverUrl} onClose={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  )
}

function EditUserForm({ user, serverUrl, onClose }: { user: User; serverUrl: string; onClose: () => void }) {
  const update = useUpdateUser()
  const [quota, setQuota] = useState<Quota>({
    max_vram_gb: user.max_vram_gb, max_cpu_cores: user.max_cpu_cores, max_ram_gb: user.max_ram_gb,
  })
  const [newPassword, setNewPassword] = useState<string | null>(null)
  const [shown, setShown] = useState<string | null>(null)

  const save = async (event: FormEvent) => {
    event.preventDefault()
    try {
      await update.mutateAsync({ id: user.id, ...quota, ...(newPassword ? { password: newPassword } : {}) })
      toast.success(`Saved ${user.email}`)
      if (newPassword) setShown(newPassword)
      else onClose()
    } catch {
      // shown inline
    }
  }

  if (shown) {
    return (
      <>
        <DialogHeader title={`New password for ${user.email}`} />
        <Credentials email={user.email} password={shown} serverUrl={serverUrl} />
        <DialogFooter><Button onClick={onClose}>Done</Button></DialogFooter>
      </>
    )
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-4">
      <DialogHeader title={user.email} description={user.is_admin ? 'Admin' : 'Member'} />
      <QuotaFields value={quota} onChange={setQuota} />
      <div className="flex items-center justify-between gap-4 rounded-lg border border-border p-3">
        <span>
          <span className="block text-sm font-medium text-fg">Password</span>
          <span className="block font-mono text-xs text-fg-muted">
            {newPassword ? `Will be set to ${newPassword}` : 'Unchanged'}
          </span>
        </span>
        {newPassword ? (
          <Button type="button" size="sm" variant="ghost" onClick={() => setNewPassword(null)}>Keep current</Button>
        ) : (
          <Button type="button" size="sm" variant="outline" onClick={() => setNewPassword(generatePassword())}>Reset password</Button>
        )}
      </div>
      {update.error && <Alert tone="danger">{update.error.message}</Alert>}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="submit" loading={update.isPending}>Save</Button>
      </DialogFooter>
    </form>
  )
}

/** Admins add credits to an account (or remove them with a negative amount). */
export function GrantCreditsDialog({ user, onOpenChange }: { user: User | null; onOpenChange: (open: boolean) => void }) {
  const grant = useGrantCredits()
  const [amount, setAmount] = useState('10')
  const [note, setNote] = useState('')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!user) return
    try {
      const result = await grant.mutateAsync({ id: user.id, amount: Number(amount), note: note.trim() || null })
      toast.success(`${user.email} now has ${fmtCredits(result.balance)} credits`)
      setNote('')
      onOpenChange(false)
    } catch {
      // shown below
    }
  }

  return (
    <Dialog open={!!user} onOpenChange={(next) => { if (!next) grant.reset(); onOpenChange(next) }}>
      <DialogContent>
        <DialogHeader title="Give credits"
          description={user ? `${user.email} has ${fmtCredits(user.credits_balance)} credits. A negative amount takes credits away.` : undefined} />
        <form onSubmit={submit} className="flex flex-col gap-4">
          <Field label="Credits">
            {(p) => <Input {...p} type="number" required step="any" min={-1000000} max={1000000} autoFocus
              value={amount} onChange={(e) => setAmount(e.target.value)} />}
          </Field>
          <Field label="Note" hint="Shown in their credit history, e.g. “Thanks for helping at the workshop”.">
            {(p) => <Input {...p} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />}
          </Field>
          {grant.error && <Alert tone="danger">{grant.error.message}</Alert>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" loading={grant.isPending} disabled={!Number(amount)}>Give credits</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
