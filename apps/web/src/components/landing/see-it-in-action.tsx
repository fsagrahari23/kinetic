'use client'
import { Tabs, TabsContent, TabsList, TabsTrigger, cn } from '@kinetic/ui'
import { Server, Zap } from 'lucide-react'
import Image from 'next/image'
import { useState } from 'react'

/**
 * Real screenshots of the provider and renter flows, one step at a time.
 * Re-capture them with `npm run screenshots` (scripts/screenshots).
 */

interface Step {
  title: string
  body: string
  image: string
  alt: string
}

const PROVIDER: Step[] = [
  {
    title: 'Download the desktop app',
    body: 'Kinetic Provider for Windows and Linux, from your community’s own server, with checksums.',
    image: '/screenshots/provider-0-download.png',
    alt: 'The download page listing the Windows installer and Linux packages with their sizes and SHA-256 checksums.',
  },
  {
    title: 'Create a provider account',
    body: 'Sign up in the app and decide straight away who may use your machines: Public or Private.',
    image: '/screenshots/provider-1-sign-up.png',
    alt: 'The desktop app’s Create provider account form with server, email, password and a Public or Private choice.',
  },
  {
    title: 'Set up this computer',
    body: 'The app checks your GPU, Docker and Python, registers the machine and asks what to share. You can change who can use it later in Settings.',
    image: '/screenshots/provider-2-who-can-use.png',
    alt: 'The setup wizard’s “Who can use it” step with Private selected.',
  },
  {
    title: 'Add your people',
    body: 'Create accounts for your group and give each person a quota. They sign in on the website.',
    image: '/screenshots/provider-3-people.png',
    alt: 'The Your people screen listing three people with their quotas, running sessions and hours used.',
  },
  {
    title: 'Watch it run',
    body: 'Live GPU, CPU and RAM use per session, sharing hours, and a safety guard that steps in before your computer overheats.',
    image: '/screenshots/provider-4-overview.png',
    alt: 'The Overview screen showing a Private badge, sharing limits, sharing hours and live GPU usage by renters.',
  },
]

const RENTER: Step[] = [
  {
    title: 'Get an account',
    body: 'Sign up on the website to use public machines, or sign in with the account a provider made for you.',
    image: '/screenshots/renter-1-sign-up.png',
    alt: 'The website’s Create your Kinetic account form.',
  },
  {
    title: 'Pick a size',
    body: 'Choose GPU memory, CPU and RAM within your quota. You only see machines you’re allowed to use.',
    image: '/screenshots/renter-2-rent.png',
    alt: 'The Rent a GPU page with presets, resource sliders and the cluster’s free capacity.',
  },
  {
    title: 'Open JupyterLab',
    body: 'Your private notebook with PyTorch and CUDA starts in about a minute. Stop it when you’re done.',
    image: '/screenshots/renter-3-session.png',
    alt: 'A running session page with all three steps complete and an Open JupyterLab button.',
  },
]

export function SeeItInAction() {
  return (
    <Tabs defaultValue="provider" className="flex flex-col gap-8">
      <TabsList aria-label="Choose a walkthrough" className="mx-auto">
        <TabsTrigger value="provider"><Server className="size-4" aria-hidden />Share your GPU</TabsTrigger>
        <TabsTrigger value="renter"><Zap className="size-4" aria-hidden />Rent a GPU</TabsTrigger>
      </TabsList>
      <TabsContent value="provider" className="pt-0"><Walkthrough steps={PROVIDER} label="Sharing a GPU" /></TabsContent>
      <TabsContent value="renter" className="pt-0"><Walkthrough steps={RENTER} label="Renting a GPU" /></TabsContent>
    </Tabs>
  )
}

function Walkthrough({ steps, label }: { steps: Step[]; label: string }) {
  const [active, setActive] = useState(0)
  const step = steps[active]

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
      <ol className="flex flex-col gap-1" aria-label={label}>
        {steps.map((s, i) => (
          <li key={s.title}>
            <button
              type="button"
              onClick={() => setActive(i)}
              aria-current={i === active ? 'step' : undefined}
              className={cn(
                'flex w-full cursor-pointer gap-3 rounded-lg border p-3 text-left transition-colors',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                i === active ? 'border-accent bg-accent-soft' : 'border-transparent hover:bg-surface-2',
              )}
            >
              <span className={cn(
                'flex size-7 shrink-0 items-center justify-center rounded-full font-mono text-xs font-semibold',
                i === active ? 'bg-accent text-accent-fg' : 'bg-surface-2 text-fg-muted',
              )}>
                {i + 1}
              </span>
              <span>
                <span className="block text-sm font-medium text-fg">{s.title}</span>
                <span className={cn('block text-sm text-fg-muted', i !== active && 'max-lg:hidden')}>{s.body}</span>
              </span>
            </button>
          </li>
        ))}
      </ol>
      <figure className="flex flex-col gap-3">
        <div className="overflow-hidden rounded-xl border border-border bg-surface shadow-card">
          <div className="flex h-7 items-center gap-1.5 border-b border-border bg-surface-2 px-3" aria-hidden>
            <span className="size-2.5 rounded-full bg-border-strong" />
            <span className="size-2.5 rounded-full bg-border-strong" />
            <span className="size-2.5 rounded-full bg-border-strong" />
          </div>
          <div className="relative aspect-[1400/910]">
            <Image
              key={step.image}
              src={step.image}
              alt={step.alt}
              fill
              sizes="(min-width: 1024px) 860px, 100vw"
              className="object-cover object-top"
              priority={active === 0}
            />
          </div>
        </div>
        <figcaption className="text-center text-xs text-fg-subtle">
          Step {active + 1} of {steps.length}: {step.title}. Demo data.
        </figcaption>
      </figure>
    </div>
  )
}
