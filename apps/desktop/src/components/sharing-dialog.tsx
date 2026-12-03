import { Button, Dialog, DialogContent, DialogFooter, DialogHeader, DialogTrigger, toast } from '@kinetic/ui'
import { useState, type ReactNode } from 'react'
import { useSaveSharingConfig } from '@/hooks'
import type { SharingConfig, Telemetry } from '@/types/kinetic'
import { defaultSharing, SharingLimitsForm } from './sharing-limits-form'

/** "Change limits" dialog. The agent picks up new limits on its next heartbeat. */
export function SharingDialog({ trigger, hardware, current }: {
  trigger: ReactNode
  hardware: Telemetry | null
  current: SharingConfig | null
}) {
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState<SharingConfig>(() => current ?? defaultSharing(hardware))
  const save = useSaveSharingConfig()

  const onOpenChange = (next: boolean) => {
    if (next) setValue(current ?? defaultSharing(hardware))
    setOpen(next)
  }

  const submit = async () => {
    try {
      await save.mutateAsync(value)
      toast.success('Sharing limits updated', { description: 'New sessions use them right away.' })
      setOpen(false)
    } catch (err) {
      toast.error('Could not save', { description: err instanceof Error ? err.message : String(err) })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
        <DialogHeader title="What renters can use" description="Running sessions keep what they reserved." />
        <SharingLimitsForm hardware={hardware} value={value} onChange={setValue} />
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={submit} loading={save.isPending}>Save limits</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
