'use client'
import { Button, Card, CardContent, PageHeader } from '@kinetic/ui'
import { Zap } from 'lucide-react'
import Link from 'next/link'
import { PageShell } from '@/components/page-shell'
import { SessionHistory } from '@/components/session/session-history'

export default function SessionsPage() {
  return (
    <PageShell>
      <div className="flex flex-col gap-6">
        <PageHeader
          title="Sessions"
          description="Every session you've rented. Open one to see its details."
          actions={<Button asChild variant="outline"><Link href="/rent"><Zap />Rent a GPU</Link></Button>}
        />
        <Card>
          <CardContent className="p-0">
            <SessionHistory />
          </CardContent>
        </Card>
      </div>
    </PageShell>
  )
}
