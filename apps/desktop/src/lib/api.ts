/**
 * Typed Kinetic API client for the renderer.
 *
 * Same openapi-fetch client and generated types as the web app, but requests
 * travel over IPC: the main process adds the signed-in user's token (which
 * the renderer never sees) and only forwards allow-listed routes.
 */
import type { paths } from '@kinetic/api-client'
import createClient from 'openapi-fetch'
import { bridge } from './bridge'

const ORIGIN = 'http://kinetic.invalid'

async function ipcFetch(input: Request): Promise<Response> {
  const url = new URL(input.url)
  const body = input.method === 'GET' || input.method === 'HEAD' ? undefined : await input.text()
  const result = await bridge.api.request({ method: input.method, path: url.pathname + url.search, body: body || undefined })
  if (!result.ok) {
    return Response.json({ detail: result.error.message, code: result.error.code }, { status: result.error.status || 500 })
  }
  const { status, data } = result.data
  if (status === 204) return new Response(null, { status })
  return Response.json(data, { status })
}

export const api = createClient<paths>({ baseUrl: ORIGIN, fetch: ipcFetch })

export { ApiError, errorMessage, isActiveSession, unwrap, type Me, type Schemas } from '@kinetic/api-client'
