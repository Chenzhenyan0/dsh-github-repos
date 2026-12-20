/**
 * Assertions for the README parser.
 *
 * The parser lives inside client.js because a DSH client module cannot import a
 * sibling file (its `require` resolves the browser module table, not relative
 * paths). Rather than keep a second copy here — which would drift — this test
 * extracts the marked parser region from client.js and evaluates it. One source of
 * truth, still covered in CI.
 *
 * These are the cases that were visibly wrong in the panel: centred HTML blocks,
 * inline `<h2>`, images, `[!NOTE]` callouts, and tables.
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const source = readFileSync(join(root, 'client.js'), 'utf8')
const START = '/* markdown-parser:start */'
const END = '/* markdown-parser:end */'
const from = source.indexOf(START)
const to = source.indexOf(END)
if (from === -1 || to === -1) {
  console.error('FAIL the parser markers are missing from client.js')
  process.exitCode = 1
}
const region = from === -1 || to === -1 ? '' : source.slice(from + START.length, to)
// eslint-disable-next-line no-new-func
const { parseMarkdown, parseInline, safeHref, resolveRepoUrl, tokenizeCode } = new Function(
  `${region}; return { parseMarkdown, parseInline, safeHref, resolveRepoUrl, tokenizeCode }`,
)()

const results = []
const check = (name, pass, detail) => results.push({ name, pass: Boolean(pass), detail })

const firstBlock = (text) => parseMarkdown(text)[0]
const textOf = (inline) => inline.map((n) => (n.type === 'text' ? n.value : n.type)).join('')

// Centred HTML region, as most Chinese READMEs open with.
const centred = parseMarkdown('<div align="center">\n### 正在播放\n</div>\n\nbody')
check('div align opens a centred region', centred[0]?.type === 'heading' && centred[0]?.align === 'center', JSON.stringify(centred[0]))
check('closing div ends the region', centred[1]?.type === 'paragraph' && centred[1]?.align === null, JSON.stringify(centred[1]))

// Inline HTML heading, which used to show up as literal "<h2>…</h2>".
const htmlHeading = firstBlock('<h2>一款工具</h2>')
check('inline h2 becomes a heading', htmlHeading?.type === 'heading' && htmlHeading?.depth === 2, JSON.stringify(htmlHeading))
check('heading keeps its text', textOf(htmlHeading?.inline ?? []) === '一款工具', textOf(htmlHeading?.inline ?? []))

// Image, which used to render as "[图片] Banner".
const image = parseMarkdown('![Banner](https://example.com/b.png)')[0]
const imageNode = image?.inline?.find((n) => n.type === 'image')
check('image becomes an image node', imageNode?.src === 'https://example.com/b.png' && imageNode?.alt === 'Banner', JSON.stringify(imageNode))
const htmlImage = parseMarkdown('<img src="https://example.com/c.png" alt="cover">')[0]
check('inline img element becomes an image node', htmlImage?.inline?.some((n) => n.type === 'image' && n.alt === 'cover'), JSON.stringify(htmlImage))

// Callout: GitHub styles "[!NOTE]" instead of printing it.
const callout = parseMarkdown('> [!NOTE]\n> body text')[0]
check('callout becomes a callout block', callout?.type === 'callout' && callout?.kind === 'note', JSON.stringify(callout))
check('callout body is parsed', callout?.blocks?.[0]?.type === 'paragraph' && textOf(callout.blocks[0].inline) === 'body text', JSON.stringify(callout?.blocks))
const plainQuote = parseMarkdown('> just a quote')[0]
check('an ordinary quote stays a quote', plainQuote?.type === 'quote', JSON.stringify(plainQuote))

// Table, which used to print its pipe source.
const table = parseMarkdown('| 类型 | 平台 |\n|---|---|\n| 音乐 | QQ |')[0]
check('table becomes a table block', table?.type === 'table', JSON.stringify(table))
check('table header is parsed', textOf(table?.header?.[0] ?? []) === '类型', textOf(table?.header?.[0] ?? []))
check('table row is parsed', textOf(table?.rows?.[0]?.[1] ?? []) === 'QQ', textOf(table?.rows?.[0]?.[1] ?? []))
const aligned = parseMarkdown('| a | b |\n|:--|--:|\n| 1 | 2 |')[0]
check('column alignment is read', aligned?.align?.[0] === 'left' && aligned?.align?.[1] === 'right', JSON.stringify(aligned?.align))
const notTable = parseMarkdown('a | b without a separator')[0]
check('pipes without a separator stay a paragraph', notTable?.type === 'paragraph', JSON.stringify(notTable))

