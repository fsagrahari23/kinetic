'use client'
import {
  Alert, Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, CodeBlock, describeSchedule, EmptyState,
  PageHeader, SharingChoice,
  Skeleton, StatusBadge, Table, TBody, TD, TH, THead, TR, toast, type SharingValue,
} from '@kinetic/ui'
import { Check, Clock, Download, KeyRound, Monitor, Server, Terminal } from 'lucide-react'
import Link from 'next/link'
import { ScheduleDialog } from '@/components/hosting/schedule-dialog'
import { PageShell } from '@/components/page-shell'
import { useCreateEnrollmentToken, useMe, useMyMachines, useSetSharing, useSharing } from '@/hooks'
import { useState } from 'react'
import { BACKEND_URL, errorMessage } from '@/lib/api/client'
import { gbFromMb, since, weekdayTime } from '@/lib/format'

const RELEASES_URL = process.env.NEXT_PUBLIC_RELEASES_URL || ''

const REQUIREMENTS = [
  'An NVIDIA GPU with a recent driver (nvidia-smi works)',
  'Docker (Docker Desktop with WSL 2 on Windows) and the NVIDIA Container Toolkit on Linux',
  'Python 3.10 or newer',
  'An internet connection; no open ports or router changes',
]

export default function HostPage() {
  const { data: me } = useMe()
  const signedIn = Boolean(me)

  return (
    <PageShell>
      <div className="flex flex-col gap-8">
        <PageHeader
          title="Share your GPU"
          description="Lend spare GPU memory, CPU and RAM to your community. You choose the limits and can pause any time."
        />

        <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Monitor className="size-5 text-accent-text" aria-hidden />
                <CardTitle className="text-base">Kinetic Provider for Windows and Linux</CardTitle>
                <Badge tone="accent">Recommended</Badge>
              </div>
              <CardDescription>
                Sign in with your Kinetic account and the app checks your computer, registers it, and starts sharing.
                It shows live GPU, CPU and RAM use, every session on your machine, and runs quietly in the tray.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <div className="flex flex-wrap gap-2">
                {/* This server's own installers (/download); NEXT_PUBLIC_RELEASES_URL can point elsewhere too. */}
                <Button asChild><Link href="/download"><Download />Download for Windows or Linux</Link></Button>
                {RELEASES_URL && (
                  <Button asChild variant="outline"><a href={RELEASES_URL} target="_blank" rel="noopener noreferrer">All releases</a></Button>
                )}
              </div>
              <div className="rounded-lg border border-border bg-surface-2 p-4 text-sm">
                <div className="mb-1 font-medium text-fg">When the app asks for a server, use:</div>
                <CodeBlock code={BACKEND_URL} />
              </div>
              <p className="text-xs text-fg-subtle">
                On a Mac the app runs in manage-only mode (Docker on macOS can&apos;t reach a GPU), which is handy for admins.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">What you need</CardTitle></CardHeader>
            <CardContent>
              <ul className="flex flex-col gap-2.5 text-sm text-fg-muted">
                {REQUIREMENTS.map((r) => (
                  <li key={r} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />{r}</li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>

        {signedIn ? (
          <>
            <HeadlessInstall />
            <WhoCanUse />
            <MyMachines />
          </>
        ) : (
          <Alert tone="info" title="Have a headless Linux server?"
            action={<Button asChild size="sm"><Link href="/login?next=/host">Sign in</Link></Button>}>
            Sign in to get a one-time command that installs the agent without the desktop app.
          </Alert>
        )}
      </div>
    </PageShell>
  )
}

function HeadlessInstall() {
  const token = useCreateEnrollmentToken()
  const sharing = useSharing()
  const [choice, setChoice] = useState<SharingValue | null>(null)
  // The first machine needs a Public/Private choice; after that it's in "Who can use your machines".
  const needsChoice = sharing.isSuccess && !sharing.data.sharing
  const create = async () => {
    try {
      await token.mutateAsync(needsChoice ? choice ?? undefined : undefined)
    } catch (err) {
      toast.error('Could not create a token', { description: errorMessage(err) })
    }
  }
  const value = token.data?.enrollment_token
  const linux = value ? `curl -fsSL ${BACKEND_URL}/install-script | KINETIC_ENROLL_TOKEN=${value} bash` : ''

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <Terminal className="size-5 text-accent-text" aria-hidden />
          <CardTitle className="text-base">Headless Linux server</CardTitle>
        </div>
        <CardDescription>
          For machines without a desktop. The command downloads the agent to ~/kinetic-agent, links it to your
          account with a one-time token and runs it. Use the systemd unit in the repository to keep it running. Sharing limits are set in <span className="font-mono">host_config.json</span>.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {value ? (
          <>
            <CodeBlock secret code={linux} />
            <p className="text-xs text-fg-subtle">
              The token works once and expires in {token.data?.expires_in_minutes} minutes. Treat it like a password.
              Read the script first if you like: <a className="underline" href={`${BACKEND_URL}/install-script`} target="_blank" rel="noopener noreferrer">install-script</a>.
            </p>
          </>
        ) : (
          <>
            {needsChoice && (
              <div className="flex flex-col gap-2">
                <span className="text-sm font-medium text-fg">First, who can use your machines?</span>
                <SharingChoice value={choice} onChange={setChoice} />
              </div>
            )}
            <div>
              <Button variant="outline" onClick={create} loading={token.isPending} disabled={needsChoice && !choice}>
                <KeyRound />Create install command
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}

/** Providers: Public or Private, editable. Hidden until they've chosen (the install step asks). */
function WhoCanUse() {
  const sharing = useSharing()
  const save = useSetSharing()
  if (!sharing.data?.sharing) return null
  const change = async (value: SharingValue) => {
    try {
      await save.mutateAsync(value)
      toast.success(value === 'private' ? 'Your machines are now private' : 'Your machines are now public')
    } catch (err) {
      toast.error('Could not change it', { description: errorMessage(err) })
    }
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Who can use your machines</CardTitle>
        <CardDescription>
          Applies to new sessions right away. Add people and give them quotas in the Kinetic Provider desktop app
          ({sharing.data.people} added so far).
        </CardDescription>
      </CardHeader>
      <CardContent>
        <SharingChoice value={sharing.data.sharing} onChange={change} disabled={save.isPending} />
      </CardContent>
    </Card>
  )
}

function MyMachines() {
  const { data, isLoading } = useMyMachines()
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Your machines</CardTitle>
        <CardDescription>Updated every few seconds. Set sharing hours to lend a machine only at certain times.</CardDescription>
      </CardHeader>
      <CardContent className={data?.length ? 'p-0' : undefined}>
        {isLoading ? (
          <Skeleton className="h-24" />
        ) : !data?.length ? (
          <EmptyState icon={<Server />} title="No machines yet" description="Machines you register show up here." />
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <THead><TR><TH>Machine</TH><TH>Status</TH><TH>Sharing hours</TH><TH>GPU memory free</TH><TH>CPUs</TH><TH>GPU load</TH><TH>Last check-in</TH><TH><span className="sr-only">Actions</span></TH></TR></THead>
              <TBody>
                {data.map((m) => (
                  <TR key={m.id}>
                    <TD className="font-mono text-xs">{m.id}</TD>
                    <TD><StatusBadge status={m.status} /></TD>
                    <TD className="max-w-64">
                      <div className="truncate text-fg" title={describeSchedule(m.schedule)}>{describeSchedule(m.schedule)}</div>
                      {m.schedule && (
                        <div className="text-xs text-fg-subtle">
                          {m.available_now
                            ? `Open${m.available_until ? ` until ${weekdayTime(m.available_until)}` : ''}`
                            : `Closed${m.next_available_at ? ` · opens ${weekdayTime(m.next_available_at)}` : ''}`}
                        </div>
                      )}
                    </TD>
                    <TD>{gbFromMb(m.vram_free_mb)} / {gbFromMb(m.vram_total_mb)}</TD>
                    <TD>{m.cpus ?? '—'}</TD>
                    <TD>{m.gpu_utilization_percent != null ? `${Math.round(m.gpu_utilization_percent)}%` : '—'}</TD>
                    <TD className="text-fg-muted">{since(m.last_heartbeat)}</TD>
                    <TD className="text-right">
                      <ScheduleDialog machineId={m.id} current={m.schedule}
                        trigger={<Button size="sm" variant="outline" aria-label={`Sharing hours for ${m.id}`}><Clock />Hours</Button>} />
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
