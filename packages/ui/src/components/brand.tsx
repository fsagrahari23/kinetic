import { cn } from '../lib/cn'

/** The Kinetic mark: a GPU die split into slices. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn('size-7', className)} aria-hidden>
      <rect width="32" height="32" rx="8" className="fill-fg" />
      <rect x="7" y="7" width="8" height="18" rx="2" className="fill-accent" />
      <rect x="17" y="7" width="8" height="8" rx="2" className="fill-bg" opacity="0.9" />
      <rect x="17" y="17" width="8" height="8" rx="2" className="fill-bg" opacity="0.55" />
    </svg>
  )
}

export function Logo({ className, suffix }: { className?: string; suffix?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <LogoMark />
      <span className="text-[15px] font-semibold tracking-tight text-fg">
        Kinetic
        {suffix && <span className="ml-1.5 font-normal text-fg-subtle">{suffix}</span>}
      </span>
    </span>
  )
}

export function Avatar({ name, className }: { name: string; className?: string }) {
  const initials = name.split(/[@.\s_-]+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('')
  return (
    <span
      className={cn(
        'inline-flex size-8 items-center justify-center rounded-full bg-accent-soft text-xs font-semibold text-accent-text',
        className,
      )}
      aria-hidden
    >
      {initials || '?'}
    </span>
  )
}
