import { Logo } from '@kinetic/ui'
import Link from 'next/link'

const REPO_URL = process.env.NEXT_PUBLIC_REPO_URL

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-border">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex flex-col gap-2">
          <Logo />
          <p className="text-sm text-fg-subtle">
            Open-source GPU sharing. Created by Monu Agrahari &amp; Gautam Chouhan, built with the community.
          </p>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-fg-muted">
          <Link href="/docs" className="hover:text-fg">Docs</Link>
          <Link href="/host" className="hover:text-fg">Host a node</Link>
          <Link href="/download" className="hover:text-fg">Download app</Link>
          <Link href="/docs#security" className="hover:text-fg">Security</Link>
          {REPO_URL && <a href={REPO_URL} className="hover:text-fg" rel="noreferrer">Source code</a>}
        </nav>
      </div>
    </footer>
  )
}
