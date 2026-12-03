'use client'
import { Check, Copy } from 'lucide-react'
import { useClipboard } from '../hooks/use-clipboard'
import { cn } from '../lib/cn'

/** Monospace block with a copy button. `secret` blurs the text until hovered/focused. */
export function CodeBlock({ code, className, secret = false }: { code: string; className?: string; secret?: boolean }) {
  const { copied, copy } = useClipboard()
  return (
    <div className={cn('group relative rounded-lg border border-border bg-surface-2', className)}>
      <pre
        tabIndex={0}
        className={cn(
          'overflow-x-auto p-3 pr-12 font-mono text-xs leading-relaxed text-fg whitespace-pre-wrap break-all',
          secret && 'blur-[3px] transition hover:blur-none focus:blur-none',
        )}
      >
        {code}
      </pre>
      <button
        type="button"
        onClick={() => copy(code)}
        className="absolute top-2 right-2 rounded-md border border-border bg-surface p-1.5 text-fg-muted hover:text-fg cursor-pointer"
        aria-label={copied ? 'Copied' : 'Copy to clipboard'}
      >
        {copied ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
      </button>
    </div>
  )
}
