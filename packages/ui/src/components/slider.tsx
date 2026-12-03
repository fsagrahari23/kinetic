'use client'
import { Slider as SliderPrimitive } from 'radix-ui'
import { cn } from '../lib/cn'

interface SliderProps {
  value: number
  onValueChange: (value: number) => void
  min: number
  max: number
  step?: number
  disabled?: boolean
  label: string
  className?: string
}

export function Slider({ value, onValueChange, min, max, step = 1, disabled, label, className }: SliderProps) {
  return (
    <SliderPrimitive.Root
      className={cn('relative flex h-5 w-full touch-none items-center select-none data-[disabled]:opacity-50', className)}
      value={[value]}
      onValueChange={(v) => onValueChange(v[0])}
      min={min}
      max={Math.max(min, max)}
      step={step}
      disabled={disabled || max <= min}
    >
      <SliderPrimitive.Track className="relative h-1.5 grow overflow-hidden rounded-full bg-surface-3">
        <SliderPrimitive.Range className="absolute h-full bg-accent" />
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb
        aria-label={label}
        className="block size-4 rounded-full border-2 border-accent bg-surface shadow-card transition-transform hover:scale-110 focus-visible:outline-2 focus-visible:outline-accent-ring"
      />
    </SliderPrimitive.Root>
  )
}
