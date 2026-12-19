/**
 * Request dispatcher for the github-repos Host API.
 *
 * The whole panel talks to one endpoint and names an action; the HTTP wiring in
 * `index.js` only moves bytes. Keeping the operations here means the UI and any
 * future agent tool call the same code.
 */
import {
  GitHubError,
  createRepository,
  createTag,
  deleteRepository,
  getRepositoryContents,
  getRepositoryReadme,
  getRepository,
  listRepositories,
  listStarred,
  listTrending,
  publishFiles,
  redact,
  updateRepository,
} from './github-api.js'
import { collectFiles } from './publish.js'
import {
  DEFAULT_SCOPES,
  apiKeyProvider,
  cancelDeviceAttempt,
  deviceFlowProvider,
  pollDeviceAttempt,
  startDeviceAttempt,
} from './auth.js'
import {
  StoreError,
  activeToken,
  clearAll,
  clearClientId,
  readClientId,
  readState,
  removeEntry,
  saveEntry,
  setActive,
  touchEntry,
  writeClientId,
} from './store.js'
import { readAgentAccess, writeAgentAccess } from './access.js'

/** Actions that change state; the UI marks them as dangerous where relevant. */
const ACTIONS = new Set([
  'state',
  'setClientId',
  'clearClientId',
  'connectPat',
  'oauth.start',
  'oauth.poll',
  'oauth.cancel',
  'setActive',
  'removeCredential',
  'signOut',
  'repos.list',
  'repos.get',
  'repos.create',
  'repos.update',
  'repos.archive',
  'repos.delete',
  'repos.publish',
  'repos.tag',
  'repos.readme',
  'repos.contents',
  'starred.list',
  'trending.list',
  'agent.setAccess',
])

/** A failure raised for bad input rather than for a GitHub answer. */
class BadRequest extends Error {
  constructor(message) {
    super(message)
    this.kind = 'bad-request'
  }
}

function requireString(value, field, { max = 400, allowEmpty = false } = {}) {
  if (typeof value !== 'string') throw new BadRequest(`${field} must be text.`)
  if (!allowEmpty && value.trim().length === 0) throw new BadRequest(`${field} cannot be empty.`)
  if (value.length > max) throw new BadRequest(`${field} is too long.`)
  return value
}

/**
 * Resolve the active credential to a token, refreshing an expired GitHub App
 * user token first. GitHub App user tokens expire after 8 hours by default.
 * @param {import('@deepseek-ai/dsh-agent').Context} ctx
 */
async function usableToken(ctx) {
  const current = await activeToken(ctx)
  if (!current) {
    throw new GitHubError('Connect a GitHub account first.', { kind: 'unauthorized', status: 401 })
  }
  const { entry } = current
  const expired = entry.expiresAt ? Date.parse(entry.expiresAt) <= Date.now() + 60_000 : false
  if (entry.method === 'oauth' && expired && entry.refreshToken) {
    const clientId = await readClientId(ctx)
    if (clientId) {
      const refreshed = await deviceFlowProvider.refresh({
        clientId,
        refreshToken: entry.refreshToken,
      })
      await touchEntry(ctx, entry.id, {
        token: refreshed.accessToken,
        refreshToken: refreshed.refreshToken,
        expiresAt: refreshed.expiresAt,
      })
      return refreshed.accessToken
    }
  }
  return current.token
}

/**
 * Report the panel's initial state: who is connected, which providers are
 * usable, and whether an OAuth App is configured.
 */
async function stateAction(ctx) {
  const auth = await readState(ctx)
  const clientId = await readClientId(ctx)
  return {
    auth,
    // What the agent may do is part of the panel's state: the switches render
    // from it, and a mutation answers with it for the same reason.
    agent: await readAgentAccess(ctx),
    oauth: {
      configured: Boolean(clientId),
      ready: Boolean(clientId),
      requestedScopes: DEFAULT_SCOPES,
    },
    providers: [
      { id: 'oauth', label: deviceFlowProvider.label, description: deviceFlowProvider.description, ready: Boolean(clientId) },
      { id: 'pat', label: 'Personal access token', description: 'Paste a classic or fine-grained token; it is validated before saving.', ready: true },
    ],
  }
}

