/**
 * GitHub REST API access for the github-repos plugin.
 *
 * Every call takes the token as an argument and returns plain JSON data.
 * The token is never logged, never embedded in a thrown message, and never
 * returned to a caller: only the fields listed by `publicAccount` leave this
 * module.
 */
import { normalizePeriod, periodSince, trendingQuery } from './periods.js'

const API_ROOT = 'https://api.github.com'
const USER_AGENT = 'dsh-github-repos/1.1.0'
const REQUEST_TIMEOUT_MS = 20_000

/** Paths that the UI may address; anything else is rejected before a request. */
const OWNER_RE = /^[A-Za-z0-9_.-]{1,100}$/
const REPO_RE = /^[A-Za-z0-9_.-]{1,100}$/

/**
 * Error carrying a machine status and a message safe to show to the user.
 * `status` mirrors the HTTP status where one was received.
 */
export class GitHubError extends Error {
  /**
   * @param {string} message - Human-readable, already redacted.
   * @param {{status?: number, kind?: string, retryAfter?: number}} [details]
   */
  constructor(message, details = {}) {
    super(message)
    this.name = 'GitHubError'
    this.status = details.status
    this.kind = details.kind ?? 'github-error'
    this.retryAfter = details.retryAfter
  }
}

/** Redact anything that looks like a GitHub token from diagnostic text. */
export function redact(text) {
  return String(text).replace(/\b(gh[pousr]_[A-Za-z0-9]{16,}|github_pat_[A-Za-z0-9_]{20,})\b/g, '[redacted]')
}

/** Assert an owner/repo pair is a plain slug before it reaches a URL. */
export function assertSlug(value, label) {
  if (typeof value !== 'string' || !OWNER_RE.test(value)) {
    throw new GitHubError(`Invalid ${label}`, { kind: 'bad-request' })
  }
  return value
}

/** Assert a repository name matches GitHub's own naming rule. */
export function assertRepoName(value) {
  if (typeof value !== 'string' || !REPO_RE.test(value) || value === '.' || value === '..') {
    throw new GitHubError('Invalid repository name', { kind: 'bad-request' })
  }
  return value
}

/**
 * Read the rate-limit state GitHub reports on any response.
 * @param {Headers} headers
 */
function rateLimitOf(headers) {
  const remaining = Number(headers.get('x-ratelimit-remaining'))
  const reset = Number(headers.get('x-ratelimit-reset'))
  if (!Number.isFinite(remaining) || !Number.isFinite(reset)) return undefined
  return { remaining, resetAt: new Date(reset * 1000).toISOString() }
}

/**
 * Turn a failed response into a message a user can act on.
 * Rate limiting is distinguished from a plain permission denial because the
 * two need different advice.
 */
async function describeFailure(response) {
  const headers = response.headers
  let body = null
  try {
    body = await response.json()
  } catch {
    body = null
  }
  const apiMessage = typeof body?.message === 'string' ? redact(body.message) : ''
  const rate = rateLimitOf(headers)

  if (response.status === 401) {
    return new GitHubError('Credential rejected by GitHub (401). The token is invalid, expired, or revoked.', {
      status: 401,
      kind: 'unauthorized',
    })
  }
  if (response.status === 403) {
    if (rate && rate.remaining === 0) {
      return new GitHubError(
        `GitHub API rate limit reached. It resets at ${rate.resetAt}.`,
        { status: 403, kind: 'rate-limited' },
      )
    }
    return new GitHubError(
      apiMessage || 'GitHub refused this operation (403). The token lacks the required permission.',
      { status: 403, kind: 'forbidden' },
    )
  }
  if (response.status === 404) {
    return new GitHubError('Not found, or this token has no access to it (404).', { status: 404, kind: 'not-found' })
  }
  if (response.status === 429) {
    return new GitHubError('GitHub asked to slow down (429). Try again shortly.', { status: 429, kind: 'rate-limited' })
  }
  if (response.status === 422) {
    const detail = Array.isArray(body?.errors)
      ? body.errors.map((e) => e?.message ?? e?.code ?? '').filter(Boolean).join('; ')
      : ''
    return new GitHubError(
      `GitHub rejected the request (422). ${detail || apiMessage || 'Check the field values.'}`.trim(),
      { status: 422, kind: 'validation' },
    )
  }
  return new GitHubError(
    `GitHub request failed (${response.status}). ${apiMessage}`.trim(),
    { status: response.status, kind: 'http-error' },
  )
}

