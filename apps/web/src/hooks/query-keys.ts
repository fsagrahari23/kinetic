/** Every TanStack Query cache key in one place, so invalidation stays consistent. */
export const queryKeys = {
  me: ['me'] as const,
  config: ['config'] as const,
  machines: ['machines'] as const,
  session: (id: number) => ['session', id] as const,
  myMachines: ['provider', 'machines'] as const,
  history: (limit: number) => ['sessions', 'history', limit] as const,
  usage: (days: number) => ['usage', days] as const,
  credits: ['credits'] as const,
  sharing: ['provider', 'sharing'] as const,
}
