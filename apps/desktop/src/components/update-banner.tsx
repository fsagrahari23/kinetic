import { Alert, Button } from '@kinetic/ui'
import { useState } from 'react'
import { useUpdates } from '@/hooks'
import { bridge } from '@/lib/bridge'

/**
 * Shown above every screen when a newer version of the app is ready (downloaded in the
 * background) or, for builds that can't update themselves, available to download.
 */
export function UpdateBanner() {
  const { status, install } = useUpdates()
  const [hidden, setHidden] = useState<string | null>(null)
  if (!status?.version || hidden === status.version) return null

  if (status.state === 'ready') {
    return (
      <Alert
        tone="info"
        title={`Kinetic Provider ${status.version} is ready to install`}
        action={
          <div className="flex shrink-0 items-center gap-2">
            <Button size="sm" variant="ghost" onClick={() => setHidden(status.version!)}>Later</Button>
            <Button size="sm" onClick={() => install.mutate()} loading={install.isPending}>Restart to update</Button>
          </div>
        }
      >
        You have {status.current}. Restarting pauses sharing for a moment and ends sessions running on this
        machine. Otherwise it installs the next time you quit.
      </Alert>
    )
  }

  if (status.state === 'available' && status.url) {
    return (
      <Alert
        tone="info"
        title={`Kinetic Provider ${status.version} is available`}
        action={
          <div className="flex shrink-0 items-center gap-2">
            <Button size="sm" variant="ghost" onClick={() => setHidden(status.version!)}>Later</Button>
            <Button size="sm" onClick={() => bridge.app.openExternal(status.url!)}>Download</Button>
          </div>
        }
      >
        You have {status.current}. This version of the app can’t update itself: download the new one and install it
        over this one. Your settings and sign-in are kept.
      </Alert>
    )
  }

  return null
}
