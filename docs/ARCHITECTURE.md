# Architecture

Kinetic has four parts:

| Part | Folder | Runs on |
|---|---|---|
| API | `apps/api/kinetic_api` | the hub server |
| Web app | `apps/web/` | the renter's browser (renting, sessions, account, docs) |
| Host agent | `apps/agent/kinetic_agent` | each GPU machine |
| Desktop app | `apps/desktop/` | providers' GPU machines (wraps the agent) and admins' computers (manage only) |

It is a monorepo. Deployable apps are in `apps/`, shared code in `packages/`:

| Workspace | Folder | Depends on |
|---|---|---|
| `@kinetic/api` | `apps/api` | (Python) reads `apps/agent` and `images/jupyter` to serve the agent bundle |
| `@kinetic/agent` | `apps/agent` | (Python) |
| `@kinetic/web` | `apps/web` | `@kinetic/ui`, `@kinetic/api-client` |
| `@kinetic/desktop` | `apps/desktop` | `@kinetic/ui`, `@kinetic/api-client`; bundles `apps/agent` |
| `@kinetic/ui` | `packages/ui` | design system, including the sharing-hours editor |
| `@kinetic/api-client` | `packages/api-client` | types generated from `@kinetic/api`'s OpenAPI schema |

npm workspaces link the packages; `turbo.json` defines the tasks (`build`, `typecheck`,
`lint`, `test`, `dev`) and Turborepo runs them in dependency order with caching. The Python
apps' `package.json` files only expose their tasks; Python dependencies stay in
`pyproject.toml` / `requirements.txt`. Docker images build from the repo root
(`apps/api/Dockerfile`, `apps/web/Dockerfile`) because they need files from several folders.

```
 Renter browser ──HTTPS──► API ◄──HTTPS heartbeat (machine key)── Host agent ──► Docker + GPU
        │                   │                                         │
        └──── Cloudflare tunnel (HTTPS) ──────────────────────────────┘  Jupyter session
```

The API never connects to agents. Agents poll it every few seconds; the
heartbeat response tells them which sessions to start and stop.

---

## Backend (`apps/api/kinetic_api`)

### Layers

A request passes through these layers, and each only talks to the one below it:

```
middleware/      request ID, access log, security headers           (every request)
api/guards.py    who may call the route: CurrentUser / AdminUser / CurrentMachine
dto/ + pipes.py  validate and normalise the input (Pydantic)
api/routers/     thin HTTP layer: DTO in → service call → DTO out
services/        business rules; no FastAPI imports; raise core.exceptions
uow.py           one transaction + the repositories that share it
repositories/    every database query lives here
models.py        SQLAlchemy tables
```

| Folder / file | Responsibility |
|---|---|
| `core/config.py` | Settings from the environment. Refuses insecure secrets in production. |
| `core/security.py` | Password hashing, JWTs, random tokens. Pure functions. |
| `core/exceptions.py` | Domain errors (`NotFoundError`, `ConflictError`, …). Each has an HTTP status and a stable `code`. |
| `core/logging.py` | Log format; every line carries the request ID. |
| `pipes.py` | Reusable validated types: `Email` (normalised), `VramGb`, `SessionUrl`, `JobIdPath`, … |
| `dto/` | Request and response models, one module per feature. They define the public API and the generated TypeScript types. |
| `api/deps.py` | Builds repositories and services for each request (dependency injection). |
| `api/presenters.py` | Turns entities into response DTOs. |
| `api/error_handlers.py` | Every error becomes `{"detail", "code", "request_id"}`. Unexpected errors are logged, never shown to the client. |
| `services/job_lifecycle.py` | The session state machine. |
| `services/capacity.py` | Free-capacity accounting and the placement strategy. |
| `services/scheduler.py` | Background maintenance (timeouts, lost machines, idle sessions). |
| `services/usage_service.py` | Usage accounting: hours rented and served, from `running_at` to `ended_at` (set by the state machine). Basis for credits and reputation. |
| `services/access.py` | Who may use whose machines. `can_use(renter, owner)`: admins, the owner, anyone when the owner is Public, and the people the owner added (`users.created_by`) when Private. Applied to `GET /machines` and `/rent` before placement. |
| `services/availability.py` | Sharing hours: weekly windows in the provider's time zone (overnight windows, DST via zoneinfo). Placement skips closed machines; the scheduler stops sessions when a window ends if `on_end` is `stop`. |
| `services/credit_service.py` | Optional credits: append-only ledger (`credit_entries`), welcome balance, rent check, per-session settlement run by the scheduler (idempotent via unique indexes). |
| `db_migrate.py` + `migrations/` | Alembic migrations (under an advisory lock, so concurrent starts take turns). |
| `maintenance.py` | Setup (migrations + first admin) and one scheduler pass, shared by the API, worker and CLI. |
| `worker.py` | `python -m kinetic_api.worker`: the scheduler as its own process, with a healthcheck. |
| `cli.py` | `python -m kinetic_api.cli migrate`: setup as a one-shot job. |
| `core/locks.py` | PostgreSQL advisory locks (no-ops on SQLite). |
| `core/rate_limit.py` + `core/redis.py` | Sliding-window rate limits: in memory, or in Redis when `REDIS_URL` is set. |
| `app.py` | Application factory: middleware, error handlers, routers, startup. |

