/**
 * Optimistic route protection: signed-out visitors are sent to /login before
 * protected pages render. (Real authorisation happens in the API.)
 */
import { NextResponse, type NextRequest } from 'next/server'

const SESSION_COOKIE = 'kinetic_session'
const PROTECTED = ['/dashboard', '/account', '/rent', '/sessions', '/jupyter']
const AUTH_PAGES = ['/login', '/signup']

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl
  const signedIn = Boolean(request.cookies.get(SESSION_COOKIE)?.value)

  if (!signedIn && PROTECTED.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    const url = new URL('/login', request.url)
    url.searchParams.set('next', pathname + search)
    return NextResponse.redirect(url)
  }
  if (signedIn && AUTH_PAGES.includes(pathname)) {
    return NextResponse.redirect(new URL('/dashboard', request.url))
  }
  return NextResponse.next()
}

export const config = {
  matcher: ['/dashboard/:path*', '/account/:path*', '/rent/:path*', '/sessions/:path*', '/jupyter/:path*', '/login', '/signup'],
}
