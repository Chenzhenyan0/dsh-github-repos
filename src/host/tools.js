/**
 * The agent-facing tool.
 *
 * It is one tool over the same dispatcher the panel uses, so there is a single
 * implementation of every GitHub operation. The user's permission switches are
 * enforced here, on the Host, before an operation runs: hiding or ungating in
 * the UI would be advisory only.
 *
 * Defaults deny everything, so a freshly installed plugin grants the agent
 * nothing until the user turns a switch on in the panel.
 */
import { dispatch } from './routes.js'
import { readAgentAccess } from './access.js'

/** Which permission each tool action needs. */
const ACTION_CAPABILITY = {
  list: 'read',
  get: 'read',
  create: 'create',
  update: 'update',
  archive: 'update',
  unarchive: 'update',
  delete: 'delete',
  publish: 'update',
  tag: 'update',
}

/** Human wording for a refused capability, reused in the denial text. */
const CAPABILITY_LABEL = {
  read: 'viewing repositories',
  create: 'creating repositories',
  update: 'editing, archiving or publishing repository contents',
  delete: 'deleting repositories',
}

/** Bound how much one result carries back to the model. */
const MAX_LISTED = 20

/** Build the one-line-per-repository listing. */
function formatRepos(items, page, hasMore, total) {
  const lines = items.slice(0, MAX_LISTED).map((repo) => {
    const flags = [repo.private ? 'private' : repo.visibility ?? 'public']
    if (repo.archived) flags.push('archived')
    if (repo.fork) flags.push('fork')
    const bits = [`- ${repo.fullName}`, `[${flags.join(', ')}]`]
    if (repo.language) bits.push(repo.language)
    bits.push(`updated ${repo.updatedAt ?? 'unknown'}`)
    if (repo.description) bits.push(`— ${repo.description}`)
    bits.push(repo.htmlUrl)
    return bits.join(' ')
  })
  const header = total !== null
    ? `${total} repositories match; showing page ${page}.`
    : `${items.length} repositories on page ${page}.`
  const tail = hasMore ? 'More repositories exist: request the next page.' : 'That is the last page.'
  return [header, ...lines, items.length > MAX_LISTED ? `(${items.length - MAX_LISTED} more on this page omitted)` : null, tail]
    .filter(Boolean)
    .join('\n')
}

