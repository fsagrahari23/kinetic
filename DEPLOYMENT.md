# 🌍 Deployment Guide — GPU Share Hub (Worldwide Access)

## Architecture 
```
User (anywhere) ──→ Vercel (frontend) ──→ Railway (backend + PostgreSQL)
                                                 │
GPU Host (anywhere) ──→ outbound HTTPS heartbeat ┘   (machine-key authenticated)
                               │
                    Cloudflare Tunnel (public HTTPS)
                               │
                    Jupyter container on host machine
                               │
User accesses Jupyter ────────→ Public URL (no Tailscale needed for renter)
```

> [!IMPORTANT]
> Neither renters nor hosts need Tailscale. Hosts only make outbound HTTPS requests to the backend.
> Cloudflare Tunnel makes each Jupyter session reachable via a secure HTTPS URL.

---

## Phase 1: Deploy the Backend to Railway

Railway gives you a free PostgreSQL database and a public HTTPS URL.

### Step 1: Sign up and install Railway CLI
```bash
# Install Railway CLI
npm install -g @railway/cli
railway login
```

### Step 2: Create a new Railway project
Go to https://railway.app → New Project → Empty Project

### Step 3: Add PostgreSQL
In Railway dashboard → New Service → Database → PostgreSQL
Copy the `DATABASE_URL` from the Variables tab.

### Step 4: Deploy the API
In Railway set the service's **Root Directory** to `apps/api` (or deploy from that folder):
```bash
cd apps/api

# Initialize Railway project
railway init

# Set environment variables in Railway dashboard:
# KINETIC_ENV = production
# DATABASE_URL = (from PostgreSQL service)
# JWT_SECRET_KEY = (python -c "import secrets; print(secrets.token_urlsafe(48))")
# ADMIN_EMAIL = you@example.org
# ADMIN_PASSWORD = (a strong password, 12+ characters)
# CORS_ORIGINS = https://your-frontend.vercel.app
# BACKEND_PUBLIC_URL = https://your-app.railway.app  (Railway gives you this)

# Deploy
railway up
```

### Step 5: Add a Procfile to the backend
Create `apps/api/Procfile`:
```
web: uvicorn main:app --host 0.0.0.0 --port $PORT
```

### Step 6: PostgreSQL URL
Paste Railway's `DATABASE_URL` as is. `postgres://` and `postgresql://` URLs both work; the
backend selects the psycopg 3 driver itself.

### Step 7 (optional): scale out with a worker and Redis
One `web` service is a complete server: it applies migrations and runs the scheduler. To run
more than one API instance:

1. Add a **Redis** service and set `REDIS_URL` on the API, so rate limits are shared.
2. Add a second service from the same repo with the start command
   `python -m kinetic_api.worker` (same variables as the API, no port).
3. On the API set `RUN_SCHEDULER_IN_API=false`. Migrations stay safe to run from every
   instance (they take a database lock), or set `RUN_MIGRATIONS_ON_STARTUP=false` and run
   `python -m kinetic_api.cli migrate` as a pre-deploy command.

The repository's `docker-compose.yml` is this layout on one machine.

---

## Phase 2: Deploy the Frontend to Vercel

Vercel is free and deploys Next.js in seconds.

### Step 1: Sign up and install Vercel CLI
```bash
npm install -g vercel
vercel login
```

### Step 2: Deploy
The web app is an npm workspace that imports `packages/ui` and `packages/api-client`, so deploy from the
repository root and point Vercel at the `apps/web` folder:

```bash
# From the repository root. In the Vercel project settings set:
#   Root Directory           = apps/web
#   NEXT_PUBLIC_BACKEND_URL  = https://your-app.railway.app
vercel --prod
```

Vercel gives you a public URL like `https://your-frontend.vercel.app`. Add it to the backend's `CORS_ORIGINS`.

---

## Phase 3: Solve the Jupyter Access Problem

> [!IMPORTANT]
> This is the key challenge: The GPU host is behind NAT. 
> The renter (anywhere in world) needs to access Jupyter on the host.
> Hosts reach the backend with outbound heartbeats, but renters still need a way in.
> 
> **Solution: Cloudflare Tunnel** — creates a public HTTPS URL for the Jupyter container.
> Free, no port forwarding, no static IP needed.

