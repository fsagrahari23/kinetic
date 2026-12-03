import { cn } from '@kinetic/ui'
import { Cpu, MemoryStick, Server } from 'lucide-react'
import type { SharingConfig, Telemetry } from '@/types/kinetic'

/** Sensible starting point: half the RAM, all but two cores, up to 4 GB of VRAM. */
export function defaultSharing(hw: Telemetry | null): SharingConfig {
  const vram = (hw?.gpu.total_vram_mb ?? 0) / 1024
  const cpus = hw?.cpu.cores ?? 4
  const ram = hw?.ram.totalGb ?? 8
  return {
    shared_vram_gb: Math.max(0.5, Math.min(4, Math.floor(vram * 2) / 2 || 0.5)),
    shared_cpus: Math.max(1, cpus - 2),
    shared_ram_gb: Math.max(1, Math.min(8, Math.round(ram * 0.5))),
  }
}

function options(steps: number[], total: number) {
  const list = steps.filter((v) => v <= total)
  const rounded = Math.round(total * 10) / 10
  if (rounded > 0 && !list.includes(rounded)) list.push(rounded)
  return list
}

/** Pick how much GPU memory, CPU and RAM renters may use. The rest stays private. */
export function SharingLimitsForm({ hardware, value, onChange }: {
  hardware: Telemetry | null
  value: SharingConfig
  onChange: (next: SharingConfig) => void
}) {
  const vramTotal = Math.round(((hardware?.gpu.total_vram_mb ?? 0) / 1024) * 10) / 10
  const cpuTotal = hardware?.cpu.cores ?? 0
  const ramTotal = Math.round((hardware?.ram.totalGb ?? 0) * 10) / 10

  return (
    <div className="flex flex-col gap-4">
      <Choice
        icon={MemoryStick}
        title="GPU memory"
        subtitle={`${hardware?.gpu.model ?? 'GPU'} · ${vramTotal} GB total`}
        unit="GB"
        total={vramTotal}
        value={value.shared_vram_gb}
        choices={options([0.5, 1, 2, 4, 6, 8, 12, 16, 24, 32, 48], vramTotal)}
        onChange={(v) => onChange({ ...value, shared_vram_gb: v })}
      />
      <Choice
        icon={Cpu}
        title="CPU cores"
        subtitle={`${hardware?.cpu.brand ?? 'CPU'} · ${cpuTotal} cores total`}
        unit="cores"
        total={cpuTotal}
        value={value.shared_cpus}
        choices={options([1, 2, 4, 6, 8, 12, 16, 24, 32, 64], cpuTotal)}
        onChange={(v) => onChange({ ...value, shared_cpus: v })}
      />
      <Choice
        icon={Server}
        title="System RAM"
        subtitle={`${ramTotal} GB total`}
        unit="GB"
        total={ramTotal}
        value={value.shared_ram_gb}
        choices={options([2, 4, 8, 12, 16, 24, 32, 64, 128], ramTotal)}
        onChange={(v) => onChange({ ...value, shared_ram_gb: v })}
      />
    </div>
  )
}

function Choice({ icon: Icon, title, subtitle, unit, total, value, choices, onChange }: {
  icon: typeof Cpu
  title: string
  subtitle: string
  unit: string
  total: number
  value: number
  choices: number[]
  onChange: (v: number) => void
}) {
  return (
    <fieldset className="rounded-lg border border-border bg-surface-2 p-4">
      <legend className="sr-only">{title}</legend>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <Icon className="mt-0.5 size-5 text-fg-subtle" aria-hidden />
          <div>
            <div className="text-sm font-semibold text-fg">{title}</div>
            <div className="text-xs text-fg-muted">{subtitle}</div>
          </div>
        </div>
        <div className="rounded-md border border-accent/30 bg-accent-soft px-2.5 py-1 font-mono text-sm font-semibold text-accent-text">
          {value} {unit}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label={`${title} to share`}>
        {choices.length === 0 && <span className="text-xs text-fg-subtle">Not detected on this computer.</span>}
        {choices.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={value === c}
            onClick={() => onChange(c)}
            className={cn(
              'min-w-16 cursor-pointer rounded-md border px-3 py-1.5 font-mono text-xs font-semibold transition-colors',
              value === c ? 'border-accent bg-accent text-accent-fg' : 'border-border bg-surface text-fg hover:border-border-strong',
            )}
          >
            {c} {unit === 'cores' ? '' : unit}
          </button>
        ))}
      </div>
      <div className="mt-3 flex justify-between border-t border-border pt-2 text-xs">
        <span className="text-accent-text">Shared: {value} {unit}</span>
        <span className="text-fg-subtle">Kept private: {Math.max(0, Math.round((total - value) * 10) / 10)} {unit}</span>
      </div>
    </fieldset>
  )
}
