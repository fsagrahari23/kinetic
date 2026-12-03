'use client'
import { Button, EmptyState, Skeleton, StatusBadge, Table, TBody, TD, TH, THead, TR } from '@kinetic/ui'
import { History } from 'lucide-react'
import Link from 'next/link'
import { useSessionHistory } from '@/hooks'
import { dateTime, duration, gbFromMb } from '@/lib/format'

/** Table of your sessions. `pageSize` rows at a time; `paged` adds a "Load more" button. */
export function SessionHistory({ pageSize = 20, paged = true }: { pageSize?: number; paged?: boolean }) {
  const { data, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage } = useSessionHistory(pageSize)
  const rows = paged ? (data?.pages.flat() ?? []) : (data?.pages[0] ?? [])

  if (isLoading) return <Skeleton className="m-4 h-24" />
  if (!rows.length) {
    return <EmptyState icon={<History />} title="No sessions yet" description="Sessions you rent show up here." />
  }

  return (
    <div className="flex flex-col">
      <div className="overflow-x-auto">
        <Table>
          <THead>
            <TR><TH>Session</TH><TH>Status</TH><TH>Resources</TH><TH>Started</TH><TH className="text-right">Ran for</TH></TR>
          </THead>
          <TBody>
            {rows.map((s) => (
              <TR key={s.job_id}>
                <TD>
                  <Link href={`/sessions/${s.job_id}`} className="font-medium text-fg underline-offset-4 hover:underline">
                    #{s.job_id}
                  </Link>
                </TD>
                <TD>
                  <StatusBadge status={s.status} />
                  {s.status === 'failed' && s.error_message && (
                    <p className="mt-1 max-w-64 truncate text-xs text-fg-subtle" title={s.error_message}>{s.error_message}</p>
                  )}
                </TD>
                <TD className="font-mono text-xs text-fg-muted">
                  {gbFromMb(s.vram_required_mb)} · {s.cpu_cores ?? '—'} CPU · {s.ram_gb ?? '—'} GB RAM
                </TD>
                <TD className="text-fg-muted">{dateTime(s.created_at)}</TD>
                <TD className="text-right font-mono text-xs tabular-nums">
                  {s.running_at ? duration(s.duration_seconds) : <span className="text-fg-subtle">didn&apos;t start</span>}
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </div>
      {paged && hasNextPage && (
        <div className="flex justify-center border-t border-border p-3">
          <Button variant="ghost" size="sm" onClick={() => fetchNextPage()} loading={isFetchingNextPage}>Load more</Button>
        </div>
      )}
    </div>
  )
}