/**
 * Perform one authenticated JSON request.
 * @param {object} options
 * @param {string} options.token - Bearer credential; used only for this request.
 * @param {string} options.path - Path below `https://api.github.com`.
 * @param {string} [options.method] - HTTP method, default GET.
 * @param {object} [options.body] - JSON body for writes.
 * @param {AbortSignal} [options.signal] - Caller cancellation.
 * @returns {Promise<{data: unknown, headers: Headers}>}
 */
async function request({ token, path, method = 'GET', body, signal }) {
  if (typeof token !== 'string' || token.length === 0) {
    throw new GitHubError('No GitHub credential is available.', { kind: 'unauthorized', status: 401 })
  }
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  const composed = signal ? AbortSignal.any([signal, timeout]) : timeout

  let response
  try {
    response = await fetch(`${API_ROOT}${path}`, {
      method,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': USER_AGENT,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: composed,
    })
  } catch (error) {
    if (error?.name === 'TimeoutError') {
      throw new GitHubError('GitHub did not answer in time. Check the network connection.', { kind: 'timeout' })
    }
    if (error?.name === 'AbortError') {
      throw new GitHubError('The request was cancelled.', { kind: 'cancelled' })
    }
    throw new GitHubError(
      `Cannot reach api.github.com: ${redact(error?.message ?? 'network error')}`,
      { kind: 'network' },
    )
  }

  if (!response.ok) throw await describeFailure(response)
  if (response.status === 204) return { data: null, headers: response.headers }

  let data
  try {
    data = await response.json()
  } catch {
    throw new GitHubError('GitHub returned a response that is not JSON.', { status: response.status, kind: 'bad-response' })
  }
  return { data, headers: response.headers }
}

/**
 * Identify the credential family from its prefix.
 *
 * GitHub does not expose a "fine-grained or classic" flag over the API, so the
 * prefix is the only local signal; scope headers then fill in what the token
 * may do.
 * @param {string} token
 * @returns {{tokenType: string, label: string}}
 */
export function classifyToken(token) {
  if (typeof token !== 'string') return { tokenType: 'unknown', label: 'Unknown credential' }
  if (token.startsWith('github_pat_')) {
    return { tokenType: 'fine-grained-pat', label: 'Fine-grained personal access token' }
  }
  if (token.startsWith('ghp_')) return { tokenType: 'classic-pat', label: 'Classic personal access token' }
  if (token.startsWith('gho_')) return { tokenType: 'oauth-token', label: 'OAuth app token' }
  if (token.startsWith('ghu_')) return { tokenType: 'app-user-token', label: 'GitHub App user token' }
  if (token.startsWith('ghs_')) return { tokenType: 'app-installation-token', label: 'GitHub App installation token' }
  return { tokenType: 'unknown', label: 'Unrecognized credential format' }
}

/**
 * Validate a credential and describe the account behind it.
 *
 * Returns only summary facts, so this is safe to hand to the browser. Classic
 * and OAuth tokens report their scopes through headers; a fine-grained token
 * does not, and reports an empty list with an explanatory flag.
 * @param {string} token
 * @param {{signal?: AbortSignal}} [options]
 */
export async function inspectCredential(token, options = {}) {
  const { data, headers } = await request({ token, path: '/user', signal: options.signal })
  const { tokenType, label } = classifyToken(token)
  const scopeHeader = headers.get('x-oauth-scopes') ?? ''
  const scopes = scopeHeader
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  const accepted = (headers.get('x-accepted-oauth-scopes') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)

  return {
    account: {
      login: typeof data?.login === 'string' ? data.login : null,
      id: typeof data?.id === 'number' ? data.id : null,
      name: typeof data?.name === 'string' ? data.name : null,
      avatarUrl: typeof data?.avatar_url === 'string' ? data.avatar_url : null,
      htmlUrl: typeof data?.html_url === 'string' ? data.html_url : null,
      type: typeof data?.type === 'string' ? data.type : null,
    },
    credential: {
      tokenType,
      label,
      scopes,
      lastAcceptedScopes: accepted,
      scopesKnown: scopes.length > 0,
      rateLimit: rateLimitOf(headers),
    },
  }
}

