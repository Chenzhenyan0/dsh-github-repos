/**
 * Dependency-free validation for this bundle, runnable locally (`node
 * scripts/validate.mjs`) and in CI.
 *
 * It checks the things that have actually broken DSH bundles: a manifest whose
 * export targets do not exist, a patch that does not name the package, locale
 * JSON that will not parse, a missing display title, an icon that carries
 * script or foreign markup, and a hardcoded credential.
 */
import { readFileSync, existsSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const problems = []
const expect = (condition, message) => {
  if (!condition) problems.push(message)
}

const readJson = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'))
const manifest = readJson('package.json')

expect(manifest.type === 'module', 'package.json must declare "type": "module"')
expect(typeof manifest.dsh?.bundle?.patch === 'string', 'dsh.bundle.patch is missing')
expect(manifest.dsh?.client?.platform === 'web', 'dsh.client.platform must be "web"')
expect(typeof manifest.engines?.dsh === 'string' && manifest.engines.dsh.length > 0, 'engines.dsh is missing')

for (const [key, rel] of Object.entries(manifest.exports ?? {})) {
  if (rel.includes('*')) {
    expect(existsSync(join(root, dirname(rel))), `export ${key} points at a missing directory`)
    continue
  }
  expect(existsSync(join(root, rel)), `export ${key} points at a missing file: ${rel}`)
}

for (const entry of manifest.files ?? []) {
  if (entry.includes('*')) continue
  expect(existsSync(join(root, entry)), `files entry is missing on disk: ${entry}`)
}

const patch = readFileSync(join(root, manifest.dsh.bundle.patch), 'utf8')
expect(patch.includes(`name: '${manifest.name}'`), 'the patch does not insert this package name')
expect(/id:\s*\S+/.test(patch), 'the patch declares no row id')

for (const locale of ['en', 'zh']) {
  const file = `locale/${locale}.json`
  expect(existsSync(join(root, file)), `${file} is missing`)
  if (!existsSync(join(root, file))) continue
  const data = readJson(file)
  expect(typeof data.meta?.title === 'string' && data.meta.title.length > 0, `${file} has no meta.title`)
  expect(typeof data.meta?.description === 'string' && data.meta.description.length > 0, `${file} has no meta.description`)
  if (typeof data.meta?.detail === 'string') {
    expect(existsSync(join(root, data.meta.detail)), `${file} declares a detail document that does not exist`)
  }
}

const icon = readFileSync(join(root, 'icon.svg'), 'utf8')
expect(/viewBox="0 0 36 36"/.test(icon), 'icon.svg should use a 36x36 viewBox')
expect(!/<script|<style|<foreignObject|<image|<text/.test(icon), 'icon.svg must be self-contained geometry')
expect(statSync(join(root, 'icon.svg')).size < 256 * 1024, 'icon.svg exceeds the 256 KiB limit')

// Documentation ships in both languages, and each pair must link to the other so
// a reader lands on their own language instead of the English page.
for (const [primary, translated] of [
  ['README.md', 'README.zh.md'],
  ['INSTALL.md', 'INSTALL.zh.md'],
  ['CHANGELOG.md', 'CHANGELOG.zh.md'],
]) {
  for (const file of [primary, translated]) {
    expect(existsSync(join(root, file)), `${file} is missing`)
  }
  if (!existsSync(join(root, primary)) || !existsSync(join(root, translated))) continue
  expect(readFileSync(join(root, primary), 'utf8').includes(`(${translated})`), `${primary} does not link to ${translated}`)
  expect(readFileSync(join(root, translated), 'utf8').includes(`(${primary})`), `${translated} does not link to ${primary}`)
}

const forbidden = [/ghp_[A-Za-z0-9]{10,}/, /github_pat_[A-Za-z0-9_]{20,}/, /gho_[A-Za-z0-9]{10,}/, /ghs_[A-Za-z0-9]{10,}/]
for (const file of ['index.js', 'client.js', 'README.md', 'INSTALL.md',
  'src/host/github-api.js', 'src/host/auth.js', 'src/host/store.js',
  'src/host/routes.js', 'src/host/access.js', 'src/host/tools.js']) {
  if (!existsSync(join(root, file))) continue
  const text = readFileSync(join(root, file), 'utf8')
  for (const pattern of forbidden) {
    expect(!pattern.test(text), `possible hardcoded credential in ${file}`)
  }
}

// The client half must contribute through slots, and must not claim a factory key.
const client = readFileSync(join(root, 'client.js'), 'utf8')
expect(client.includes('__ModuleLoader__.load({'), 'client.js is not a ModuleLoader module')
expect(client.includes("ctx.slots.inject('sidebar.panellist'"), 'client.js registers no sidebar entry')
expect(client.includes("ctx.slots.inject('main'"), 'client.js registers no main panel')
expect(!client.includes('sidebar.panel.icon'), 'client.js injects a factory key, which is not a slot')

// The published market index must stay structurally usable. Shallow check, not a
// replacement for the Host's validator: it catches what a hand edit breaks (a wrong
// format number, a version without a pinned commit).
const indexFile = join(root, 'market/index.json')
if (existsSync(indexFile)) {
  const index = JSON.parse(readFileSync(indexFile, 'utf8'))
  expect(index.format === 1, 'market/index.json must declare format 1')
  expect(Array.isArray(index.plugins) && index.plugins.length > 0, 'market/index.json lists no plugin')
  for (const plugin of index.plugins ?? []) {
    expect(typeof plugin.name === 'string' && plugin.name.length > 0, 'a market plugin has no name')
    expect(Array.isArray(plugin.versions) && plugin.versions.length > 0, plugin.name + ' lists no version')
    for (const entry of plugin.versions ?? []) {
      expect(/^\d+\.\d+\.\d+/.test(entry.version ?? ''), plugin.name + ' has a non-SemVer version')
      expect(entry.source?.type === 'git' || entry.source?.type === 'npm', plugin.name + ' ' + entry.version + ' has an unknown source type')
      if (entry.source?.type === 'git') {
        expect(/^[0-9a-f]{40}$/.test(entry.source.commit ?? ''), plugin.name + ' ' + entry.version + ' does not pin a full commit')
      }
      expect(Number.isInteger(entry.publishTimestamp), plugin.name + ' ' + entry.version + ' has no publish timestamp')
    }
  }
}

if (problems.length === 0) {
  console.log(`OK  ${relative(process.cwd(), root) || '.'}  (${manifest.name}@${manifest.version})`)
} else {
  for (const problem of problems) console.error(`FAIL ${problem}`)
  process.exitCode = 1
}
