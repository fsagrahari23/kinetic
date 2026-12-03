// @ts-check
/**
 * App preferences (settings.json in the user-data folder). Not secret: the
 * sign-in token lives in session.js, the machine key in the agent data folder.
 */
const fs = require('fs')
const { userFile } = require('./paths')

/**
 * @typedef {{
 *   serverUrl: string,
 *   setupComplete: boolean,
 *   mode: 'host' | 'manage',
 *   runInBackground: boolean,
 *   startAtLogin: boolean,
 *   notifications: boolean,
 * }} Settings
 */

/** @returns {Settings} */
function defaults() {
  return {
    serverUrl: normalizeServerUrl(process.env.BACKEND_URL || 'http://localhost:8000'),
    setupComplete: false,
    mode: 'host',
    runInBackground: true,
    startAtLogin: false,
    notifications: true,
  }
}

/** @type {Settings | null} */
let cache = null

/** @returns {Settings} */
function get() {
  if (!cache) {
    try {
      cache = { ...defaults(), ...JSON.parse(fs.readFileSync(userFile('settings.json'), 'utf8')) }
    } catch {
      cache = defaults()
    }
  }
  return /** @type {Settings} */ (cache)
}

/**
 * Validate and save a partial update. Unknown keys are ignored.
 * @param {Partial<Settings>} patch
 * @returns {Settings}
 */
function update(patch) {
  const next = { ...get() }
  if (typeof patch.serverUrl === 'string') next.serverUrl = normalizeServerUrl(patch.serverUrl)
  if (typeof patch.setupComplete === 'boolean') next.setupComplete = patch.setupComplete
  if (patch.mode === 'host' || patch.mode === 'manage') next.mode = patch.mode
  for (const key of /** @type {const} */ (['runInBackground', 'startAtLogin', 'notifications'])) {
    if (typeof patch[key] === 'boolean') next[key] = patch[key]
  }
  fs.writeFileSync(userFile('settings.json'), JSON.stringify(next, null, 2))
  cache = next
  return next
}

/**
 * "kinetic.example.org" -> "https://kinetic.example.org"; strips trailing slashes.
 * @param {string} raw
 */
function normalizeServerUrl(raw) {
  let value = String(raw || '').trim()
  if (!value) throw new Error('Server address is required')
  const scheme = value.match(/^([a-z][a-z0-9+.-]*):\/\//i)?.[1]?.toLowerCase()
  if (scheme && scheme !== 'http' && scheme !== 'https') throw new Error('Server address must start with http:// or https://')
  if (!scheme) value = `https://${value}`
  const url = new URL(value)
  if (url.username || url.password) throw new Error('Server address must not contain a username or password')
  return `${url.origin}${url.pathname}`.replace(/\/+$/, '')
}

module.exports = { get, update, normalizeServerUrl }
