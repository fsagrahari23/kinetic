// @ts-check
/** Where things live, in development and in packaged builds. */
const { app } = require('electron')
const fs = require('fs')
const path = require('path')

/** The bundled host-agent folder (contains agent.py). */
function agentDir() {
  const candidates = [
    app.isPackaged ? path.join(process.resourcesPath, 'host-agent') : null,
    path.join(__dirname, '..', '..', '..', 'agent'),          // apps/agent in the monorepo
    path.join(process.cwd(), '..', 'agent'),
  ].filter(/** @returns {p is string} */ (p) => Boolean(p))
  return candidates.find((dir) => fs.existsSync(path.join(dir, 'agent.py'))) || candidates[0]
}

/**
 * Writable folder for the agent's config and credentials (machine key, local
 * API secret). Packaged builds use the OS user-data folder, never the app bundle;
 * development uses apps/agent/ (git-ignored files) unless KINETIC_AGENT_DATA_DIR is set.
 */
function agentDataDir() {
  const dir = process.env.KINETIC_AGENT_DATA_DIR
    || (app.isPackaged ? path.join(app.getPath('userData'), 'agent') : agentDir())
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

function userFile(name) {
  return path.join(app.getPath('userData'), name)
}

/** Dev only: read apps/desktop/.env so contributors can point at a local backend. */
function loadDevEnv() {
  if (app.isPackaged) return
  const file = path.join(__dirname, '..', '..', '.env')
  if (!fs.existsSync(file)) return
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^["']|["']$/g, '')
  }
}

module.exports = { agentDir, agentDataDir, userFile, loadDevEnv }