/**
 * Normalize one repository into the fields the panel shows.
 * @param {any} repo
 */
function shapeRepo(repo) {
  return {
    id: repo.id,
    name: repo.name,
    fullName: repo.full_name,
    owner: repo.owner?.login ?? null,
    description: repo.description ?? '',
    private: Boolean(repo.private),
    visibility: typeof repo.visibility === 'string' ? repo.visibility : repo.private ? 'private' : 'public',
    htmlUrl: repo.html_url,
    defaultBranch: repo.default_branch ?? null,
    updatedAt: repo.updated_at ?? null,
    createdAt: repo.created_at ?? null,
    pushedAt: repo.pushed_at ?? null,
    language: repo.language ?? null,
    stargazers: repo.stargazers_count ?? 0,
    forks: repo.forks_count ?? 0,
    openIssues: repo.open_issues_count ?? 0,
    archived: Boolean(repo.archived),
    fork: Boolean(repo.fork),
    hasIssues: repo.has_issues !== false,
    homepage: repo.homepage ?? '',
    permissions: repo.permissions ?? null,
  }
}

/** Shared paging default; GitHub caps `per_page` at 100. */
const MAX_PER_PAGE = 100

/**
 * Run `worker` over `items` with at most `limit` in flight, preserving order.
 *
 * Publishing one blob per file sequentially spends most of its wall time waiting;
 * four at a time keeps a 20-file publish comfortable without tripping GitHub's
 * secondary rate limits.
 */
async function mapLimit(items, limit, worker) {
  const results = new Array(items.length)
  let cursor = 0
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const index = cursor++
      if (index >= items.length) return
      results[index] = await worker(items[index], index)
    }
  })
  await Promise.all(runners)
  return results
}

/**
 * List repositories owned by the authenticated user.
 *
 * Without a query this pages `/user/repos`; with one it uses the search API
 * scoped to the login, because `/user/repos` cannot filter by text.
 * @param {object} input
 * @param {string} input.token
 * @param {string|null} input.login - Authenticated login, used to scope search.
 * @param {string} [input.query] - Free-text filter.
 * @param {string} [input.sort] - `updated` | `pushed` | `created` | `name` | `stars`.
 * @param {'asc'|'desc'} [input.direction]
 * @param {boolean} [input.includeForks]
 * @param {number} [input.page]
 * @param {number} [input.perPage]
 * @param {AbortSignal} [input.signal]
 */
export async function listRepositories(input) {
  const perPage = Math.min(Math.max(Number(input.perPage) || 30, 1), MAX_PER_PAGE)
  const page = Math.max(Number(input.page) || 1, 1)
  const query = typeof input.query === 'string' ? input.query.trim() : ''
  const sort = ['updated', 'pushed', 'created', 'name', 'stars'].includes(input.sort) ? input.sort : 'updated'
  const direction = input.direction === 'asc' ? 'asc' : 'desc'

  if (query.length > 0) {
    if (!input.login) {
      throw new GitHubError('Repository search needs the authenticated login.', { kind: 'unauthorized', status: 401 })
    }
    const terms = [`user:${input.login}`, input.query.includes('in:') ? query : `${query} in:name,description`]
    if (!input.includeForks) terms.push('fork:false')
    const search = new URLSearchParams({
      q: terms.join(' '),
      sort: 'updated',
      order: direction,
      per_page: String(perPage),
      page: String(page),
    })
    const { data, headers } = await request({ token: input.token, path: `/search/repositories?${search}`, signal: input.signal })
    const items = Array.isArray(data?.items) ? data.items.map(shapeRepo) : []
    const total = typeof data?.total_count === 'number' ? data.total_count : items.length
    // The search endpoint reports its own rate limit, which differs from the core
    // one; reporting it lets the panel explain a 403 that is throttling.
    return { items, total, page, perPage, hasMore: page * perPage < total, mode: 'search', rateLimit: rateLimitOf(headers) }
  }

  const params = new URLSearchParams({
    affiliation: 'owner',
    sort: sort === 'stars' ? 'updated' : sort,
    direction,
    per_page: String(perPage),
    page: String(page),
  })
  const { data, headers } = await request({ token: input.token, path: `/user/repos?${params}`, signal: input.signal })
  const all = Array.isArray(data) ? data.map(shapeRepo) : []
  const items = input.includeForks ? all : all.filter((repo) => !repo.fork)
  // `/user/repos` reports no total; a full page means more rows may exist.
  return {
    items,
    total: null,
    page,
    perPage,
    hasMore: all.length >= perPage,
    mode: 'list',
    rateLimit: rateLimitOf(headers),
  }
}

