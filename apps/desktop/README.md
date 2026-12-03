# Kinetic Provider (desktop app)

The desktop app for people who share a GPU, and for admins who run a Kinetic
cluster. Windows and Linux can share their GPU; on macOS the app runs in
**manage-only** mode (Docker has no GPU access there).

## What it does

| Screen | Who | What |
|---|---|---|
| Sign in | everyone | Server address + an account the admin created (or the admin account) |
| Setup | first run | Checks GPU / Docker / Python → registers this machine (no token to copy) → sharing limits → preferences |
| Overview | hosts | Live GPU load, temperature, renter VRAM, CPU and RAM use against your limits; safety alerts |
| Pods | hosts | Each renter container with live usage vs. its reservation, stop / stop all, logs per source |
| Users | admins | Add people (random password, shown once), quotas, reset password, deactivate, delete |
| Cluster | admins | Every machine and session; stop any session |
| Settings | everyone | Change password, sharing limits, agent start/stop, system checks, start at login, tray, notifications, updates |

It keeps running in the system tray / menu bar when the window is closed, can
start at login, and sends a notification when a renter starts or ends a
session or the safety guard steps in.

## How it's built

```
electron/
  main.js            window, tray, single instance, start-up
  ipc.js             everything the renderer may call ({ ok, data | error })
  preload.js         exposes window.kinetic (typed in src/types/kinetic.d.ts)
  lib/settings.js    preferences (settings.json in the user-data folder)
  lib/session.js     sign-in token, encrypted with the OS keychain (safeStorage)
  lib/backend.js     Kinetic API calls + the allow-list for renderer requests
  lib/agent.js       starts the host agent, talks to its local API, registers the machine
  lib/diagnostics.js system checks, agent virtualenv, image pre-download
  lib/monitor.js     notifications + tray status
  lib/tray.js, login-item.js, updater.js
src/
  App.tsx            sign-in → setup → main app
  state/             React context: app state from the main process, current screen
  hooks/             TanStack Query hooks (polling telemetry, pods, users …)
  screens/           one file per screen; setup/ is the first-run wizard
  components/        cards, bars, pod list, logs, dialogs
  lib/api.ts         same typed client as the web app (@kinetic/api-client), sent over IPC
```

Security model:

- The renderer is sandboxed, has no Node access and a strict Content-Security-Policy.
- The sign-in token, the machine key and the agent's local secret never reach
  the renderer. API calls go through `ipc.js` → `lib/backend.js`, which only
  forwards an allow-listed set of routes.
- The agent runs in its own Python virtualenv in the app's data folder, so it
  never touches the system Python.

## Develop

From the repo root (npm workspaces):

```bash
npm install
cp apps/desktop/.env.example apps/desktop/.env   # points at http://localhost:8000
npm run dev:desktop                              # Vite + Electron with hot reload
npm run typecheck -w @kinetic/desktop
```

Run the backend first (`docker compose up` or see CONTRIBUTING.md). In
development the agent's machine key is written to `apps/agent/` (git-ignored);
set `KINETIC_AGENT_DATA_DIR` to keep it elsewhere.

## Build installers

```bash
npm run dist -w @kinetic/desktop        # Windows (NSIS)
npm run dist:linux -w @kinetic/desktop  # AppImage, .deb, .tar.gz
npm run dist:mac -w @kinetic/desktop    # macOS .dmg (manage-only)
```

The host agent (`../agent`) is bundled as an extra resource. Providers
need Docker and Python 3.10+; the app creates the agent's virtualenv and
installs its packages from the setup screen.

## Updates

Installed apps update themselves from the community server they're signed in to: the
API serves `apps/desktop/release` at `/downloads`, including the update manifests
(`latest.yml`, `latest-linux.yml`) that electron-builder writes next to the installers.
The `build.publish` URL in `package.json` is only a placeholder; the app points the
updater at `<server>/downloads` at run time (`electron/lib/updater.js`).

To ship a new version:

1. raise `version` in this `package.json` (installed apps only update to a higher version)
2. run `npm run release:desktop` at the repository root

That builds the Windows installer, AppImage, .tar.gz and .deb (the .deb in Docker when
you're not on Linux; `--skip-deb` to leave it out), merges the Linux manifest, and moves
older installers to `release/previous` so only the newest is offered.

What people see:

| Installed from | What happens |
|---|---|
| Windows installer, AppImage, .deb | The app checks 10 seconds after it starts and every 6 hours, downloads the new version in the background and checks its SHA-512. A banner and a notification offer **Restart to update**; otherwise it installs on the next quit. The .deb asks for an administrator password to install. |
| .tar.gz, macOS | These can't replace themselves, so the banner offers **Download** for the new file. |
| `npm run dev:desktop` | No checks. |

Settings → About shows the version and the update status, with **Check for updates**.
Restarting to update first stops the agent, which ends sessions running on that machine,
the same as quitting.

## Code signing

Builds are unsigned unless you set these, so Windows SmartScreen and macOS Gatekeeper
show warnings:

- **Windows:** set `CSC_LINK` / `CSC_KEY_PASSWORD` to your code-signing certificate.
  Updates don't check the installer's signature (`win.verifyUpdateCodeSignature: false`),
  only its SHA-512 from the server's manifest. Once releases are signed, remove that line
  so updates must also be signed by you.
- **macOS:** set `CSC_LINK`, `CSC_KEY_PASSWORD`, `APPLE_ID`,
  `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` and change `build.mac.notarize` to `true`.
