// @ts-check
/**
 * "Is this computer ready to share its GPU?" checks for the setup wizard and
 * Settings, plus the fixes they offer (install agent dependencies, pre-pull
 * the session image).
 */
const path = require('path')
const { run, stream } = require('./exec')
const { agentDataDir, agentDir } = require('./paths')
const hardware = require('./hardware')
const settings = require('./settings')
const backend = require('./backend')

const DOCKER_IMAGE = process.env.DOCKER_IMAGE || 'quay.io/jupyter/pytorch-notebook:cuda12-python-3.11.8'
const PY_MODULES = ['flask', 'requests', 'docker', 'psutil']

/**
 * @typedef {{ id: string, label: string, status: 'pass' | 'warn' | 'fail', detail: string,
 *             fix?: 'install-agent-deps' | 'pull-image', help?: string }} Check
 */

/** @param {import('./agent').AgentManager} agent */
async function runChecks(agent) {
  const [server, gpu, docker, python, telemetry] = await Promise.all([
    checkServer(), checkGpu(), checkDocker(), checkPython(agent), hardware.telemetry().catch(() => null),
  ])
  const runtime = docker.status === 'pass' ? await checkGpuRuntime() : null
  /** @type {Check[]} */
  const checks = [server, gpu, docker, ...(runtime ? [runtime] : []), python]
  return {
    checks,
    canHost: checks.every((c) => c.status !== 'fail'),
    hasGpu: gpu.status === 'pass',
    hardware: telemetry,
  }
}

/** @returns {Promise<Check>} */
async function checkServer() {
  const url = settings.get().serverUrl
  try {
    const { status } = await backend.request('GET', '/healthz', { timeout: 5000 })
    return status === 200
      ? { id: 'server', label: 'Kinetic server', status: 'pass', detail: `Connected to ${url}` }
      : { id: 'server', label: 'Kinetic server', status: 'fail', detail: `${url} answered ${status}` }
  } catch (err) {
    return { id: 'server', label: 'Kinetic server', status: 'fail', detail: err instanceof Error ? err.message : String(err) }
  }
}

/** @returns {Promise<Check>} */
async function checkGpu() {
  const gpu = await hardware.nvidiaSmi()
  if (gpu) {
    return {
      id: 'gpu', label: 'NVIDIA GPU', status: 'pass',
      detail: `${gpu.model} · ${(gpu.total_vram_mb / 1024).toFixed(1)} GB`,
    }
  }
  return {
    id: 'gpu', label: 'NVIDIA GPU', status: 'fail',
    detail: 'nvidia-smi was not found or found no GPU.',
    help: process.platform === 'darwin'
      ? 'Macs can’t share a GPU with Kinetic (Docker has no GPU access on macOS). You can still use this app to manage your cluster.'
      : 'Install the latest NVIDIA driver, then run the checks again.',
  }
}

/** @returns {Promise<Check>} */
async function checkDocker() {
  const res = await run('docker version --format "{{.Server.Version}}"', { timeout: 5000 })
  if (res.success && res.stdout) {
    return { id: 'docker', label: 'Docker', status: 'pass', detail: `Docker Engine ${res.stdout}` }
  }
  const installed = (await run('docker --version', { timeout: 3000 })).success
  return {
    id: 'docker', label: 'Docker', status: 'fail',
    detail: installed ? 'Docker is installed but not running.' : 'Docker is not installed.',
    help: installed
      ? 'Start Docker (Docker Desktop on Windows), then run the checks again.'
      : process.platform === 'win32'
        ? 'Install Docker Desktop with the WSL 2 backend.'
        : 'Install Docker Engine: https://docs.docker.com/engine/install/',
  }
}

