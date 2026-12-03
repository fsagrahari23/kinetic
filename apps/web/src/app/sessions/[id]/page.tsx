'use client'
import {
  Alert, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, ConfirmDialog, EmptyState, PageHeader,
  Skeleton, StatusBadge, toast,
} from '@kinetic/ui'
import { ArrowLeft, ExternalLink, SearchX, Square, Zap } from 'lucide-react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { PageShell } from '@/components/page-shell'
import { SessionTimeline } from '@/components/session/session-timeline'
import { useSession, useStopSession } from '@/hooks'
import { ApiError, errorMessage } from '@/lib/api/client'

const DESCRIPTIONS: Record<string, string> = {
  pending: 'Waiting for the GPU machine to pick up your session. This usually takes a few seconds.',
  provisioning: 'The machine is starting your container. The first start on a machine can take a minute or two.',
  running: 'Your JupyterLab is ready. Files are kept until you stop the session.',
  stopping: 'Shutting down your container…',
  stopped: 'This session has ended.',
  failed: 'This session could not start.',
}

export default function SessionPage() {
  const jobId = Number(useParams<{ id: string }>().id)
  const { data, isLoading, error } = useSession(jobId)
  const stop = useStopSession()

  const handleStop = async () => {
    try {
      await stop.mutateAsync(jobId)
      toast.success('Stopping session')
    } catch (err) {
      toast.error('Could not stop the session', { description: errorMessage(err) })
    }
  }

  const notFound = !Number.isInteger(jobId) || (error instanceof ApiError && error.status === 404)
  const status = data?.status
  const live = status === 'pending' || status === 'provisioning' || status === 'running'

  return (
    <PageShell>
      <div className="flex flex-col gap-6">
        <Link href="/dashboard" className="flex w-fit items-center gap-1 text-sm text-fg-muted hover:text-fg">
          <ArrowLeft className="size-4" /> Dashboard
        </Link>

        {notFound ? (
          <Card>
            <EmptyState icon={<SearchX />} title="Session not found"
              description="It may belong to another account, or the link is wrong."
              action={<Button asChild><Link href="/rent">Rent a GPU</Link></Button>} />
          </Card>
        ) : isLoading || !data ? (
          error ? <Alert tone="danger" title="Could not load the session">{errorMessage(error)}</Alert>
                : <Skeleton className="h-72" />
        ) : (
          <>
            <PageHeader
              title={<span className="flex items-center gap-3">Session #{jobId} <StatusBadge status={data.status} /></span>}
              description={DESCRIPTIONS[data.status] ?? data.status}
              actions={live && (
                <ConfirmDialog
                  trigger={<Button variant="danger-outline" loading={stop.isPending}><Square />Stop session</Button>}
                  title="Stop this session?"
                  description="The container is deleted along with any files you haven't downloaded. This can't be undone."
                  confirmLabel="Stop session"
                  destructive
                  onConfirm={handleStop}
                />
              )}
            />

            {data.status !== 'stopped' && data.status !== 'stopping' && (
              <Card>
                <CardContent className="p-6">
                  <SessionTimeline status={data.status} />
                </CardContent>
              </Card>
            )}

            {data.status === 'failed' && (
              <Alert tone="danger" title="Session failed"
                action={<Button asChild size="sm"><Link href="/rent">Try again</Link></Button>}>
                {data.detail || 'The GPU machine reported an error while starting your session.'}
              </Alert>
            )}

            {data.status === 'running' && data.jupyter_url && (
              <Card>
                <CardHeader>
                  <CardTitle>JupyterLab</CardTitle>
                  <CardDescription>Opens in a new tab. Keep this page to stop the session later.</CardDescription>
                </CardHeader>
                <CardContent>
                  <Button asChild size="lg">
                    <a href={data.jupyter_url} target="_blank" rel="noopener noreferrer">
                      Open JupyterLab <ExternalLink />
                    </a>
                  </Button>
                </CardContent>
              </Card>
            )}

            {data.status === 'stopped' && (
              <Card>
                <EmptyState icon={<Zap />} title="Session ended"
                  description="Start a new one whenever you're ready."
                  action={<Button asChild><Link href="/rent">Rent a GPU</Link></Button>} />
              </Card>
            )}
          </>
        )}
      </div>
    </PageShell>
  )
}
