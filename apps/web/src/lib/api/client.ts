/**
 * Typed API client for the Kinetic backend.
 *
 * The browser calls same-origin /api/* routes; the Next.js server adds the
 * user's token from an httpOnly cookie (see app/api/[...path]/route.ts).
 * Types come from @kinetic/api-client (generated from the backend's OpenAPI
 * schema with `npm run api:generate` at the repo root).
 */
import { ApiError, errorMessage, type paths, type Schemas } from '@kinetic/api-client'
import createClient from 'openapi-fetch'

export {
  ACTIVE_SESSION_STATES, ApiError, errorMessage, TERMINAL_SESSION_STATES, unwrap,
  type Me, type Schemas, type SessionStatus,
} from '@kinetic/api-client'

/** Public URL of the API, shown in install commands for GPU machines. */
export const BACKEND_URL = (process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:8000').replace(/\/+$/, '')

export const api = createClient<paths>({ baseUrl: '/api', credentials: 'same-origin' })

/** Sign-in / sign-up / sign-out go through dedicated routes that manage the cookie. */
export async function authRequest(path: 'login' | 'register' | 'logout', body?: unknown): Promise<{ user?: Schemas['UserPublic'] }> {
  const response = await fetch(`/api/auth/${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (response.status === 204) return {}
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new ApiError(errorMessage(data, 'Request failed'), response.status, data?.code)
  return data
}
