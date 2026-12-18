/**
 * Agent capability permissions.
 *
 * The panel's own actions are always allowed: the user is operating their own
 * account. These switches govern something different — what the DSH agent may
 * do through the plugin's tool. Each capability is independent and off by
 * default, so installing the plugin never widens the agent's reach on its own.
 *
 * The record lives in the credential store rather than the plugin config: it is
 * a security decision, it must take effect without a restart, and the config
 * editor restarts a plugin when an ordinary field changes.
 */

const KEY = 'github-repos/agent-access'

/** Capability ids, in the order the panel lists them. */
export const CAPABILITIES = ['read', 'create', 'update', 'delete']

/** Nothing is granted until the user says so. */
const DEFAULTS = { read: false, create: false, update: false, delete: false }

/** Resolve the credential store or explain why the switch cannot be read. */
function requireCredentials(ctx) {
  const credentials = ctx.get('credentials')
  if (!credentials) throw new Error('This DSH profile has no credential store, so agent permissions cannot be read.')
  return credentials
}

/**
 * Read the agent permissions.
 * @returns {Promise<{read: boolean, create: boolean, update: boolean, delete: boolean}>}
 */
export async function readAgentAccess(ctx) {
  const credentials = requireCredentials(ctx)
  const record = await credentials.readRecord(KEY)
  if (!record || record.kind !== 'grant' || typeof record.payload !== 'object' || record.payload === null) {
    return { ...DEFAULTS }
  }
  const payload = record.payload
  const access = { ...DEFAULTS }
  for (const capability of CAPABILITIES) {
    if (typeof payload[capability] === 'boolean') access[capability] = payload[capability]
  }
  return access
}

/**
 * Replace the agent permissions.
 *
 * Every capability must be supplied, so a partial write can never silently
 * re-enable a switch the caller did not mention.
 * @param {Record<string, unknown>} next
 */
export async function writeAgentAccess(ctx, next) {
  const credentials = requireCredentials(ctx)
  const access = { ...DEFAULTS }
  for (const capability of CAPABILITIES) {
    const value = next?.[capability]
    if (typeof value !== 'boolean') {
      throw new Error(`Agent permission "${capability}" must be true or false.`)
    }
    access[capability] = value
  }
  await credentials.modifyRecord(KEY, async () => ({ kind: 'grant', payload: { version: 1, ...access } }))
  return access
}

/** True when the agent may perform this capability right now. */
export async function allows(ctx, capability) {
  const access = await readAgentAccess(ctx)
  return access[capability] === true
}