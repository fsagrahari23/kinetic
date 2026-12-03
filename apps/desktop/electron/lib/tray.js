// @ts-check
/** System tray / menu bar icon: status at a glance, open, pause sharing, quit. */
const { Menu, Tray, nativeImage } = require('electron')
const path = require('path')

const ASSETS = path.join(__dirname, '..', '..', 'assets')

/**
 * @param {{ open: () => void, toggleSharing: () => void, quit: () => void }} actions
 */
function createTray(actions) {
  const icon = process.platform === 'darwin'
    ? nativeImage.createFromPath(path.join(ASSETS, 'trayTemplate.png'))
    : nativeImage.createFromPath(path.join(ASSETS, 'tray.png'))
  if (process.platform === 'darwin') icon.setTemplateImage(true)
  const tray = new Tray(icon)
  tray.on('click', actions.open)

  /** @param {{ hosting: boolean, agentOnline: boolean, pods: number }} status */
  function update(status) {
    const line = !status.hosting
      ? 'Managing cluster (not sharing)'
      : status.agentOnline
        ? `Sharing · ${status.pods} active session${status.pods === 1 ? '' : 's'}`
        : 'Sharing paused'
    tray.setToolTip(`Kinetic Provider: ${line}`)
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: line, enabled: false },
      { type: 'separator' },
      { label: 'Open Kinetic Provider', click: actions.open },
      ...(status.hosting
        ? [{ label: status.agentOnline ? 'Pause sharing' : 'Resume sharing', click: actions.toggleSharing }]
        : []),
      { type: 'separator' },
      { label: 'Quit', click: actions.quit },
    ]))
  }

  update({ hosting: false, agentOnline: false, pods: 0 })
  return { tray, update }
}

module.exports = { createTray }