/**
 * Perform one named action.
 * @param {import('@deepseek-ai/dsh-agent').Context} ctx
 * @param {string} action
 * @param {Record<string, unknown>} payload
 * @returns {Promise<unknown>}
 */
export async function dispatch(ctx, action, payload) {
  if (typeof action !== 'string' || !ACTIONS.has(action)) {
    throw new BadRequest('Unknown action.')
  }
  const input = payload && typeof payload === 'object' ? payload : {}

  switch (action) {
    case 'state':
      return stateAction(ctx)

    case 'setClientId': {
      const clientId = requireString(input.clientId, 'Client id', { max: 64 })
      await writeClientId(ctx, clientId)
      return stateAction(ctx)
    }

    case 'clearClientId':
      await clearClientId(ctx)
      return stateAction(ctx)

    case 'connectPat': {
      const token = requireString(input.token, 'Token', { max: 512 })
      const result = await apiKeyProvider.connect(token)
      await saveEntry(ctx, { entry: result.entry })
      // Every mutating action answers with the same envelope as `state`: the
      // panel replaces its whole state with this value, so returning a bare
      // credential payload here would leave the UI stuck on the connect screen.
      return { state: await stateAction(ctx), account: result.account, credential: result.credential }
    }

    case 'oauth.start': {
      const clientId = await readClientId(ctx)
      if (!clientId) {
        throw new BadRequest('Set the GitHub App client id before using OAuth.')
      }
      return startDeviceAttempt({ clientId })
    }

    case 'oauth.poll': {
      const attemptId = requireString(input.attemptId, 'Attempt id', { max: 64 })
      const result = await pollDeviceAttempt(attemptId)
      if (result.status !== 'authorized') {
        return { status: 'pending', interval: result.interval }
      }
      await saveEntry(ctx, { entry: result.entry })
      return { status: 'authorized', state: await stateAction(ctx) }
    }

    case 'oauth.cancel':
      cancelDeviceAttempt(requireString(input.attemptId, 'Attempt id', { max: 64 }))
      return { status: 'cancelled' }

    case 'setActive':
      await setActive(ctx, requireString(input.id, 'Credential id', { max: 64 }))
      return { state: await stateAction(ctx) }

    case 'removeCredential':
      await removeEntry(ctx, requireString(input.id, 'Credential id', { max: 64 }))
      return { state: await stateAction(ctx) }

    case 'signOut':
      await clearAll(ctx)
      return { state: await stateAction(ctx) }

    case 'agent.setAccess': {
      // The UI sends the complete switch set; a partial write would silently
      // re-enable a capability the caller never mentioned.
      const access = input.access && typeof input.access === 'object' ? input.access : input
      await writeAgentAccess(ctx, access)
      return { state: await stateAction(ctx) }
    }

    case 'repos.list': {
      const token = await usableToken(ctx)
      const auth = await readState(ctx)
      const login = auth.entries.find((e) => e.id === auth.activeId)?.login ?? null
      return listRepositories({
        token,
        login,
        query: typeof input.query === 'string' ? input.query : '',
        sort: typeof input.sort === 'string' ? input.sort : 'updated',
        direction: input.direction === 'asc' ? 'asc' : 'desc',
        includeForks: Boolean(input.includeForks),
        page: Number(input.page) || 1,
        perPage: Number(input.perPage) || 30,
      })
    }

    case 'repos.get': {
      const token = await usableToken(ctx)
      return getRepository(token, requireString(input.owner, 'Owner'), requireString(input.repo, 'Repository'))
    }

    case 'repos.readme': {
      const token = await usableToken(ctx)
      // `null` is a valid answer: the repository simply has no README.
      return getRepositoryReadme(token, requireString(input.owner, 'Owner'), requireString(input.repo, 'Repository'))
    }

    case 'repos.contents': {
      const token = await usableToken(ctx)
      return getRepositoryContents({
        token,
        owner: requireString(input.owner, 'Owner'),
        repo: requireString(input.repo, 'Repository'),
        path: typeof input.path === 'string' ? input.path : '',
      })
    }

    case 'starred.list': {
      const token = await usableToken(ctx)
      return listStarred({
        token,
        page: Number(input.page) || 1,
        perPage: Number(input.perPage) || 30,
        sort: typeof input.sort === 'string' ? input.sort : 'created',
        direction: input.direction === 'asc' ? 'asc' : 'desc',
      })
    }

    case 'trending.list': {
      const token = await usableToken(ctx)
      return listTrending({
        token,
        period: typeof input.period === 'string' ? input.period : 'week',
        page: Number(input.page) || 1,
        perPage: Number(input.perPage) || 20,
        minStars: Number(input.minStars) || 5,
      })
    }

    case 'repos.create': {
      const token = await usableToken(ctx)
      return createRepository({
        token,
        name: requireString(input.name, 'Name', { max: 100 }),
        description: typeof input.description === 'string' ? input.description : '',
        homepage: typeof input.homepage === 'string' ? input.homepage : '',
        private: Boolean(input.private),
        autoInit: Boolean(input.autoInit),
      })
    }

    case 'repos.update': {
      const token = await usableToken(ctx)
      const patch = input.patch && typeof input.patch === 'object' ? input.patch : {}
      return updateRepository({
        token,
        owner: requireString(input.owner, 'Owner'),
        repo: requireString(input.repo, 'Repository'),
        patch: {
          description: typeof patch.description === 'string' ? patch.description : undefined,
          homepage: typeof patch.homepage === 'string' ? patch.homepage : undefined,
          private: typeof patch.private === 'boolean' ? patch.private : undefined,
          archived: typeof patch.archived === 'boolean' ? patch.archived : undefined,
        },
      })
    }

    case 'repos.archive': {
      const token = await usableToken(ctx)
      if (typeof input.archived !== 'boolean') throw new BadRequest('archived must be true or false.')
      return updateRepository({
        token,
        owner: requireString(input.owner, 'Owner'),
        repo: requireString(input.repo, 'Repository'),
        patch: { archived: input.archived },
      })
    }

    case 'repos.delete': {
      const token = await usableToken(ctx)
      const owner = requireString(input.owner, 'Owner')
      const repo = requireString(input.repo, 'Repository')
      const confirm = requireString(input.confirmName, 'Confirmation', { max: 100 })
      // Deleting is irreversible and needs the delete_repo permission, so the
      // typed name must match exactly before anything reaches GitHub.
      if (confirm !== repo) {
        throw new BadRequest('The typed repository name does not match.')
      }
      return deleteRepository({ token, owner, repo })
    }

    case 'repos.publish': {
      // Publishing writes repository contents, so it needs the same write
      // capability as an edit — plus an explicit local directory to read.
      const token = await usableToken(ctx)
      const dir = requireString(input.dir, 'Directory', { max: 1024 })
      const { files, skipped } = await collectFiles(dir)
      const message = typeof input.message === 'string' && input.message.trim().length > 0
        ? input.message.trim().slice(0, 500)
        : 'chore: publish from DSH'
      const result = await publishFiles({
        token,
        owner: requireString(input.owner, 'Owner'),
        repo: requireString(input.repo, 'Repository'),
        branch: typeof input.branch === 'string' ? input.branch : undefined,
        files,
        message,
      })
      return { ...result, published: files.length, skipped }
    }

    case 'repos.tag': {
      const token = await usableToken(ctx)
      return createTag({
        token,
        owner: requireString(input.owner, 'Owner'),
        repo: requireString(input.repo, 'Repository'),
        name: requireString(input.name, 'Tag name', { max: 64 }),
        branch: typeof input.branch === 'string' ? input.branch : undefined,
        sha: typeof input.sha === 'string' ? input.sha : undefined,
      })
    }

    default:
      throw new BadRequest('Unknown action.')
  }
}

/**
 * Shape any failure into the envelope the panel renders.
 * @param {unknown} error
 */
export function failure(error) {
  if (error instanceof GitHubError) {
    return {
      message: redact(error.message),
      kind: error.kind,
      status: error.status ?? null,
      retryAfter: error.retryAfter ?? null,
    }
  }
  if (error instanceof StoreError) {
    return { message: redact(error.message), kind: error.kind, status: null, retryAfter: null }
  }
  if (error instanceof BadRequest) {
    return { message: error.message, kind: error.kind, status: null, retryAfter: null }
  }
  const message = error instanceof Error ? redact(error.message) : 'Unexpected error.'
  return { message, kind: 'internal', status: null, retryAfter: null }
}