### Processes

```
                    ┌─────────────┐
 migrate (once) ───►│             │◄─── backend: uvicorn × API_WORKERS ───► redis (rate limits)
                    │ PostgreSQL  │
 worker ───────────►│             │
 (scheduler pass    └─────────────┘
  every 30 s)
```

| Process | Command | Does |
|---|---|---|
| `migrate` | `python -m kinetic_api.cli migrate` | Applies migrations, creates the first admin, exits. |
| `apps/api` | `uvicorn main:app` | Serves the API. Stateless: any process can answer any request. |
| `worker` | `python -m kinetic_api.worker` | Scheduler passes: provisioning timeouts, lost machines, idle and max-age stops, credit stops and settlement, token cleanup. |

`uvicorn main:app` alone is also a complete server: with the defaults
(`RUN_MIGRATIONS_ON_STARTUP`, `RUN_SCHEDULER_IN_API`) it migrates and runs the
scheduler in-process. docker compose turns both off for the API.

**Why this is safe to scale:**

- Migrations and admin creation take a PostgreSQL advisory lock, so replicas
  starting together take turns.
- A scheduler pass runs only if it gets the `kinetic:scheduler` lock, so a
  second worker (or an API that still runs the scheduler) skips instead of
  stopping or settling a session twice. Settlement is also idempotent through
  unique indexes.
- Rate-limit counters live in Redis when `REDIS_URL` is set, so the limit is
  per cluster, not per process. If Redis is down, requests are allowed and a
  warning is logged.

**Why there is no message queue:** agents pull work through their heartbeat,
so nothing has to be pushed to them, and the only background work (the
scheduler) is periodic, not a stream of tasks. Celery or RabbitMQ would add a
service without removing any. If push delivery or per-event tasks (emails,
webhooks) are added later, Redis is already in the stack to carry them.

### Design rules

- **Services don't know about HTTP.** They take plain values or DTOs and raise
  `core.exceptions`, so they can be unit-tested and reused (the scheduler uses
  the same services as the routes).
- **Only repositories query; only services commit.** Routers never touch the session.
- **Dependencies come in through constructors** (`SessionService(uow, capacity,
  lifecycle, placement, …, clock)`), including the clock, so tests can swap them.
- **Extend by adding, not editing:** a new session state is a new row in
  `TRANSITIONS`; a new placement policy is a new class implementing
  `PlacementStrategy`.
- **Authorisation of a resource is a domain rule.** Guards check *who* is
  calling; services check *whether they own* the session they ask about, and
  answer "not found" for other people's sessions so IDs can't be probed.

### Session state machine

```
pending ──► provisioning ──► running ──► stopping ──► stopped
   │              │             │            │
   └──────────────┴─────────────┴────────────┴──► failed
```

| State | Meaning | Holds capacity |
|---|---|---|
| `pending` | Reserved on a machine; agent hasn't picked it up | yes |
| `provisioning` | Agent is starting the container and tunnel | yes |
| `running` | Jupyter is reachable at `jupyter_url` | yes |
| `stopping` | Stop requested; agent tears it down on its next heartbeat | yes |
| `stopped` / `failed` | Over (failed sessions carry `error_message`) | no |

A user can have one session in `pending`/`provisioning`/`running` at a time.
A partial unique index enforces this in the database, so two simultaneous
`/rent` calls can't both succeed.

### Capacity

`free = what the provider shares − what sessions on that machine hold`

It's computed from the jobs table every time and never adjusted by hand. The
agent's own "free VRAM" number is informational only: it already excludes
running sessions, and mixing it in caused double counting before.
`/rent` row-locks candidate machines (`SELECT … FOR UPDATE` on PostgreSQL) and
picks one with `BestFitPlacement`.

### Adding an endpoint

1. Request/response models in `dto/<feature>.py` (reuse types from `pipes.py`).
2. Logic in a service method; add repository queries if needed.
3. A thin route in `api/routers/<feature>.py` with `response_model=` and a guard.
4. Tests: unit tests for the service and an HTTP test in `apps/api/tests/`.
5. `npm run api:generate` at the repo root to update the TypeScript types.

### Changing the database

```bash
cd apps/api
# edit kinetic_api/models.py, then:
alembic revision --autogenerate -m "add machine region"
# review the generated file in kinetic_api/migrations/versions/, then:
pytest tests/test_migrations.py
```

