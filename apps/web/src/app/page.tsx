import { Badge, Button, Card, CardContent, Container } from '@kinetic/ui'
import {
  ArrowRight, BookOpen, Cpu, Gauge, Laptop, Lock, MonitorSmartphone, Server, ShieldCheck, Thermometer, Users, Zap,
} from 'lucide-react'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { SeeItInAction } from '@/components/landing/see-it-in-action'
import { PageShell } from '@/components/page-shell'

export default function HomePage() {
  return (
    <PageShell bare>
      <Hero />
      <Tour />
      <HowItWorks />
      <InAction />
      <Features />
      <Architecture />
      <Team />
      <Faq />
      <CallToAction />
    </PageShell>
  )
}

function Section({ id, eyebrow, title, intro, children, muted }: {
  id?: string
  eyebrow: string
  title: string
  intro?: ReactNode
  children: ReactNode
  muted?: boolean
}) {
  return (
    <section id={id} className={`scroll-mt-20 border-t border-border py-16 sm:py-20 ${muted ? 'bg-surface' : ''}`}>
      <Container className="flex flex-col gap-10">
        <div className="mx-auto flex max-w-2xl flex-col gap-2 text-center">
          <span className="text-xs font-semibold uppercase tracking-wider text-accent-text">{eyebrow}</span>
          <h2 className="text-2xl font-semibold tracking-tight text-fg sm:text-3xl">{title}</h2>
          {intro && <p className="text-fg-muted">{intro}</p>}
        </div>
        {children}
      </Container>
    </section>
  )
}

function Hero() {
  return (
    <section className="relative overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-96 bg-gradient-to-b from-accent-soft to-transparent opacity-70" />
      <Container className="relative flex flex-col items-center gap-8 py-20 text-center sm:py-28">
        <Badge tone="accent">Open source · MIT licensed</Badge>
        <h1 className="max-w-4xl text-4xl font-semibold tracking-tight text-fg sm:text-6xl">
          Turn your community&apos;s idle GPUs into a <span className="text-accent-text">shared supercomputer</span>
        </h1>
        <p className="max-w-2xl text-lg text-fg-muted">
          Members share spare GPU memory, CPU and RAM from their own machines. Anyone in the community can rent a
          slice and get a private JupyterLab with PyTorch and CUDA in about a minute. No port forwarding, no cloud bill.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Button asChild size="lg"><Link href="/rent"><Zap />Rent a GPU</Link></Button>
          <Button asChild size="lg" variant="outline"><Link href="/host"><Server />Share your GPU</Link></Button>
          <Button asChild size="lg" variant="ghost"><Link href="/docs"><BookOpen />Read the docs</Link></Button>
        </div>
        <dl className="mt-4 grid w-full max-w-3xl grid-cols-2 gap-4 sm:grid-cols-4">
          {[
            ['~1 min', 'to a running notebook'],
            ['0', 'router changes needed'],
            ['88°C', 'thermal safety cut-off'],
            ['100%', 'self-hostable'],
          ].map(([value, label]) => (
            <div key={label} className="rounded-lg border border-border bg-surface p-4 shadow-card">
              <dt className="sr-only">{label}</dt>
              <dd className="flex flex-col">
                <span className="font-mono text-2xl font-semibold text-fg">{value}</span>
                <span className="text-xs text-fg-muted">{label}</span>
              </dd>
            </div>
          ))}
        </dl>
      </Container>
    </section>
  )
}

