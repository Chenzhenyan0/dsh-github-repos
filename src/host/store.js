/**
 * Credential storage for the github-repos plugin.
 *
 * Two DSH credential records hold everything persistent:
 *
 *  - `github-repos/auth`      the credentials the user connected (zero or more),
 *                             plus which one is active.
 *  - `github-repos/oauth-app` the client id of the GitHub App used for the
 *                             OAuth device flow. A client id is not a secret,
 *                             but keeping it here means the panel can change it
 *                             without a restart and it never lands in a file
 *                             the user has to edit by hand.
 *
 * Tokens are only readable through `activeToken()`, which the Host uses to call
 * GitHub. Every value returned to the browser goes through `publicState()` and
 * carries no token material beyond a last-four preview.
 */

const AUTH_KEY = 'github-repos/auth'
const APP_KEY = 'github-repos/oauth-app'
const SCHEMA_VERSION = 1

/** Raised when the credential store is unavailable or a record is unusable. */
export class StoreError extends Error {
  constructor(message) {
    super(message)
    this.name = 'StoreError'
    this.kind = 'credential-store'
  }
}

/**
 * @typedef {object} AuthEntry
 * @property {string} id            Stable id, also the URL-safe handle.
 * @property {'pat'|'oauth'} method How the token was obtained.
 * @property {string} token         Bearer value; never leaves the Host.
 * @property {string|null} login    GitHub login validated for this token.
 * @property {string|null} avatarUrl
 * @property {string|null} name
 * @property {string} tokenType     Prefix-derived family.
 * @property {string[]} scopes      Classic/OAuth scopes; empty for fine-grained.
 * @property {boolean} scopesKnown
 * @property {string} createdAt     ISO timestamp.
 * @property {string|null} lastValidatedAt ISO timestamp.
 */

/**
 * @typedef {object} AuthPayload
 * @property {number} version
 * @property {string|null} activeId
 * @property {AuthEntry[]} entries
 */

/** Resolve the credential service or explain why nothing can be stored. */
function requireCredentials(ctx) {
  const credentials = ctx.get('credentials')
  if (!credentials) {
    throw new StoreError('This DSH profile has no credential store, so GitHub tokens cannot be saved.')
  }
  return credentials
}

/**
 * Read the auth record.
 * @returns {Promise<AuthPayload>}
 */
async function readPayload(ctx) {
  const credentials = requireCredentials(ctx)
  const record = await credentials.readRecord(AUTH_KEY)
  if (!record || record.kind !== 'grant' || typeof record.payload !== 'object' || record.payload === null) {
    return { version: SCHEMA_VERSION, activeId: null, entries: [] }
  }
  const payload = record.payload
  const entries = Array.isArray(payload.entries)
    ? payload.entries.filter((entry) => entry && typeof entry.token === 'string' && entry.token.length > 0)
    : []
  const activeId = typeof payload.activeId === 'string' && entries.some((e) => e.id === payload.activeId)
    ? payload.activeId
    : (entries[0]?.id ?? null)
  return { version: SCHEMA_VERSION, activeId, entries }
}

/**
 * Apply a change to the auth payload under the store's lock.
 *
 * `modifyRecord` serializes the read-modify-write, so two windows cannot lose
 * each other's entry. Returning `undefined` from the mutator would leave the
 * record untouched; this helper always writes a well-formed record instead.
 * @param {import('@deepseek-ai/dsh-agent').Context} ctx
 * @param {(payload: AuthPayload) => AuthPayload} mutate
 * @returns {Promise<AuthPayload>}
 */
async function writePayload(ctx, mutate) {
  const credentials = requireCredentials(ctx)
  let next
  await credentials.modifyRecord(AUTH_KEY, async (current) => {
    const base = current && current.kind === 'grant' && typeof current.payload === 'object' && current.payload
      ? {
        version: SCHEMA_VERSION,
        activeId: typeof current.payload.activeId === 'string' ? current.payload.activeId : null,
        entries: Array.isArray(current.payload.entries)
          ? current.payload.entries.filter((e) => e && typeof e.token === 'string')
          : [],
      }
      : { version: SCHEMA_VERSION, activeId: null, entries: [] }
    next = mutate(base)
    // No credential left: the mutator declines, and the caller removes the
    // record below, so an empty store is truly empty rather than a stale copy.
    if (next.entries.length === 0) return undefined
    if (!next.entries.some((e) => e.id === next.activeId)) next.activeId = next.entries[0]?.id ?? null
    return { kind: 'grant', payload: next }
  })
  if (next && next.entries.length === 0) {
    await credentials.deleteRecord(AUTH_KEY)
    return { version: SCHEMA_VERSION, activeId: null, entries: [] }
  }
  return next ?? { version: SCHEMA_VERSION, activeId: null, entries: [] }
}

