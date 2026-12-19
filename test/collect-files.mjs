/**
 * Assertions for the publish collector.
 *
 * Two bugs shipped here before this test existed, both from reading the extension
 * off the wrong dot: `.gitignore` and `.gitattributes` were classified as unknown
 * types and silently dropped, and `cordis.patch.yml` was read as `.patch.yml`.
 * A drop is silent — the commit simply omits files — so the cases are pinned here,
 * including the requirement that the manifest and the bundle patch survive.
 */
import { collectFiles } from '../src/host/publish.js'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const { files, skipped } = await collectFiles(root)
const paths = new Set(files.map((file) => file.path))

const results = []
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail })

const required = [
  'package.json',
  'cordis.patch.yml',
  'index.js',
  'client.js',
  'icon.svg',
  '.gitignore',
  '.gitattributes',
  '.github/workflows/check.yml',
  'locale/en.json',
  'locale/zh.json',
  'src/host/tools.js',
]
for (const path of required) {
  check(`collects ${path}`, paths.has(path), [...paths].join(', '))
}

check('skips nothing unexpected', skipped.length === 0, JSON.stringify(skipped))
check('never publishes .git', ![...paths].some((path) => path.startsWith('.git/')), [...paths].join(', '))
check('never publishes node_modules', ![...paths].some((path) => path.includes('node_modules')), [...paths].join(', '))

// Content must survive byte-for-byte, otherwise the commit would be a lie.
const patch = files.find((file) => file.path === 'cordis.patch.yml')
check('patch content is the bundle insert', /id:\s*github-repos/.test(patch?.content ?? ''), patch?.content ?? 'missing')
const manifest = JSON.parse(files.find((file) => file.path === 'package.json').content)
check('manifest keeps its bundle patch', Boolean(manifest.dsh?.bundle?.patch), JSON.stringify(manifest.dsh))
check('no file is empty', files.every((file) => file.content.length > 0), String(files.length))

// Directory reads must refuse a path that is not a directory.
let rejectedFile = false
try {
  await collectFiles(join(root, 'package.json'))
} catch {
  rejectedFile = true
}
check('rejects a file path', rejectedFile, 'collectFiles accepted a file')

for (const result of results) {
  console.log(`${result.pass ? 'PASS' : 'FAIL'}  ${result.name}${result.pass ? '' : `  <- ${result.detail}`}`)
}
const failed = results.filter((result) => !result.pass).length
console.log(`${results.length - failed}/${results.length} passed`)
if (failed > 0) process.exitCode = 1