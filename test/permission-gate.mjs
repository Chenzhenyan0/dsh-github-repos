/**
 * Assertions for the agent permission gate.
 *
 * These are the security boundary of the plugin: the agent tool must refuse every
 * capability the user has not switched on, and deleting must additionally need the
 * repository name echoed back. A regression here is silent — the tool still
 * answers, it just stops protecting anything — so the checks live in the
 * repository and run in CI.
 *
 * No network and no credentials: the granted path stops at "connect a GitHub
 * account first", which happens before any request leaves the process.
 */
import { createGithubTool } from '../src/host/tools.js'

const KEY = 'github-repos/agent-access'
const store = new Map()
const credentials = {
  async readRecord(key) {
    return store.get(key)
  },
  async modifyRecord(key, mutate) {
    const next = await mutate(store.get(key))
    if (next === undefined) return store.get(key)
    store.set(key, next)
    return next
  },
  async deleteRecord(key) {
    store.delete(key)
  },
}
const ctx = { get: (name) => (name === 'credentials' ? credentials : undefined) }
const tool = createGithubTool(ctx)

const results = []
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail })
const grant = (access) => store.set(KEY, { kind: 'grant', payload: { version: 1, ...access } })

// 1. Default deny: nothing stored, so even a read is refused.
const deniedRead = await tool.execute({ action: 'list' }, {})
check('default denies list', deniedRead.ok === false && /has not allowed/.test(deniedRead.text), deniedRead.text)

const deniedDelete = await tool.execute({ action: 'delete', owner: 'o', repo: 'r', confirmName: 'r' }, {})
check('default denies delete', deniedDelete.ok === false && /deleting repositories/.test(deniedDelete.text), deniedDelete.text)

// 2. Granting one capability opens only that one.
grant({ read: true, create: false, update: false, delete: false })
const allowedRead = await tool.execute({ action: 'list' }, {})
check('granted read reaches the credential check', /Connect a GitHub account first/.test(allowedRead.text), allowedRead.text)

const stillShut = await tool.execute({ action: 'create', name: 'nope' }, {})
check('create stays refused while read-only', stillShut.ok === false && /creating repositories/.test(stillShut.text), stillShut.text)

const publishShut = await tool.execute({ action: 'publish', dir: 'C:/nowhere' }, {})
check('publish is gated by the edit capability', publishShut.ok === false && /publishing repository contents/.test(publishShut.text), publishShut.text)

// 3. Delete needs the switch AND an exact confirmation.
grant({ read: true, create: false, update: false, delete: true })
const mismatch = await tool.execute({ action: 'delete', owner: 'o', repo: 'r', confirmName: 'wrong' }, {})
check('delete needs an exact confirmName', mismatch.ok === false && /confirmName/.test(mismatch.text), mismatch.text)

// 4. Unknown actions never reach the dispatcher.
const unknown = await tool.execute({ action: 'explode' }, {})
check('unknown action refused', unknown.ok === false && /Unknown action/.test(unknown.text), unknown.text)

// 5. The output renderer always yields a single text block.
const rendered = tool.output.render({}, { ok: true, text: 'hello' })
check('render emits one text block', rendered.length === 1 && rendered[0].type === 'text' && rendered[0].text === 'hello', JSON.stringify(rendered))

// 6. The schema advertises the actions the gate understands.
const actions = tool.parameters.properties.action.enum
check('schema lists publish', actions.includes('publish'), JSON.stringify(actions))
check('schema rejects unknown fields', tool.parameters.additionalProperties === false, String(tool.parameters.additionalProperties))

for (const result of results) {
  console.log(`${result.pass ? 'PASS' : 'FAIL'}  ${result.name}${result.pass ? '' : `  <- ${result.detail}`}`)
}
const failed = results.filter((result) => !result.pass).length
console.log(`${results.length - failed}/${results.length} passed`)
if (failed > 0) process.exitCode = 1