/**
 * Server-only helpers for talking to the Kinetic API from Next.js route handlers.
 * The browser never sees the API token: it lives in an httpOnly cookie that
 * only this server reads.
 */
import 'server-only'
import type { NextRequest } from 'next/server'

/** Where the Next.js server reaches the API (e.g. http://backend:8000 in Docker). */
export const BACKEND_INTERNAL_URL = (
  process.env.BACKEND_INTERNAL_URL || process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:8000'
).replace(/\/+$/, '')

export const SESSION_COOKIE = 'kinetic_session'
export const SESSION_MAX_AGE = 60 * 60 * 24 * 7 // matches the API's default token lifetime

export function isHttps(request: NextRequest): boolean {
  return request.nextUrl.protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https'
}

export function sessionCookie(request: NextRequest, token: string) {
  return {
    name: SESSION_COOKIE,
    value: token,
    httpOnly: true,
    secure: isHttps(request),
    sameSite: 'lax' as const,
    path: '/',
    maxAge: SESSION_MAX_AGE,
  }
}

/**
 * CSRF defence for cookie-authenticated writes: the request must come from this
 * site (Origin, or Sec-Fetch-Site, must match). SameSite=Lax covers most cases;
 * this closes the rest.
 */
export function isSameOrigin(request: NextRequest): boolean {
  const fetchSite = request.headers.get('sec-fetch-site')
  if (fetchSite && fetchSite !== 'same-origin') return false
  const origin = request.headers.get('origin')
  if (!origin) return fetchSite === 'same-origin'
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host')
  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}

/** Headers that identify the real client to the API (rate limits, logs). */
export function forwardingHeaders(request: NextRequest): Record<string, string> {
  const headers: Record<string, string> = {}
  const ip = request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip')
  if (ip) headers['x-forwarded-for'] = ip
  const requestId = request.headers.get('x-request-id')
  if (requestId) headers['x-request-id'] = requestId
  return headers
}

export function jsonError(status: number, detail: string, code: string) {
  return Response.json({ detail, code }, { status })
}
