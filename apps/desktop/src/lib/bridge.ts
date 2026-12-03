/**
 * Thin wrapper over window.kinetic (the Electron preload bridge): turns
 * { ok, data | error } results into resolved values or thrown errors, which
 * is what TanStack Query expects.
 */
import type { IpcResult, KineticBridge } from '@/types/kinetic'

export class BridgeError extends Error {
  constructor(message: string, readonly status?: number, readonly code?: string) {
    super(message)
    this.name = 'BridgeError'
  }
}

export async function unwrapIpc<T>(promise: Promise<IpcResult<T>>): Promise<T> {
  const result = await promise
  if (result.ok) return result.data
  throw new BridgeError(result.error.message, result.error.status, result.error.code)
}

/** True inside Electron. (False when the renderer is opened in a plain browser.) */
export const hasBridge = typeof window !== 'undefined' && 'kinetic' in window

export const bridge: KineticBridge = hasBridge
  ? window.kinetic
  : new Proxy({} as KineticBridge, {
      get: () => new Proxy({}, {
        get: (_t, name) => (String(name).startsWith('on')
          ? () => () => {}
          : () => Promise.resolve({ ok: false, error: { message: 'Open this page in the Kinetic Provider app' } })),
      }),
    })
