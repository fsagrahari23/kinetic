import { Brain, Eye, Sparkles, type LucideIcon } from 'lucide-react'

export interface Preset {
  id: string
  name: string
  icon: LucideIcon
  vram: number
  cpus: number
  ram: number
  blurb: string
}

/** Starting points for the rent form; /rent?preset=<id> preselects one. */
export const PRESETS: Preset[] = [
  { id: 'starter', name: 'Starter', icon: Sparkles, vram: 2, cpus: 2, ram: 4,
    blurb: 'Notebooks, pandas, scikit-learn and small PyTorch models.' },
  { id: 'vision', name: 'Computer vision', icon: Eye, vram: 4, cpus: 4, ram: 8,
    blurb: 'CNN training, YOLO / ResNet, OpenCV pipelines.' },
  { id: 'genai', name: 'Deep learning & GenAI', icon: Brain, vram: 8, cpus: 6, ram: 16,
    blurb: 'Transformers, Stable Diffusion, Whisper, LoRA fine-tuning.' },
]

export function findPreset(id: string | null | undefined): Preset | undefined {
  return PRESETS.find((p) => p.id === id)
}