/**
 * Read one repository.
 * @param {string} token
 * @param {string} owner
 * @param {string} repo
 * @param {AbortSignal} [signal]
 */
export async function getRepository(token, owner, repo, signal) {
  assertSlug(owner, 'owner')
  assertSlug(repo, 'repository name')
  const { data } = await request({ token, path: `/repos/${owner}/${repo}`, signal })
  return shapeRepo(data)
}

/**
 * Create a repository for the authenticated user.
 * @param {object} input
 * @param {string} input.token
 * @param {string} input.name
 * @param {string} [input.description]
 * @param {string} [input.homepage]
 * @param {boolean} [input.private]
 * @param {boolean} [input.autoInit]
 * @param {AbortSignal} [input.signal]
 */
export async function createRepository(input) {
  const name = assertRepoName(input.name)
  const { data } = await request({
    token: input.token,
    path: '/user/repos',
    method: 'POST',
    body: {
      name,
      description: typeof input.description === 'string' ? input.description : '',
      homepage: typeof input.homepage === 'string' ? input.homepage : '',
      private: Boolean(input.private),
      auto_init: Boolean(input.autoInit),
    },
    signal: input.signal,
  })
  return shapeRepo(data)
}

/**
 * Patch a repository's basic settings or archive state.
 *
 * Only the fields the caller actually supplied are sent, so archiving never
 * rewrites a description by accident.
 * @param {object} input
 * @param {string} input.token
 * @param {string} input.owner
 * @param {string} input.repo
 * @param {{description?: string, homepage?: string, private?: boolean, archived?: boolean}} input.patch
 * @param {AbortSignal} [input.signal]
 */
export async function updateRepository(input) {
  assertSlug(input.owner, 'owner')
  assertSlug(input.repo, 'repository name')
  const patch = {}
  if (typeof input.patch.description === 'string') patch.description = input.patch.description
  if (typeof input.patch.homepage === 'string') patch.homepage = input.patch.homepage
  if (typeof input.patch.private === 'boolean') patch.private = input.patch.private
  if (typeof input.patch.archived === 'boolean') patch.archived = input.patch.archived
  if (Object.keys(patch).length === 0) {
    throw new GitHubError('Nothing to update.', { kind: 'bad-request' })
  }
  const { data } = await request({
    token: input.token,
    path: `/repos/${input.owner}/${input.repo}`,
    method: 'PATCH',
    body: patch,
    signal: input.signal,
  })
  return shapeRepo(data)
}

/**
 * Publish a set of files as one commit on a branch.
 *
 * This exists because a Git client is not always available or usable on the
 * machine running DSH, while the GitHub API is: it writes through the Git Data
 * API (blob → tree → commit → ref) so the result is an ordinary commit that a
 * later `git pull` reconciles with normally.
 *
 * @param {object} input
 * @param {string} input.token
 * @param {string} input.owner
 * @param {string} input.repo
 * @param {string} [input.branch] - defaults to the repository's default branch.
 * @param {Array<{path: string, content: string}>} input.files
 * @param {string} input.message - commit message.
 * @param {AbortSignal} [input.signal]
 */
