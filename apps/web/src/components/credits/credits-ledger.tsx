'use client'
import { Badge, EmptyState, Skeleton, Table, TBody, TD, TH, THead, TR, cn } from '@kinetic/ui'
import { Coins } from 'lucide-react'
import Link from 'next/link'
import { useCredits } from '@/hooks'
import { credits as fmt, dateTime } from '@/lib/format'

const KIND = {
  welcome: { label: 'Welcome', tone: 'neutral' },
  earn: { label: 'Earned', tone: 'success' },
  spend: { label: 'Spent', tone: 'neutral' },
  grant: { label: 'From admin', tone: 'accent' },
} as const

/** Ledger of credit changes, newest first. Renders nothing when credits are off. */
export function CreditsLedger() {
  const { data, isLoading } = useCredits()
  if (isLoading) return <Skeleton className="h-32" />
  if (!data?.enabled) return null

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-baseline justify-between gap-4 px-5 pt-1">
        <span className="text-sm text-fg-muted">Balance</span>
        <span className="font-mono text-2xl font-semibold tabular-nums text-fg">{fmt(data.balance)}</span>
      </div>
      {data.entries.length === 0 ? (
        <EmptyState icon={<Coins />} title="No changes yet"
          description={`You start with ${fmt(data.starting_balance)} credits. Spending and earning show up here.`} />
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <THead><TR><TH>When</TH><TH>What</TH><TH>Details</TH><TH className="text-right">Credits</TH></TR></THead>
            <TBody>
              {data.entries.map((e) => {
                const kind = KIND[e.kind as keyof typeof KIND] ?? { label: e.kind, tone: 'neutral' as const }
                return (
                  <TR key={e.id}>
                    <TD className="text-fg-muted">{dateTime(e.created_at)}</TD>
                    <TD><Badge tone={kind.tone}>{kind.label}</Badge></TD>
                    <TD className="text-fg-muted">
                      {e.job_id && e.kind === 'spend'
                        ? <Link className="underline underline-offset-2" href={`/sessions/${e.job_id}`}>{e.note}</Link>
                        : e.note ?? '—'}
                    </TD>
                    <TD className={cn('text-right font-mono tabular-nums', e.amount > 0 ? 'text-success' : 'text-fg')}>
                      {e.amount > 0 ? '+' : '−'}{fmt(Math.abs(e.amount))}
                    </TD>
                  </TR>
                )
              })}
            </TBody>
          </Table>
        </div>
      )}
    </div>
  )
}
