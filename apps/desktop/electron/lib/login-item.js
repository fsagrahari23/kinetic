// @ts-check
/** "Start Kinetic when I sign in to my computer". */
const { app } = require('electron')
const fs = require('fs')
const os = require('os')
const path = require('path')

const HIDDEN_ARG = '--hidden'

function linuxAutostartFile() {
  return path.join(os.homedir(), '.config', 'autostart', 'kinetic-provider.desktop')
}

/** @param {boolean} enabled */
function setStartAtLogin(enabled) {
  if (!app.isPackaged) return // would register the dev Electron binary
  if (process.platform === 'linux') {
    const file = linuxAutostartFile()
    if (enabled) {
      const exe = process.env.APPIMAGE || process.execPath
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, [
        '[Desktop Entry]', 'Type=Application', 'Name=Kinetic Provider',
        `Exec="${exe}" ${HIDDEN_ARG}`, 'X-GNOME-Autostart-enabled=true', '',
      ].join('\n'))
    } else {
      fs.rmSync(file, { force: true })
    }
    return
  }
  app.setLoginItemSettings({ openAtLogin: enabled, openAsHidden: true, args: [HIDDEN_ARG] })
}

/** True when the OS started us at login (so start in the tray, not a window). */
function launchedHidden() {
  return process.argv.includes(HIDDEN_ARG) || app.getLoginItemSettings().wasOpenedAsHidden
}

module.exports = { setStartAtLogin, launchedHidden }
