/** Types for window.kinetic (electron/preload.js). Keep the two in step. */

export type IpcResult<T> = { ok: true; data: T } | { ok: false; error: IpcError }
export interface IpcError { message: string; status?: number; code?: string }

export interface Settings {
  serverUrl: string
  setupComplete: boolean
  mode: 'host' | 'manage'
  runInBackground: boolean
  startAtLogin: boolean
  notifications: boolean
}

/** Who may use a provider's machines: anyone in the cluster, or only people they added. */
export type Sharing = 'public' | 'private'

export interface AppState {
  version: string
  platform: 'darwin' | 'win32' | 'linux' | string
  settings: Settings
  signedIn: boolean
  user: { id: string; email: string; is_admin: boolean; is_provider?: boolean; sharing?: Sharing | null } | null
  /** false when the OS has no keychain, so sign-in isn't remembered */
  keychain: boolean
  machine: { enrolled: boolean; machineId: string | null }
}

export interface GpuTelemetry {
  model: string
  total_vram_mb: number
  used_vram_mb: number
  free_vram_mb: number
  gpu_util_pct: number
  temp_c: number
  has_nvidia: boolean
  power_w?: number
  /** VRAM used by renter containers (agent only) */
  client_used_vram_mb?: number
}
export interface CpuTelemetry {
  cores: number
  physicalCores: number
  brand: string
  loadPct: number
  client_used_cores?: number
}
export interface RamTelemetry {
  totalGb: number
  usedGb: number
  freeGb: number
  usedPct: number
  client_used_gb?: number
}
export interface Telemetry { gpu: GpuTelemetry; cpu: CpuTelemetry; ram: RamTelemetry }

export interface SharingConfig { shared_vram_gb: number; shared_cpus: number; shared_ram_gb: number }

export interface ContainerUsage { vram_mb?: number; cpu_cores?: number; ram_gb?: number }

export interface OverloadAlert { time: number; reason: string; message: string }

export interface AgentHealthData extends Telemetry {
  status: string
  machine_id: string
  enrolled: boolean
  backend_url: string
  provider_config: SharingConfig | null
  active_containers: string[]
  active_jobs: number
  active_containers_telemetry: Record<string, ContainerUsage>
  overload_alerts: OverloadAlert[]
}
export interface AgentHealth { online: boolean; data: AgentHealthData | null }

export interface ClusterJob {
  id: number
  status: string
  container_name?: string | null
  vram_required_mb?: number | null
  cpu_cores?: number | null
  ram_gb?: number | null
  started_at?: string | null
}
export interface ClusterStatus {
  connected: boolean
  enrolled: boolean
  machine: {
    id: string
    status: string
    vram_total_mb?: number | null
    vram_free_mb?: number | null
    cpus?: number | null
    shared_ram_gb?: number | null
    gpu_utilization_percent?: number | null
    last_heartbeat?: string | null
  } | null
  jobs: ClusterJob[]
  error?: string
}

export interface ContainerInfo { name: string; id: string; image: string; status: string; port: string; created: string }
export interface ContainerLogs { containers: ContainerInfo[]; logs: Record<string, string[]>; error?: string }

export interface Check {
  id: string
  label: string
  status: 'pass' | 'warn' | 'fail'
  detail: string
  fix?: 'install-agent-deps' | 'pull-image'
  help?: string
}
export interface CheckResult { checks: Check[]; canHost: boolean; hasGpu: boolean; hardware: Telemetry | null }

export interface UpdateStatus {
  state: 'idle' | 'not-configured' | 'checking' | 'downloading' | 'up-to-date' | 'ready' | 'available' | 'error'
  /** The version running now. */
  current: string
  /** The newer version, when there is one. */
  version?: string
  /** Download progress, 0–100. */
  percent?: number
  /** For builds that can't update themselves: where to download the new version. */
  url?: string
  error?: string
}

type Call<A extends unknown[], R> = (...args: A) => Promise<IpcResult<R>>
type Listen<T> = (callback: (payload: T) => void) => () => void

export interface KineticBridge {
  app: {
    state: Call<[], AppState>
    updateSettings: Call<[Partial<Settings>], AppState>
    openExternal: Call<[string], void>
  }
  auth: {
    probe: Call<[string], { serverUrl: string; signupEnabled: boolean; providerSignupEnabled: boolean }>
    login: Call<[{ serverUrl: string; email: string; password: string }], AppState>
    /** Create a provider account (who may use your machines: public or private) and sign in. */
    register: Call<[{ serverUrl: string; email: string; password: string; sharing: Sharing }], AppState>
    logout: Call<[], AppState>
    onExpired: Listen<void>
  }
  api: {
    request: Call<[{ method: string; path: string; body?: string }], { status: number; data: unknown }>
  }
  agent: {
    health: Call<[], AgentHealth>
    telemetry: Call<[], Telemetry>
    clusterStatus: Call<[], ClusterStatus>
    containerLogs: Call<[], ContainerLogs>
    stopContainer: Call<[string], { status: string }>
    logs: Call<[], string[]>
    start: Call<[], { success: boolean; message?: string }>
    stop: Call<[], { success: boolean }>
    restart: Call<[], { success: boolean }>
    getConfig: Call<[], SharingConfig | null>
    saveConfig: Call<[SharingConfig], SharingConfig>
    register: Call<[], { machineId: string; state: AppState }>
    onLog: Listen<string>
  }
  setup: {
    checks: Call<[], CheckResult>
    installDeps: Call<[], void>
    pullImage: Call<[], void>
    onLog: Listen<string>
  }
  updates: {
    status: Call<[], UpdateStatus>
    check: Call<[], UpdateStatus>
    install: Call<[], void>
    onStatus: Listen<UpdateStatus>
  }
}

declare global {
  interface Window {
    kinetic: KineticBridge
  }
}
