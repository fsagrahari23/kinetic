/**
 * Custom hooks. Polled/remote data goes through TanStack Query (cached,
 * deduplicated, refetched on an interval); app-wide state (settings, user,
 * current screen) lives in React context under src/state.
 */
export { queryKeys } from './query-keys'
export {
  useAgentControl, useAgentHealth, useAgentLogs, useClusterStatus, useContainerLogs, useRegisterMachine,
  useSaveSharingConfig, useSharingConfig, useStopPod, useTelemetry,
} from './use-agent'
export {
  useChangePassword, useCredits, useMe, useMyMachines, useMyUsage, useSetSchedule, useSetSharing, useSharing,
} from './use-account'
export {
  useAdminDashboard, useCreateUser, useDeleteUser, useGrantCredits, usePeople, usePeopleScope, usePeopleUsage,
  useTerminateSession, useUpdateUser, type GrantCreditsArgs, type PeopleScope, type UpdateUserArgs,
} from './use-admin'
export { useChecks, useMaintenance, useMaintenanceLog } from './use-setup'
export { useUpdates } from './use-updates'
