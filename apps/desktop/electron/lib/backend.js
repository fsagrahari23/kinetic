// @ts-check
/**
 * Calls to the Kinetic API from the main process.
 *
 * The renderer's typed client (openapi-fetch) sends requests through IPC to
 * `forward()`, which adds the signed-in user's token. Only the routes below
 * may be forwarded, so a compromised renderer can't reach anything else.
 */
const settings = require('./settings')
const session = require('./session')

/** @type {Array<[string, RegExp]>} */
const ALLOWED = [
  ['GET', /^\/auth\/(me|config)$/],
  ['POST', /^\/auth\/change-password$/],
  ['GET', /^\/machines$/],
  ['GET', /^\/provider\/machines$/],
  ['PUT', /^\/provider\/machines\/[A-Za-z0-9_.-]{1,64}\/schedule$/],
  ['GET', /^\/provider\/(sharing|users|usage)$/],
  ['PUT', /^\/provider\/sharing$/],
  ['POST', /^\/provider\/users$/],
  ['PATCH', /^\/provider\/users\/[0-9a-f]{32}$/],
  ['DELETE', /^\/provider\/users\/[0-9a-f]{32}$/],
  ['GET', /^\/usage\/me$/],
  ['GET', /^\/credits\/me$/],
  ['GET', /^\/admin\/(dashboard|machines|jobs|users|usage)$/],
  ['POST', /^\/admin\/users$/],
  ['POST', /^\/admin\/users\/[0-9a-f]{32}\/credits$/],
  ['PATCH', /^\/admin\/users\/[0-9a-f]{32}$/],
  ['DELETE', /^\/admin\/users\/[0-9a-f]{32}$/],
  ['POST', /^\/admin\/sessions\/\d+\/terminate$/],
]

class HttpError extends Error {
  /** @param {string} message @param {number} status @param {string} [code] */
  constructor(message, status, code) {
    super(message)
    this.status = status
    this.code = code
  }
}

/**
 * @param {string} method
 * @param {string} path
 * @param {{ body?: unknown, token?: string, baseUrl?: string, timeout?: number }} [options]
 * @returns {Promise<{ status: number, data: any }>}
 */
async function request(method, path, { body, token, baseUrl, timeout = 10_000 } = {}) {
  const url = `${baseUrl || settings.get().serverUrl}${path}`
  /** @type {Record<string, string>} */
  const headers = { accept: 'application/json' }
  if (body !== undefined) headers['content-type'] = 'application/json'
  if (token) headers.authorization = `Bearer ${token}`
  let response
  try {
    response = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
      redirect: 'error',
    })
  } catch (err) {
    const reason = err instanceof Error && err.name === 'TimeoutError' ? 'timed out' : 'is unreachable'
    throw new HttpError(`The Kinetic server at ${baseUrl || settings.get().serverUrl} ${reason}`, 0, 'unreachable')
  }
  const text = await response.text()
  let data = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = { detail: text.slice(0, 200) }
  }
  return { status: response.status, data }
}

/**
 * Like request(), but throws HttpError on non-2xx responses.
 * @param {string} method @param {string} path
 * @param {Parameters<typeof request>[2]} [options]
 */
async function call(method, path, options) {
  const { status, data } = await request(method, path, options)
  if (status < 200 || status >= 300) {
    const detail = typeof data?.detail === 'string' ? data.detail : Array.isArray(data?.detail) ? data.detail[0]?.msg : null
    throw new HttpError(detail || `Request failed (${status})`, status, data?.code)
  }
  return data
}

/** Sign in, remember the token, and return the user. */
async function login(serverUrl, email, password) {
  const baseUrl = settings.normalizeServerUrl(serverUrl)
  const data = await call('POST', '/auth/login', { baseUrl, body: { email, password } })
  settings.update({ serverUrl: baseUrl })
  session.set({ token: data.access_token, serverUrl: baseUrl, user: data.user })
  return data.user
}

/**
 * Create a provider account, remember the token, and return the user.
 * @param {string} serverUrl @param {string} email @param {string} password
 * @param {'public' | 'private'} sharing who may use this provider's machines
 */
async function register(serverUrl, email, password, sharing) {
  const baseUrl = settings.normalizeServerUrl(serverUrl)
  const data = await call('POST', '/auth/register', {
    baseUrl, body: { email, password, account_type: 'provider', sharing },
  })
  settings.update({ serverUrl: baseUrl })
  session.set({ token: data.access_token, serverUrl: baseUrl, user: data.user })
  return data.user
}

/** The current session's token, or null if signed out / server changed. */
function token() {
  const s = session.get()
  if (!s || s.serverUrl !== settings.get().serverUrl) return null
  return s.token
}

/** Authenticated call as the signed-in user. */
async function asUser(method, path, body) {
  const t = token()
  if (!t) throw new HttpError('Sign in first', 401, 'unauthenticated')
  return call(method, path, { body, token: t })
}

/**
 * Forward a request from the renderer's typed client.
 * @param {{ method: string, path: string, body?: string }} req
 * @param {() => void} onUnauthorized called when the token was rejected
 */
async function forward(req, onUnauthorized) {
  const method = String(req?.method || '').toUpperCase()
  const pathOnly = String(req?.path || '').split('?')[0]
  if (!ALLOWED.some(([m, pattern]) => m === method && pattern.test(pathOnly))) {
    return { status: 403, data: { detail: 'This request is not allowed from the desktop app', code: 'forbidden' } }
  }
  const t = token()
  if (!t) return { status: 401, data: { detail: 'Sign in first', code: 'unauthenticated' } }
  let body
  if (req.body) {
    try {
      body = JSON.parse(req.body)
    } catch {
      return { status: 400, data: { detail: 'Invalid JSON body' } }
    }
  }
  try {
    const result = await request(method, req.path, { body, token: t })
    if (result.status === 401) onUnauthorized()
    return result
  } catch (err) {
    return { status: 503, data: { detail: err instanceof Error ? err.message : 'Server unreachable', code: 'unreachable' } }
  }
}

module.exports = { request, call, login, register, token, asUser, forward, HttpError }
