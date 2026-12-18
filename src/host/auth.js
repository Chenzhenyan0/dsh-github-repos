/**
 * Authentication providers.
 *
 * Both providers answer the same question — "produce a validated credential for
 * this DSH user" — behind one interface, so the panel and the Host routes pick a
 * provider by id and never branch on the mechanism:
 *
 *   id: 'pat'    Personal access token (classic or fine-grained), pasted by the user.
 *   id: 'oauth'  GitHub OAuth device flow, for a GitHub App the user owns.
 *
 * A provider never stores anything; it returns a normalized entry and the store
 * persists it.
 */
import { randomUUID } from 'node:crypto'
import { GitHubError, inspectCredential, redact } from './github-api.js'

const DEVICE_CODE_URL = 'https://github.com/login/device/code'
const ACCESS_TOKEN_URL = 'https://github.com/login/oauth/access_token'
const DEVICE_GRANT_TYPE = 'urn:ietf:params:oauth:grant-type:device_code'

/** Minimum requested scopes: reading public data and managing the user's own repositories. */
export const DEFAULT_SCOPES = ['repo', 'read:user']

/**
 * @typedef {object} ProviderMeta
 * @property {'pat'|'oauth'} id
 * @property {string} label
 * @property {string} description
 * @property {boolean} ready       False while a precondition (the App client id) is missing.
 * @property {string} [blockedReason]
 */

/** Normalize a freshly validated credential into the stored entry shape. */
function toEntry({ method, token, inspection, refreshToken, expiresAt }) {
  return {
    id: randomUUID(),
    method,
    token,
    login: inspection.account.login,
    avatarUrl: inspection.account.avatarUrl,
    name: inspection.account.name,
    tokenType: inspection.credential.tokenType,
    scopes: inspection.credential.scopes,
    scopesKnown: inspection.credential.scopesKnown,
    createdAt: new Date().toISOString(),
    lastValidatedAt: new Date().toISOString(),
    refreshToken: refreshToken ?? null,
    expiresAt: expiresAt ?? null,
  }
}

/**
 * Personal access token provider.
 *
 * A pasted token is validated before it is stored, so a typo never becomes a
 * saved credential the user has to debug later.
 */
export const apiKeyProvider = {
  id: 'pat',
  label: 'Personal access token',
  description:
    'Paste a classic or fine-grained personal access token. It is checked against GitHub before it is saved.',
  ready: true,

  /**
   * Validate a pasted token without storing it.
   * @param {string} token
   * @param {AbortSignal} [signal]
   * @returns {Promise<{entry: object, account: object, credential: object}>}
   */
  async connect(token, signal) {
    const value = typeof token === 'string' ? token.trim() : ''
    if (value.length < 20) {
      throw new GitHubError('That token is too short to be a GitHub token.', { kind: 'bad-request' })
    }
    if (/\s/.test(value)) {
      throw new GitHubError('A token cannot contain spaces or line breaks.', { kind: 'bad-request' })
    }
    const inspection = await inspectCredential(value, { signal })
    return { entry: toEntry({ method: 'pat', token: value, inspection }), ...inspection }
  },

  /**
   * Re-check a stored token, e.g. when the panel opens.
   * @param {{token: string}} entry
   * @param {AbortSignal} [signal]
   */
  async revalidate(entry, signal) {
    return inspectCredential(entry.token, { signal })
  },
}

/**
 * OAuth device flow provider.
 *
 * The device code stays on the Host; the browser receives only the short user
 * code to type into GitHub and an opaque attempt id to poll. That keeps the
 * long-lived polling secret out of the page and out of any log.
 */
