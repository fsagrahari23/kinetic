'use client'
import {
  Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, CodeBlock, Table, TBody, TD, TH, THead, TR,
  useClipboard,
} from '@kinetic/ui'
import { Check, Copy, Download, Monitor } from 'lucide-react'
import { useSyncExternalStore } from 'react'
import type { Schemas } from '@/lib/api/client'

type Installer = Schemas['InstallerView']
type Platform = 'windows' | 'linux' | 'macos'

const PLATFORM_NAME: Record<string, string> = { windows: 'Windows', linux: 'Linux', macos: 'macOS' }

function detectPlatform(): Platform | null {
  const ua = navigator.userAgent.toLowerCase()
  if (ua.includes('windows')) return 'windows'
  if (ua.includes('mac os') || ua.includes('macintosh')) return 'macos'
  if (ua.includes('linux') && !ua.includes('android')) return 'linux'
  return null
}

const noop = () => () => {}

function size(bytes: number) {
  return bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.round(bytes / 1e6)} MB`
}

function installSteps(i: Installer): string | null {
  if (i.name.endsWith('.AppImage')) return `chmod +x "${i.name}"\n./"${i.name}"`
  if (i.name.endsWith('.deb')) return `sudo apt install ./"${i.name}"`
  if (i.name.endsWith('.tar.gz')) return `tar -xzf "${i.name}"\n# then run kinetic-provider in the extracted folder`
  return null
}

/** The installer for this visitor's computer up top, every file with checksums below. */
export function DownloadChooser({ installers }: { installers: Installer[] }) {
  const platform = useSyncExternalStore(noop, detectPlatform, () => null)
  const mine = installers.filter((i) => i.platform === platform)
  const primary = mine[0]

  return (
    <>
      {primary ? (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center gap-2">
              <Monitor className="size-5 text-accent-text" aria-hidden />
              <CardTitle className="text-base">For your computer: {PLATFORM_NAME[primary.platform]}</CardTitle>
              {primary.version && <Badge>v{primary.version}</Badge>}
            </div>
            <CardDescription>
              {primary.platform === 'macos'
                ? 'On a Mac the app runs in manage-only mode: Docker on macOS cannot reach a GPU.'
                : 'Needs an NVIDIA GPU, Docker and Python 3.10+ to share; the app checks these for you.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-2">
              {mine.map((i, n) => (
                <Button key={i.name} asChild variant={n === 0 ? 'primary' : 'outline'}>
                  <a href={i.url} download><Download />{i.label} · {size(i.size_bytes)}</a>
                </Button>
              ))}
            </div>
            {primary.platform === 'windows' && (
              <p className="text-xs text-fg-muted">
                The installer isn&apos;t code-signed yet, so Windows SmartScreen may warn you: choose
                {' '}<strong>More info → Run anyway</strong>. Check the SHA-256 below if you want to be sure the file is intact.
              </p>
            )}
            {installSteps(primary) && <CodeBlock code={installSteps(primary)!} />}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">All downloads</CardTitle>
          <CardDescription>Compare the SHA-256 with <span className="font-mono">sha256sum</span> (Linux) or <span className="font-mono">Get-FileHash</span> (Windows PowerShell).</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <THead><TR><TH>System</TH><TH>File</TH><TH>Size</TH><TH>SHA-256</TH><TH><span className="sr-only">Download</span></TH></TR></THead>
              <TBody>
                {installers.map((i) => (
                  <TR key={i.name}>
                    <TD className="whitespace-nowrap">{PLATFORM_NAME[i.platform] ?? i.platform}</TD>
                    <TD><div className="text-fg">{i.label}</div><div className="font-mono text-xs text-fg-subtle">{i.name}</div></TD>
                    <TD className="whitespace-nowrap">{size(i.size_bytes)}</TD>
                    <TD><Checksum value={i.sha256} /></TD>
                    <TD className="text-right">
                      <Button asChild size="sm" variant="outline"><a href={i.url} download aria-label={`Download ${i.name}`}><Download />Download</a></Button>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </>
  )
}

function Checksum({ value }: { value: string }) {
  const { copied, copy } = useClipboard()
  return (
    <button type="button" onClick={() => copy(value)} title={value}
      className="inline-flex items-center gap-1.5 rounded font-mono text-xs text-fg-muted hover:text-fg focus-visible:outline-2 focus-visible:outline-accent">
      {value.slice(0, 12)}…
      {copied ? <Check className="size-3.5 text-success" aria-label="Copied" /> : <Copy className="size-3.5" aria-label="Copy SHA-256" />}
    </button>
  )
}