/** @returns {Promise<Check>} */
async function checkGpuRuntime() {
  const res = await run('docker info --format "{{json .Runtimes}}"', { timeout: 5000 })
  if (res.success && /nvidia/i.test(res.stdout)) {
    return { id: 'gpu-runtime', label: 'GPU access in Docker', status: 'pass', detail: 'NVIDIA Container Toolkit found' }
  }
  return {
    id: 'gpu-runtime', label: 'GPU access in Docker', status: 'warn',
    detail: process.platform === 'win32'
      ? 'Docker Desktop passes the GPU through WSL 2; make sure the NVIDIA driver for WSL is installed.'
      : 'The NVIDIA Container Toolkit was not detected.',
    help: process.platform === 'win32' ? undefined
      : 'Install it: https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/install-guide.html',
  }
}

/** @param {import('./agent').AgentManager} agent @returns {Promise<Check>} */
async function checkPython(agent) {
  const python = await agent.findPython()
  if (!python) {
    return {
      id: 'python', label: 'Python', status: 'fail', detail: 'Python 3.10 or newer was not found.',
      help: 'Install Python 3.10+ from python.org (tick “Add to PATH” on Windows), then restart the app.',
    }
  }
  const version = await run(`"${python}" -c "import sys; print('%d.%d' % sys.version_info[:2])"`, { timeout: 4000 })
  const [major, minor] = version.stdout.split('.').map(Number)
  if (!(major > 3 || (major === 3 && minor >= 10))) {
    return { id: 'python', label: 'Python', status: 'fail', detail: `Python ${version.stdout} is too old; 3.10+ is required.` }
  }
  const deps = await run(`"${python}" -c "import ${PY_MODULES.join(', ')}"`, { timeout: 8000 })
  return deps.success
    ? { id: 'python', label: 'Python', status: 'pass', detail: `Python ${version.stdout} with agent dependencies` }
    : { id: 'python', label: 'Python', status: 'fail', detail: `Python ${version.stdout}, but the agent's packages are missing.`, fix: 'install-agent-deps' }
}

/**
 * @param {import('./agent').AgentManager} agent
 * @param {(line: string) => void} onLine
 */
async function installAgentDeps(agent, onLine) {
  // A private virtualenv avoids touching the system Python (and PEP 668 "externally managed" errors).
  let python = agent.venvPython()
  if (!python) {
    const system = await agent.systemPython()
    if (!system) throw new Error('Python 3.10+ was not found')
    const venv = path.join(agentDataDir(), 'venv')
    onLine(`Creating a private Python environment in ${venv}…`)
    const created = await stream(system, ['-m', 'venv', venv], { onLine, timeout: 120_000 })
    python = agent.venvPython()
    if (!created.success || !python) {
      throw new Error(process.platform === 'linux'
        ? 'Could not create a virtualenv. On Debian/Ubuntu run: sudo apt install python3-venv'
        : 'Could not create a virtualenv; see the output above')
    }
  }
  agent.python = null
  onLine("Installing the agent's Python packages…")
  const requirements = path.join(agentDir(), 'requirements.txt')
  const res = await stream(python, ['-m', 'pip', 'install', '--disable-pip-version-check', '-r', requirements], { onLine, timeout: 600_000 })
  if (!res.success) throw new Error('pip install failed; see the output above')
  onLine('Done.')
}

/** Download the session image now so the first renter doesn't wait for it. @param {(line: string) => void} onLine */
async function pullImage(onLine) {
  onLine(`Downloading ${DOCKER_IMAGE} (several GB; this can take a while)…`)
  let last = ''
  const res = await stream('docker', ['pull', DOCKER_IMAGE], {
    timeout: 3_600_000,
    onLine: (line) => {
      // docker prints a progress line per layer; only forward meaningful changes
      const short = line.replace(/\s+\[[=> ]+\].*$/, '')
      if (short !== last) onLine((last = short))
    },
  })
  if (!res.success) throw new Error('docker pull failed; see the output above')
  onLine('Image ready.')
}

module.exports = { runChecks, installAgentDeps, pullImage, DOCKER_IMAGE }