function Steps({ title, icon, steps }: { title: string; icon: ReactNode; steps: { title: string; body: string }[] }) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-5 p-6">
        <div className="flex items-center gap-2 text-sm font-semibold text-fg">{icon}{title}</div>
        <ol className="flex flex-col gap-4">
          {steps.map((s, i) => (
            <li key={s.title} className="flex gap-3">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent-soft font-mono text-xs font-semibold text-accent-text">
                {i + 1}
              </span>
              <span>
                <span className="block text-sm font-medium text-fg">{s.title}</span>
                <span className="block text-sm text-fg-muted">{s.body}</span>
              </span>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  )
}

function HowItWorks() {
  return (
    <Section id="how-it-works" eyebrow="How it works" title="Two ways to take part" muted>
      <div className="grid gap-6 md:grid-cols-2">
        <Steps
          title="Rent a GPU"
          icon={<Zap className="size-4 text-accent-text" />}
          steps={[
            { title: 'Sign in', body: 'Sign up to use public machines, or use the account a provider created for you to use theirs too.' },
            { title: 'Pick a size', body: 'Choose GPU memory, CPU cores and RAM within your quota. Kinetic finds the machine that fits best.' },
            { title: 'Open JupyterLab', body: 'Your private notebook opens in the browser over an encrypted tunnel. Stop it when you are done.' },
          ]}
        />
        <Steps
          title="Share your GPU"
          icon={<Server className="size-4 text-accent-text" />}
          steps={[
            { title: 'Install Kinetic Provider', body: 'The desktop app checks your NVIDIA driver, Docker and Python, and helps fix what is missing.' },
            { title: 'Create your provider account', body: 'Choose Public (anyone in the community) or Private (only people you add). One click then links the machine to your account.' },
            { title: 'Choose what to share', body: 'Set how much GPU memory, CPU and RAM renters may use, and add your people with their own quotas. The rest stays yours.' },
          ]}
        />
      </div>
    </Section>
  )
}

function Tour() {
  return (
    <Section
      id="tour"
      eyebrow="90-second tour"
      title="See Kinetic from both sides"
      intro="A provider shares a GPU from the desktop app, then a renter opens JupyterLab in the browser. Real screens with demo data."
    >
      <figure className="mx-auto w-full max-w-5xl">
        <video
          controls
          playsInline
          preload="metadata"
          poster="/video/kinetic-tour.jpg"
          className="aspect-video w-full rounded-xl border border-border bg-black shadow-pop"
        >
          <source src="/video/kinetic-tour.mp4" type="video/mp4" />
          <a href="/video/kinetic-tour.mp4">Download the tour video (MP4)</a>
        </video>
        <figcaption className="sr-only">
          The tour: a provider downloads Kinetic Provider, creates a Private provider account, checks their computer,
          adds people with quotas and watches live GPU usage; a renter picks a size on the Rent page and opens a private
          JupyterLab. It ends with how agents connect without inbound ports.
        </figcaption>
      </figure>
    </Section>
  )
}

function InAction() {
  return (
    <Section
      id="see-it-in-action"
      eyebrow="See it in action"
      title="From download to a running notebook"
      intro="Real screens from the Kinetic Provider app and the website. Pick a step to see it."
    >
      <SeeItInAction />
    </Section>
  )
}

function Features() {
  const items = [
    { icon: Gauge, title: 'Fractional GPUs', body: 'Several people share one card, each with their own memory budget, instead of one person idling on a whole GPU.' },
    { icon: Lock, title: 'Isolated sessions', body: 'Every session is its own Docker container with dropped capabilities, CPU pinning, memory and process limits.' },
    { icon: Thermometer, title: 'Hardware safeguards', body: 'A watchdog stops sessions before your GPU overheats or your computer runs out of memory.' },
    { icon: MonitorSmartphone, title: 'Desktop app', body: 'Live GPU, CPU and RAM analytics, per-session usage, logs, tray icon, notifications and start-at-login.' },
    { icon: Users, title: 'Community admin', body: 'Admins create accounts, set per-person quotas, see every machine and session, and stop anything.' },
    { icon: ShieldCheck, title: 'Secure by default', body: 'Per-machine keys, owner-only session access, rate-limited sign-in and no secrets in the browser.' },
  ]
  return (
    <Section id="features" eyebrow="Features" title="Built for small communities, not data centers"
      intro="Student clubs, research labs, Discord servers: anyone with a few good GPUs and people who need them.">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {items.map(({ icon: Icon, title, body }) => (
          <Card key={title}>
            <CardContent className="flex flex-col gap-2 p-6">
              <Icon className="size-5 text-accent-text" aria-hidden />
              <h3 className="text-sm font-semibold text-fg">{title}</h3>
              <p className="text-sm text-fg-muted">{body}</p>
            </CardContent>
          </Card>
        ))}
      </div>
    </Section>
  )
}

function Architecture() {
  const parts = [
    { icon: Server, title: 'Kinetic server', body: 'FastAPI + PostgreSQL. Accounts, quotas, and matching each rental to the machine that fits it best. Your community hosts its own.' },
    { icon: Cpu, title: 'Host agent', body: 'Runs on each GPU machine. Checks in with the server every few seconds and starts or stops session containers. It never accepts connections from the internet.' },
    { icon: Laptop, title: 'Apps', body: 'This website for renting; the Kinetic Provider desktop app for sharing a GPU and administering the cluster.' },
  ]
  return (
    <Section id="architecture" eyebrow="Architecture" title="Simple pieces, no inbound ports" muted
      intro="Agents only make outgoing requests, so they work behind home routers and campus firewalls. Notebooks reach renters through a Cloudflare tunnel.">
      <div className="grid gap-4 md:grid-cols-3">
        {parts.map(({ icon: Icon, title, body }) => (
          <Card key={title}>
            <CardContent className="flex flex-col gap-2 p-6">
              <Icon className="size-5 text-accent-text" aria-hidden />
              <h3 className="text-sm font-semibold text-fg">{title}</h3>
              <p className="text-sm text-fg-muted">{body}</p>
            </CardContent>
          </Card>
        ))}
      </div>
      <pre className="mx-auto w-full max-w-3xl overflow-x-auto rounded-lg border border-border bg-surface-2 p-4 font-mono text-xs leading-relaxed text-fg-muted">
{`Renter's browser ──HTTPS──► Kinetic server ◄──HTTPS check-in (machine key)── Host agent ──► Docker + GPU
        │                                                                       │
        └──────────────────── Cloudflare tunnel (HTTPS) ───────────────────────┘  JupyterLab`}
      </pre>
    </Section>
  )
}

// The team section's wording is the founders' own; keep it as written.
function Team() {
  return (
    <Section id="team" eyebrow="The Creators" title="Meet the Team Behind Kinetic"
      intro="Architecting a decentralized, permissionless future for artificial intelligence compute.">
      <div className="mx-auto grid max-w-4xl gap-6 md:grid-cols-2">
        <Founder
          initials="MA"
          name="Monu Agrahari"
          role="Co-Founder & Lead Systems Architect"
          footer="Architecture & Core Systems"
          focus={['Distributed Systems', 'GPU Memory Slicing', 'Overlay Mesh VPN', 'FastAPI Engine']}
        >
          Systems engineer specializing in distributed compute architectures, user-space virtualization, and low-latency
          networking. Monu designed and implemented the <strong>Software-Defined GPU Slicing</strong> mechanism
          (<code className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-xs">sitecustomize.py</code>), the FastAPI
          Matchmaker, and the private WireGuard Tailnet mesh topology.
        </Founder>
        <Founder
          initials="GC"
          name="Gautam Chouhan"
          role="Co-Founder & Infrastructure / Full-Stack Engineer"
          footer="Infrastructure & DevOps"
          focus={['Docker Sandboxing', 'Electron Desktop GUI', 'Hardware Safeguards', 'Next.js Web Hub']}
        >
          Infrastructure and full-stack software engineer focused on container sandboxing, developer tooling, and
          operational safety. Gautam built the <strong>Electron Desktop Provider Dashboard</strong>, Docker
          containerization pipelines, autonomous hardware safeguards (88&deg;C thermal trip &amp; memory watchdog), and
          the Next.js 16 Web Hub.
        </Founder>
      </div>
      <figure className="mx-auto flex max-w-4xl flex-col gap-3 rounded-xl bg-fg p-8 text-center text-bg">
        <span className="text-xs font-semibold uppercase tracking-wider opacity-70">Our Shared Mission</span>
        <blockquote className="mx-auto max-w-2xl text-lg font-medium italic">
          &ldquo;Access to high-tier AI hardware should not be a monopoly of big tech. We created Kinetic to turn every
          idle gaming GPU into an affordable, democratized supercomputer for students, developers, and researchers
          worldwide.&rdquo;
        </blockquote>
        <figcaption className="text-xs font-semibold opacity-70">&mdash; Monu Agrahari &amp; Gautam Chouhan</figcaption>
      </figure>
    </Section>
  )
}

function Founder({ initials, name, role, footer, focus, children }: {
  initials: string
  name: string
  role: string
  footer: string
  focus: string[]
  children: ReactNode
}) {
  return (
    <Card className="flex flex-col">
      <CardContent className="flex flex-1 flex-col gap-5 p-7">
        <div className="flex items-center gap-4">
          <div className="flex size-14 items-center justify-center rounded-xl bg-accent text-xl font-bold text-accent-fg" aria-hidden>
            {initials}
          </div>
          <div>
            <h3 className="text-lg font-semibold text-fg">{name}</h3>
            <p className="text-xs font-semibold uppercase tracking-wide text-accent-text">{role}</p>
          </div>
        </div>
        <p className="text-sm leading-relaxed text-fg-muted">{children}</p>
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-fg-subtle">Key Focus Areas</span>
          <div className="flex flex-wrap gap-1.5">
            {focus.map((f) => <Badge key={f} tone="accent">{f}</Badge>)}
          </div>
        </div>
        <div className="mt-auto flex justify-between border-t border-border pt-4 text-xs text-fg-muted">
          <span>{footer}</span>
          <span className="font-semibold text-accent-text">Co-Founder</span>
        </div>
      </CardContent>
    </Card>
  )
}

function Faq() {
  const faqs = [
    {
      q: 'Is my computer safe if strangers use my GPU?',
      a: 'Sessions run in Docker containers without extra privileges, pinned to the CPU cores you share and limited in memory and processes. The agent stops sessions if your GPU gets too hot or RAM runs low, and you can stop any session or pause sharing from the desktop app. Only share with communities you trust: containers are strong isolation, not a virtual machine.',
    },
    {
      q: 'Can I share only with my own group?',
      a: 'Yes. When you create a provider account in the desktop app, choose Private: only the people you add can use your machines, each within the quota you give them. Choose Public to let anyone in the community use them. You can switch at any time in Settings, and the people you add can also use other providers’ public machines.',
    },
    {
      q: 'How strict is the GPU memory limit?',
      a: 'Each session is told its memory budget, and PyTorch and TensorFlow respect it. Code that bypasses those frameworks could use more, so the cluster also watches real usage and stops sessions that exceed their share. Hard limits (HAMi-core / MPS) are on the roadmap.',
    },
    {
      q: 'Do I need to open ports or set up a VPN?',
      a: 'No. The agent only makes outgoing HTTPS requests to your Kinetic server, and notebooks are published through Cloudflare tunnels.',
    },
    {
      q: 'Which GPUs and operating systems work?',
      a: 'Sharing needs an NVIDIA GPU with a recent driver, Docker and Python 3.10+, on Linux or Windows (Docker Desktop with WSL 2). On macOS the desktop app runs in manage-only mode for admins.',
    },
    {
      q: 'Does it cost anything?',
      a: 'Kinetic is free and open source under the MIT license. Each community runs its own server and decides its own rules and quotas.',
    },
  ]
  return (
    <Section eyebrow="FAQ" title="Frequently asked questions" muted>
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-3">
        {faqs.map(({ q, a }) => (
          <details key={q} className="group rounded-lg border border-border bg-bg p-5 open:shadow-card">
            <summary className="cursor-pointer list-none text-sm font-semibold text-fg marker:hidden">
              <span className="flex items-center justify-between gap-4">
                {q}
                <ArrowRight className="size-4 shrink-0 text-fg-subtle transition-transform group-open:rotate-90" aria-hidden />
              </span>
            </summary>
            <p className="mt-3 text-sm leading-relaxed text-fg-muted">{a}</p>
          </details>
        ))}
      </div>
    </Section>
  )
}

function CallToAction() {
  return (
    <section className="border-t border-border bg-accent py-16 text-accent-fg">
      <Container className="flex flex-col items-center gap-5 text-center">
        <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Have a GPU sitting idle tonight?</h2>
        <p className="max-w-xl opacity-90">Share it with your community in a few minutes, and pause whenever you need it back.</p>
        <div className="flex flex-wrap justify-center gap-3">
          <Button asChild size="lg" variant="secondary"><Link href="/host">Share your GPU</Link></Button>
          <Button asChild size="lg" variant="ghost" className="text-accent-fg hover:bg-white/10 hover:text-accent-fg">
            <Link href="/rent">Rent one instead <ArrowRight /></Link>
          </Button>
        </div>
      </Container>
    </section>
  )
}
