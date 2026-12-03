// @ts-check
/**
 * Kinetic Provider: Electron main process.
 *
 *   lib/settings.js     preferences          lib/session.js    sign-in token (OS keychain)
 *   lib/backend.js      Kinetic API calls    lib/agent.js      runs/talks to the host agent
 *   lib/diagnostics.js  setup checks         lib/monitor.js    notifications + tray status
 *   lib/tray.js, lib/login-item.js, lib/updater.js            desktop integration
 *   ipc.js              everything the renderer may call (through preload.js)
 */
const { app, BrowserWindow, shell } = require('electron')
const path = require('path')
const { loadDevEnv } = require('./lib/paths')

loadDevEnv()

const { AgentManager } = require('./lib/agent')
const { launchedHidden } = require('./lib/login-item')
const { startMonitor } = require('./lib/monitor')
const settings = require('./lib/settings')
const { createTray } = require('./lib/tray')
const updater = require('./lib/updater')
const { registerIpc } = require('./ipc')

const DEV_URL = 'http://localhost:5173'
const isDev = !app.isPackaged

/** @type {BrowserWindow | null} */
let mainWindow = null
let quitting = false
const agent = new AgentManager()

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', showWindow)
  app.whenReady().then(start)
}

/** @param {string} channel @param {unknown} [payload] */
function send(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, payload)
}

function createWindow({ show }) {
  mainWindow = new BrowserWindow({
    width: 1240,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    show,
    title: 'Kinetic Provider',
    icon: path.join(__dirname, '..', 'assets', 'icon.png'),
    backgroundColor: '#0c0c0f',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  // Never navigate away or open new Electron windows; web links open in the browser.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!(isDev && url.startsWith(DEV_URL))) event.preventDefault()
  })

  // Closing the window keeps sharing in the background (unless turned off).
  mainWindow.on('close', (event) => {
    if (!quitting && settings.get().runInBackground) {
      event.preventDefault()
      mainWindow?.hide()
      if (process.platform === 'darwin') app.dock?.hide()
    }
  })
  mainWindow.on('closed', () => {
    mainWindow = null
  })

  if (isDev) mainWindow.loadURL(DEV_URL).catch(() => setTimeout(() => mainWindow?.loadURL(DEV_URL), 1500))
  else mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
}

function showWindow() {
  if (process.platform === 'darwin') app.dock?.show()
  if (!mainWindow) createWindow({ show: true })
  else {
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
  }
}

function quit() {
  quitting = true
  app.quit()
}

async function start() {
  registerIpc(agent, send)
  agent.on('log', (line) => send('agent:log', line))

  createWindow({ show: !launchedHidden() })

  const { update } = createTray({
    open: showWindow,
    toggleSharing: async () => {
      if ((await agent.health()).online) await agent.stop()
      else await agent.start()
    },
    quit,
  })
  startMonitor(agent, update)
  updater.initUpdater((status) => send('updates:status', status), {
    beforeInstall: async () => {
      quitting = true
      if (!agent.process) return
      const child = agent.process
      await agent.stop().catch(() => {})
      if (child.exitCode === null) child.kill()
      agent.process = null
    },
  })

  // Resume sharing on launch once this machine is set up.
  const s = settings.get()
  if (s.setupComplete && s.mode === 'host' && agent.machineKey()) {
    agent.start().catch(() => {})
  }
}

app.on('before-quit', (event) => {
  quitting = true
  // Stop the agent we started; it ends renter sessions cleanly and reports them.
  if (agent.process) {
    event.preventDefault()
    const child = agent.process
    agent.stop().finally(() => {
      setTimeout(() => {
        if (child.exitCode === null) child.kill()
        agent.process = null
        app.quit()
      }, 1500)
    })
  }
})

app.on('window-all-closed', () => {
  // Keep running in the tray; quitting goes through the tray menu or Cmd+Q.
  if (!settings.get().runInBackground && process.platform !== 'darwin') quit()
})

app.on('activate', showWindow)
