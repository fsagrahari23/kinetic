import type { NextRequest } from 'next/server'
import { authenticate } from '@/lib/server/auth'

/** Create an account and sign in. */
export async function POST(request: NextRequest) {
  return authenticate(request, '/auth/register')
}
