import { Container } from '@kinetic/ui'
import type { ReactNode } from 'react'
import { SiteFooter } from './site-footer'
import { SiteHeader } from './site-header'

/** Header + main + footer for every page. */
export function PageShell({ children, bare = false }: { children: ReactNode; bare?: boolean }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main id="main" className="flex-1">
        {bare ? children : <Container className="py-8 sm:py-10">{children}</Container>}
      </main>
      <SiteFooter />
    </div>
  )
}
