'use client'
/**
 * Legacy links (/jupyter?token=…) from before sessions had their own page:
 * look the session up by its access token and redirect to /sessions/<id>.
 */
import { Alert, Button, Spinner } from '@kinetic/ui'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useEffect } from 'react'
import { PageShell } from '@/components/page-shell'
import { useSessionByToken } from '@/hooks'
import { errorMessage } from '@/lib/api/client'

export default function JupyterRedirectPage() {
  return (
    <PageShell>
      <Suspense fallback={<Spinner />}>
        <Redirect />
      </Suspense>
    </PageShell>
  )
}

function Redirect() {
  const router = useRouter()
  const params = useSearchParams()
  const token = params.get('token')
  const jobParam = params.get('job_id')
  const { data, error } = useSessionByToken(jobParam ? null : token)

  const target = jobParam ?? (data?.job_id != null ? String(data.job_id) : null)
  useEffect(() => {
    if (target) router.replace(`/sessions/${target}`)
  }, [router, target])

  if (!token && !jobParam) {
    return (
      <Alert tone="warning" title="This link is incomplete"
        action={<Button asChild size="sm"><Link href="/dashboard">Go to dashboard</Link></Button>}>
        Open your session from the dashboard instead.
      </Alert>
    )
  }
  if (error) {
    return (
      <Alert tone="danger" title="Session not found"
        action={<Button asChild size="sm"><Link href="/dashboard">Go to dashboard</Link></Button>}>
        {errorMessage(error)}
      </Alert>
    )
  }
  return (
    <div className="flex items-center gap-3 text-sm text-fg-muted"><Spinner /> Opening your session…</div>
  )
}
