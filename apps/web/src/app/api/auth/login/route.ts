import type { NextRequest } from 'next/server'
import { authenticate } from '@/lib/server/auth'

/** Sign in: exchange credentials for an httpOnly session cookie. */
export async function POST(request: NextRequest) {
  return authenticate(request, '/auth/login')
}
