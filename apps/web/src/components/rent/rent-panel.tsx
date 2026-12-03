'use client'
import {
  Alert, Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, SectionTitle, Skeleton, Slider, cn, toast,
} from '@kinetic/ui'
import { Cpu, MemoryStick, Server } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'
import { errorMessage, type Me, type Schemas } from '@/lib/api/client'
import { useCredits, useMachines, useRent } from '@/hooks'
import { credits as fmtCredits, hours } from '@/lib/format'
import { findPreset, PRESETS, type Preset } from './presets'

type Machine = Schemas['MachineCapacityView']

function capacityOf(machines: Machine[] | undefined) {
  const online = (machines ?? []).filter((m) => m.status === 'online')
  return {
    online,
    vram: Math.max(0, ...online.map((m) => (m.vram_free_mb ?? 0) / 1024)),
    cpus: Math.max(0, ...online.map((m) => m.cpus_free ?? 0)),
    ram: Math.max(0, ...online.map((m) => m.ram_free_gb ?? 0)),
  }
}

export function RentPanel({ me, initialPreset }: { me: Me; initialPreset?: string | null }) {
  const router = useRouter()
  const machines = useMachines()
  const rent = useRent()
  const credits = useCredits()
  const cap = useMemo(() => capacityOf(machines.data), [machines.data])

  const start = findPreset(initialPreset) ?? PRESETS[0]
  const [vram, setVram] = useState(Math.min(start.vram, me.max_vram_gb))
  const [cpus, setCpus] = useState(Math.min(start.cpus, me.max_cpu_cores))
  const [ram, setRam] = useState(Math.min(start.ram, me.max_ram_gb))

  const limits = {
    vram: Math.floor(Math.min(me.max_vram_gb, cap.vram) * 2) / 2,
    cpus: Math.min(me.max_cpu_cores, cap.cpus),
    ram: Math.floor(Math.min(me.max_ram_gb, cap.ram)),
  }
  const fitsOneMachine = cap.online.some(
    (m) => (m.vram_free_mb ?? 0) / 1024 >= vram && (m.cpus_free ?? 0) >= cpus && (m.ram_free_gb ?? 0) >= ram,
  )
  const overQuota = vram > me.max_vram_gb || cpus > me.max_cpu_cores || ram > me.max_ram_gb
  // Credits (when the cluster uses them): the server needs 15 minutes' worth to start.
  const wallet = credits.data?.enabled ? credits.data : null
  const perHour = wallet ? vram * wallet.spend_per_vram_gb_hour : 0
  const tooPoor = wallet ? wallet.available < perHour * 0.25 || wallet.available <= 0 : false
  const activePreset = PRESETS.find((p) => p.vram === vram && p.cpus === cpus && p.ram === ram)?.id

  const choosePreset = (p: Preset) => {
    setVram(Math.min(p.vram, me.max_vram_gb))
    setCpus(Math.min(p.cpus, me.max_cpu_cores))
    setRam(Math.min(p.ram, me.max_ram_gb))
  }

  const submit = async () => {
    try {
      const result = await rent.mutateAsync({ vram_required: vram, cpu_cores: cpus, ram_gb: ram })
      toast.success('GPU reserved', { description: 'Starting your JupyterLab session…' })
      router.push(`/sessions/${result.job_id}`)
    } catch (err) {
      toast.error('Could not reserve a GPU', { description: errorMessage(err) })
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="flex flex-col gap-6">
        <section aria-labelledby="presets" className="flex flex-col gap-3">
          <SectionTitle><span id="presets">Start from a preset</span></SectionTitle>
          <div className="grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Presets">
            {PRESETS.map((p) => {
              const tooBig = p.vram > me.max_vram_gb || p.cpus > me.max_cpu_cores || p.ram > me.max_ram_gb
              const selected = activePreset === p.id
              return (
                <button
                  key={p.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => choosePreset(p)}
                  className={cn(
                    'flex flex-col gap-2 rounded-lg border bg-surface p-4 text-left shadow-card transition-colors cursor-pointer',
                    selected ? 'border-accent ring-1 ring-accent' : 'border-border hover:border-border-strong',
                  )}
                >
                  <div className="flex items-center justify-between">
                    <p.icon className={cn('size-5', selected ? 'text-accent-text' : 'text-fg-subtle')} aria-hidden />
                    {tooBig && <Badge tone="warning">Above quota</Badge>}
                  </div>
                  <span className="text-sm font-semibold text-fg">{p.name}</span>
                  <span className="font-mono text-xs text-fg-muted">
                    {p.vram} GB VRAM · {p.cpus} CPU · {p.ram} GB RAM
                  </span>
                  <span className="text-xs text-fg-subtle">{p.blurb}</span>
                </button>
              )
            })}
          </div>
        </section>

        <Card>
          <CardHeader>
            <CardTitle>Resources</CardTitle>
            <CardDescription>Limited by your quota and by what a single machine has free right now.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-6">
            <ResourceSlider icon={MemoryStick} label="GPU memory" unit="GB" value={vram} step={0.5} min={0.5}
              max={Math.max(0.5, limits.vram)} quota={me.max_vram_gb} onChange={setVram} />
            <ResourceSlider icon={Cpu} label="CPU cores" unit="cores" value={cpus} min={1}
              max={Math.max(1, limits.cpus)} quota={me.max_cpu_cores} onChange={setCpus} />
            <ResourceSlider icon={Server} label="System RAM" unit="GB" value={ram} min={1}
              max={Math.max(1, limits.ram)} quota={me.max_ram_gb} onChange={setRam} />
          </CardContent>
        </Card>
      </div>

      <aside className="flex flex-col gap-4 lg:sticky lg:top-20 lg:self-start">
        <Card>
          <CardHeader>
            <CardTitle>Cluster right now</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 text-sm">
            {machines.isLoading ? (
              <Skeleton className="h-16" />
            ) : (
              <dl className="grid grid-cols-2 gap-y-2">
                <dt className="text-fg-muted">Machines online</dt>
                <dd className="text-right font-medium tabular-nums">{cap.online.length}</dd>
                <dt className="text-fg-muted">Most free VRAM</dt>
                <dd className="text-right font-medium tabular-nums">{cap.vram.toFixed(1)} GB</dd>
                <dt className="text-fg-muted">Most free CPUs</dt>
                <dd className="text-right font-medium tabular-nums">{cap.cpus}</dd>
              </dl>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex flex-col gap-4 p-5">
            <div className="font-mono text-sm text-fg">
              {vram} GB VRAM · {cpus} CPU · {ram} GB RAM
            </div>
            {!machines.isLoading && cap.online.length === 0 ? (
              <Alert tone="warning" title="No machines online">
                Nobody is sharing a GPU right now. Try again soon, or <Link className="font-medium underline" href="/host">share yours</Link>.
              </Alert>
            ) : overQuota ? (
              <Alert tone="warning">This is above your quota. Ask an admin to raise it.</Alert>
            ) : !machines.isLoading && !fitsOneMachine ? (
              <Alert tone="warning">No single machine has this much free. Lower one of the sliders.</Alert>
            ) : tooPoor ? (
              <Alert tone="warning" title="Not enough credits">
                You need {fmtCredits(perHour * 0.25)} credits to start. <Link className="font-medium underline" href="/host">Share your GPU</Link> to
                earn more, or ask an admin.
              </Alert>
            ) : null}
            {wallet && (
              <dl className="grid grid-cols-2 gap-y-1.5 text-sm">
                <dt className="text-fg-muted">Cost</dt>
                <dd className="text-right font-mono tabular-nums">{fmtCredits(perHour)} credits / h</dd>
                <dt className="text-fg-muted">Your credits</dt>
                <dd className="text-right font-mono tabular-nums">{fmtCredits(wallet.available)}</dd>
                <dt className="text-fg-muted">Enough for</dt>
                <dd className="text-right font-mono tabular-nums">{hours(perHour > 0 ? Math.max(0, wallet.available) / perHour : 0)}</dd>
              </dl>
            )}
            <Button size="lg" onClick={submit} loading={rent.isPending}
              disabled={overQuota || !fitsOneMachine || cap.online.length === 0 || tooPoor}>
              Launch JupyterLab
            </Button>
            <p className="text-xs text-fg-subtle">
              Sessions run PyTorch, CUDA 12 and JupyterLab. Idle sessions stop after 8 hours; every session stops after 48.
            </p>
          </CardContent>
        </Card>
      </aside>
    </div>
  )
}

function ResourceSlider({ icon: Icon, label, unit, value, min, max, step = 1, quota, onChange }: {
  icon: typeof Cpu
  label: string
  unit: string
  value: number
  min: number
  max: number
  step?: number
  quota: number
  onChange: (v: number) => void
}) {
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between text-sm">
        <span className="flex items-center gap-2 font-medium text-fg">
          <Icon className="size-4 text-fg-subtle" aria-hidden /> {label}
        </span>
        <span className="font-mono tabular-nums text-fg">{value} <span className="text-fg-subtle">{unit}</span></span>
      </div>
      <Slider label={label} value={Math.min(value, Math.max(min, max))} onValueChange={onChange} min={min} max={max} step={step} />
      <div className="flex justify-between text-xs text-fg-subtle">
        <span>{min} {unit}</span>
        <span>Available {max} · your quota {quota}</span>
      </div>
    </div>
  )
}