export const deviceFlowProvider = {
  id: 'oauth',
  label: 'GitHub OAuth',
  description:
    'Authorize through GitHub without pasting a token. Requires the client id of a GitHub App with device flow enabled.',

  /**
   * Report readiness for the configured client id.
   * @param {string|null} clientId
   * @returns {ProviderMeta}
   */
  describe(clientId) {
    if (!clientId) {
      return {
        ...this,
        ready: false,
        blockedReason: 'Set the client id of a GitHub App (with device flow enabled) to use OAuth.',
      }
    }
    return { ...this, ready: true }
  },

  /**
   * Ask GitHub for a device and user code.
   * @param {{clientId: string, scopes?: string[], signal?: AbortSignal}} input
   */
  async start(input) {
    const form = new URLSearchParams({
      client_id: input.clientId,
      scope: (input.scopes?.length ? input.scopes : DEFAULT_SCOPES).join(' '),
    })
    let response
    try {
      response = await fetch(DEVICE_CODE_URL, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'dsh-github-repos/1.0.0',
        },
        body: form.toString(),
        signal: input.signal ?? AbortSignal.timeout(20_000),
      })
    } catch (error) {
      throw new GitHubError(`Cannot reach github.com: ${redact(error?.message ?? 'network error')}`, {
        kind: 'network',
      })
    }
    const data = await response.json().catch(() => null)
    if (!response.ok || !data?.device_code || !data?.user_code) {
      const reason = typeof data?.error_description === 'string' ? redact(data.error_description) : ''
      throw new GitHubError(
        `GitHub refused the device-flow request (${response.status}). ${reason}`.trim(),
        { status: response.status, kind: 'oauth-start-failed' },
      )
    }
    return {
      deviceCode: data.device_code,
      userCode: data.user_code,
      verificationUri: data.verification_uri ?? 'https://github.com/login/device',
      expiresIn: Number(data.expires_in) || 900,
      interval: Number(data.interval) || 5,
    }
  },

  /**
   * Poll once for the token of an attempt.
   * @param {{clientId: string, deviceCode: string, signal?: AbortSignal}} input
   * @returns {Promise<{status: 'pending'|'slow_down'|'authorized', token?: object}>}
   */
  async poll(input) {
    const form = new URLSearchParams({
      client_id: input.clientId,
      device_code: input.deviceCode,
      grant_type: DEVICE_GRANT_TYPE,
    })
    const response = await fetch(ACCESS_TOKEN_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'dsh-github-repos/1.0.0',
      },
      body: form.toString(),
      signal: input.signal ?? AbortSignal.timeout(20_000),
    })
    const data = await response.json().catch(() => null)
    if (data?.access_token) {
      return {
        status: 'authorized',
        token: {
          accessToken: data.access_token,
          tokenType: data.token_type ?? 'bearer',
          scope: typeof data.scope === 'string' ? data.scope : '',
          refreshToken: typeof data.refresh_token === 'string' ? data.refresh_token : null,
          expiresAt: Number(data.expires_in) > 0
            ? new Date(Date.now() + Number(data.expires_in) * 1000).toISOString()
            : null,
        },
      }
    }
    const code = data?.error
    if (code === 'authorization_pending') return { status: 'pending' }
    if (code === 'slow_down') return { status: 'slow_down' }
    if (code === 'expired_token') {
      throw new GitHubError('The device code expired. Start the authorization again.', { kind: 'oauth-expired' })
    }
    if (code === 'access_denied') {
      throw new GitHubError('Authorization was declined on GitHub.', { kind: 'oauth-denied' })
    }
    throw new GitHubError(
      `GitHub returned an unexpected device-flow answer${code ? `: ${redact(code)}` : ''}.`,
      { kind: 'oauth-error', status: response.status },
    )
  },

  /**
   * Exchange a refresh token for a new user access token.
   * GitHub App user tokens expire; refreshing keeps the connection usable
   * without asking the user to authorize again.
   * @param {{clientId: string, refreshToken: string, signal?: AbortSignal}} input
   */
  async refresh(input) {
    const form = new URLSearchParams({
      client_id: input.clientId,
      grant_type: 'refresh_token',
      refresh_token: input.refreshToken,
    })
    const response = await fetch(ACCESS_TOKEN_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'dsh-github-repos/1.0.0',
      },
      body: form.toString(),
      signal: input.signal ?? AbortSignal.timeout(20_000),
    })
    const data = await response.json().catch(() => null)
    if (!data?.access_token) {
      throw new GitHubError('The GitHub authorization expired. Connect the account again.', {
        kind: 'oauth-refresh-failed',
      })
    }
    return {
      accessToken: data.access_token,
      refreshToken: typeof data.refresh_token === 'string' ? data.refresh_token : input.refreshToken,
      expiresAt: Number(data.expires_in) > 0
        ? new Date(Date.now() + Number(data.expires_in) * 1000).toISOString()
        : null,
    }
  },

  /** Wrap a token obtained by device flow into the stored entry shape. */
  async adopt({ token, clientId, signal }) {
    const inspection = await inspectCredential(token.accessToken, { signal })
    return toEntry({
      method: 'oauth',
      token: token.accessToken,
      inspection,
      refreshToken: token.refreshToken,
      expiresAt: token.expiresAt,
    })
  },
}

/** The provider table the panel and routes address by id. */
export const providers = {
  pat: apiKeyProvider,
  oauth: deviceFlowProvider,
}

/**
 * In-flight device-flow attempts.
 *
 * Kept in memory on purpose: an attempt is a short-lived poll handle, and a
 * Host restart should invalidate it rather than leave a stale code polling.
 */
const attempts = new Map()

/** Drop attempts that passed their expiry or were abandoned. */
function sweepAttempts() {
  const now = Date.now()
  for (const [id, attempt] of attempts) {
    if (attempt.expiresAt <= now) attempts.delete(id)
  }
}

/**
 * Start a device-flow attempt.
 * @param {{clientId: string, scopes?: string[], signal?: AbortSignal}} input
 */
export async function startDeviceAttempt(input) {
  sweepAttempts()
  const device = await deviceFlowProvider.start(input)
  const id = randomUUID()
  attempts.set(id, {
    id,
    clientId: input.clientId,
    deviceCode: device.deviceCode,
    interval: device.interval,
    expiresAt: Date.now() + device.expiresIn * 1000,
  })
  return {
    attemptId: id,
    userCode: device.userCode,
    verificationUri: device.verificationUri,
    expiresIn: device.expiresIn,
    interval: device.interval,
  }
}

/**
 * Poll one attempt.
 * @param {string} attemptId
 * @returns {Promise<{status: string, interval?: number, entry?: object}>}
 */
export async function pollDeviceAttempt(attemptId) {
  sweepAttempts()
  const attempt = attempts.get(attemptId)
  if (!attempt) {
    throw new GitHubError('This authorization attempt expired. Start it again.', { kind: 'oauth-expired' })
  }
  const result = await deviceFlowProvider.poll({
    clientId: attempt.clientId,
    deviceCode: attempt.deviceCode,
  })
  if (result.status === 'slow_down') {
    attempt.interval += 5
    return { status: 'pending', interval: attempt.interval }
  }
  if (result.status === 'pending') return { status: 'pending', interval: attempt.interval }

  attempts.delete(attemptId)
  const entry = await deviceFlowProvider.adopt({
    token: result.token,
    clientId: attempt.clientId,
  })
  return { status: 'authorized', entry }
}

/** Abandon an attempt, e.g. when the user closes the dialog. */
export function cancelDeviceAttempt(attemptId) {
  attempts.delete(attemptId)
}