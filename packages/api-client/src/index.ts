/**
 * Shared by the web app and the desktop app.
 *
 * schema.d.ts is generated from the backend's OpenAPI schema; never edit it by
 * hand. After changing the API run:  npm run api:generate   (repo root)
 */
import type { components, paths } from './schema'

export type { components, paths }
export type Schemas = components['schemas']

export type Me = Schemas['MeResponse']
export type SessionStatus = Schemas['SessionStatusResponse']

/** States in which a session holds capacity and counts as the user's one active session. */
export const ACTIVE_SESSION_STATES = ['pending', 'provisioning', 'running'] as const
export const TERMINAL_SESSION_STATES = ['stopped', 'failed'] as const

export function isActiveSession(status: string | null | undefined): boolean {
  return !!status && (ACTIVE_SESSION_STATES as readonly string[]).includes(status)
}

/** Error thrown by API helpers; carries the backend's {detail, code}. */
export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message)
    this.name = 'ApiError'
  }
}

/** Human-readable message from an API error body ({detail, code, request_id}). */
export function errorMessage(error: unknown, fallback = 'Something went wrong'): string {
  if (error instanceof Error) return error.message
  if (error && typeof error === 'object' && 'detail' in error) {
    const detail = (error as { detail: unknown }).detail
    if (typeof detail === 'string') return detail
    if (Array.isArray(detail) && detail[0]?.msg) return String(detail[0].msg)
  }
  return fallback
}

/** Unwrap an openapi-fetch result, throwing ApiError on failure (for TanStack Query). */
export async function unwrap<T>(promise: Promise<{ data?: T; error?: unknown; response: Response }>): Promise<T> {
  const { data, error, response } = await promise
  if (error !== undefined || (data === undefined && response.status !== 204)) {
    const code = error && typeof error === 'object' && 'code' in error ? String((error as { code: unknown }).code) : undefined
    throw new ApiError(errorMessage(error, `Request failed (${response.status})`), response.status, code)
  }
  return data as T
}
