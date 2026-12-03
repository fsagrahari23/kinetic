import { NextResponse, type NextRequest } from 'next/server'
import { BACKEND_INTERNAL_URL, forwardingHeaders, isSameOrigin, jsonError, sessionCookie } from './backend'

/** Call the API's login/register endpoint and turn the token into a session cookie. */
export async function authenticate(request: NextRequest, path: '/auth/login' | '/auth/register') {
  if (!isSameOrigin(request)) return jsonError(403, 'Cross-site request blocked', 'forbidden')
  let upstream: Response
  try {
    upstream = await fetch(`${BACKEND_INTERNAL_URL}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...forwardingHeaders(request) },
      body: await request.text(),
      cache: 'no-store',
    })
  } catch {
    return jsonError(502, 'The Kinetic API is unreachable. Try again in a moment.', 'upstream_unavailable')
  }
  const body = await upstream.json().catch(() => ({}))
  if (!upstream.ok) {
    return NextResponse.json(body, { status: upstream.status, headers: retryAfter(upstream) })
  }
  const response = NextResponse.json({ user: body.user }, { status: upstream.status })
  response.cookies.set(sessionCookie(request, body.access_token))
  return response
}

function retryAfter(upstream: Response): Record<string, string> {
  const value = upstream.headers.get('retry-after')
  return value ? { 'retry-after': value } : {}
}