export async function publishFiles(input) {
  assertSlug(input.owner, 'owner')
  assertSlug(input.repo, 'repository name')
  if (!Array.isArray(input.files) || input.files.length === 0) {
    throw new GitHubError('There is nothing to publish.', { kind: 'bad-request' })
  }
  const base = `/repos/${input.owner}/${input.repo}`

  const { data: repoInfo } = await request({ token: input.token, path: base, signal: input.signal })
  const branch = input.branch && input.branch.length > 0
    ? input.branch
    : (typeof repoInfo?.default_branch === 'string' ? repoInfo.default_branch : 'main')

  // An empty repository has no branch ref yet; any other read failure is real.
  let parents = []
  let bootstrapped = false
  try {
    const { data: ref } = await request({ token: input.token, path: `${base}/git/ref/heads/${branch}`, signal: input.signal })
    if (ref?.object?.sha) parents = [ref.object.sha]
  } catch (error) {
    if (!(error instanceof GitHubError) || (error.status !== 404 && error.status !== 409)) throw error
    // The Git Data API refuses to create blobs in a repository with no commits
    // (409 "Git Repository is empty"). The Contents API is the documented way to
    // make the first commit, and it creates the branch as a side effect.
    const seed = input.files.find((file) => file.path === 'package.json') ?? input.files[0]
    const encodedPath = seed.path.split('/').map(encodeURIComponent).join('/')
    await request({
      token: input.token,
      path: `${base}/contents/${encodedPath}`,
      method: 'PUT',
      body: {
        message: 'chore: initialize repository',
        content: Buffer.from(seed.content, 'utf8').toString('base64'),
        branch,
      },
      signal: input.signal,
    })
    const { data: ref } = await request({ token: input.token, path: `${base}/git/ref/heads/${branch}`, signal: input.signal })
    if (!ref?.object?.sha) {
      throw new GitHubError('The repository was initialized but its branch ref is still missing.', { kind: 'bad-response' })
    }
    parents = [ref.object.sha]
    bootstrapped = true
  }

  // One blob per file; GitHub content is base64 by default, so ask for utf-8
  // explicitly and let the API encode it.
  const entries = await mapLimit(input.files, 4, async (file) => {
    const { data } = await request({
      token: input.token,
      path: `${base}/git/blobs`,
      method: 'POST',
      body: { content: file.content, encoding: 'utf-8' },
      signal: input.signal,
    })
    return { path: file.path, mode: '100644', type: 'blob', sha: data.sha }
  })

  const { data: tree } = await request({
    token: input.token,
    path: `${base}/git/trees`,
    method: 'POST',
    body: { tree: entries },
    signal: input.signal,
  })

  const { data: commit } = await request({
    token: input.token,
    path: `${base}/git/commits`,
    method: 'POST',
    body: { message: input.message, tree: tree.sha, parents },
    signal: input.signal,
  })

  try {
    await request({
      token: input.token,
      path: `${base}/git/refs/heads/${branch}`,
      method: 'PATCH',
      body: { sha: commit.sha, force: false },
      signal: input.signal,
    })
  } catch (error) {
    // A non-fast-forward update means the branch advanced after this commit was
    // built. Reporting it as a plain 422 would read like a bad request; it is a
    // concurrent-write conflict, and re-running publishes on the new head.
    if (error instanceof GitHubError && (error.status === 409 || error.status === 422)) {
      throw new GitHubError(
        `The branch "${branch}" changed while this commit was being built, so it was not applied. `
        + 'Nothing was lost — re-run the publish to commit on top of the new head.',
        { status: error.status, kind: 'conflict' },
      )
    }
    throw error
  }

  return {
    commit: commit.sha,
    branch,
    files: entries.length,
    bootstrapped,
    htmlUrl: typeof repoInfo?.html_url === 'string' ? repoInfo.html_url : null,
    commitUrl: typeof repoInfo?.html_url === 'string' ? `${repoInfo.html_url}/commit/${commit.sha}` : null,
  }
}

/**
 * A tag name that Git will accept as a ref, kept flat (no slashes).
 *
 * Stricter than Git's own rules on purpose: a version tag is what installers pin
 * to, so a name that merely happens to be legal but reads oddly (dots, `..`) is
 * refused instead of creating a confusing release.
 */
const TAG_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/

export function assertTagName(value) {
  const name = typeof value === 'string' ? value.trim() : ''
  const bad = !TAG_NAME_RE.test(name) || name.includes('..') || name.endsWith('.') || name.endsWith('.lock')
  if (bad) {
    throw new GitHubError(
      'Invalid tag name: use letters, digits, dot, dash or underscore, and no ".." (for example v1.2.0).',
      { kind: 'bad-request' },
    )
  }
  return name
}

/**
 * Create a lightweight tag on a commit.
 *
 * Annotated tags would need a tagger identity this plugin has no business
 * inventing, and a lightweight tag is exactly what an installer pins to
 * (`…/dsh-github-repos#v1.2.0`). Creating a tag that already exists reports the
 * existing ref instead of failing, so re-running is safe.
 */
