// @ts-check
/** Child-process helpers with hard timeouts (a hung probe must never hang the app). */
const { exec, spawn } = require('child_process')

/**
 * Run a shell command; never rejects.
 * @param {string} cmd
 * @param {{ timeout?: number, cwd?: string }} [options]
 * @returns {Promise<{ success: boolean, stdout: string, stderr: string, error: string | null }>}
 */
function run(cmd, options = {}) {
  const timeoutMs = options.timeout || 3000
  return new Promise((resolve) => {
    let done = false
    const finish = (result) => {
      if (!done) {
        done = true
        clearTimeout(timer)
        resolve(result)
      }
    }
    const proc = exec(cmd, { cwd: options.cwd, windowsHide: true }, (error, stdout, stderr) => {
      finish({
        success: !error,
        stdout: String(stdout || '').trim(),
        stderr: String(stderr || '').trim(),
        error: error ? error.message : null,
      })
    })
    const timer = setTimeout(() => {
      kill(proc.pid)
      finish({ success: false, stdout: '', stderr: 'Timed out', error: 'Timed out' })
    }, timeoutMs)
  })
}

/**
 * Run a program and stream its output line by line.
 * @param {string} file
 * @param {string[]} args
 * @param {{ onLine: (line: string) => void, timeout?: number, cwd?: string }} options
 * @returns {Promise<{ success: boolean, code: number | null }>}
 */
function stream(file, args, { onLine, timeout = 600_000, cwd }) {
  return new Promise((resolve) => {
    const proc = spawn(file, args, { cwd, windowsHide: true })
    let buffer = ''
    const push = (chunk) => {
      buffer += chunk.toString()
      const lines = buffer.split(/\r?\n|\r/)
      buffer = lines.pop() || ''
      lines.filter((l) => l.trim()).forEach(onLine)
    }
    proc.stdout.on('data', push)
    proc.stderr.on('data', push)
    const timer = setTimeout(() => {
      onLine('Timed out.')
      kill(proc.pid)
    }, timeout)
    proc.on('error', (err) => {
      clearTimeout(timer)
      onLine(err.message)
      resolve({ success: false, code: null })
    })
    proc.on('close', (code) => {
      clearTimeout(timer)
      if (buffer.trim()) onLine(buffer.trim())
      resolve({ success: code === 0, code })
    })
  })
}

/** @param {number | undefined} pid */
function kill(pid) {
  if (!pid) return
  try {
    if (process.platform === 'win32') exec(`taskkill /F /T /PID ${pid}`, () => {})
    else process.kill(pid, 'SIGKILL')
  } catch {
    // already gone
  }
}

module.exports = { run, stream }
