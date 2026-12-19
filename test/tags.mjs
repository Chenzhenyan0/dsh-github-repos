/**
 * Assertions for tag-name validation.
 *
 * A tag is what an installer pins to (`…#v1.2.0`), so a malformed name is not a
 * cosmetic problem: it either fails at the API with a bare 422, or creates a ref
 * nobody can type. Git's own ref rules are broader than what is useful here, and
 * the failures are silent (the tag simply is not created).
 */
import { assertTagName } from '../src/host/github-api.js'

const results = []
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail })
const rejects = (value) => {
  try {
    assertTagName(value)
    return false
  } catch {
    return true
  }
}

check('accepts v1.2.0', assertTagName('v1.2.0') === 'v1.2.0', 'v1.2.0')
check('accepts a plain name', assertTagName('release-candidate_1') === 'release-candidate_1', 'release-candidate_1')
check('trims surrounding spaces', assertTagName('  v2.0.0  ') === 'v2.0.0', 'v2.0.0')

check('rejects an empty name', rejects(''), 'empty')
check('rejects a slash', rejects('release/v1'), 'release/v1')
check('rejects two dots', rejects('v1..2'), 'v1..2')
check('rejects a space', rejects('v1 2'), 'v1 2')
check('rejects tilde', rejects('v1~2'), 'v1~2')
check('rejects caret', rejects('v1^2'), 'v1^2')
check('rejects colon', rejects('v1:2'), 'v1:2')
check('rejects a leading dot', rejects('.hidden'), '.hidden')
check('rejects a trailing dot', rejects('v1.'), 'v1.')
check('rejects .lock suffix', rejects('v1.lock'), 'v1.lock')
check('rejects a leading dash', rejects('-v1'), '-v1')
check('rejects over-long names', rejects(`v${'1'.repeat(70)}`), 'long')

// Rejection must be a GitHubError-shaped refusal the panel can render, not a crash.
let shaped = false
try {
  assertTagName('bad name')
} catch (error) {
  shaped = error?.name === 'GitHubError' && error?.kind === 'bad-request'
}
check('refusal is a typed bad-request', shaped, 'not a GitHubError')

for (const result of results) {
  console.log(`${result.pass ? 'PASS' : 'FAIL'}  ${result.name}${result.pass ? '' : `  <- ${result.detail}`}`)
}
const failed = results.filter((result) => !result.pass).length
console.log(`${results.length - failed}/${results.length} passed`)
if (failed > 0) process.exitCode = 1