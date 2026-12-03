import { Alert, CodeBlock, PageHeader } from '@kinetic/ui'
import type { Metadata } from 'next'
import { DownloadChooser } from '@/components/download/download-chooser'
import { PageShell } from '@/components/page-shell'
import type { Schemas } from '@/lib/api/client'
import { BACKEND_URL } from '@/lib/api/client'
import { BACKEND_INTERNAL_URL } from '@/lib/server/backend'

export const metadata: Metadata = { title: 'Download Kinetic Provider · Kinetic' }
export const dynamic = 'force-dynamic'   // installers change when a new build is dropped in

async function installers(): Promise<Schemas['InstallerView'][] | null> {
  try {
    const res = await fetch(`${BACKEND_INTERNAL_URL}/downloads`, { cache: 'no-store' })
    if (!res.ok) return null
    return ((await res.json()) as Schemas['DownloadsResponse']).installers
  } catch {
    return null
  }
}

/** Public: anyone can download the desktop app from this cluster's server. */
export default async function DownloadPage() {
  const list = await installers()
  return (
    <PageShell>
      <div className="flex flex-col gap-8">
        <PageHeader
          title="Download Kinetic Provider"
          description="The desktop app for sharing your GPU with this community. Providers create their account in it, choose who may use their machines and add their own people."
        />
        {list === null ? (
          <Alert tone="danger" title="Could not reach the server">Try again in a moment.</Alert>
        ) : list.length === 0 ? (
          <Alert tone="info" title="No installers on this server yet">
            Admins: build them with <span className="font-mono">npm run dist:all -w @kinetic/desktop</span>; files in
            {' '}<span className="font-mono">apps/desktop/release</span> appear here automatically.
          </Alert>
        ) : (
          <DownloadChooser installers={list} />
        )}
        <div className="rounded-lg border border-border bg-surface-2 p-4 text-sm">
          <div className="mb-1 font-medium text-fg">When the app asks for a server, use:</div>
          <CodeBlock code={BACKEND_URL} />
        </div>
      </div>
    </PageShell>
  )
}
