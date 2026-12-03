import type { Metadata } from 'next'
import { Suspense } from 'react'
import { AuthForm } from '@/components/auth-form'
import { SiteHeader } from '@/components/site-header'

export const metadata: Metadata = { title: 'Create account' }

export default function Page() {
  return (
    <>
      <SiteHeader />
      <main id="main">
        <Suspense>
          <AuthForm mode="register" />
        </Suspense>
      </main>
    </>
  )
}