Migrations run automatically when the API starts. Databases created by
versions before Alembic are detected and upgraded in place.

---

## Host agent (`apps/agent/kinetic_agent`)

| Module | Responsibility |
|---|---|
| `settings.py` | Environment, paths, limits |
| `credentials.py` | Machine ID/key, enrollment, `BackendClient` (all calls to the API) |
| `provider_config.py` | How much VRAM/CPU/RAM is shared (`host_config.json`) |
| `hardware.py` | GPU (NVML), CPU and RAM detection and telemetry |
| `sessions.py` | Capacity checks, hardened container launch, teardown |
| `metrics.py` | Per-container CPU/RAM/VRAM measurement |
| `tunnel.py` | Cloudflare quick tunnels |
| `heartbeat.py` | Reports capacity; starts and stops sessions from the response |
| `watchdog.py` | Enforces per-container limits; protects host temperature and RAM |
| `api.py` | Local control API for the desktop app (loopback, secret, no CORS) |
| `state.py` | Thread-safe state shared by the above |
| `main.py` | Startup: config, enrollment, background threads, local API |

`agent.py` at the folder root is only the entry point. Providers get the whole
folder as `GET /static/agent.tar.gz`; the install scripts download and unpack it.

---

## Frontends

Who uses what:

| Person | Uses | For |
|---|---|---|
| Renter | Web app | Rent a GPU, open JupyterLab, stop sessions, change password |
| Provider | Desktop app | Check the computer, register it, set sharing limits, watch pods and usage |
| Admin | Desktop app | Everything a provider can do, plus users, quotas and the whole cluster |
| Provider without a desktop | Web app (Share your GPU) | One-time install command for a headless Linux server |

### Shared packages

- `packages/api-client`: `schema.d.ts` is generated from the backend's OpenAPI schema
  (`npm run api:generate` at the repo root); CI fails if it is out of date. It also exports
  shared helpers (`ApiError`, `unwrap`, `errorMessage`, session-state sets).
- `packages/ui`: Radix-based components and Tailwind 4 design tokens (`--k-*`), with dark mode.
  Both apps import it as TypeScript source.

### Web app (`apps/web/`)

- **State:** server data through TanStack Query hooks in `src/hooks/` (`useMe`, `useRent`,
  `useSession`, …); no global store. Query keys live in `hooks/query-keys.ts`.
- **Auth (backend-for-frontend):** `/api/auth/login` stores the JWT in an httpOnly
  `kinetic_session` cookie. The browser calls `/api/...`, and `app/api/[...path]/route.ts`
  forwards an allowlist of routes to the API with the token attached, so page scripts never
  see the token. The proxy uses `BACKEND_INTERNAL_URL` when set (for example inside docker compose).
- **Route protection:** `src/proxy.ts` redirects signed-out visitors away from `/dashboard`,
  `/rent`, `/sessions`, `/account` and `/jupyter`.
- Marketing and docs pages are server components; interactive pages are client components.

### Desktop app (`apps/desktop/`)

```
Renderer (React, sandboxed)          Main process (Node)                    Outside
  screens/ + hooks/ (TanStack Query)
        │  window.kinetic.*  ──IPC──►  ipc.js ─► lib/backend.js ──HTTPS──►  Kinetic API
        │  (preload.js)                       ─► lib/agent.js   ──HTTP───►  agent on 127.0.0.1:9000
        │                                     ─► lib/diagnostics.js ────►  nvidia-smi, docker, python
```

- **The renderer holds no secrets.** The sign-in token is encrypted with Electron
  `safeStorage` (OS keychain) in the main process. The renderer's typed API client
  (`src/lib/api.ts`) uses openapi-fetch with a `fetch` that goes over IPC, and the main
  process only forwards an allowlist of method + path pairs (`lib/backend.js`).
- **Window hardening:** `contextIsolation`, `sandbox`, no navigation away from the app,
  external links open in the browser, and a Content Security Policy added at build time.
- **First run:** sign in → setup checks (GPU, Docker, GPU in Docker, Python) → register this
  machine (the app creates an enrollment token with the user's session and the agent exchanges
  it for a machine key) → choose sharing limits. Admins without a GPU choose *Manage only*.
- **Screens:** Overview (live GPU/CPU/RAM and renter usage), Pods (sessions on this machine, logs,
  stop), Users and Cluster (admins only), Settings (server, sharing limits, background, start at
  login, notifications, updates).
- **State:** `state/app-state.tsx` (React Context) holds the signed-in user and settings;
  `state/navigation.tsx` the current screen; everything from the API or agent is TanStack Query.
- **Desktop integration:** single instance, tray icon (closing the window keeps sharing),
  start at login, notifications when a session starts or the machine goes offline, and
  electron-updater (active only when a publish target is configured).
- The agent runs from a private virtualenv in the app's data folder, so it doesn't touch the
  system Python.