### How it works
When the host agent starts a Jupyter container, it ALSO runs:
```bash
cloudflared tunnel --url http://localhost:8888
```
This creates a URL like `https://random-words.trycloudflare.com` that anyone can open.
The host agent sends this URL back to the backend, which returns it to the renter.

---

## Phase 4: Update Host Agent for Cloudflare Tunnel

The updated agent already handles this — when Jupyter starts, it also:
1. Downloads `cloudflared` (Cloudflare's tunnel binary)
2. Starts a quick tunnel (`--url` mode — no account needed)
3. Parses the public URL from the output
4. Returns it to the backend

No account needed for quick tunnels (free, works for hours).

---

## Phase 5: Machine Enrollment

There is no shared network key. Each provider either:
- signs in to the **desktop app** and clicks **Register this machine** (the app creates the
  enrollment token with the user's session, so there is nothing to copy), or
- on a headless Linux server, signs in to the website, opens **Share your GPU**, creates a
  one-time install command (valid for 60 minutes by default) and runs it.

The agent exchanges the token for its own machine key and uses it on every
heartbeat. Deactivating a user (desktop app → Users) also locks out their machines.

Tailscale is optional and provider-side only; see [TAILSCALE_SETUP.md](TAILSCALE_SETUP.md).

---

## Complete Environment Variables Reference

### Railway Backend
| Variable | Value | Purpose |
|---|---|---|
| `KINETIC_ENV` | `production` | Refuse to start with missing/weak secrets |
| `DATABASE_URL` | `postgresql://user:pass@host/db` | PostgreSQL connection |
| `JWT_SECRET_KEY` | 48+ random characters | Signs login tokens |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | your choice | First admin account |
| `CORS_ORIGINS` | `https://your-frontend.vercel.app` | Browser origins allowed to call the API |
| `BACKEND_PUBLIC_URL` | `https://your-app.railway.app` | Used in install scripts |
| `PORT` | Set by Railway automatically | HTTP port |
| `REDIS_URL` | from a Redis service (optional) | Shared rate limits when running several API instances |
| `RUN_SCHEDULER_IN_API` | `false` only with a worker service | Who runs the scheduler |

### Vercel Frontend
| Variable | Value | Purpose |
|---|---|---|
| `NEXT_PUBLIC_BACKEND_URL` | `https://your-app.railway.app` | API calls from browser |
| `NEXT_PUBLIC_RELEASES_URL` | `https://github.com/<org>/<repo>/releases/latest` | Desktop app download links |
| `NEXT_PUBLIC_REPO_URL` | `https://github.com/<org>/<repo>` | Source link in the footer |

---

## Final User Flow (After Deployment)

### Admin
1. Install the desktop app, sign in with `https://your-app.railway.app` and the admin account
2. Choose **Manage only** if this computer has no NVIDIA GPU
3. Add your community's accounts under **Users** and set their quotas ✅

### GPU Host (your friend, or anyone worldwide)
1. Install the desktop app (download link on `https://your-frontend.vercel.app/host`)
2. Sign in, let setup check the computer, click **Register this machine**, choose what to share
3. Machine appears on the platform, linked to your account ✅

### GPU Renter (anyone in the world)
1. Visit `https://your-frontend.vercel.app` and sign in
2. Open **Rent a GPU**, pick a preset or set GPU memory, CPU and RAM
3. Watch the session page go *Reserved → Starting → Ready*
4. Click **Open JupyterLab**: full JupyterLab in the browser, GPU-accelerated ✅

---

## Cost Estimate

| Service | Free Tier | Cost After Free |
|---|---|---|
| **Vercel** (frontend) | Unlimited deployments | $0/month for hobby |
| **Railway** (backend) | $5 credit/month | ~$5-10/month |
| **PostgreSQL** (Railway) | 1GB included | Included |
| **Cloudflare Tunnel** | Unlimited (quick tunnels) | $0 |

**Total: ~$0-10/month** for a fully functional worldwide GPU sharing platform.

---

## Quick Start Commands

```bash
# 1. Install CLIs
npm install -g @railway/cli vercel

# 2. Deploy backend
cd apps/api
railway login && railway init && railway up

# 3. Deploy the web app from the repo root (Root Directory = apps/web and
#    NEXT_PUBLIC_BACKEND_URL set in the Vercel dashboard)
vercel --prod
```
