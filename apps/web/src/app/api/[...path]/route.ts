/**
 * Same-origin proxy to the Kinetic API. Adds the user's token from the
 * httpOnly session cookie, so browser code never handles it.
 * Only the routes the web app needs are forwarded.
 */
import { NextResponse, type NextRequest } from 'next/server'
import {
  BACKEND_INTERNAL_URL, forwardingHeaders, isSameOrigin, jsonError, SESSION_COOKIE,
} from '@/lib/server/backend'

const ALLOWED = [
  /^auth\/(me|config|change-password)$/,
  /^machines$/,
  /^rent$/,
  /^stop-session$/,
  /^start-jupyter$/,
  /^session-status\/\d+$/,
  /^sessions\/history$/,
  /^usage\/me$/,
  /^credits\/me$/,
  /^provider\/(enrollment-tokens|machines|sharing)$/,
  /^provider\/machines\/[A-Za-z0-9_.-]{1,64}\/schedule$/,
]

type Context = { params: Promise<{ path: string[] }> }

async function forward(request: NextRequest, { params }: Context) {
  const path = (await params).path.join('/')
  if (!ALLOWED.some((pattern) => pattern.test(path))) {
    return jsonError(404, 'Not found', 'not_found')
  }
  if (request.method !== 'GET' && !isSameOrigin(request)) {
    return jsonError(403, 'Cross-site request blocked', 'forbidden')
  }

  const token = request.cookies.get(SESSION_COOKIE)?.value
  const headers: Record<string, string> = { ...forwardingHeaders(request) }
  if (token) headers.authorization = `Bearer ${token}`
  const contentType = request.headers.get('content-type')
  if (contentType) headers['content-type'] = contentType

  let upstream: Response
  try {
    upstream = await fetch(`${BACKEND_INTERNAL_URL}/${path}${request.nextUrl.search}`, {
      method: request.method,
      headers,
      body: request.method === 'GET' || request.method === 'HEAD' ? undefined : await request.text(),
      cache: 'no-store',
    })
  } catch {
    return jsonError(502, 'The Kinetic API is unreachable. Try again in a moment.', 'upstream_unavailable')
  }

  const response = new NextResponse(upstream.body, {
    status: upstream.status,
    headers: {
      'content-type': upstream.headers.get('content-type') ?? 'application/json',
      'cache-control': 'no-store',
      ...(upstream.headers.get('x-request-id') ? { 'x-request-id': upstream.headers.get('x-request-id')! } : {}),
      ...(upstream.headers.get('retry-after') ? { 'retry-after': upstream.headers.get('retry-after')! } : {}),
    },
  })
  // Expired or revoked token: drop the cookie so the app shows the sign-in page.
  if (upstream.status === 401 && token) response.cookies.delete(SESSION_COOKIE)
  return response
}

export { forward as GET, forward as POST, forward as PUT, forward as PATCH, forward as DELETE }