// Task lists and emphasis.
const task = parseMarkdown('- [x] done\n- [ ] todo')[0]
check('task list items carry state', task?.items?.[0]?.checked === true && task?.items?.[1]?.checked === false, JSON.stringify(task?.items))
check('a plain bullet has no state', parseMarkdown('- item')[0]?.items?.[0]?.checked === null, 'not null')
check('bold is parsed', firstBlock('**bold**')?.inline?.some((n) => n.type === 'strong'), 'no strong')
check('strikethrough is parsed', firstBlock('~~gone~~')?.inline?.some((n) => n.type === 'del'), 'no del')

// HTML that is not in the subset is dropped, its text kept — as GitHub does.
const unknownTag = firstBlock('<span>kept text</span>')
check('unknown tag is dropped but text survives', textOf(unknownTag?.inline ?? []) === 'kept text', textOf(unknownTag?.inline ?? []))
const comment = firstBlock('<!-- hidden -->visible')
check('comments are removed', textOf(comment?.inline ?? []) === 'visible', textOf(comment?.inline ?? []))

// Link safety: a scheme outside the allowed list cannot reach an anchor.
check('https href is kept', safeHref('https://example.com') === 'https://example.com', safeHref('https://example.com'))
check('relative href is kept', safeHref('./docs/x.md') === './docs/x.md', safeHref('./docs/x.md'))
check('javascript href is neutralised', safeHref('javascript:alert(1)') === '#', safeHref('javascript:alert(1)'))
check('data href is neutralised', safeHref('data:text/html,<script>') === '#', safeHref('data:text/html,<script>'))
check('empty href is empty', safeHref('') === '', safeHref(''))

// Relative README paths must resolve against the repository, not the panel origin.
const base = { owner: 'o', repo: 'r', branch: 'trunk' }
check(
  'relative image resolves to raw content',
  resolveRepoUrl(base, 'img/banner.png', 'image') === 'https://raw.githubusercontent.com/o/r/trunk/img/banner.png',
  resolveRepoUrl(base, 'img/banner.png', 'image'),
)
check(
  'dot-relative image resolves too',
  resolveRepoUrl(base, './a.png', 'image') === 'https://raw.githubusercontent.com/o/r/trunk/a.png',
  resolveRepoUrl(base, './a.png', 'image'),
)
check(
  'relative link resolves to the blob view',
  resolveRepoUrl(base, 'docs/x.md', 'link') === 'https://github.com/o/r/blob/trunk/docs/x.md',
  resolveRepoUrl(base, 'docs/x.md', 'link'),
)
check('absolute urls are untouched', resolveRepoUrl(base, 'https://x/y.png', 'image') === 'https://x/y.png', 'changed')
check('fragments are untouched', resolveRepoUrl(base, '#section', 'link') === '#section', 'changed')
check('missing base leaves the value alone', resolveRepoUrl(null, 'a.png', 'image') === 'a.png', 'changed')
check('branch defaults to main', resolveRepoUrl({ owner: 'o', repo: 'r' }, 'a.png', 'image').includes('/main/'), resolveRepoUrl({ owner: 'o', repo: 'r' }, 'a.png', 'image'))

// Code fences keep content verbatim, including characters the inline parser uses.
const fence = firstBlock('```ts\nconst a = **b**\n```')
check('fence becomes a code block', fence?.type === 'code' && fence?.text === 'const a = **b**', JSON.stringify(fence))
check('inline code is not emphasis', parseInline('`**x**`')[0]?.type === 'code', JSON.stringify(parseInline('`**x**`')))
check('soft-wrapped lines break', firstBlock('one\ntwo')?.inline?.some((n) => n.type === 'br'), JSON.stringify(firstBlock('one\ntwo')?.inline))

