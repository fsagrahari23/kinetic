// @ts-check
/**
 * Runs and talks to the host agent (apps/agent/kinetic_agent) on this machine.
 *
 * The agent's local API listens on 127.0.0.1 and needs the secret it writes to
 * agent_secret.txt; only this process reads that file.
 */
const { EventEmitter } = require('events')
const { spawn } = require('child_process')
const fs = require('fs')
const path = require('path')
const { run } = require('./exec')
const { agentDataDir, agentDir } = require('./paths')
const settings = require('./settings')
const backend = require('./backend')

const AGENT_URL = (process.env.AGENT_URL || 'http://127.0.0.1:9000').replace(/\/+$/, '')
const CONTAINER_NAME = /^jupyter-[0-9a-f]{8}$/
const MAX_LOG_LINES = 500
// A busy agent (e.g. while starting a session) can miss a health check. Only call it
// offline after this many misses in a row, or at once if its process has exited.
const MISSES_BEFORE_OFFLINE = 3
const HEALTH_TIMEOUT_MS = 4000

class AgentManager extends EventEmitter {
  constructor() {
    super()
    /** @type {import('child_process').ChildProcess | null} */
    this.process = null
    /** @type {string[]} */
    this.logs = []
    /** @type {string | null} */
    this.python = null
    /** Last good /health answer, served while the agent is briefly unresponsive. */
    this.lastHealth = null
    this.healthMisses = 0
  }

  // --- files --------------------------------------------------------------------

  readFile(name) {
    try {
      return fs.readFileSync(path.join(agentDataDir(), name), 'utf8').trim()
    } catch {
      return ''
    }
  }

  /** Sharing limits from host_config.json (the agent re-reads it every heartbeat). */
  readConfig() {
    try {
      return JSON.parse(this.readFile('host_config.json'))
    } catch {
      return null
    }
  }

  /** @param {{ shared_vram_gb: number, shared_cpus: number, shared_ram_gb: number }} config */
  writeConfig(config) {
    const clean = {
      shared_vram_gb: positive(config?.shared_vram_gb, 'GPU memory'),
      shared_cpus: Math.round(positive(config?.shared_cpus, 'CPU cores')),
      shared_ram_gb: positive(config?.shared_ram_gb, 'RAM'),
    }
    fs.writeFileSync(path.join(agentDataDir(), 'host_config.json'), JSON.stringify(clean, null, 2))
    return clean
  }

  machineKey() {
    return this.readFile('machine_key.txt')
  }

  // --- local API ----------------------------------------------------------------

