import { Button, Card, CardHeader, CardTitle, Switch, cn, useClipboard } from '@kinetic/ui'
import { Check, Copy } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { ContainerLogs } from '@/types/kinetic'

/** Agent output plus each pod's stdout/stderr, filterable by source. */
export function LogsPanel({ agentLogs, containerLogs }: { agentLogs: string[]; containerLogs: ContainerLogs | undefined }) {
  const [source, setSource] = useState<string>('all')
  const [follow, setFollow] = useState(true)
  const { copied, copy } = useClipboard()
  const boxRef = useRef<HTMLDivElement>(null)

  const sources = containerLogs?.containers.map((c) => c.name) ?? []
  const activeSource = source === 'agent' || source === 'all' || sources.includes(source) ? source : 'all'

  const lines = useMemo(() => {
    const pods = containerLogs?.logs ?? {}
    const agent = agentLogs.filter((l) => !l.includes('GET /health'))
    if (activeSource === 'agent') return agent
    if (activeSource !== 'all') return pods[activeSource] ?? []
    return [...agent, ...Object.entries(pods).flatMap(([name, ls]) => ls.map((l) => `[${name}] ${l}`))]
  }, [agentLogs, containerLogs, activeSource])

  useEffect(() => {
    // Scroll only the log box (scrollIntoView would also scroll the page).
    const box = boxRef.current
    if (follow && box) box.scrollTop = box.scrollHeight
  }, [lines, follow])

  return (
    <Card className="overflow-hidden">
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-3">
        <CardTitle className="text-base">Logs</CardTitle>
        <div className="flex items-center gap-4 text-xs text-fg-muted">
          <label className="flex items-center gap-2">
            <Switch checked={follow} onCheckedChange={setFollow} aria-label="Follow new lines" /> Follow
          </label>
          <Button size="sm" variant="outline" onClick={() => copy(lines.join('\n'))}>
            {copied ? <Check /> : <Copy />}{copied ? 'Copied' : 'Copy'}
          </Button>
        </div>
      </CardHeader>
      <div className="flex flex-wrap gap-1.5 border-y border-border bg-surface-2 px-5 py-2" role="tablist" aria-label="Log source">
        {['all', 'agent', ...sources].map((s) => (
          <button
            key={s}
            type="button"
            role="tab"
            aria-selected={activeSource === s}
            onClick={() => setSource(s)}
            className={cn(
              'cursor-pointer rounded-md px-2.5 py-1 font-mono text-xs transition-colors',
              activeSource === s ? 'bg-fg text-bg' : 'text-fg-muted hover:bg-surface-3 hover:text-fg',
            )}
          >
            {s === 'all' ? 'Everything' : s === 'agent' ? 'Agent' : s}
          </button>
        ))}
      </div>
      <div ref={boxRef} className="h-80 overflow-y-auto bg-[#0b0b0e] p-4 font-mono text-[11.5px] leading-relaxed text-zinc-300" role="log" aria-live="off">
        {lines.length === 0 ? (
          <p className="text-zinc-500">No output yet.</p>
        ) : (
          lines.map((line, i) => <div key={i} className={cn('whitespace-pre-wrap break-all', lineColor(line))}>{line}</div>)
        )}
      </div>
    </Card>
  )
}

function lineColor(line: string) {
  const l = line.toLowerCase()
  if (/error|traceback|exception|failed/.test(l)) return 'text-red-400'
  if (/warn/.test(l)) return 'text-amber-300'
  if (/torch|cuda|gpu/.test(l)) return 'text-emerald-400'
  if (/ready|running at|started|registered/.test(l)) return 'text-sky-300'
  return undefined
}
