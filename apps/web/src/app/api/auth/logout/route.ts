import { NextResponse, type NextRequest } from 'next/server'
import { isSameOrigin, jsonError, SESSION_COOKIE } from '@/lib/server/backend'

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return jsonError(403, 'Cross-site request blocked', 'forbidden')
  const response = new NextResponse(null, { status: 204 })
  response.cookies.delete(SESSION_COOKIE)
  return response
}
