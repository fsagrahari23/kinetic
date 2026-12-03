// @ts-check
/** Hardware telemetry read directly from the OS (used when the agent isn't running). */
const si = require('systeminformation')
const { run } = require('./exec')

async function nvidiaSmi() {
  const res = await run(
    'nvidia-smi --query-gpu=name,memory.total,memory.used,memory.free,utilization.gpu,temperature.gpu,power.draw --format=csv,noheader,nounits',
    { timeout: 4000 },
  )
  if (!res.success || !res.stdout.includes(',')) return null
  const [model, total, used, free, util, temp, power] = res.stdout.split('\n')[0].split(',').map((s) => s.trim())
  return {
    model: model || 'NVIDIA GPU',
    total_vram_mb: parseFloat(total) || 0,
    used_vram_mb: parseFloat(used) || 0,
    free_vram_mb: parseFloat(free) || 0,
    gpu_util_pct: parseFloat(util) || 0,
    temp_c: parseFloat(temp) || 0,
    power_w: parseFloat(power) || 0,
    has_nvidia: true,
  }
}

/** Same shape as the agent's /health gpu/cpu/ram fields. */
async function telemetry() {
  const [load, cpu, mem, gpu] = await Promise.all([si.currentLoad(), si.cpu(), si.mem(), nvidiaSmi()])
  let gpuInfo = gpu
  if (!gpuInfo) {
    const graphics = await si.graphics().catch(() => null)
    const card = graphics?.controllers?.find((c) => /nvidia/i.test(c.vendor || '')) || graphics?.controllers?.[0]
    gpuInfo = {
      model: card?.model || 'No dedicated GPU detected',
      total_vram_mb: card?.vram || 0,
      used_vram_mb: card?.memoryUsed || 0,
      free_vram_mb: card?.memoryFree || card?.vram || 0,
      gpu_util_pct: card?.utilizationGpu || 0,
      temp_c: card?.temperatureGpu || 0,
      power_w: 0,
      has_nvidia: /nvidia/i.test(card?.vendor || ''),
    }
  }
  const gb = (bytes) => Math.round((bytes / 1024 ** 3) * 10) / 10
  return {
    gpu: gpuInfo,
    cpu: {
      cores: cpu.cores || 1,
      physicalCores: cpu.physicalCores || cpu.cores || 1,
      brand: `${cpu.manufacturer || ''} ${cpu.brand || ''}`.trim() || 'CPU',
      loadPct: Math.round(load.currentLoad || 0),
    },
    ram: {
      totalGb: gb(mem.total),
      usedGb: gb(mem.active ?? mem.used),
      freeGb: gb(mem.available ?? mem.free),
      usedPct: Math.round(((mem.active ?? mem.used) / mem.total) * 100),
    },
  }
}

module.exports = { telemetry, nvidiaSmi }
