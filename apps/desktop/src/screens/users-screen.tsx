import {
  Alert, Badge, Button, Card, CardContent, ConfirmDialog, EmptyState, Input, PageHeader, Skeleton, StatusBadge, Switch,
  Table, TBody, TD, TH, THead, TR, toast,
} from '@kinetic/ui'
import { Coins, Pencil, Search, Trash2, UserPlus, Users } from 'lucide-react'
import { useMemo, useState } from 'react'
import { CreateUserDialog, EditUserDialog, GrantCreditsDialog } from '@/components/user-dialogs'
import { useDeleteUser, usePeople, usePeopleScope, usePeopleUsage, useSharing, useUpdateUser } from '@/hooks'
import type { Schemas } from '@/lib/api'
import { credits as fmtCredits, hours } from '@/lib/format'
import { useLoadedAppState } from '@/state/app-state'
import { useNavigation } from '@/state/navigation'

type User = Schemas['AdminUserView']

/**
 * Create accounts, set quotas, reset passwords, deactivate or delete people.
 * Admins see everyone; providers see the people they added.
 */
export function UsersScreen() {
  const { state } = useLoadedAppState()
  const scope = usePeopleScope()
  const isAdmin = scope === 'admin'
  const users = usePeople()
  const usage = usePeopleUsage(30)
  const usageById = useMemo(() => new Map((usage.data?.users ?? []).map((u) => [u.user_id, u])), [usage.data])
  const update = useUpdateUser()
  const remove = useDeleteUser()
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<User | null>(null)
  const [granting, setGranting] = useState<User | null>(null)

  const list = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (users.data ?? [])
      .filter((u) => !q || u.email.includes(q))
      .sort((a, b) => Number(b.is_admin) - Number(a.is_admin) || a.email.localeCompare(b.email))
  }, [users.data, query])

  // Admins see themselves in the list; providers only see the people they added.
  const nobodyYet = isAdmin ? users.data?.length === 1 : users.data?.length === 0
  // The server sends a balance only when the cluster uses credits.
  const showCredits = (users.data ?? []).some((u) => u.credits_balance != null)

  const setActive = async (user: User, active: boolean) => {
    try {
      await update.mutateAsync({ id: user.id, is_active: active })
      toast.success(`${user.email} ${active ? 'can sign in again' : 'is deactivated'}`)
    } catch (err) {
      toast.error('Could not update', { description: err instanceof Error ? err.message : String(err) })
    }
  }

  const del = async (user: User) => {
    try {
      await remove.mutateAsync(user.id)
      toast.success(`Deleted ${user.email}`)
    } catch (err) {
      toast.error('Could not delete', { description: err instanceof Error ? err.message : String(err) })
    }
  }

  return (
    <>
      <PageHeader
        title={isAdmin ? 'Users' : 'Your people'}
        description={isAdmin
          ? 'Everyone who can rent sessions or share machines on this cluster.'
          : 'People you added. They sign in on the website and rent sessions within the quota you give them.'}
        actions={<Button onClick={() => setCreating(true)}><UserPlus />Add person</Button>}
      />

      {!isAdmin && <SharingBanner />}

      {nobodyYet && (
        <Alert tone="info" title={isAdmin ? 'Invite your community' : 'Add your first person'}
          action={<Button size="sm" onClick={() => setCreating(true)}>Add the first person</Button>}>
          {isAdmin
            ? 'Create an account for each person. They sign in with it here (to share their GPU) or on the website (to rent one).'
            : 'Create an account for each person who may use your machines, and choose how much they can use per session.'}
        </Alert>
      )}

      <Card>
        <CardContent className="flex flex-col gap-4 p-5">
          <div className="relative max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-subtle" aria-hidden />
            <Input aria-label="Search by email" placeholder="Search by email" className="pl-9"
              value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          {users.isLoading ? (
            <Skeleton className="h-48" />
          ) : users.error ? (
            <Alert tone="danger">{users.error.message}</Alert>
          ) : list.length === 0 ? (
            query
              ? <EmptyState icon={<Users />} title="No matches" description="Try a different search." />
              : <EmptyState icon={<Users />} title="No one yet" description="People you add appear here." />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <THead>
                  <TR>
                    <TH>Person</TH>
                    {isAdmin && <TH>Added by</TH>}
                    <TH>Quota</TH>
                    <TH>Session</TH>
                    <TH>Last 30 days</TH>
                    {showCredits && <TH className="text-right">Credits</TH>}
                    <TH>Can sign in</TH>
                    <TH className="text-right">Actions</TH>
                  </TR>
                </THead>
                <TBody>
                  {list.map((u) => {
                    const me = u.id === state.user?.id
                    return (
                      <TR key={u.id}>
                        <TD>
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-fg">{u.email}</span>
                            {u.is_admin && <Badge tone="accent">Admin</Badge>}
                            {isAdmin && !u.is_admin && u.is_provider && <Badge>Provider</Badge>}
                            {me && <Badge>You</Badge>}
                          </div>
                          {u.created_at && (
                            <div className="text-xs text-fg-subtle">Joined {new Date(u.created_at).toLocaleDateString()}</div>
                          )}
                        </TD>
                        {isAdmin && (
                          <TD className="text-xs text-fg-muted">
                            {u.added_by_email ?? <span className="text-fg-subtle">Signed up</span>}
                          </TD>
                        )}
                        <TD className="font-mono text-xs">
                          {u.max_vram_gb} GB · {u.max_cpu_cores} CPU · {u.max_ram_gb} GB RAM
                        </TD>
                        <TD>{u.active_session ? <StatusBadge status={u.active_session.status} /> : <span className="text-fg-subtle">—</span>}</TD>
                        <TD className="text-xs">
                          <UsageCell usage={usageById.get(u.id)} loading={usage.isLoading} />
                        </TD>
                        {showCredits && (
                          <TD className="text-right font-mono tabular-nums">{fmtCredits(u.credits_balance)}</TD>
                        )}
                        <TD>
                          <Switch checked={u.is_active} disabled={me} aria-label={`${u.email} can sign in`}
                            onCheckedChange={(v) => setActive(u, v)} />
                        </TD>
                        <TD>
                          <div className="flex justify-end gap-1">
                            {showCredits && isAdmin && (
                              <Button size="icon-sm" variant="ghost" aria-label={`Give credits to ${u.email}`} onClick={() => setGranting(u)}>
                                <Coins />
                              </Button>
                            )}
                            <Button size="icon-sm" variant="ghost" aria-label={`Edit ${u.email}`} onClick={() => setEditing(u)}>
                              <Pencil />
                            </Button>
                            {!me && (
                              <ConfirmDialog
                                trigger={<Button size="icon-sm" variant="ghost" aria-label={`Delete ${u.email}`}><Trash2 /></Button>}
                                title={`Delete ${u.email}?`}
                                description={isAdmin
                                  ? "Their running session is stopped and their machines are unlinked. This can't be undone; deactivating is usually enough."
                                  : "Their running session is stopped and they can no longer sign in. This can't be undone; turning off “Can sign in” is usually enough."}
                                confirmLabel="Delete"
                                destructive
                                onConfirm={() => del(u)}
                              />
                            )}
                          </div>
                        </TD>
                      </TR>
                    )
                  })}
                </TBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <CreateUserDialog open={creating} onOpenChange={setCreating} serverUrl={state.settings.serverUrl} />
      <GrantCreditsDialog user={granting} onOpenChange={(o) => !o && setGranting(null)} />
      <EditUserDialog user={editing} onOpenChange={(o) => !o && setEditing(null)} serverUrl={state.settings.serverUrl} />
    </>
  )
}

/** Providers: whether strangers can use your machines too, with a shortcut to change it. */
function SharingBanner() {
  const sharing = useSharing()
  const { navigate } = useNavigation()
  if (!sharing.data) return null
  const priv = sharing.data.sharing === 'private'
  return (
    <Alert
      tone="info"
      title={priv ? 'Private: only these people can use your machines' : 'Public: anyone in this cluster can use your machines'}
      action={<Button size="sm" variant="outline" onClick={() => navigate('settings')}>Change</Button>}
    >
      {priv
        ? 'People you add can use your machines and other providers’ public machines, each within the quota you set.'
        : 'People you add get the quota you set here; everyone else gets the cluster’s default quota.'}
    </Alert>
  )
}

function UsageCell({ usage, loading }: { usage?: Schemas['AdminUserUsageView']; loading: boolean }) {
  if (loading) return <Skeleton className="h-8 w-24" />
  if (!usage || (usage.rented.sessions === 0 && usage.provided.sessions === 0)) {
    return <span className="text-fg-subtle">No activity</span>
  }
  return (
    <div className="flex flex-col gap-0.5 whitespace-nowrap font-mono tabular-nums">
      <span><span className="text-fg-subtle">Rented</span> {hours(usage.rented.hours)}</span>
      <span><span className="text-fg-subtle">Served</span> {hours(usage.provided.hours)}</span>
    </div>
  )
}