/** Build the tool definition once the Host services exist. */
export function createGithubTool(ctx) {
  return {
    name: 'github_repos',
    description:
      'Work with the signed-in user\'s own GitHub repositories: list and filter them, read one repository, create a repository, edit its description/homepage/visibility, archive or unarchive it, delete it, publish a local directory into one as a single commit, or tag a commit as a release. '
      + 'The user grants each capability separately in the GitHub repositories panel; a capability that is off is refused, so retrying the same call does not help.',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['list', 'get', 'create', 'update', 'archive', 'unarchive', 'delete', 'publish', 'tag'],
          description: 'Operation to perform.',
        },
        query: { type: 'string', description: 'list: free-text filter over name and description.' },
        sort: { type: 'string', enum: ['updated', 'pushed', 'created', 'name'], description: 'list: sort order.' },
        direction: { type: 'string', enum: ['asc', 'desc'], description: 'list: sort direction.' },
        page: { type: 'integer', description: 'list: 1-based page number.' },
        includeForks: { type: 'boolean', description: 'list: include forked repositories.' },
        owner: { type: 'string', description: 'get/update/archive/delete/publish: repository owner (your login).' },
        repo: { type: 'string', description: 'get/update/archive/delete/publish: repository name.' },
        name: { type: 'string', description: 'create: new repository name.' },
        description: { type: 'string', description: 'create/update: repository description.' },
        homepage: { type: 'string', description: 'create/update: repository homepage URL.' },
        private: { type: 'boolean', description: 'create/update: whether the repository is private.' },
        autoInit: { type: 'boolean', description: 'create: initialize with a README.' },
        confirmName: {
          type: 'string',
          description: 'delete: the exact repository name again, as confirmation. A mismatch is refused.',
        },
        dir: {
          type: 'string',
          description: 'publish: absolute path of the local directory to publish. Its text files become one commit; binaries and VCS/dependency directories are skipped.',
        },
        branch: {
          type: 'string',
          description: 'publish: branch to write to. Defaults to the repository\'s default branch.',
        },
        message: {
          type: 'string',
          description: 'publish: commit message.',
        },
        tagName: {
          type: 'string',
          description: 'tag: tag name to create, such as v1.2.0. Creating an existing tag reports it instead of failing.',
        },
      },
      required: ['action'],
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          ok: { type: 'boolean' },
          text: { type: 'string' },
        },
        required: ['ok', 'text'],
      },
      render: (args, value) => [{ type: 'text', text: value?.text ?? 'No result.' }],
    },
    async execute(args) {
      const input = args && typeof args === 'object' ? args : {}
      const action = typeof input.action === 'string' ? input.action : ''
      const capability = ACTION_CAPABILITY[action]
      if (!capability) {
        return { ok: false, text: `Unknown action "${String(input.action)}". Use one of: ${Object.keys(ACTION_CAPABILITY).join(', ')}.` }
      }

      const access = await readAgentAccess(ctx)
      if (access[capability] !== true) {
        return {
          ok: false,
          text:
            `Refused: the user has not allowed the agent ${CAPABILITY_LABEL[capability]} in the GitHub repositories panel. `
            + 'Ask the user to enable that switch there; repeating this call will not change the answer.',
        }
      }

      try {
        switch (action) {
          case 'list': {
            const result = await dispatch(ctx, 'repos.list', {
              query: input.query,
              sort: input.sort,
              direction: input.direction,
              page: input.page,
              includeForks: input.includeForks === true,
            })
            return { ok: true, text: formatRepos(result.items, result.page, result.hasMore, result.total) }
          }
          case 'get': {
            const repo = await dispatch(ctx, 'repos.get', { owner: input.owner, repo: input.repo })
            return {
              ok: true,
              text: [
                `${repo.fullName} [${repo.private ? 'private' : repo.visibility ?? 'public'}]${repo.archived ? ' (archived)' : ''}`,
                `description: ${repo.description || '(none)'}`,
                `default branch: ${repo.defaultBranch ?? 'unknown'} · language: ${repo.language ?? 'unknown'} · stars: ${repo.stargazers}`,
                `updated: ${repo.updatedAt ?? 'unknown'} · created: ${repo.createdAt ?? 'unknown'}`,
                `url: ${repo.htmlUrl}`,
              ].join('\n'),
            }
          }
          case 'create': {
            const repo = await dispatch(ctx, 'repos.create', {
              name: input.name,
              description: input.description,
              homepage: input.homepage,
              private: input.private !== false,
              autoInit: input.autoInit === true,
            })
            return { ok: true, text: `Created ${repo.fullName} (${repo.private ? 'private' : 'public'}). ${repo.htmlUrl}` }
          }
          case 'update': {
            const repo = await dispatch(ctx, 'repos.update', {
              owner: input.owner,
              repo: input.repo,
              patch: {
                description: typeof input.description === 'string' ? input.description : undefined,
                homepage: typeof input.homepage === 'string' ? input.homepage : undefined,
                private: typeof input.private === 'boolean' ? input.private : undefined,
              },
            })
            return { ok: true, text: `Updated ${repo.fullName}. Description: ${repo.description || '(none)'} · private: ${repo.private}` }
          }
          case 'archive':
          case 'unarchive': {
            const repo = await dispatch(ctx, 'repos.archive', {
              owner: input.owner,
              repo: input.repo,
              archived: action === 'archive',
            })
            return { ok: true, text: `${action === 'archive' ? 'Archived' : 'Unarchived'} ${repo.fullName}.` }
          }
          case 'delete': {
            // The typed name is the user-facing guard; the permission switch is
            // the policy. Both must hold, and neither is inferred.
            if (typeof input.confirmName !== 'string' || input.confirmName !== input.repo) {
              return {
                ok: false,
                text: 'Refused: deleting needs confirmName set to the exact repository name. Nothing was deleted.',
              }
            }
            const result = await dispatch(ctx, 'repos.delete', {
              owner: input.owner,
              repo: input.repo,
              confirmName: input.confirmName,
            })
            return { ok: true, text: `Deleted ${result.fullName}. This cannot be undone.` }
          }
          case 'publish': {
            const result = await dispatch(ctx, 'repos.publish', {
              dir: input.dir,
              owner: input.owner,
              repo: input.repo,
              branch: input.branch,
              message: input.message,
            })
            const skipped = Array.isArray(result.skipped) && result.skipped.length > 0
              ? `\nSkipped: ${result.skipped.join(', ')}`
              : ''
            const what = result.bootstrapped
              ? `initialized the empty repository, then wrote commit ${String(result.commit).slice(0, 7)}`
              : `new commit ${String(result.commit).slice(0, 7)}`
            return {
              ok: true,
              text:
                `Published ${result.published} files to ${input.owner}/${input.repo} `
                + `on branch "${result.branch}" (${what}).${skipped}`,
            }
          }
          case 'tag': {
            const result = await dispatch(ctx, 'repos.tag', {
              owner: input.owner,
              repo: input.repo,
              name: input.tagName,
              branch: input.branch,
            })
            return {
              ok: true,
              text: result.created
                ? `Created tag "${result.name}" on ${input.owner}/${input.repo} at ${String(result.sha).slice(0, 7)}.`
                : `Tag "${result.name}" already exists on ${input.owner}/${input.repo} at ${String(result.sha).slice(0, 7)}; nothing changed.`,
            }
          }
          default:
            return { ok: false, text: 'Unsupported action.' }
        }
      } catch (error) {
        // The dispatcher already produces user-readable, redacted messages.
        return { ok: false, text: `GitHub operation failed: ${error?.message ?? 'unknown error'}` }
      }
    },
  }
}
