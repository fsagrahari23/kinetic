'use client'
import {
  Alert, Button, Dialog, DialogContent, DialogFooter, DialogHeader, DialogTrigger, ScheduleEditor, scheduleProblems,
  toast, type ScheduleValue,
} from '@kinetic/ui'
import { useState, type ReactNode } from 'react'
import { useSetSchedule } from '@/hooks'
import type { Schemas } from '@/lib/api/client'

/** Edit when one of your machines is shared. Applies to new sessions right away. */
export function ScheduleDialog({ machineId, current, trigger }: {
  machineId: string
  current: Schemas['MachineSchedule'] | null | undefined
  trigger: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState<ScheduleValue | null>(current ?? null)
  const save = useSetSchedule()
  const problems = value ? scheduleProblems(value) : []

  const onOpenChange = (next: boolean) => {
    if (next) setValue(current ?? null)
    save.reset()
    setOpen(next)
  }

  const submit = async () => {
    try {
      await save.mutateAsync({ machineId, schedule: value as Schemas['MachineSchedule'] | null })
      toast.success(value ? 'Sharing hours saved' : 'Sharing at all times')
      setOpen(false)
    } catch {
      // shown below
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
        <DialogHeader
          title={`Sharing hours · ${machineId}`}
          description="Renters can only start sessions on this machine during these hours."
        />
        <ScheduleEditor value={value} onChange={setValue} />
        {save.error && <Alert tone="danger">{save.error.message}</Alert>}
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={submit} loading={save.isPending} disabled={problems.length > 0}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
