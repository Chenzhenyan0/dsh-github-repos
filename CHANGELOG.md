# Changelog

**English** | [中文](CHANGELOG.zh.md)

Notable changes to this bundle. Each version is tagged in the repository, so an
install can pin one: `…/dsh-github-repos#v1.2.0`.

## 1.3.1 — 2026-12-27

### Changed

- `engines.dsh` now accepts `^0.4.0-rc.1`. DSH 0.4.0-rc.1 refused the previous
  `^0.3.0-rc.4` range, so the plugin stopped loading after the upgrade; no code
  changed, and the full test suite passes unchanged on the new release.

## 1.3.0 — 2026-12-20

### Added

- **Syntax highlighting** for fenced code blocks: `js`/`ts` and the C-like
  languages, Python, shell, JSON, YAML, INI/TOML, HTML/XML/SVG, and CSS. A
  language it does not know renders as plain text rather than breaking, and the
  tokenizer emits tokens — never markup.
- **Nested lists** by indentation, so a list inside an item stays inside it;
  continuation lines indented under an item join that item's text.
- **Footnotes**: `[^id]` references plus `[^id]:` definitions, rendered in order at
  the end of the README.
- `test/markdown.mjs` grows from 35 to 58 assertions covering the tokenizer, list
  nesting, continuation lines, and footnote collection.

### Notes

- Highlighting is a reading aid built on a small hand-written tokenizer, not a
  language parser: string/comment handling follows each language's surface syntax
  and deliberately does not attempt to be exact.

## 1.2.1 — 2026-12-20

### Changed

- The in-panel README now renders the way GitHub renders one, instead of showing
  its source. Added: a safe HTML subset (`<div align>`, `<h1>`–`<h6>`, `<p align>`,
  `<br>`, `<a>`, `<img>`, `<strong>`, `<em>`, `<code>`), tables with column
  alignment, `[!NOTE]` / `[!TIP]` / `[!IMPORTANT]` / `[!WARNING]` / `[!CAUTION]`
  callouts, task lists, strikethrough, and GitHub's heading sizes with divider
  rules.
- README images now load (previously shown as a "[image]" placeholder). Relative
  paths resolve against the repository — images through `raw.githubusercontent.com`,
  links through the blob view — the way GitHub resolves them.
- The parser was split into a pure AST half and a React half, so the parsing rules
  are unit-tested outside the browser (`test/markdown.mjs`, 35 assertions).

### Security

- Loading images is the one place this panel now fetches from a third-party host,
  as GitHub itself does. Mitigations: `loading="lazy"` and `referrerPolicy="no-referrer"`,
  and only `http(s)` or repository-relative sources are rendered.
- Links allow only `http(s)`, `mailto`, fragments and repository-relative paths;
  anything else (for example `javascript:` or `data:`) becomes `#`. Disallowed HTML
  tags are dropped while their text survives, as GitHub's sanitizer does. Nothing
  is ever rendered as raw HTML.

## 1.2.0 — 2026-12-19

### Added

- A `tag` action on the agent tool: create a lightweight release tag on a branch
  head through the Git Data API, so a release can be cut from a machine whose Git
  transport does not work. Re-running it reports the existing tag instead of
  failing.
- This changelog, in both languages.

## 1.1.0 — 2026-12-19

### Added

- In-panel repository view: clicking a repository name opens its header stats, its
  README rendered as Markdown, and a browsable file tree with text previews,
  instead of a browser tab.
- **Starred** tab, newest star first.
- **Trending** board with 24h / week / month / quarter / year / all-time windows.

### Changed

- The external GitHub link moved from the repository name into the row actions.

### Fixed

- The pull-request link used `target="blank"`, which opens a named window rather
  than a new tab.

### Notes

- Trending ranks repositories **created** inside the window by star count. GitHub
  publishes no star velocity, so this is deliberately not presented as a
  "gained the most stars" board.

## 1.0.2 — 2026-12-19

### Added

- The list footer shows the remaining GitHub API quota, in the warning colour at
  100 or fewer, so a `403` is not mistaken for a missing permission.

## 1.0.1 — 2026-12-19

### Added

- `scripts/validate.mjs` and a CI workflow covering manifest, exports, locales,
  icon, a hardcoded-credential scan, and the module tests.
- Tests for the agent permission gate and the publish collector — both behaviours
  fail silently, so they needed to live in the repository.

### Changed

- Publishing creates blobs four at a time, and a branch that moved mid-publish is
  reported as a conflict rather than a bare `422`.

## 1.0.0 — 2026-12-18

### Added

- Sidebar entry and panel. Connect with a GitHub OAuth device flow or a personal
  access token; both are validated before being stored, and tokens live in the DSH
  credential store without ever reaching the browser.
- Repository list with search, sort and paging; create, edit, archive and delete.
- Agent tool `github_repos`, gated by four Host-enforced capability switches that
  deny by default.
- `publish`: write a local directory into a repository as one commit through the
  Git Data API, including bootstrapping an empty repository.
- README and installation guide in both languages, with a CI badge.
