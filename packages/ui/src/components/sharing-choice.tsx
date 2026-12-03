import { Globe2, Lock } from 'lucide-react'
import { useId } from 'react'
import { cn } from '../lib/cn'

/** Who may use a provider's machines. Same values as the API's `sharing`. */
export type SharingValue = 'public' | 'private'

export const SHARING_OPTIONS: { value: SharingValue; title: string; description: string }[] = [
  {
    value: 'public',
    title: 'Public',
    description: 'Anyone with an account on this cluster can rent your machines, including people who sign up on the website.',
  },
  {
    value: 'private',
    title: 'Private',
    description: 'Only people you add can rent your machines. They can also use other providers’ public machines.',
  },
]

export function describeSharing(value: SharingValue | null | undefined): string {
  if (value === 'private') return 'Private: only people you added'
  if (value === 'public') return 'Public: anyone in this cluster'
  return 'Not chosen yet'
}

/**
 * Two cards: Public or Private. A radio group, so arrow keys move between them.
 * Used at provider sign-up, in the desktop setup wizard and Settings, and on the website's /host page.
 */
export function SharingChoice({ value, onChange, disabled, className, label = 'Who can use your machines' }: {
  value: SharingValue | null
  onChange: (next: SharingValue) => void
  disabled?: boolean
  className?: string
  label?: string
}) {
  const name = useId()
  return (
    <fieldset className={cn('grid gap-3 sm:grid-cols-2', className)} disabled={disabled}>
      <legend className="sr-only">{label}</legend>
      {SHARING_OPTIONS.map((option) => {
        const Icon = option.value === 'public' ? Globe2 : Lock
        const checked = value === option.value
        return (
          <label
            key={option.value}
            className={cn(
              'relative flex cursor-pointer flex-col gap-2 rounded-lg border p-4 transition-colors',
              'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent',
              checked ? 'border-accent bg-accent-soft' : 'border-border bg-surface hover:bg-surface-2',
              disabled && 'cursor-not-allowed opacity-60',
            )}
          >
            <input
              type="radio" name={name} value={option.value} checked={checked}
              onChange={() => onChange(option.value)} className="sr-only"
            />
            <span className="flex items-center gap-2">
              <Icon className={cn('size-4', checked ? 'text-accent-text' : 'text-fg-muted')} aria-hidden />
              <span className="text-sm font-semibold text-fg">{option.title}</span>
              <span
                aria-hidden
                className={cn(
                  'ml-auto flex size-4 items-center justify-center rounded-full border',
                  checked ? 'border-accent' : 'border-border-strong',
                )}
              >
                {checked && <span className="size-2 rounded-full bg-accent" />}
              </span>
            </span>
            <span className="text-xs leading-relaxed text-fg-muted">{option.description}</span>
          </label>
        )
      })}
    </fieldset>
  )
}
