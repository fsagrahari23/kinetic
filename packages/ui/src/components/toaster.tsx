'use client'
import { Toaster as Sonner, toast } from 'sonner'

/** Mount once near the root. Use `toast.success(...)`, `toast.error(...)` anywhere. */
export function Toaster({ theme = 'system' }: { theme?: 'light' | 'dark' | 'system' }) {
  return (
    <Sonner
      theme={theme}
      position="bottom-right"
      toastOptions={{
        classNames: {
          toast: '!bg-surface !text-fg !border-border !shadow-pop',
          description: '!text-fg-muted',
        },
      }}
    />
  )
}

export { toast }
