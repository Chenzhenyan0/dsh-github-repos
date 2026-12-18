/**
 * Host half of the github-repos bundle.
 *
 * The plugin owns one JSON endpoint, `POST /api/github-repos/rpc`, and nothing
 * else: the panel sends `{ action, payload }` and receives either
 * `{ ok: true, value }` or `{ ok: false, error }`. GitHub is called only from
 * here, so no request to api.github.com ever leaves the browser, and the token
 * never enters the page.
 *
 * `auth` is left at the default `required`, which the WebServer resolves by
 * running the Connection trust check (loopback or a declared authority) and then
 * requiring an authenticated Peer. A local process without the browser's
 * credential cannot read or act on the user's GitHub account.
 */
import { dispatch, failure } from './src/host/routes.js'
import { createGithubTool } from './src/host/tools.js'

const ROUTE_PATH = '/api/github-repos/rpc'
const MAX_BODY_BYTES = 64 * 1024

/**
 * Mount the API once the WebServer and the credential store exist.
 *
 * `ctx.inject` re-runs the callback if either service is replaced, and the
 * effects registered on that scope are disposed with it.
 * @param {import('@deepseek-ai/dsh-agent').Context} ctx
 */
export function apply(ctx) {
  ctx.inject(['webServer', 'credentials'], (scoped) => {
    scoped.effect(() => scoped.webServer.register({
      kind: 'exact',
      path: ROUTE_PATH,
      auth: 'required',
      handler: (req, res) => handleRpc(scoped, req, res),
    }), 'github-repos: api route')
  })

  // The agent-facing tool is separate from the HTTP route: the tool enforces the
  // user's permission switches, while the route serves the panel the user drives.
  // Registering it here keeps it out of profiles without a tool registry.
  ctx.inject(['tools', 'credentials'], (scoped) => {
    scoped.effect(() => {
      try {
        return scoped.tools.register(createGithubTool(scoped))
      } catch (error) {
        // A name collision must not take the whole plugin down; the panel keeps
        // working and the reason is reported once.
        scoped.logger?.warn?.(`github-repos: agent tool not registered: ${error?.message ?? error}`)
        return () => {}
      }
    }, 'github-repos: agent tool')
  })
}

/** Write one JSON response with no-store caching. */
function sendJson(res, status, body) {
  const text = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': String(Buffer.byteLength(text)),
    'cache-control': 'no-store',
  })
  res.end(text)
}

/**
 * Read a JSON body with a hard size cap.
 *
 * The caller upgrades with a size guard rather than trusting a header, so an
 * oversized body is refused at the first chunk over the limit instead of being
 * buffered first.
 */
function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        reject(new Error('Request body is too large.'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('error', reject)
    req.on('end', () => {
      if (chunks.length === 0) return resolve(null)
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch {
        reject(new Error('Request body is not valid JSON.'))
      }
    })
  })
}

/**
 * Handle the single API route.
 *
 * Only `POST` with a JSON content type is accepted. Requiring that content type
 * is deliberate: a cross-site form post can forge `text/plain` or
 * `x-www-form-urlencoded` without a CORS preflight, but it cannot forge
 * `application/json`, so this closes the one CSRF shape the credential check
 * would otherwise have to carry alone.
 * @param {import('@deepseek-ai/dsh-agent').Context} ctx
 */
async function handleRpc(ctx, req, res) {
  const contentType = String(req.headers['content-type'] ?? '')
  if (req.method !== 'POST' || !contentType.toLowerCase().startsWith('application/json')) {
    sendJson(res, 415, { ok: false, error: { message: 'This endpoint accepts POST with application/json.', kind: 'bad-request' } })
    return
  }

  let body
  try {
    body = await readJsonBody(req)
  } catch (error) {
    sendJson(res, 400, { ok: false, error: { message: error.message, kind: 'bad-request' } })
    return
  }

  const action = typeof body?.action === 'string' ? body.action : ''
  const payload = body?.payload && typeof body.payload === 'object' ? body.payload : {}

  try {
    const value = await dispatch(ctx, action, payload)
    sendJson(res, 200, { ok: true, value })
  } catch (error) {
    // `failure` already redacts token-shaped strings; the log keeps the same
    // redacted message so a stack never becomes a credential leak.
    const detail = failure(error)
    ctx.logger?.warn?.(`github-repos: ${action || 'unknown action'} failed (${detail.kind}): ${detail.message}`)
    sendJson(res, detail.status && detail.status >= 400 && detail.status < 600 ? detail.status : 200, {
      ok: false,
      error: detail,
    })
  }
}
