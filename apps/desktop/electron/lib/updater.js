// @ts-check
/**
 * Keeping the app up to date, from the community server the app is signed in to.
 *
 * Each server offers the installers it was built with at <server>/downloads, next to
 * electron-builder's update manifests (latest.yml, latest-linux.yml). So:
 *
 * - "auto" builds (Windows installer, AppImage, .deb) download a newer version in the
 *   background with electron-updater, checking the SHA-512 in the manifest, and install it
 *   on "Restart to update" or the next quit.
 * - "manual" builds (the .tar.gz, macOS) can't replace themselves: the app compares its
 *   version with the server's installer list and offers the download.
 * - Development runs don't check at all.
 */
const { app, Notification } = require('electron')
const fs = require('fs')
const path = require('path')
const settings = require('./settings')

const CHECK_EVERY_MS = 6 * 60 * 60 * 1000
const ICON = path.join(__dirname, '..', '..', 'assets', 'icon.png')

/**
 * @typedef {{
 *   state: 'idle' | 'not-configured' | 'checking' | 'downloading' | 'up-to-date' | 'ready' | 'available' | 'error',
 *   current: string,
 *   version?: string,
 *   percent?: number,
 *   url?: string,
 *   error?: string,
 * }} UpdateStatus
 */

/** @type {UpdateStatus} */
let status = { state: 'idle', current: app.getVersion() }
/** @type {((s: UpdateStatus) => void) | null} */
let listener = null
/** Versions we already showed a notification for. */
const announced = new Set()
let wired = false
/** @type {() => Promise<void>} */
let beforeInstall = async () => {}

/** @returns {'auto' | 'manual' | 'off'} */
function mode() {
  if (!app.isPackaged) return 'off'
  if (process.platform === 'win32') return 'auto'
  if (process.platform === 'linux') {
    if (process.env.APPIMAGE) return 'auto'
    try {
      if (fs.readFileSync(path.join(process.resourcesPath, 'package-type'), 'utf8').trim() === 'deb') return 'auto'
    } catch { /* not a package install */ }
  }
  return 'manual'   // .tar.gz on Linux, macOS (unsigned, so no in-place updates)
}

/** @param {Partial<UpdateStatus>} next */
function set(next) {
  status = { current: app.getVersion(), ...next }
  listener?.(status)
  if ((status.state === 'ready' || status.state === 'available') && status.version && !announced.has(status.version)) {
    announced.add(status.version)
    if (settings.get().notifications && Notification.isSupported()) {
      new Notification({
        title: `Kinetic Provider ${status.version} is available`,
        body: status.state === 'ready' ? 'Restart the app to update.' : 'Open the app to download it.',
        icon: ICON,
      }).show()
    }
  }
}

const feedUrl = () => `${settings.get().serverUrl}/downloads`

function autoUpdater() {
  // Loaded lazily: requiring it in development logs noisy warnings.
  const au = require('electron-updater').autoUpdater
  if (!wired) {
    wired = true
    au.autoDownload = true
    au.autoInstallOnAppQuit = true
    au.logger = null
    au.on('checking-for-update', () => set({ state: 'checking' }))
    au.on('update-available', (info) => set({ state: 'downloading', version: info.version, percent: 0 }))
    au.on('download-progress', (p) => set({ state: 'downloading', version: status.version, percent: Math.round(p.percent) }))
    au.on('update-not-available', () => set({ state: 'up-to-date' }))
    au.on('update-downloaded', (info) => set({ state: 'ready', version: info.version }))
    au.on('error', (err) => set({ state: 'error', error: friendly(err) }))
  }
  // The server can change in Settings, so point at the current one before every check.
  au.setFeedURL({ provider: 'generic', url: feedUrl() })
  return au
}

/** @param {unknown} err */
function friendly(err) {
  const message = err instanceof Error ? err.message : String(err)
  if (/404|latest(-linux)?\.yml/i.test(message)) return 'This server doesn’t offer app updates yet'
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|net::/i.test(message)) return 'Couldn’t reach the server'
  return message.split('\n')[0].slice(0, 200)
}

/** Compare "1.2.3" style versions (pre-release suffixes sort before the release). */
function newer(a, b) {
  const parse = (v) => {
    const [core, pre] = String(v).split('-')
    return { nums: core.split('.').map((n) => Number(n) || 0), pre }
  }
  const x = parse(a)
  const y = parse(b)
  for (let i = 0; i < 3; i++) {
    if ((x.nums[i] ?? 0) !== (y.nums[i] ?? 0)) return (x.nums[i] ?? 0) > (y.nums[i] ?? 0)
  }
  if (x.pre && !y.pre) return false
  if (!x.pre && y.pre) return true
  return (x.pre ?? '') > (y.pre ?? '')
}

/** For builds that can't update themselves: is there a newer installer of the same kind? */
async function checkManually() {
  set({ state: 'checking' })
  try {
    const res = await fetch(feedUrl(), { signal: AbortSignal.timeout(15000) })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    /** @type {{ installers: { name: string, platform: string, version?: string, url: string }[] }} */
    const data = await res.json()
    const platform = process.platform === 'darwin' ? 'macos' : process.platform === 'win32' ? 'windows' : 'linux'
    const suffix = platform === 'macos' ? '.dmg' : platform === 'windows' ? '.exe' : '.tar.gz'
    const best = data.installers
      .filter((i) => i.platform === platform && i.name.endsWith(suffix) && i.version)
      .sort((a, b) => (newer(a.version, b.version) ? -1 : 1))[0]
    if (best && newer(best.version, app.getVersion())) set({ state: 'available', version: best.version, url: best.url })
    else set({ state: 'up-to-date' })
  } catch (err) {
    set({ state: 'error', error: friendly(err) })
  }
}

function checkForUpdates() {
  const m = mode()
  if (m === 'off') return status
  if (status.state === 'ready' || status.state === 'downloading') return status
  if (m === 'manual') {
    checkManually()
  } else {
    autoUpdater().checkForUpdates().catch((err) => set({ state: 'error', error: friendly(err) }))
  }
  return status
}

/**
 * @param {(s: UpdateStatus) => void} onStatus
 * @param {{ beforeInstall?: () => Promise<void> }} [options] runs before the app quits to install
 */
function initUpdater(onStatus, options = {}) {
  listener = onStatus
  if (options.beforeInstall) beforeInstall = options.beforeInstall
  if (mode() === 'off') {
    set({ state: 'not-configured' })
    return
  }
  // Give the app a moment to start before the first check.
  setTimeout(checkForUpdates, 10_000)
  setInterval(checkForUpdates, CHECK_EVERY_MS)
}

/**
 * Stop sharing cleanly (renter sessions end and are reported), then quit, install and reopen.
 * Done before quitting because the Windows installer closes a running app on its own.
 */
async function installUpdate() {
  if (status.state !== 'ready') return status
  try {
    await beforeInstall()
  } finally {
    setImmediate(() => autoUpdater().quitAndInstall(false, true))
  }
  return status
}

module.exports = { initUpdater, checkForUpdates, installUpdate, getStatus: () => status, newer, mode }
