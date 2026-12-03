'use client'
import { Alert, Button, PageHeader, Skeleton } from '@kinetic/ui'
import { ArrowRight } from 'lucide-react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Suspense } from 'react'
import { PageShell } from '@/components/page-shell'
import { MachineList } from '@/components/rent/machine-list'
import { RentPanel } from '@/components/rent/rent-panel'
import { useMe } from '@/hooks'

export default function RentPage() {
  return (
    <PageShell>
      <div className="flex flex-col gap-8">
        <PageHeader
          title="Rent a GPU"
          description="Pick how much GPU memory, CPU and RAM you need. You'll get a private JupyterLab in your browser."
        />
        <Suspense fallback={<Skeleton className="h-96" />}>
          <RentContent />
        </Suspense>
        <MachineList />
      </div>
    </PageShell>
  )
}

function RentContent() {
  const preset = useSearchParams().get('preset')
  const { data: me, isLoading } = useMe()

  if (isLoading || !me) return <Skeleton className="h-96" />

  const session = me.active_session
  if (session) {
    return (
      <Alert
        tone="info"
        title={`You already have session #${session.job_id}`}
        action={
          <Button asChild size="sm">
            <Link href={`/sessions/${session.job_id}`}>Open session <ArrowRight /></Link>
          </Button>
        }
      >
        You can run one session at a time. Stop it to rent a different size.
      </Alert>
    )
  }
  return <RentPanel me={me} initialPreset={preset} />
}