export async function createTag(input) {
  assertSlug(input.owner, 'owner')
  assertSlug(input.repo, 'repository name')
  const name = assertTagName(input.name)
  const base = `/repos/${input.owner}/${input.repo}`

  const { data: repoInfo } = await request({ token: input.token, path: base, signal: input.signal })
  const branch = typeof input.branch === 'string' && input.branch.length > 0
    ? input.branch
    : (typeof repoInfo?.default_branch === 'string' ? repoInfo.default_branch : 'main')

  let sha = typeof input.sha === 'string' && /^[0-9a-f]{7,40}$/i.test(input.sha) ? input.sha : undefined
  if (sha === undefined) {
    const { data: ref } = await request({ token: input.token, path: `${base}/git/ref/heads/${branch}`, signal: input.signal })
    sha = typeof ref?.object?.sha === 'string' ? ref.object.sha : undefined
  }
  if (sha === undefined) {
    throw new GitHubError(`Could not resolve the head of "${branch}" to tag.`, { kind: 'bad-response' })
  }

  try {
    const { data: existing } = await request({ token: input.token, path: `${base}/git/ref/tags/${name}`, signal: input.signal })
    return { created: false, name, sha: typeof existing?.object?.sha === 'string' ? existing.object.sha : sha, branch }
  } catch (error) {
    if (!(error instanceof GitHubError) || (error.status !== 404 && error.status !== 422)) throw error
  }

  const { data: ref } = await request({
    token: input.token,
    path: `${base}/git/refs`,
    method: 'POST',
    body: { ref: `refs/tags/${name}`, sha },
    signal: input.signal,
  })
  return { created: true, name, sha: typeof ref?.object?.sha === 'string' ? ref.object.sha : sha, branch }
}

/**
 * Delete a repository.
 *
 * Requires the `delete_repo` scope on a classic token, or the Administration
 * write permission on a fine-grained token. A missing scope surfaces as a 403
 * from GitHub and is reported as a permission problem, not a silent failure.
 * @param {object} input
 * @param {string} input.token
 * @param {string} input.owner
 * @param {string} input.repo
 * @param {AbortSignal} [input.signal]
 */
export async function deleteRepository(input) {
  assertSlug(input.owner, 'owner')
  assertSlug(input.repo, 'repository name')
  await request({
    token: input.token,
    path: `/repos/${input.owner}/${input.repo}`,
    method: 'DELETE',
    signal: input.signal,
  })
  return { deleted: true, fullName: `${input.owner}/${input.repo}` }
}

/** README text is shown in the panel, so cap what one fetch can carry. */
const MAX_README_BYTES = 200 * 1024
/** File previews are previews: the panel shows a bounded head, not a whole file. */
const MAX_FILE_PREVIEW_BYTES = 120 * 1024

/**
 * Read a repository's README.
 *
 * Returns `null` when the repository has none (GitHub answers 404), because that
 * is an ordinary state rather than a failure the panel should report as an error.
 * @returns {Promise<null | {path: string, text: string, truncated: boolean, htmlUrl: string|null}>}
 */
export async function getRepositoryReadme(token, owner, repo, signal) {
  assertSlug(owner, 'owner')
  assertSlug(repo, 'repository name')
  let data
  try {
    ({ data } = await request({ token, path: `/repos/${owner}/${repo}/readme`, signal }))
  } catch (error) {
    if (error instanceof GitHubError && error.status === 404) return null
    throw error
  }
  const raw = typeof data?.content === 'string' && data?.encoding === 'base64'
    ? Buffer.from(data.content, 'base64')
    : Buffer.alloc(0)
  const truncated = raw.byteLength > MAX_README_BYTES
  const text = raw.subarray(0, MAX_README_BYTES).toString('utf8')
  return {
    path: typeof data?.path === 'string' ? data.path : 'README.md',
    text,
    truncated,
    htmlUrl: typeof data?.html_url === 'string' ? data.html_url : null,
  }
}

/**
 * List one directory of a repository, or read one file.
 *
 * The Contents API answers an array for a directory and an object for a file; the
 * two shapes are normalized here so the panel renders one component either way.
 * GitHub omits `content` for files above 1 MB, which is reported as `tooLarge`
 * instead of showing an empty file.
 */
