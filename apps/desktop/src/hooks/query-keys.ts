export const queryKeys = {
  agentHealth: ['agent', 'health'] as const,
  telemetry: ['agent', 'telemetry'] as const,
  clusterStatus: ['agent', 'cluster'] as const,
  containerLogs: ['agent', 'container-logs'] as const,
  sharingConfig: ['agent', 'config'] as const,
  checks: ['setup', 'checks'] as const,
  me: ['me'] as const,
  myMachines: ['provider', 'machines'] as const,
  usage: (days: number) => ['usage', days] as const,
  credits: ['credits'] as const,
  admin: ['admin'] as const,
  adminDashboard: ['admin', 'dashboard'] as const,
  // Both scopes sit under 'admin' so one invalidation refreshes either list.
  people: (scope: 'admin' | 'provider') => ['admin', 'people', scope] as const,
  peopleUsage: (scope: 'admin' | 'provider', days: number) => ['admin', 'usage', scope, days] as const,
  sharing: ['provider', 'sharing'] as const,
  updates: ['updates'] as const,
}
