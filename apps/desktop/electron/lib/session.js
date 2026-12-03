// @ts-check
/**
 * The signed-in user's API token.
 *
 * Encrypted with the OS keychain (Electron safeStorage) and kept in the main
 * process only; the renderer never sees it. Where no keychain is available
 * (some Linux desktops) the token is kept in memory and the user signs in on
 * each launch rather than storing it in plain text.
 */
const { safeStorage } = require('electron')
const fs = require('fs')
const { userFile } = require('./paths')

/** @typedef {{ token: string, serverUrl: string, user: { id: string, email: string, is_admin: boolean, is_provider?: boolean, sharing?: 'public' | 'private' | null } }} Session */

/** @type {Session | null} */
let current = null
let loaded = false

function canPersist() {
  return safeStorage.isEncryptionAvailable()
}

/** @returns {Session | null} */
function get() {
  if (!loaded) {
    loaded = true
    try {
      if (canPersist()) {
        current = JSON.parse(safeStorage.decryptString(fs.readFileSync(userFile('session.bin'))))
      }
    } catch {
      current = null
    }
  }
  return current
}

/** @param {Session} session */
function set(session) {
  current = session
  loaded = true
  if (canPersist()) {
    fs.writeFileSync(userFile('session.bin'), safeStorage.encryptString(JSON.stringify(session)), { mode: 0o600 })
  }
}

function clear() {
  current = null
  loaded = true
  try {
    fs.rmSync(userFile('session.bin'), { force: true })
  } catch {
    // nothing to remove
  }
}

module.exports = { get, set, clear, canPersist }
