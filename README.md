# ⚡ gpuShare (Kinetic)

### *Decentralized Peer-to-Peer GPU Slicing & Compute Sharing Platform*

[![FastAPI](https://img.shields.io/badge/Backend-FastAPI-009688?style=for-the-badge&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![Next.js](https://img.shields.io/badge/Frontend-Next.js%2016-black?style=for-the-badge&logo=next.js&logoColor=white)](https://nextjs.org/)
[![Docker](https://img.shields.io/badge/Compute-Docker%20%2B%20CUDA%2012-2496ED?style=for-the-badge&logo=docker&logoColor=white)](https://www.docker.com/)
[![Tailscale](https://img.shields.io/badge/Mesh%20Network-Tailscale-24292e?style=for-the-badge&logo=tailscale&logoColor=white)](https://tailscale.com/)
[![Cloudflare](https://img.shields.io/badge/Tunnels-Cloudflare-F38020?style=for-the-badge&logo=cloudflare&logoColor=white)](https://www.cloudflare.com/)
[![Electron](https://img.shields.io/badge/Provider%20App-Electron-47848F?style=for-the-badge&logo=electron&logoColor=white)](https://www.electronjs.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=for-the-badge)](LICENSE)

---

## 📖 Table of Contents

- [Overview](#-overview)
- [The Problem We Solve](#-the-problem-we-solve)
- [Key Features](#-key-features)
- [System Architecture](#-system-architecture)
- [How Software-Defined GPU Slicing Works](#-how-software-defined-gpu-slicing-works)
- [Networking: Control Plane vs. Data Plane](#-networking-control-plane-vs-data-plane)
- [Repository Structure](#-repository-structure)
- [Quick Start Guide](#-quick-start-guide)
  - [Prerequisites](#prerequisites)
  - [1. Backend Setup](#1-backend-setup)
  - [2. Frontend Setup](#2-frontend-setup)
  - [3. Host Agent Setup (GPU Provider)](#3-host-agent-setup-gpu-provider)
  - [4. Provider Desktop App (Electron GUI)](#4-provider-desktop-app-electron-gui)
- [User Walkthrough](#-user-walkthrough)
  - [For GPU Renters](#for-gpu-renters)
  - [For GPU Providers](#for-gpu-providers)
- [Hardware Safety & Watchdog System](#-hardware-safety--watchdog-system)
- [Configuration & Environment Variables](#-configuration--environment-variables)
- [Production Deployment](#-production-deployment)
- [Roadmap](#-roadmap)
- [Contributing](#-contributing)
- [License](#-license)

---

## 🌟 Overview

**gpuShare** (also known as **Kinetic**) is an open-source, decentralized compute platform that connects individuals who have idle consumer GPUs (NVIDIA RTX 3060/3080/4090, etc.) with developers, students, and researchers who need affordable, on-demand GPU acceleration for AI/ML workloads.

Instead of paying exorbitant hourly fees to centralized cloud providers, users can rent fractional GPU resources on-demand. Through **user-space GPU memory slicing**, **Docker containerization**, **Tailscale private mesh networking**, and **ephemeral Cloudflare tunnels**, gpuShare turns any gaming PC or workstation into a secure, multi-tenant GPU cloud node—without requiring public IP addresses, router port-forwarding, or expensive enterprise server hardware (such as NVIDIA A100/H100 with hardware MIG).

```
   ┌────────────────────────────────────────────────────────┐
   │                  gpuShare Ecosystem                    │
   ├──────────────────┬─────────────────┬───────────────────┤
   │  Renter Web Hub  │  Central Match  │  Host Node Daemon │
   │ (Next.js 16 UI)  │ (FastAPI + SQL) │ (Docker + Cgroups)│
   └─────────┬────────┴────────┬────────┴─────────┬─────────┘
             │                 │                  │
             └──────────────► ◄┴──────────────────┘
                 Tailscale Mesh + Cloudflare HTTPS
```

---

## 💡 The Problem We Solve

| Challenge | Traditional Cloud (AWS / GCP / RunPod) | The gpuShare Solution |
| :--- | :--- | :--- |
| **Cost & Minimums** | Expensive hourly pricing ($2–$4+/hr), costly bandwidth egress, and steep entry barriers. | Peer-to-peer pricing utilizing idle consumer hardware; pay only for what you need. |
| **Idle Consumer Hardware** | Millions of consumer RTX GPUs sit idle 80–90% of the day with no simple way to share or monetize them. | 1-command host onboarding lets any GPU owner share excess compute safely. |
| **Slicing Restrictions** | NVIDIA restricts hardware GPU slicing (MIG / vGPU) to enterprise cards (A100/H100). Consumer cards cannot be partitioned natively. | **Software-Defined Slicing**: Dynamic user-space PyTorch & TensorFlow memory capping via `sitecustomize.py`. |
| **NAT & Firewall Obstacles** | Residential internet connections are stuck behind CGNAT/NAT firewalls with dynamic IPs; opening ports exposes homes to cyber threats. | **Zero-Config Networking**: outbound, machine-key-authenticated heartbeats for the control plane + Cloudflare Quick Tunnels for public HTTPS access. |

---

## 🚀 Key Features

- **🔐 JWT Authentication & User Quota Governance**:
  Secure authentication powered by bcrypt password hashing and JSON Web Tokens (JWT). Cluster administrators can enforce individual VRAM, CPU, and RAM quotas per user, limit users to one active session at a time, and monitor institutional usage.
- **👥 Providers Manage Their Own People (Public or Private)**:
  Providers create their account in the desktop app and choose **Public** (anyone on the cluster can rent their machines) or **Private** (only the people they add can). They add people with per-person quotas; those people sign in on the website and can also use other providers' public machines. Website sign-ups use public machines only.
- **⚡ Software-Defined GPU Slicing**:
  Enforces fractional VRAM allocations (e.g., 2 GB, 4 GB, 8 GB) on consumer cards without hardware vGPU support. Dynamically intercepts PyTorch and TensorFlow memory allocators and actively monitors processes.
- **🔒 Multi-Tenant Resource Caps**:
  Enforces strict CPU core allocations and system RAM limits using Docker cgroups, preventing noisy-neighbor issues.
- **🌐 Zero-Config Networking**:
  - **Control Plane**: provider nodes poll the hub over outbound HTTPS with their own machine key, so they work behind NAT and firewalls with no inbound ports. Tailscale is optional.
  - **Data Plane**: Cloudflare Quick Tunnels expose running JupyterLab sessions over secure, ephemeral HTTPS URLs (`https://*.trycloudflare.com`). **The renter does not need to install Tailscale or any client software!**
- **🛡️ Hardware Safeguards & Watchdog**:
  Built-in watchdog daemon automatically pauses workloads and cools down the host if GPU temperatures exceed safe operating limits (88°C) or host system RAM exceeds 96%.
- **📦 Pre-Configured ML Environment**:
  Containers spin up with an optimized image containing **CUDA 12.1**, **cuDNN 8**, **Python 3.11**, **PyTorch**, **TorchVision**, **JupyterLab**, **Transformers**, **HuggingFace Hub**, and **Accelerate**.
- **💻 Desktop App for Providers and Admins**:
  **Kinetic Provider** (Electron + React + TypeScript) walks you through first-run setup (GPU, Docker and Python checks, registering the machine, choosing what to share), then shows live GPU/CPU/RAM usage, the pods running on your machine with their logs, and runs quietly in the tray. Admins use the same app to manage users, quotas and the whole cluster.
- **⚡ One-Liner Host Setup**:
  Dynamic installer scripts for Linux (`curl -sSL ... | bash`) and Windows (`irm ... | iex`) that automatically install dependencies, join the mesh network, and run the provider agent.

---

## 🏗️ System Architecture

gpuShare decouples the **Control Plane** (orchestration, matchmaking, heartbeats) from the **Data Plane** (user workloads, compute execution, interactive web IDE).

```mermaid
flowchart TD
    subgraph Renters["🧑‍💻 Renter (Anywhere in the World)"]
        Browser["Web Browser\n(Standard HTTPS)"]
    end

    subgraph Hub["☁️ Central Hub (Cloud / Railway)"]
        Frontend["Next.js 16 Web Hub\n(Vercel / Port 3000)"]
        Backend["FastAPI Matchmaker\n(Railway / Port 8000)"]
        Database[("PostgreSQL\n(State & Jobs)")]
        Frontend -->|REST API| Backend
        Backend <--> Database
    end

    subgraph Mesh["🔐 Tailscale Overlay Network"]
        Tailnet["Private WireGuard Tailnet (100.x.x.x)"]
    end

    subgraph Host["🖥️ GPU Host Machine (Provider Behind NAT)"]
        HostAgent["Host Agent (Python Daemon)\n(Port 9000 Flask API)"]
        Watchdog["Hardware Watchdog\n(Temp & RAM Safeguards)"]
        ElectronApp["Electron Provider GUI\n(Telemetry Dashboard)"]
        
        subgraph DockerEnv["Docker Sandbox"]
            JupyterContainer["JupyterLab Workload Container\n(CUDA 12.1 + PyTorch)"]
            SlicingHook["sitecustomize.py\n(VRAM Memory Slicer)"]
            JupyterContainer --- SlicingHook
        end

        HostAgent -->|Docker Engine API| DockerEnv
        HostAgent --- Watchdog
        ElectronApp <-->|Local Telemetry| HostAgent
    end

    subgraph Gateway["🌍 Cloudflare Quick Tunnel"]
        CFTunnel["cloudflared\n(Public HTTPS Ingress)"]
    end

    %% Connections
    Backend <==>|Encrypted Heartbeats & Job Dispatch| Tailnet
    Tailnet <==>|Private 100.x IP| HostAgent
    
    DockerEnv -->|Exposes Local Port 8888| CFTunnel
    CFTunnel -->|Generates https://*.trycloudflare.com| Browser
    Browser -->|Request GPU| Frontend
```

### End-to-End Execution Flow

```mermaid
sequenceDiagram
    autonumber
    actor Renter as Renter (Browser)
    participant Hub as FastAPI Backend
    participant Agent as Host Agent (Worker)
    participant Docker as Docker & Slicer
    participant CF as Cloudflare Tunnel

    Note over Agent,Hub: Provider Registration
    Agent->>Hub: POST /heartbeat with machine key (Available VRAM, CPUs, RAM)
    Hub-->>Agent: 200 OK (Awaiting Jobs)

    Note over Renter,Hub: Allocation Request
    Renter->>Hub: POST /rent (Requires 4 GB VRAM, 2 CPUs, 8 GB RAM)
    Hub->>Hub: Matchmaker finds optimal online node & reserves capacity
    Hub-->>Renter: Returns Access Token

    Note over Renter,Agent: Workspace Initialization
    Renter->>Hub: POST /start-jupyter (with Token)
    Hub->>Agent: Dispatches Job in the heartbeat response
    Agent->>Docker: Spawns Docker Container with CPU/RAM cgroups
    Agent->>Docker: Injects sitecustomize.py (VRAM Memory Fraction)
    Agent->>CF: Runs cloudflared tunnel --url http://127.0.0.1:{port}
    CF-->>Agent: Generates https://xyz.trycloudflare.com
    Agent->>Hub: POST /complete-job (Status: Done, URL: https://xyz.trycloudflare.com)

    Note over Renter,Docker: Active Session
    Hub-->>Renter: Delivers Public JupyterLab HTTPS URL
    Renter->>CF: Connects to JupyterLab via Web Browser
    CF->>Docker: Proxies WebSockets & HTTP to Container
    Docker-->>Renter: GPU-accelerated PyTorch Notebook in Browser!
```

---

## 🔬 How Software-Defined GPU Slicing Works

NVIDIA hardware slicing (Multi-Instance GPU or MIG) is physically disabled on consumer GPUs like RTX 3060, 3080, 4070, and 4090. If two processes access the GPU simultaneously, one can allocate all available VRAM, causing out-of-memory (`OOM`) crashes for other jobs.

gpuShare solves this using a **two-layer software isolation model**:

```
 ┌─────────────────────────────────────────────────────────────┐
 │                Docker Container Sandbox                     │
 │                                                             │
 │   PYTHONPATH = /gpushare_mount                              │
 │   GPUSHARE_VRAM_GB = 4.0                                    │
 │                                                             │
 │   ┌─────────────────────────────────────────────────────┐   │
 │   │                   sitecustomize.py                  │   │
 │   │  1. Intercepts `import torch` & `import tensorflow` │   │
 │   │  2. Calls torch.cuda.set_per_process_memory_fraction│   │
 │   │  3. Sets tf.config.LogicalDeviceConfiguration       │   │
 │   │  4. Runs sub-second memory polling thread           │   │
 │   │  5. Emits telemetry to /tmp/gpushare_usage_<pid>.json│  │
 │   └─────────────────────────────────────────────────────┘   │
 │                              │                              │
 │   ┌──────────────────────────▼──────────────────────────┐   │
 │   │             User Python / Jupyter Process           │   │
 │   │  Allocates tensors safely within capped memory space│   │
 │   └─────────────────────────────────────────────────────┘   │
 └─────────────────────────────────────────────────────────────┘
                                │
               Enforced by Host Docker Daemon:
              --cpus=2.0  --memory=8g  --gpus=all
```

### 1. Transparent Python Runtime Hook
When the host agent spawns the Jupyter container, it mounts the host directory `apps/agent/gpushare_mount` into `/gpushare_mount` inside the container and sets:
```bash
PYTHONPATH=/gpushare_mount:$PYTHONPATH
GPUSHARE_VRAM_GB=4.0
```
Whenever any notebook kernel starts or a Python process executes, Python automatically loads `sitecustomize.py` before executing user code.

### 2. PyTorch & TensorFlow Interception
`sitecustomize.py` hooks the memory allocators:
- **PyTorch**:
  ```python
  total_mem = torch.cuda.get_device_properties(0).total_memory
  limit_bytes = vram_cap_gb * 1024 * 1024 * 1024
  fraction = min(1.0, limit_bytes / total_mem)
  torch.cuda.set_per_process_memory_fraction(fraction, 0)
  ```
- **TensorFlow**:
  ```python
  tf.config.set_logical_device_configuration(
      gpus[0],
      [tf.config.LogicalDeviceConfiguration(memory_limit=vram_cap_mb)]
  )
  ```

### 3. Active Limit Guard
A background watchdog thread checks `torch.cuda.memory_allocated()` every 500ms. If a process attempts to bypass CUDA allocations (e.g. via raw C++ extensions), the guard halts the offending process immediately:
```python
if allocated > limit_bytes:
    print("[Limit Guard] 🚨 Process exceeded GPU VRAM limit!", file=sys.stderr)
    os._exit(9)
```

### 4. Telemetry Reporting
The hook writes real-time process statistics to `/tmp/gpushare_usage_{pid}.json`, allowing the host agent and Electron dashboard to inspect exact per-process memory consumption without root privileges.

---

## 🌐 Networking: Control Plane vs. Data Plane

Connecting peer-to-peer machines across universities, offices, and home networks is notoriously difficult due to Carrier-Grade NAT (CGNAT) and strict firewalls. gpuShare uses a dual-network architecture to solve this:

```
  ┌───────────────────────────────────────────────────────────────────────────┐
  │                            CONTROL PLANE                                  │
  │                                                                           │
  │   FastAPI Hub ◄═════════════════════════════════════════► Host Agent      │
  │   (Railway Cloud)            Tailscale VPN Mesh             (Provider PC) │
  │                        Private WireGuard (100.x.x.x)                      │
  │   * Encrypted heartbeat telemetry                                         │
  │   * Node health monitoring                                                │
  │   * Job assignments & instant stop commands                               │
  │   * Zero ports opened on host router                                      │
  └───────────────────────────────────────────────────────────────────────────┘

  ┌───────────────────────────────────────────────────────────────────────────┐
  │                             DATA PLANE                                    │
  │                                                                           │
  │   Renter Browser ◄──────────────────────────────────────► JupyterLab Pod  │
  │   (Anywhere)           Cloudflare Quick Tunnel              (In Docker)   │
  │                     https://*.trycloudflare.com                           │
  │   * Standard HTTPS in any web browser                                     │
  │   * Renter does NOT need Tailscale or any installed apps                  │
  │   * Automatic SSL/TLS encryption                                          │
  │   * Ephemeral, terminates when pod stops                                  │
  └───────────────────────────────────────────────────────────────────────────┘
```

1. **Control Plane (authenticated HTTPS heartbeats)**:
   - Each host agent polls the backend every few seconds over outbound HTTPS — **no static IP**, **no port forwarding**, and the backend never connects into a provider's network.
   - Every machine is **enrolled** with a one-time token created by its owner and then authenticates with its own machine key. A machine only ever receives its own jobs.
   - Tailscale is **optional** and provider-side only: a provider who wants their node on their own tailnet sets their own `TAILSCALE_AUTHKEY`. The hub never distributes a shared key.
2. **Data Plane (Cloudflare Quick Tunnels)**:
   - When a Jupyter container is spawned, the host agent launches `cloudflared` to expose the local container port over an ephemeral HTTPS domain (e.g., `https://random-words.trycloudflare.com`).
   - The renter simply clicks the generated link in their browser and immediately gets full access to JupyterLab, terminal, file browser, and GPU kernel!

---

## 📁 Repository Structure

A monorepo: deployable apps in `apps/`, shared code in `packages/`, one root `package.json`
(npm workspaces) and [Turborepo](https://turborepo.dev) to run tasks across all of them.

```
Kinetic/
├── apps/api/                     # FastAPI API + worker (see docs/ARCHITECTURE.md)
│   ├── main.py                   # Entry point: `uvicorn main:app`
│   ├── kinetic_api/
│   │   ├── app.py                # App factory: middleware, routers, startup
│   │   ├── api/                  # Routers, guards, DI wiring, error handlers
│   │   ├── dto/                  # Request/response models (the API contract)
│   │   ├── services/             # Business logic, state machine, scheduler
│   │   ├── repositories/         # Database queries
│   │   ├── middleware/           # Request IDs, access logs, security headers
│   │   ├── core/                 # Config, security, logging, domain errors
│   │   ├── migrations/           # Alembic migrations (run at startup)
│   │   └── models.py             # SQLAlchemy tables
│   └── tests/                    # pytest: API, services, migrations, security
├── apps/web/                     # Next.js web app (renters)
│   └── src/
│       ├── app/                  # Pages: dashboard, rent, sessions, account, host, docs
│       ├── hooks/                # TanStack Query hooks (server state)
│       └── lib/api/              # Typed API client (BFF proxy, httpOnly cookie)
├── apps/agent/                   # Runs on each GPU machine
│   ├── agent.py                  # Entry point
│   ├── kinetic_agent/            # Heartbeat, sessions, tunnels, watchdog, local API
│   ├── gpushare_mount/           # sitecustomize.py: in-container VRAM capping
│   └── tests/
├── apps/desktop/                 # Desktop app: machine setup, pods, users, cluster
├── packages/
│   ├── ui/                       # Shared design system (both apps)
│   └── api-client/               # Generated OpenAPI types + shared helpers
├── images/jupyter/               # CUDA + PyTorch + JupyterLab session image
├── scripts/screenshots/          # Re-captures the landing page screenshots (npm run screenshots)
├── docs/ARCHITECTURE.md          # How the code is organised
├── docker-compose.yml            # Server stack: PostgreSQL, Redis, API, worker, web app
├── turbo.json                    # Task pipeline: build, typecheck, lint, test
└── package.json                  # Workspaces and root scripts (npm run check, dev:*, api:generate)
├── .github/                      # CI workflow, issue and PR templates
```

---

## 🛠️ Quick Start Guide

### Prerequisites

**Fastest path (the whole server in Docker):**

```bash
cp .env.example .env     # set POSTGRES_PASSWORD and JWT_SECRET_KEY
docker compose up --build
# web app: http://localhost:3000   API docs: http://localhost:8000/docs
# first start prints a generated admin password: docker compose logs migrate
```

This starts PostgreSQL, Redis, a one-shot `migrate` job, the API, a background `worker`
(the scheduler) and the web app. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#processes).

To run each part by hand, ensure you have the following installed:
- **Node.js** (v18.x or v20.x+) & **npm**
- **Python** (v3.10 or v3.11+)
- **Docker Desktop** (with WSL2 backend on Windows) or **Docker Engine** (Linux)
- **NVIDIA GPU Drivers** (for GPU hosts) with [NVIDIA Container Toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html) (Linux) or Docker WSL2 GPU support (Windows)

---

### 1. Backend Setup

The backend manages machine heartbeats, user rental requests, and job status.

```bash
# Navigate to backend directory
cd apps/api

# Create and activate virtual environment
python -m venv venv

# Windows:
.\venv\Scripts\activate
# Linux/macOS:
source venv/bin/activate

# Install dependencies
pip install -r requirements.txt

# PostgreSQL from docker compose (set POSTGRES_PASSWORD in the root .env first)
docker compose up -d db
# Copy the settings and put the same password in DATABASE_URL
cp .env.example .env

# Start backend server
uvicorn main:app --reload
```
> The backend runs at **`http://localhost:8000`** (Swagger docs at `/docs`). Run this way, one process
> also applies migrations and runs the scheduler, so no separate worker is needed.
> On first start it creates an admin account. If `ADMIN_PASSWORD` isn't set, a random password is printed once in the console.
> With `KINETIC_ENV=production` the server refuses to start unless `JWT_SECRET_KEY` and `ADMIN_PASSWORD` are set to strong values.

---

### 2. Web App Setup

The web app is where people rent GPUs, follow their sessions, change their password and read the docs.
The web app, the desktop app and the shared packages are npm workspaces, so install once at the repo root:

```bash
# From the repository root
npm install

# Start the Next.js development server
npm run dev:web
```
> Open **`http://localhost:3000`** in your browser.

---

### 3. Host Agent Setup (GPU Provider)

The host agent runs on the machine sharing its GPU. It monitors hardware stats, communicates with Docker, and maintains a heartbeat with the backend.

```bash
# Navigate to host-agent directory
cd apps/agent

# Create and activate virtual environment
python -m venv venv

# Windows:
.\venv\Scripts\activate
# Linux/macOS:
source venv/bin/activate

# Install dependencies
pip install -r requirements.txt

# First run: enroll with a one-time token from the web app's "Share your GPU" page
KINETIC_ENROLL_TOKEN=ket_... BACKEND_URL=http://localhost:8000 python agent.py

# Later runs reuse the saved machine key (machine_key.txt, readable only by you)
python agent.py
```

The agent exposes a small control API for the desktop app on `127.0.0.1:9000` only.
Every route except `/health` requires the secret in `agent_secret.txt`.

#### First-Time Host Onboarding:
When `agent.py` starts for the first time, it runs an interactive wizard that detects your hardware and asks how much you wish to share:
```text
============================================================
      gpuShare — Provider Resource Configuration
============================================================
Detected Hardware on your machine:
  • GPU Model : NVIDIA GeForce RTX 3080
  • Total VRAM: 10.0 GB
  • Total CPUs: 16 Cores
  • Total RAM : 32.0 GB
------------------------------------------------------------
Please choose how much of your resources you want to share:
→ Max VRAM to share (GB) [Available: 10.0, Default: 10.0]: 8
→ Max CPU cores to share [Available: 16, Default: 14]: 8
→ Max System RAM to share (GB) [Available: 32.0, Default: 24.0]: 16
```
The limits are saved to `host_config.json`. You can reconfigure them anytime with:
```bash
python agent.py --reconfigure
```

---

### 4. Desktop App (Kinetic Provider)

The desktop app is how providers share a machine and how admins run the cluster. It installs the
agent's Python packages into its own virtualenv, so you don't need step 3 when you use it.

```bash
# From the repository root (after npm install)
npm run dev:desktop

# Build installers (.exe for Windows, .dmg for macOS, AppImage/.deb/.tar.gz for Linux)
npm run dist -w @kinetic/desktop          # Windows
npm run dist:linux -w @kinetic/desktop    # Linux (.deb needs Linux or Docker; AppImage/.tar.gz build anywhere)
```

**Offering downloads:** whatever is in `apps/desktop/release` is served publicly by the API at
`/downloads` (list with SHA-256 checksums) and `/downloads/<file>`, and the website's **`/download`**
page offers the right file for each visitor's system. docker compose mounts that folder
(`DOWNLOADS_PATH` to change it); drop in a new build and it appears without a restart.

**Shipping an update:** raise `version` in `apps/desktop/package.json` and run `npm run release:desktop`.
Installed apps (Windows installer, AppImage, .deb) download the new version from your server in the
background and show **Restart to update**; .tar.gz installs get a **Download** banner instead. See
[apps/desktop/README.md](apps/desktop/README.md#updates) for details and code signing.

---

## 💻 User Walkthrough

### For GPU Renters

1. **Sign in** at `http://localhost:3000` (or your cluster's address) with the account a provider or admin created for you, or sign up if the cluster allows it. Self-made accounts can use public machines; accounts a provider added can also use that provider's private machines.
2. **Open Rent a GPU** and pick a preset, or choose **GPU memory**, **CPU cores** and **RAM** yourself. The sliders stop at your quota and at what one machine has free.
3. **Rent**: Kinetic reserves the machine that fits most tightly and opens the session page, which shows *Reserved → Starting → Ready* while the agent starts an isolated container and a secure Cloudflare tunnel.
4. **Open JupyterLab**: train models, run PyTorch or TensorFlow, or open a terminal.
5. **Stop session** when you're done to free the machine for others. Your dashboard always shows your active session and quota.

### For GPU Providers

**With the desktop app (recommended):** download Kinetic Provider from `/download` on your cluster's website, choose
**Create provider account** (or sign in), and pick who can use your machines:

- **Public**: anyone with an account on the cluster, including website sign-ups.
- **Private**: only the people you add.

The setup then checks your GPU, Docker and Python, registers the machine and asks how much to share. In **Users**
you add your people with a generated password and a per-person quota (GPU memory, CPU cores, RAM); they sign in on
the website. Change Public/Private any time in **Settings**. The **Overview** and **Pods** screens show live usage
and every renter session on your machine.

**On a headless Linux server:**

1. **Sign in and open Share your GPU**: `http://localhost:3000/host`.
2. **Create an install command**: one click; its token works once and expires after an hour.
3. **Run the command** shown on the page (it includes your token):
   - **Linux**:
     ```bash
     curl -sSL https://<your-backend>/install-script | KINETIC_ENROLL_TOKEN=ket_... bash
     ```
   - **Windows (PowerShell)**:
     ```powershell
     $env:KINETIC_ENROLL_TOKEN='ket_...'; irm https://<your-backend>/install-script-windows | iex
     ```
4. **The script** downloads the agent to `~/kinetic-agent`, installs its Python dependencies, exchanges your
   token for a machine key linked to your account, and runs the agent in the foreground. To keep it running,
   install the systemd unit in [apps/agent/gpu-share.service](apps/agent/gpu-share.service).

### For Admins

1. Start the server; the first admin account is created on first start (see Backend Setup).
2. Open the desktop app and sign in as the admin. On a computer without an NVIDIA GPU choose **Manage only**.
3. **Users**: everyone on the cluster and which provider added them. Add people with a generated password (shown
   once), set their GPU memory / CPU / RAM quota, reset passwords, deactivate (stops their sessions) or delete
   accounts. Admins can use every machine, public or private.
4. **Cluster**: every machine with its status and load, and every running session, which you can stop.

---

## 🛡️ Hardware Safety & Watchdog System

Sharing personal hardware requires ironclad protection. The host agent includes a multi-tiered safety system:

1. **Thermal Guard**:
   - Continuously monitors GPU core temperature via `pynvml`.
   - If the temperature hits **88°C**, the agent triggers an emergency safety halt: terminates the running containers, shuts down their tunnels, and reports the reason to the backend so renters see why their session ended.
2. **Host RAM OOM Safeguard**:
   - If host system RAM utilization pins at **96%** for 3 consecutive checks, workloads are automatically stopped to ensure the host operating system never freezes.
3. **Docker Cgroup Caps & Hardening**:
   - Renters are sandboxed inside Docker with hard CPU quotas, dedicated CPU cores per renter, memory limits and a process limit.
   - Containers run as an unprivileged user with **all Linux capabilities dropped** and `no-new-privileges`, and their ports are bound to `127.0.0.1` (reachable only through the session's tunnel).
4. **VRAM Process Polling (best-effort)**:
   - `sitecustomize.py` caps PyTorch/TensorFlow memory and terminates Python processes that exceed their fractional VRAM limit (`os._exit(9)`).
   - ⚠️ This is cooperative, not a hard limit: code that allocates GPU memory without PyTorch/TensorFlow (e.g. CuPy, JAX, raw CUDA) can exceed it. Hard isolation is on the roadmap. See [SECURITY.md](SECURITY.md).

---

## ⚙️ Configuration & Environment Variables

### Backend Configuration (`apps/api/`)

| Variable | Default | Description |
| :--- | :--- | :--- |
| `KINETIC_ENV` | `development` | `production` makes missing/weak secrets a startup error |
| `DATABASE_URL` | — (required) | PostgreSQL URL, e.g. `postgresql://kinetic:pw@localhost:5432/kinetic` (`postgres://` also accepted) |
| `DB_POOL_SIZE` / `DB_MAX_OVERFLOW` | `5` / `10` | Connections per API process; keep processes × (pool + overflow) under PostgreSQL's `max_connections` |
| `REDIS_URL` | — | Redis for rate-limit counters shared by every API process. Needed when running more than one API process |
| `RUN_MIGRATIONS_ON_STARTUP` | `true` | Apply migrations when the API or worker starts (`false` in compose, where `migrate` does it) |
| `RUN_SCHEDULER_IN_API` | `true` | Run the scheduler inside the API (`false` when a `worker` runs it, as in compose) |
| `SCHEDULER_INTERVAL_SECONDS` | `30` | How often the scheduler runs |
| `API_WORKERS` (compose) | `2` | uvicorn processes in the `apps/api` container |
| `JWT_SECRET_KEY` | generated in development | Signing key for login tokens; 32+ random characters, required in production |
| `ADMIN_EMAIL` | `admin@kinetic.local` | First admin account, created on first start |
| `ADMIN_PASSWORD` | generated in development | First admin's password (12+ characters), required in production |
| `CORS_ORIGINS` | `http://localhost:3000,...` | Comma-separated browser origins allowed to call the API |
| `BACKEND_PUBLIC_URL` | `http://localhost:8000` | Public URL of the backend, used in the installer scripts |
| `ENROLLMENT_TOKEN_TTL_MINUTES` | `60` | How long a machine enrollment token stays valid |
| `ALLOW_SIGNUP` | `true` | Website sign-up for renters (they can use public machines). `false`: only providers and admins add people |
| `ALLOW_PROVIDER_SIGNUP` | `true` | Provider sign-up in the desktop app. `false`: only admins create accounts; anyone who enrolls a machine still becomes a provider |
| `DEFAULT_QUOTA_VRAM_GB` / `_CPU_CORES` / `_RAM_GB` | `2` / `2` / `4` | Quota for self-registered accounts |
| `IDLE_CHECK_AFTER_HOURS` / `IDLE_GPU_PERCENT` | `8` / `5` | Stop sessions whose GPU use stays below the threshold after this long |
| `MAX_SESSION_HOURS` | `48` | Every session is stopped after this long |
| `CREDITS_ENABLED` | `false` | Turn on community credits: renting costs credits, sharing earns them |
| `CREDITS_STARTING_BALANCE` | `20` | Credits every account starts with |
| `CREDITS_SPEND_PER_VRAM_GB_HOUR` / `CREDITS_EARN_PER_VRAM_GB_HOUR` | `1` / `1` | Price per GB of GPU memory per hour, and what the machine's owner earns |

### Host Agent Configuration (`apps/agent/`)

| Variable | Default | Description |
| :--- | :--- | :--- |
| `BACKEND_URL` | `http://localhost:8000` | Base URL of the backend (a trailing `/heartbeat` is accepted for older configs) |
| `KINETIC_ENROLL_TOKEN` | — | One-time token from the Host page; needed only for the first run |
| `DOCKER_IMAGE` | `quay.io/jupyter/pytorch-notebook:cuda12-python-3.11.8` | Base Docker image to run for renter workspaces |
| `HEADLESS` | `0` | Set to `1` to bypass interactive onboarding and accept defaults |
| `KINETIC_AGENT_DATA_DIR` | agent folder | Where `machine_key.txt`, `agent_secret.txt` and `host_config.json` are kept |
| `KINETIC_LOCAL_MODE` | auto | `1` serves sessions on `localhost` instead of a Cloudflare tunnel (automatic when the backend is on localhost) |
| `AGENT_PORT` | `9000` | Port of the local control API (bound to `127.0.0.1`) |

### Frontend Configuration (`apps/web/`)

| Variable | Default | Description |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_BACKEND_URL` | `http://localhost:8000` | Base URL of the backend API called by the browser |
| `BACKEND_INTERNAL_URL` | `NEXT_PUBLIC_BACKEND_URL` | Address the Next.js server uses to reach the API (`http://backend:8000` in docker compose) |
| `NEXT_PUBLIC_RELEASES_URL` | — | Where desktop-app installers are published (download links are hidden when unset) |
| `NEXT_PUBLIC_REPO_URL` | — | Source repository linked in the footer |

---

## 🚢 Production Deployment

For full worldwide access, follow the step-by-step instructions in [DEPLOYMENT.md](DEPLOYMENT.md):

1. **Deploy Backend to Railway**:
   - Connect your GitHub repo to [Railway](https://railway.app/).
   - Add a managed **PostgreSQL** service.
   - Set environment variables (`KINETIC_ENV=production`, `DATABASE_URL`, `JWT_SECRET_KEY`, `ADMIN_PASSWORD`, `CORS_ORIGINS`, `BACKEND_PUBLIC_URL`).
   - A single API service runs migrations and the scheduler itself. To scale out, add a Redis service (`REDIS_URL`), a
     worker service (`python -m kinetic_api.worker`) and set `RUN_SCHEDULER_IN_API=false` on the API.
2. **Deploy Frontend to Vercel**:
   - Import the repository to [Vercel](https://vercel.com/) with **Root Directory** set to `apps/web` (npm workspaces are detected).
   - Set `NEXT_PUBLIC_BACKEND_URL` to your Railway app domain.
3. **Invite GPU Hosts**:
   - Community members install the desktop app, sign in and register their machine (or use the install command on `/host` for headless servers). Their machine joins the pool, linked to their account.

---

## 🗺️ Roadmap

- [x] Software-defined GPU slicing for consumer RTX cards (PyTorch & TensorFlow)
- [x] Zero-config NAT traversal via Tailscale and Cloudflare Quick Tunnels
- [x] Dynamic 1-liner installer scripts for Windows & Linux
- [x] Desktop app with guided setup, pods, user management and cluster view (tray, start at login, notifications)
- [x] Next.js 16 web app: rent page, live session page, account settings, docs
- [x] Hardware watchdog with thermal tripping & RAM safeguards
- [x] Usage history and optional community credits (earn by sharing, spend by renting)
- [x] Provider sharing hours: lend a machine only at night, on weekends or outside work hours
- [ ] **Web3 / Crypto Micro-billing**: Stream payments per second of GPU usage (Lightning Network / Solana / USDC).
- [ ] **SSH / VS Code Remote Support**: Allow renters to connect remote VS Code or SSH terminals in addition to JupyterLab.
- [ ] **Multi-GPU Orchestration**: Support machines with multiple GPUs (e.g. 2x RTX 4090) with separate slicing pools.
- [ ] **AMD ROCm & Apple Silicon Support**: Broaden compute support to AMD Radeon (ROCm) and Apple Metal (MPS).
- [ ] **Decentralized Reputation Score**: Provider uptime tracking, bandwidth speed tests, and proof of compute verification.

---

## 🤝 Contributing

We welcome contributions from developers, researchers, and GPU enthusiasts!
See [CONTRIBUTING.md](CONTRIBUTING.md) for local setup, tests and the pull-request process,
and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) for community guidelines.

Found a security problem? Please report it privately as described in [SECURITY.md](SECURITY.md).

---

## 📄 License

This project is licensed under the **MIT License** — see the [LICENSE](LICENSE) file for details.

---

<div align="center">
  <sub>Built with ❤️ by the <b>gpuShare / Kinetic</b> team. Democratizing AI compute for everyone.</sub>
</div>