/**
 * A short, non-reversible preview so a user can tell two tokens apart.
 * @param {string} token
 */
export function maskToken(token) {
  if (typeof token !== 'string' || token.length === 0) return ''
  const prefix = token.includes('_') ? token.slice(0, token.indexOf('_') + 1) : ''
  const tail = token.slice(-4)
  return `${prefix}…${tail}`
}

/**
 * Build the browser-facing auth state: no tokens, only recognisable facts.
 * @param {AuthPayload} payload
 */
export function publicState(payload) {
  return {
    configured: payload.entries.length > 0,
    activeId: payload.activeId,
    entries: payload.entries.map((entry) => ({
      id: entry.id,
      method: entry.method,
      login: entry.login ?? null,
      avatarUrl: entry.avatarUrl ?? null,
      name: entry.name ?? null,
      tokenType: entry.tokenType ?? 'unknown',
      scopes: Array.isArray(entry.scopes) ? entry.scopes : [],
      scopesKnown: Boolean(entry.scopesKnown),
      createdAt: entry.createdAt ?? null,
      lastValidatedAt: entry.lastValidatedAt ?? null,
      preview: maskToken(entry.token),
    })),
  }
}

/** Read the state shown in the panel. */
export async function readState(ctx) {
  return publicState(await readPayload(ctx))
}

/**
 * The token the Host should call GitHub with.
 * @returns {Promise<{token: string, entry: AuthEntry} | null>}
 */
export async function activeToken(ctx) {
  const payload = await readPayload(ctx)
  if (payload.entries.length === 0) return null
  const entry = payload.entries.find((e) => e.id === payload.activeId) ?? payload.entries[0]
  return entry ? { token: entry.token, entry } : null
}

/** Read one entry by id, including its token, for a re-validation. */
export async function entryById(ctx, id) {
  const payload = await readPayload(ctx)
  return payload.entries.find((e) => e.id === id) ?? null
}

/**
 * Insert or replace an entry and make it active.
 * @param {object} input
 * @param {AuthEntry} input.entry
 */
export async function saveEntry(ctx, { entry }) {
  return publicState(await writePayload(ctx, (payload) => {
    const others = payload.entries.filter((e) => e.id !== entry.id)
    // Reconnecting the same GitHub account replaces that credential rather
    // than accumulating duplicates.
    const deduped = others.filter((e) => !(e.login && entry.login && e.login === entry.login && e.method === entry.method))
    return { ...payload, activeId: entry.id, entries: [...deduped, entry] }
  }))
}

/** Mark an entry re-validated after a successful call. */
export async function touchEntry(ctx, id, patch) {
  return publicState(await writePayload(ctx, (payload) => ({
    ...payload,
    entries: payload.entries.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry)),
  })))
}

/** Switch the active credential. */
export async function setActive(ctx, id) {
  return publicState(await writePayload(ctx, (payload) => {
    if (!payload.entries.some((e) => e.id === id)) {
      throw new StoreError('No such saved GitHub credential.')
    }
    return { ...payload, activeId: id }
  }))
}

/** Remove one credential; removing the active one promotes another. */
export async function removeEntry(ctx, id) {
  return publicState(await writePayload(ctx, (payload) => {
    const entries = payload.entries.filter((e) => e.id !== id)
    return { ...payload, entries, activeId: payload.activeId === id ? (entries[0]?.id ?? null) : payload.activeId }
  }))
}

/** Forget every credential: the sign-out action. */
export async function clearAll(ctx) {
  const credentials = requireCredentials(ctx)
  await credentials.deleteRecord(AUTH_KEY)
  return publicState({ version: SCHEMA_VERSION, activeId: null, entries: [] })
}

/**
 * Read the GitHub App client id used for the device flow.
 * @returns {Promise<string|null>}
 */
export async function readClientId(ctx) {
  const credentials = requireCredentials(ctx)
  const record = await credentials.readRecord(APP_KEY)
  if (!record || record.kind !== 'api-key' || typeof record.key !== 'string') return null
  const value = record.key.trim()
  return value.length > 0 ? value : null
}

/**
 * Persist the GitHub App client id.
 *
 * A client id is public by design; it is stored in the credential record so it
 * is written atomically and is available before any authorization exists.
 * @param {string} clientId
 */
export async function writeClientId(ctx, clientId) {
  const credentials = requireCredentials(ctx)
  const value = String(clientId ?? '').trim()
  if (!/^[A-Za-z0-9_.-]{6,64}$/.test(value)) {
    throw new StoreError('That does not look like a GitHub App client id.')
  }
  await credentials.modifyRecord(APP_KEY, async () => ({ kind: 'api-key', key: value }))
  return value
}

/** Remove the stored client id. */
export async function clearClientId(ctx) {
  const credentials = requireCredentials(ctx)
  await credentials.deleteRecord(APP_KEY)
}