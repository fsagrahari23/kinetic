// The renderer's only door to the system. Exposed as window.kinetic; typed in
// src/types/kinetic.d.ts. Secrets (sign-in token, machine key, agent secret)
// stay in the main process.
const { contextBridge, ipcRenderer } = require('electron')

const call = (channel) => (...args) => ipcRenderer.invoke(channel, ...args)
const on = (channel) => (callback) => {
  const handler = (_event, payload) => callback(payload)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.removeListener(channel, handler)
}

contextBridge.exposeInMainWorld('kinetic', {
  app: {
    state: call('app:state'),
    updateSettings: call('app:update-settings'),
    openExternal: call('app:open-external'),
  },
  auth: {
    probe: call('auth:probe'),
    login: call('auth:login'),
    register: call('auth:register'),
    logout: call('auth:logout'),
    onExpired: on('auth:expired'),
  },
  api: { request: call('api:request') },
  agent: {
    health: call('agent:health'),
    telemetry: call('agent:telemetry'),
    clusterStatus: call('agent:cluster-status'),
    containerLogs: call('agent:container-logs'),
    stopContainer: call('agent:stop-container'),
    logs: call('agent:logs'),
    start: call('agent:start'),
    stop: call('agent:stop'),
    restart: call('agent:restart'),
    getConfig: call('agent:get-config'),
    saveConfig: call('agent:save-config'),
    register: call('agent:register'),
    onLog: on('agent:log'),
  },
  setup: {
    checks: call('setup:checks'),
    installDeps: call('setup:install-deps'),
    pullImage: call('setup:pull-image'),
    onLog: on('maintenance:log'),
  },
  updates: {
    status: call('updates:status'),
    check: call('updates:check'),
    install: call('updates:install'),
    onStatus: on('updates:status'),
  },
})
