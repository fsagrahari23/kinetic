// @ts-check
/**
 * Everything the renderer can ask the main process to do. Each handler
 * returns { ok: true, data } or { ok: false, error: { message, status, code } }
 * so errors keep their details across the IPC boundary.
 */
const { app, ipcMain, shell } = require('electron')
const backend = require('./lib/backend')
const diagnostics = require('./lib/diagnostics')
const hardware = require('./lib/hardware')
const { setStartAtLogin } = require('./lib/login-item')
const session = require('./lib/session')
const settings = require('./lib/settings')
const updater = require('./lib/updater')

/**
 * @param {import('./lib/agent').AgentManager} agent
 * @param {(channel: string, payload?: unknown) => void} send  push an event to the renderer
 */
function registerIpc(agent, send) {
  /** @param {string} channel @param {(...args: any[]) => any} fn */
  const handle = (channel, fn) => {
    ipcMain.handle(channel, async (_event, ...args) => {
      try {
        return { ok: true, data: await fn(...args) }
      } catch (err) {
        const e = /** @type {any} */ (err)
        return { ok: false, error: { message: e?.message || String(err), status: e?.status, code: e?.code } }
      }
    })
  }

  const signOut = () => {
    session.clear()
    send('auth:expired')
  }

  const appState = () => {
    const s = settings.get()
    const current = session.get()
    const signedIn = Boolean(backend.token())
    return {
      version: app.getVersion(),
      platform: process.platform,
      settings: s,
      signedIn,
      user: signedIn ? current?.user ?? null : null,
      keychain: session.canPersist(),
      machine: { enrolled: Boolean(agent.machineKey()), machineId: agent.readFile('machine_id.txt') || null },
    }
  }

  // --- app ------------------------------------------------------------------------
  handle('app:state', appState)

  handle('app:update-settings', async (patch) => {
    const before = settings.get()
    const next = settings.update(patch || {})
    if (typeof patch?.startAtLogin === 'boolean') setStartAtLogin(next.startAtLogin)
    if (next.serverUrl !== before.serverUrl) {
      session.clear()
      // The agent reads the server address at start-up.
      if ((await agent.health()).online) await agent.restart()
    }
    return appState()
  })

  handle('app:open-external', (url) => {
    if (typeof url !== 'string' || !/^https?:\/\//.test(url)) throw new Error('Only web links can be opened')
    return shell.openExternal(url)
  })

  // --- account --------------------------------------------------------------------
  handle('auth:probe', async (serverUrl) => {
    const baseUrl = settings.normalizeServerUrl(serverUrl)
    const config = await backend.call('GET', '/auth/config', { baseUrl, timeout: 6000 })
    return {
      serverUrl: baseUrl,
      signupEnabled: Boolean(config?.signup_enabled),
      // Older servers don't send it; they have no provider sign-up.
      providerSignupEnabled: Boolean(config?.provider_signup_enabled),
    }
  })

  handle('auth:login', async (input) => {
    const email = String(input?.email || '').trim()
    const password = String(input?.password || '')
    if (!email || !password) throw new Error('Email and password are required')
    await backend.login(String(input?.serverUrl || settings.get().serverUrl), email, password)
    return appState()
  })

  handle('auth:register', async (input) => {
    const email = String(input?.email || '').trim()
    const password = String(input?.password || '')
    const sharing = input?.sharing
    if (!email || !password) throw new Error('Email and password are required')
    if (password.length < 8) throw new Error('Use at least 8 characters for the password')
    if (sharing !== 'public' && sharing !== 'private') throw new Error('Choose who can use your machines')
    await backend.register(String(input?.serverUrl || settings.get().serverUrl), email, password, sharing)
    return appState()
  })

  handle('auth:logout', () => {
    session.clear()
    return appState()
  })

  /** Typed API client transport (see src/lib/api.ts). */
  handle('api:request', (req) => backend.forward(req, signOut))

  // --- this machine ---------------------------------------------------------------
  handle('agent:health', () => agent.health())
  handle('agent:telemetry', () => hardware.telemetry())
  handle('agent:cluster-status', () => agent.clusterStatus())
  handle('agent:container-logs', () => agent.containerLogs())
  handle('agent:stop-container', (name) => agent.stopContainer(name))
  handle('agent:logs', () => agent.logs)
  handle('agent:start', async () => {
    const result = await agent.start()
    if (!result.success) throw new Error(result.error)
    return result
  })
  handle('agent:stop', () => agent.stop())
  handle('agent:restart', async () => {
    const result = await agent.restart()
    if (!result.success) throw new Error(result.error)
    return result
  })
  handle('agent:get-config', () => agent.readConfig())
  handle('agent:save-config', (config) => agent.writeConfig(config))
  handle('agent:register', async () => {
    const result = await agent.register()
    return { ...result, state: appState() }
  })

  // --- setup & maintenance --------------------------------------------------------
  handle('setup:checks', () => diagnostics.runChecks(agent))
  handle('setup:install-deps', () => diagnostics.installAgentDeps(agent, (line) => send('maintenance:log', line)))
  handle('setup:pull-image', () => diagnostics.pullImage((line) => send('maintenance:log', line)))

  // --- updates --------------------------------------------------------------------
  handle('updates:status', () => updater.getStatus())
  handle('updates:check', () => updater.checkForUpdates())
  handle('updates:install', () => updater.installUpdate())
}

module.exports = { registerIpc }