// --- syntax highlighting ---------------------------------------------------
const jsLines = tokenizeCode('const a = "x" // hi\nfunction f(1)', 'js')
check('js keyword is a token', jsLines[0].some(t => t.type === 'kw' && t.text === 'const'), JSON.stringify(jsLines[0]))
check('js string is a token', jsLines[0].some(t => t.type === 'str' && t.text === '"x"'), JSON.stringify(jsLines[0]))
check('js comment is a token', jsLines[0].some(t => t.type === 'com' && t.text.startsWith('//')), JSON.stringify(jsLines[0]))
check('js call name is a token', jsLines[1].some(t => t.type === 'fn' && t.text === 'f'), JSON.stringify(jsLines[1]))
check('js number is a token', jsLines[1].some(t => t.type === 'num' && t.text === '1'), JSON.stringify(jsLines[1]))
const unknownLang = tokenizeCode('const x = 1', 'notalanguage')
check('unknown language stays plain', unknownLang.length === 1 && unknownLang[0].every(t => t.type === 'plain'), JSON.stringify(unknownLang))
const blockComment = tokenizeCode('/* a\n b */', 'js')
check('block comment spans lines', blockComment[0][0].type === 'com' && blockComment[1][0].type === 'com', JSON.stringify(blockComment))
const markup = tokenizeCode('<a href="x">t</a>', 'html')
check('markup tag is a token', markup[0].some(t => t.type === 'tag' && t.text === '<a'), JSON.stringify(markup[0]))
check('markup attribute is a token', markup[0].some(t => t.type === 'attr' && t.text === 'href'), JSON.stringify(markup[0]))
const pythonLine = tokenizeCode('def f():  # note', 'python')
check('python keyword and comment', pythonLine[0].some(t => t.type === 'kw' && t.text === 'def') && pythonLine[0].some(t => t.type === 'com'), JSON.stringify(pythonLine[0]))
const emptyLine = tokenizeCode('a\n\nb', 'js')
check('blank code line yields one token', emptyLine[1].length === 1 && emptyLine[1][0].type === 'plain', JSON.stringify(emptyLine[1]))

// The fence's info string must reach the block, or nothing can be highlighted.
const fenceLang = parseMarkdown('```ts\nlet a = 1\n```')[0]
check('fence language is captured', fenceLang?.lang === 'ts', JSON.stringify(fenceLang))
check('fence without a language is empty', parseMarkdown('```\nx\n```')[0]?.lang === '', 'not empty')

// --- nested lists ----------------------------------------------------------
const nested = parseMarkdown('- a\n  - b\n  - c\n- d')[0]
check('nested markers become a child list', nested?.items?.[0]?.children?.[0]?.items?.length === 2, JSON.stringify(nested?.items?.[0]))
check('children stay with their parent item', nested?.items?.length === 2, JSON.stringify(nested?.items?.length))
check('the sibling after a child list is kept', textOf(nested?.items?.[1]?.inline ?? []) === 'd', textOf(nested?.items?.[1]?.inline ?? []))
const orderedNested = parseMarkdown('1. one\n   1. two')[0]
check('ordered nesting keeps its kind', orderedNested?.ordered === true && orderedNested?.items?.[0]?.children?.[0]?.ordered === true, JSON.stringify(orderedNested))
const mixedMarker = parseMarkdown('- a\n1. b')
check('a different marker starts a new list', mixedMarker.length === 2 && mixedMarker[1]?.type === 'list', JSON.stringify(mixedMarker.map(b => b.type)))
const continued = parseMarkdown('- first\n  continued here')[0]
check('continuation joins the item text', continued?.items?.[0]?.inline?.some(n => n.type === 'text' && n.value.includes('continued')) === true, JSON.stringify(continued?.items?.[0]?.inline))

// --- footnotes -------------------------------------------------------------
const withFootnotes = parseMarkdown('Body[^1] more.\n\n[^1]: a note')
check('inline footnote becomes a ref', withFootnotes[0]?.inline?.some(n => n.type === 'footnoteRef' && n.id === '1'), JSON.stringify(withFootnotes[0]?.inline))
const footnoteBlock = withFootnotes[withFootnotes.length - 1]
check('definitions are collected at the end', footnoteBlock?.type === 'footnotes' && footnoteBlock?.items?.[0]?.id === '1', JSON.stringify(footnoteBlock?.type))
check('definition body is parsed', footnoteBlock?.items?.[0]?.blocks?.[0]?.type === 'paragraph', JSON.stringify(footnoteBlock?.items?.[0]?.blocks))
const noFootnotes = parseMarkdown('just text')
check('no footnote block without definitions', !noFootnotes.some(b => b.type === 'footnotes'), JSON.stringify(noFootnotes.map(b => b.type)))

for (const result of results) {
  console.log(`${result.pass ? 'PASS' : 'FAIL'}  ${result.name}${result.pass ? '' : `  <- ${result.detail}`}`)
}
const failed = results.filter((result) => !result.pass).length
console.log(`${results.length - failed}/${results.length} passed`)
if (failed > 0) process.exitCode = 1
