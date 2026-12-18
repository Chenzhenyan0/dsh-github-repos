/**
 * Reading a local directory for publication to a repository.
 *
 * Only text sources are collected: a plugin bundle is JavaScript, JSON, YAML,
 * Markdown and SVG. Anything else is reported as skipped rather than smuggled
 * into a blob, and the whole set is bounded so one call cannot become a
 * multi-megabyte upload.
 */
import { readdir, readFile, stat } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'

/** Directories never published: VCS metadata, dependencies, editor state. */
const SKIP_DIRS = new Set(['.git', 'node_modules', '.vscode', '.idea', '.plugin-manager'])

/** Extensions published as UTF-8 text. Files with no extension are accepted when they are dotfiles. */
const TEXT_EXTENSIONS = new Set([
  '.js', '.mjs', '.cjs', '.ts', '.json', '.md', '.markdown', '.yml', '.yaml',
  '.svg', '.txt', '.css', '.html', '.toml', '',
])

const MAX_FILE_BYTES = 512 * 1024
const MAX_TOTAL_BYTES = 4 * 1024 * 1024
const MAX_FILES = 200

/**
 * Collect the publishable files under `dir`.
 * @param {string} dir absolute directory
 * @returns {Promise<{files: Array<{path: string, content: string}>, skipped: string[]}>}
 */
export async function collectFiles(dir) {
  const info = await stat(dir)
  if (!info.isDirectory()) throw new Error('The path to publish must be a directory.')

  const files = []
  const skipped = []
  let total = 0

  const walk = async (current) => {
    let entries
    try {
      entries = await readdir(current, { withFileTypes: true })
    } catch (error) {
      skipped.push(`${relative(dir, current)}/ (unreadable: ${error.code ?? 'error'})`)
      return
    }
    for (const entry of entries) {
      const full = join(current, entry.name)
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue
        await walk(full)
        continue
      }
      // Symbolic links are not followed: their target may sit outside the tree.
      if (!entry.isFile()) {
        skipped.push(relative(dir, full))
        continue
      }
      const rel = relative(dir, full).split(sep).join('/')
      // The extension is after the LAST dot, except that a dot at index 0 marks a
      // dotfile rather than a separator: `.gitignore` has no extension, while
      // `cordis.patch.yml` is `.yml` and `.gitignore.bak` is `.bak`.
      const dot = entry.name.lastIndexOf('.')
      const extension = dot <= 0 ? '' : entry.name.slice(dot).toLowerCase()
      if (!TEXT_EXTENSIONS.has(extension)) {
        skipped.push(rel)
        continue
      }
      if (files.length >= MAX_FILES) {
        skipped.push(`${rel} (file cap ${MAX_FILES} reached)`)
        continue
      }
      const size = (await stat(full)).size
      if (size > MAX_FILE_BYTES) {
        skipped.push(`${rel} (over ${MAX_FILE_BYTES} bytes)`)
        continue
      }
      if (total + size > MAX_TOTAL_BYTES) {
        skipped.push(`${rel} (total size cap reached)`)
        continue
      }
      const buffer = await readFile(full)
      // A NUL byte means binary content; publishing it as UTF-8 would corrupt it.
      if (buffer.includes(0)) {
        skipped.push(`${rel} (binary)`)
        continue
      }
      files.push({ path: rel, content: buffer.toString('utf8') })
      total += size
    }
  }

  await walk(dir)
  if (files.length === 0) throw new Error('No publishable files were found in that directory.')
  return { files, skipped }
}