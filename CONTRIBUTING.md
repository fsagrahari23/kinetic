# Contributing to Kinetic

Thanks for helping build community GPU sharing. This guide gets you from a
fresh clone to a running stack and a merged pull request.

## Project layout

Kinetic is a monorepo: every deployable app lives in `apps/`, shared code in `packages/`.
npm workspaces link them (one `package-lock.json` at the root) and [Turborepo](https://turborepo.dev)
runs tasks across them in dependency order. The two Python apps have a small `package.json`
that only exposes their tasks (`test`, `dev`, …); their dependencies stay in `pyproject.toml`
/ `requirements.txt`. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how the code is organised.

| Folder | What it is | Stack |
|---|---|---|
| `apps/api/` | API: accounts, quotas, matching renters to machines | FastAPI, SQLAlchemy, Alembic |
| `apps/web/` | Website: rent a GPU, sessions, account, docs, headless host setup | Next.js 16, TanStack Query, Tailwind 4 |
| `apps/agent/` | Daemon on each GPU machine: runs containers, opens tunnels | Python, Flask, Docker SDK (`kinetic_agent/` package) |
| `apps/desktop/` | Desktop app: machine setup and sharing, plus user and cluster management for admins | Electron, React, TypeScript, Vite |
| `packages/ui/` | Shared design system used by both apps | Radix, Tailwind 4 tokens |
| `packages/api-client/` | API types generated from the backend's OpenAPI schema, plus shared helpers | openapi-typescript, openapi-fetch |
| `images/jupyter/` | Jupyter + CUDA image renters get | Dockerfile |

## Run it locally

### Everything except the agent, with Docker

```bash
cp .env.example .env          # set POSTGRES_PASSWORD and JWT_SECRET_KEY
docker compose up --build
```

- Web app: http://localhost:3000
- API: http://localhost:8000 (interactive docs at `/docs`)
- The first start prints a generated admin password in the migrate job's log
  (`docker compose logs migrate`), unless you set `ADMIN_PASSWORD` in `.env`.
- Services: `db` (PostgreSQL), `redis`, `migrate` (runs once), `apps/api`, `worker`
  (the scheduler) and `apps/web`. `docker compose logs -f worker` shows maintenance passes.

### Or run each part by hand

```bash
# Once, at the repo root
npm install                                  # every JS workspace + Turborepo
python -m venv .venv && source .venv/bin/activate
npm run setup:python                         # API (editable, with test deps) + agent requirements

# API, against the PostgreSQL from compose
docker compose up -d db
cp apps/api/.env.example apps/api/.env       # put POSTGRES_PASSWORD from the root .env into DATABASE_URL
npm run dev:api        # http://localhost:8000; one process also migrates and runs the scheduler

npm run dev:web        # http://localhost:3000
npm run dev:desktop    # Electron window with hot reload
```

Copy `apps/web/.env.example` to `apps/web/.env.local` and `apps/desktop/.env.example`
to `apps/desktop/.env` if you need to change the defaults.

### First run of the desktop app

The desktop app is where admins manage the cluster and where providers share a machine:

1. Sign in with the server address (`http://localhost:8000`) and the admin account
   printed in the backend log.
2. Setup checks the GPU, Docker and Python and can install the agent's Python packages.
   On a computer without an NVIDIA GPU (most laptops, every Mac) choose **Manage only**.
3. **Register this machine**, then choose how much GPU memory, CPU and RAM to share.
4. **Users** creates accounts for your community; **Pods** and **Cluster** show what is running.

### Connect a GPU machine

The easiest way is the desktop app (above). For a headless Linux machine:

1. Sign in to the web app, open **Share your GPU** and click **Create install command**.
2. On the GPU machine (Linux with Docker + NVIDIA Container Toolkit), either run that
   command or, from a checkout:

   ```bash
   cd apps/agent
   pip install -r requirements.txt
   KINETIC_ENROLL_TOKEN=ket_... BACKEND_URL=http://localhost:8000 python agent.py
   ```

## Tests and checks

Run these before opening a pull request:

```bash
npm run check          # everything: typecheck, lint, Python tests, builds (Turborepo, repo root)

# or one piece at a time
npx turbo run test --filter=@kinetic/api     # API tests (SQLite, no setup)
npx turbo run build --filter=@kinetic/web    # one app and what it depends on
cd apps/api && TEST_DATABASE_URL=postgresql://kinetic:<pw>@localhost:5432/kinetic_test pytest   # API on PostgreSQL (wipes that DB)
```

Changed the API? Regenerate the shared types and commit them (CI checks this). Run it
at the repo root with the Python virtualenv active:

```bash
npm run api:generate
```

Changed a screen shown on the landing page? Re-capture the screenshots in
`apps/web/public/screenshots` (builds the apps, starts a throwaway API and website with demo
data, then stops them; nothing touches your database):

```bash
npm run screenshots    # set PYTHON=... to pick the interpreter with the API's dependencies
```

Changed `apps/api/kinetic_api/models.py`? Add a migration:

```bash
cd apps/api && alembic revision --autogenerate -m "describe the change"
```

New endpoints need tests in `apps/api/tests/`. Anything touching auth, machine
keys, session ownership or the agent's local API needs a test in
`apps/api/tests/test_security.py` showing that the attack it prevents fails.

## Pull requests

- Keep each PR to one change; open an issue first for large features.
- Describe what changed, why, and how you tested it.
- Never commit secrets: `.env`, `machine_key.txt`, `agent_secret.txt`,
  `host_config.json` and `.kinetic_dev_secret` are git-ignored for a reason.
- Security issues go through [SECURITY.md](SECURITY.md), not public issues.

## Good first areas

See the roadmap in the README. Areas where help is especially welcome:
hard VRAM isolation (HAMi-core / MPS), multi-GPU support, persistent session storage,
end-to-end tests (Playwright for the web app and the desktop app), translations, and docs.

By contributing you agree your work is released under the [MIT License](LICENSE)
and that you'll follow the [Code of Conduct](CODE_OF_CONDUCT.md).
