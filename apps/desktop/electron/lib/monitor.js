// @ts-check
/**
 * Watches the agent in the background (also while the window is hidden):
 * native notifications when renter sessions start/end or the safety guard
 * steps in, and tray status updates.
 */
const { Notification } = require('electron')
const path = require('path')
const settings = require('./settings')

const ICON = path.join(__dirname, '..', '..', 'assets', 'icon.png')

/**
 * @param {import('./agent').AgentManager} agent
 * @param {(status: { hosting: boolean, agentOnline: boolean, pods: number }) => void} onStatus
 */
function startMonitor(agent, onStatus) {
  /** @type {Set<string> | null} */
  let known = null
  let lastAlert = 0
  let wasOnline = false
  // Pausing from the app or tray is not news: don't notify about it.
  let userStopped = false
  agent.on('stopped', () => { userStopped = true })

  const notify = (title, body) => {
    if (!settings.get().notifications || !Notification.isSupported()) return
    new Notification({ title, body, icon: ICON, silent: false }).show()
  }

  const tick = async () => {
    const s = settings.get()
    const hosting = s.setupComplete && s.mode === 'host'
    const health = hosting ? await agent.health() : { online: false, data: null }
    const pods = /** @type {string[]} */ (health.data?.active_containers || [])
    onStatus({ hosting, agentOnline: health.online, pods: pods.length })
    if (!hosting) return

    if (health.online) {
      const current = new Set(pods)
      if (known) {
        const started = pods.filter((p) => !known?.has(p)).length
        const ended = [...known].filter((p) => !current.has(p)).length
        if (started) notify('Someone is using your GPU', `${started} new session${started > 1 ? 's' : ''} started on this machine.`)
        if (ended) notify('Session ended', `${ended} session${ended > 1 ? 's' : ''} finished; the resources are free again.`)
      }
      known = current

      for (const alert of health.data?.overload_alerts || []) {
        if (alert.time > lastAlert) {
          if (lastAlert) notify('Kinetic protected your computer', alert.message || alert.reason)
          lastAlert = alert.time
        }
      }
      if (!lastAlert) lastAlert = Date.now() / 1000
    } else if (wasOnline && !userStopped) {
      // health() already waited out brief hiccups, so this is a real stop or crash.
      notify('Sharing stopped', 'The Kinetic agent is no longer running on this machine.')
      known = null
    }
    if (health.online) userStopped = false
    wasOnline = health.online
  }

  tick()
  const timer = setInterval(tick, 5000)
  return () => clearInterval(timer)
}

module.exports = { startMonitor }