  /**
   * @param {string} method @param {string} route
   * @param {unknown} [body] @param {number} [timeout]
   */
  async api(method, route, body, timeout = 3000) {
    const response = await fetch(`${AGENT_URL}${route}`, {
      method,
      headers: { 'content-type': 'application/json', 'x-agent-secret': this.readFile('agent_secret.txt') },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(data.message || data.error || `Agent returned ${response.status}`)
    return data
  }

  /** One /health request, no smoothing. */
  async probe() {
    try {
      const response = await fetch(`${AGENT_URL}/health`, { signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS) })
      if (!response.ok) return { online: false, data: null }
      return { online: true, data: await response.json() }
    } catch {
      return { online: false, data: null }
    }
  }

  /**
   * Is the agent running? Tolerates a few slow or missed answers so a busy agent
   * doesn't flicker to "paused" (and fire "Sharing stopped" notifications);
   * `stale: true` marks an answer repeated from the last good check.
   */
  async health() {
    const result = await this.probe()
    if (result.online) {
      this.lastHealth = result.data
      this.healthMisses = 0
      return result
    }
    this.healthMisses += 1
    const exited = this.process !== null && this.process.exitCode !== null
    if (this.lastHealth && !exited && this.healthMisses < MISSES_BEFORE_OFFLINE) {
      return { online: true, data: this.lastHealth, stale: true }
    }
    this.lastHealth = null
    return { online: false, data: null }
  }

  forgetHealth() {
    this.lastHealth = null
    this.healthMisses = 0
  }

  async containerLogs() {
    try {
      return await this.api('GET', '/container-logs')
    } catch (err) {
      return { containers: [], logs: {}, error: message(err) }
    }
  }

  /** @param {string} name */
  async stopContainer(name) {
    if (typeof name !== 'string' || !CONTAINER_NAME.test(name)) throw new Error('Invalid container name')
    return this.api('POST', '/stop-container', { container_name: name }, 20_000)
  }

  /** This machine's record and sessions on the server, authenticated with the machine key. */
  async clusterStatus() {
    const key = this.machineKey()
    if (!key) return { connected: false, enrolled: false, machine: null, jobs: [] }
    try {
      const data = await backend.call('GET', '/agent/me', { token: key, timeout: 4000 })
      return { connected: true, enrolled: true, machine: data.machine, jobs: data.jobs || [] }
    } catch (err) {
      const status = err instanceof backend.HttpError ? err.status : 0
      return { connected: false, enrolled: status !== 401, machine: null, jobs: [], error: message(err) }
    }
  }

  // --- enrollment ---------------------------------------------------------------

  /**
   * Link this machine to the signed-in account: create a one-time enrollment
   * token as the user, then hand it to the agent, which trades it for a machine key.
   */
  async register() {
    const health = await this.health()
    if (!health.online) {
      const started = await this.start()
      if (!started.success) throw new Error(started.error || 'The agent could not start')
    }
    const { enrollment_token: token } = await backend.asUser('POST', '/provider/enrollment-tokens')
    const result = await this.api('POST', '/enroll', { enrollment_token: token }, 20_000)
    this.log(`Registered this machine as ${result.machine_id}`)
    return { machineId: result.machine_id }
  }

  // --- process ------------------------------------------------------------------

  /** @param {string} line */
  log(line) {
    const stamped = `[${new Date().toLocaleTimeString()}] ${line}`
    this.logs.push(stamped)
    if (this.logs.length > MAX_LOG_LINES) this.logs.splice(0, this.logs.length - MAX_LOG_LINES)
    this.emit('log', stamped)
  }

  /** Python inside the agent's private virtualenv (created by diagnostics.installAgentDeps). */
  venvPython() {
    const bin = process.platform === 'win32' ? path.join('Scripts', 'python.exe') : path.join('bin', 'python')
    const file = path.join(agentDataDir(), 'venv', bin)
    return fs.existsSync(file) ? file : null
  }

  /** A system Python 3 to create the virtualenv with. */
  async systemPython() {
    const candidates = process.platform === 'win32' ? ['py -3', 'python', 'python3'] : ['python3', 'python']
    for (const cmd of candidates) {
      const res = await run(`${cmd} -c "import sys; print(sys.executable)"`, { timeout: 3000 })
      if (res.success && res.stdout && !/not found/i.test(res.stdout)) {
        const exe = res.stdout.split('\n').pop()?.trim()
        if (exe) return exe
      }
    }
    return null
  }

  /** The Python that runs the agent: the private venv if set up, otherwise the system one. */
  async findPython() {
    if (this.python && fs.existsSync(this.python)) return this.python
    this.python = this.venvPython() || (await this.systemPython())
    return this.python
  }

  /** Start the agent unless one is already answering. */
  async start() {
    if ((await this.health()).online) return { success: true, message: 'Agent already running' }

    const script = path.join(agentDir(), 'agent.py')
    if (!fs.existsSync(script)) return { success: false, error: `agent.py not found at ${script}` }
    const python = await this.findPython()
    if (!python) return { success: false, error: 'Python 3.10+ was not found. Install it, then try again.' }

    this.log(`Starting agent with ${python}`)
    const child = spawn(python, [script, '--yes'], {
      cwd: agentDir(),
      env: {
        ...process.env,
        HEADLESS: '1',
        BACKEND_URL: settings.get().serverUrl,
        KINETIC_AGENT_DATA_DIR: agentDataDir(),
        PYTHONUNBUFFERED: '1',
      },
      stdio: 'pipe',
      windowsHide: true,
    })
    this.process = child
    const onData = (chunk) => String(chunk).split('\n').filter((l) => l.trim()).forEach((l) => this.log(l.trim()))
    child.stdout?.on('data', onData)
    child.stderr?.on('data', onData)
    child.on('error', (err) => this.log(`Agent failed to start: ${err.message}`))
    child.on('close', (code) => {
      this.log(`Agent exited (code ${code})`)
      if (this.process === child) this.process = null
      this.forgetHealth()
      this.emit('exit', code)
    })

    for (let i = 0; i < 15; i++) {
      await new Promise((r) => setTimeout(r, 1000))
      if ((await this.probe()).online) {
        this.log('Agent is running')
        this.emit('started')
        return { success: true, message: 'Agent started' }
      }
      if (!this.process) break
    }
    return { success: false, error: 'The agent did not respond. See the logs on the Pods screen.' }
  }

  /** Stop the agent; it ends every renter session on this machine first. */
  async stop() {
    try {
      await this.api('POST', '/shutdown', {}, 5000)
    } catch {
      // not running, or already stopping
    }
    if (this.process) {
      const child = this.process
      setTimeout(() => {
        if (!child.killed && child.exitCode === null) child.kill()
      }, 3000)
    }
    this.forgetHealth()
    this.emit('stopped')
    return { success: true }
  }

  async restart() {
    await this.stop()
    await new Promise((r) => setTimeout(r, 2000))
    return this.start()
  }
}

function positive(value, label) {
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0) throw new Error(`${label} must be a positive number`)
  return Math.round(n * 10) / 10
}

function message(err) {
  return err instanceof Error ? err.message : String(err)
}

module.exports = { AgentManager, AGENT_URL }
