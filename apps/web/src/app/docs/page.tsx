import { Container } from '@kinetic/ui'
import type { Metadata } from 'next'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { PageShell } from '@/components/page-shell'

export const metadata: Metadata = { title: 'Docs · Kinetic' }

const SECTIONS = [
  ['renting', 'Renting a GPU'],
  ['hosting', 'Sharing your GPU'],
  ['people', 'Providers and their people'],
  ['credits', 'Credits'],
  ['admins', 'Running a cluster'],
  ['self-hosting', 'Self-hosting the server'],
  ['security', 'Security model'],
  ['limits', 'Known limitations'],
  ['contributing', 'Contributing'],
] as const

export default function DocsPage() {
  return (
    <PageShell bare>
      <Container className="grid gap-10 py-10 lg:grid-cols-[220px_1fr]">
        <nav aria-label="On this page" className="hidden lg:block">
          <div className="sticky top-24 flex flex-col gap-1 text-sm">
            <span className="mb-2 text-xs font-semibold uppercase tracking-wider text-fg-subtle">On this page</span>
            {SECTIONS.map(([id, label]) => (
              <a key={id} href={`#${id}`} className="rounded-md px-2 py-1 text-fg-muted hover:bg-surface-2 hover:text-fg">{label}</a>
            ))}
          </div>
        </nav>
        <article className="prose-k max-w-3xl">
          <h1 className="text-3xl font-semibold tracking-tight text-fg">Kinetic documentation</h1>
          <p>
            Kinetic lets a community pool its GPUs. Members share spare GPU memory, CPU and RAM from their own
            computers; anyone in the community can rent a slice as a private JupyterLab session.
          </p>

          <H2 id="renting">Renting a GPU</H2>
          <ol>
            <li>Sign in with the account a provider or admin gave you, or <Link href="/signup">sign up</Link> if this cluster allows it. Accounts you create yourself can use public machines; accounts a provider added can also use that provider&apos;s private machines.</li>
            <li>Open <Link href="/rent">Rent a GPU</Link>, pick a preset or set GPU memory, CPU cores and RAM. The sliders stop at your quota and at what one machine has free.</li>
            <li>Kinetic reserves the machine that fits your request most tightly. The session page shows progress: <em>Reserved → Starting → Ready</em>. The first start on a machine can take a couple of minutes while it downloads the image.</li>
            <li>Click <strong>Open JupyterLab</strong>. The image has Python, PyTorch, CUDA 12 and the usual data-science libraries.</li>
            <li>Click <strong>Stop session</strong> when you are done so others can use the GPU.</li>
          </ol>
          <p>
            You can run one session at a time. Sessions idle for 8 hours, and every session after 48 hours, are stopped
            automatically (your admin can change these). Files live inside the container and are deleted when the
            session stops, so download anything you want to keep.
          </p>
          <p>Change your password under <Link href="/account">Account</Link>.</p>

          <H2 id="hosting">Sharing your GPU</H2>
          <h3>With the desktop app (recommended)</h3>
          <ol>
            <li>Install <strong>Kinetic Provider</strong> from <Link href="/host">Share your GPU</Link>.</li>
            <li>Choose <strong>Create provider account</strong> (or sign in), enter the server address and pick who can use your machines: <strong>Public</strong> or <strong>Private</strong>.</li>
            <li>The setup checks your NVIDIA driver, Docker and Python, and can install the agent&apos;s Python packages for you.</li>
            <li><strong>Register this machine</strong> links it to your account. There is no token to copy.</li>
            <li>Choose how much GPU memory, CPU and RAM to share. Everything else stays private to you.</li>
          </ol>
          <p>
            The <strong>Overview</strong> screen shows live GPU load, temperature and how much renters are using against
            your limits. <strong>Pods</strong> lists each renter session with its live usage and logs, and lets you stop it.
            Closing the window keeps sharing in the background (tray / menu bar). <strong>Pause sharing</strong> stops the
            agent and ends sessions on your machine.
          </p>
          <h3>Sharing hours</h3>
          <p>
            To lend your GPU only at certain times (nights, weekends, outside work hours), click <strong>Set
            hours</strong> on the Overview screen, or <strong>Hours</strong> next to a machine on
            {' '}<Link href="/host">Share your GPU</Link>. Outside those hours renters can&apos;t start sessions on it.
            Choose whether sessions still running when the hours end are stopped or may finish. Hours use your time
            zone and follow daylight-saving changes.
          </p>
          <h3>On a headless Linux server</h3>
          <p>
            Sign in on the website, open <Link href="/host">Share your GPU</Link> and create an install command. It
            contains a one-time enrollment token, downloads the agent to <code>~/kinetic-agent</code>, enrolls the
            machine and starts the agent in the foreground. To keep it running after you log out, install the systemd
            unit in <code>apps/agent/gpu-share.service</code> (instructions are in the file). Set limits in
            {' '}<code>host_config.json</code> next to the agent.
          </p>
          <h3>Requirements</h3>
          <ul>
            <li>NVIDIA GPU and driver; Linux or Windows 10/11 with Docker Desktop (WSL 2 backend)</li>
            <li>Docker, plus the NVIDIA Container Toolkit on Linux</li>
            <li>Python 3.10+ (the desktop app creates a private virtualenv for the agent)</li>
          </ul>

          <H2 id="people">Providers and their people</H2>
          <p>
            A provider is anyone who shares a machine. Providers register in the desktop app and decide who may use
            their machines:
          </p>
          <ul>
            <li><strong>Public</strong>: anyone with an account on this cluster, including people who signed up on the website.</li>
            <li><strong>Private</strong>: only the people the provider added. Admins can always use every machine.</li>
          </ul>
          <p>
            Change it any time in the desktop app&apos;s <strong>Settings</strong> or on <Link href="/host">Share your
            GPU</Link>. It applies to new sessions right away; running sessions keep going.
          </p>
          <p>
            In the desktop app&apos;s <strong>Users</strong> screen, providers add people with a generated password and
            give each a per-session quota (GPU memory, CPU cores, RAM). They can reset passwords, turn off sign-in or
            remove the account. People a provider adds sign in on this website and can use that provider&apos;s
            machines, Public or Private, and every other provider&apos;s Public machines, always within their quota.
            Providers only see and manage the people they added.
          </p>

          <H2 id="credits">Credits</H2>
          <p>
            Clusters can turn on credits so that people who share GPUs can rent them in return. When credits are on:
          </p>
          <ul>
            <li>Every account starts with a welcome balance (20 credits unless your admin changed it).</li>
            <li>A session costs credits for each GB of GPU memory it reserves, per hour it runs (1 credit per GB-hour by
              default). Time spent starting up doesn&apos;t count, and sessions that never start are free.</li>
            <li>When someone else&apos;s session runs on your machine, you earn credits at the same kind of rate.</li>
            <li>To start a session you need enough credits for 15 minutes of it. If a running session uses up your balance,
              it is stopped.</li>
            <li>Your dashboard shows your balance and how long it lasts; <Link href="/account#credits">Account</Link> lists every change.
              Admins can give or take away credits in the desktop app (Users).</li>
          </ul>
          <p>
            With credits off (the default), sessions are free and only your quota limits them. Usage is still recorded,
            so you can see your history on the dashboard.
          </p>

          <H2 id="admins">Running a cluster</H2>
          <p>
            Admins use the desktop app. On a computer without a suitable GPU (a Mac, say), choose <strong>Manage
            only</strong> during setup.
          </p>
          <ul>
            <li><strong>Users</strong>: everyone on the cluster and which provider added them. Add people with a generated password (shown once), set per-session quotas, reset passwords, deactivate (stops their sessions) or delete accounts. With credits on, see balances and give credits.</li>
            <li><strong>Cluster</strong>: every machine with its status and load, and every session, which you can stop.</li>
          </ul>
          <p>
            The first admin account is created when the server starts for the first time. Its email is
            {' '}<code>ADMIN_EMAIL</code>; its password is <code>ADMIN_PASSWORD</code> or, if unset, a random one printed
            once in the server log. Change it in Settings after signing in.
          </p>

          <H2 id="self-hosting">Self-hosting the server</H2>
          <pre className="overflow-x-auto rounded-lg border border-border bg-surface-2 p-4 font-mono text-xs text-fg">{`git clone <this repository> kinetic && cd kinetic
cp .env.example .env        # set POSTGRES_PASSWORD and JWT_SECRET_KEY
docker compose up -d --build
docker compose logs migrate # the first admin password, if you didn't set ADMIN_PASSWORD`}</pre>
          <p>
            This runs PostgreSQL, Redis, the API, a background worker (session timeouts, idle stops, credits) and the
            website. A one-shot <code>migrate</code> job updates the database before the API and worker start.
          </p>
          <table>
            <thead><tr><th>Variable</th><th>What it does</th></tr></thead>
            <tbody>
              <Row name="JWT_SECRET_KEY">Signs sign-in tokens. Required in production (40+ random characters).</Row>
              <Row name="BACKEND_PUBLIC_URL">The address agents and apps use to reach the API.</Row>
              <Row name="CORS_ORIGINS">Origins allowed to call the API and embed sessions.</Row>
              <Row name="ALLOW_SIGNUP">Let people create renter accounts on the website (<code>true</code>). They can use public machines. With <code>false</code>, only providers and admins add people.</Row>
              <Row name="ALLOW_PROVIDER_SIGNUP">Let people create provider accounts in the desktop app (<code>true</code>). With <code>false</code>, only admins create accounts, and a person becomes a provider by enrolling a machine.</Row>
              <Row name="DEFAULT_QUOTA_VRAM_GB / _CPU_CORES / _RAM_GB">Quota for self-registered accounts.</Row>
              <Row name="MAX_SESSION_HOURS, IDLE_*">When sessions are stopped automatically.</Row>
              <Row name="API_WORKERS">API processes in the backend container (default 2).</Row>
              <Row name="CREDITS_ENABLED, CREDITS_*">Turn on credits and set the starting balance and rates.</Row>
              <Row name="NEXT_PUBLIC_RELEASES_URL">Where the website links the desktop app download.</Row>
            </tbody>
          </table>
          <p>
            Put the API and website behind HTTPS (Caddy, nginx or a Cloudflare tunnel). The API&apos;s interactive
            reference is at <code>/docs</code> on the API server. See <code>DEPLOYMENT.md</code> in the repository for details.
          </p>

          <H2 id="security">Security model</H2>
          <ul>
            <li>Each machine has its own key, issued once through a short-lived enrollment token. Admins can revoke it by deleting or deactivating the owner.</li>
            <li>Agents only make outgoing requests. Their local control API listens on <code>127.0.0.1</code> and needs a secret only the desktop app can read.</li>
            <li>Sessions are only visible to their owner (and admins). The website keeps the sign-in token in an httpOnly cookie; the desktop app keeps it in the OS keychain.</li>
            <li>Containers run without extra Linux capabilities, with CPU pinning and memory and process limits. A watchdog stops sessions when the GPU passes 88°C or host RAM runs low.</li>
            <li>Report vulnerabilities privately as described in <code>SECURITY.md</code>.</li>
          </ul>

          <H2 id="limits">Known limitations</H2>
          <ul>
            <li>GPU memory limits are enforced cooperatively (PyTorch / TensorFlow respect them) and by monitoring; code that bypasses those frameworks can briefly use more. Hard limits (HAMi-core or MPS) are on the roadmap.</li>
            <li>One GPU per machine is shared (the first, or <code>KINETIC_GPU_INDEX</code>).</li>
            <li>Session files are not persisted after a session stops.</li>
            <li>Containers are not virtual machines: share only with people you trust.</li>
          </ul>

          <H2 id="contributing">Contributing</H2>
          <p>
            Kinetic is MIT-licensed. <code>CONTRIBUTING.md</code> explains how to run everything locally and what checks
            a pull request needs; <code>docs/ARCHITECTURE.md</code> explains how the code is organised.
          </p>
        </article>
      </Container>
    </PageShell>
  )
}

function H2({ id, children }: { id: string; children: ReactNode }) {
  return <h2 id={id}>{children}</h2>
}

function Row({ name, children }: { name: string; children: ReactNode }) {
  return <tr><td><code>{name}</code></td><td>{children}</td></tr>
}