export async function getRepositoryContents(input) {
  const { token, owner, repo, signal } = input
  assertSlug(owner, 'owner')
  assertSlug(repo, 'repository name')
  const dir = typeof input.path === 'string' ? input.path.replace(/^\/+|\/+$/g, '') : ''
  const encoded = dir.split('/').filter(Boolean).map(encodeURIComponent).join('/')
  const { data, headers } = await request({
    token,
    path: `/repos/${owner}/${repo}/contents${encoded ? `/${encoded}` : ''}`,
    signal,
  })
  const rateLimit = rateLimitOf(headers)

  if (Array.isArray(data)) {
    const entries = data
      .map((entry) => ({
        type: typeof entry?.type === 'string' ? entry.type : 'file',
        name: typeof entry?.name === 'string' ? entry.name : '',
        path: typeof entry?.path === 'string' ? entry.path : '',
        size: typeof entry?.size === 'number' ? entry.size : null,
      }))
      .filter((entry) => entry.name !== '')
      // Directories first, then files, each alphabetically: the reading order a
      // file browser is expected to have.
      .sort((a, b) => {
        const aDir = a.type === 'dir' ? 0 : 1
        const bDir = b.type === 'dir' ? 0 : 1
        return aDir !== bDir ? aDir - bDir : a.name.localeCompare(b.name)
      })
    return { kind: 'dir', path: dir, items: entries, rateLimit }
  }

  const encodedContent = typeof data?.content === 'string' ? data.content : ''
  const tooLarge = data?.encoding !== 'base64' || encodedContent.length === 0
  const bytes = tooLarge ? Buffer.alloc(0) : Buffer.from(encodedContent, 'base64')
  const binary = bytes.includes(0)
  const truncated = bytes.byteLength > MAX_FILE_PREVIEW_BYTES
  return {
    kind: 'file',
    path: typeof data?.path === 'string' ? data.path : dir,
    name: typeof data?.name === 'string' ? data.name : dir.split('/').pop() ?? '',
    size: typeof data?.size === 'number' ? data.size : bytes.byteLength,
    tooLarge,
    binary,
    truncated,
    text: tooLarge || binary ? '' : bytes.subarray(0, MAX_FILE_PREVIEW_BYTES).toString('utf8'),
    htmlUrl: typeof data?.html_url === 'string' ? data.html_url : null,
    rateLimit,
  }
}

/**
 * List the repositories the authenticated user starred, newest star first.
 * @param {object} input
 */
export async function listStarred(input) {
  const perPage = Math.min(Math.max(Number(input.perPage) || 30, 1), MAX_PER_PAGE)
  const page = Math.max(Number(input.page) || 1, 1)
  const sort = ['created', 'updated'].includes(input.sort) ? input.sort : 'created'
  const direction = input.direction === 'asc' ? 'asc' : 'desc'
  const params = new URLSearchParams({ sort, direction, per_page: String(perPage), page: String(page) })
  const { data, headers } = await request({ token: input.token, path: `/user/starred?${params}`, signal: input.signal })
  const items = Array.isArray(data) ? data.map(shapeRepo) : []
  return {
    items,
    total: null,
    page,
    perPage,
    // `/user/starred` reports no total; a full page means another may exist.
    hasMore: items.length >= perPage,
    mode: 'starred',
    rateLimit: rateLimitOf(headers),
  }
}

/**
 * Rank repositories created inside one window by star count.
 *
 * This is the honest form of "trending": GitHub exposes star totals, not star
 * velocity, so the board ranks by stars among repositories created in the window
 * and says so in its label.
 */
export async function listTrending(input) {
  const perPage = Math.min(Math.max(Number(input.perPage) || 20, 1), MAX_PER_PAGE)
  const page = Math.max(Number(input.page) || 1, 1)
  const period = normalizePeriod(input.period)
  const now = input.now instanceof Date ? input.now : new Date()
  const params = new URLSearchParams({
    q: trendingQuery(period, input.minStars ?? 5, now),
    sort: 'stars',
    order: 'desc',
    per_page: String(perPage),
    page: String(page),
  })
  const { data, headers } = await request({ token: input.token, path: `/search/repositories?${params}`, signal: input.signal })
  const items = Array.isArray(data?.items) ? data.items.map(shapeRepo) : []
  const total = typeof data?.total_count === 'number' ? data.total_count : items.length
  return {
    items,
    total,
    page,
    perPage,
    hasMore: page * perPage < total,
    mode: 'trending',
    period,
    since: periodSince(period, now),
    rateLimit: rateLimitOf(headers),
  }
}
