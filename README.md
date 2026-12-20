# GitHub repositories

**English** | [中文](README.zh.md)

[![check](https://github.com/Chenzhenyan0/dsh-github-repos/actions/workflows/check.yml/badge.svg)](https://github.com/Chenzhenyan0/dsh-github-repos/actions/workflows/check.yml)

A DeepSeek Harness (DSH) sidebar plugin that manages **your own** GitHub
repositories: connect with a GitHub OAuth device flow or a personal access
token, then browse, search, create, edit, archive and delete repositories from a
panel inside DSH.

**Installation: see [INSTALL.md](INSTALL.md)** (requires DSH ≥ `0.3.0-rc.4`; no
third-party dependencies, no build step).

### Quick install

DSH → **Plugins** → **Add plugin** → paste the repository address:

```
https://github.com/Chenzhenyan0/dsh-github-repos
```

The installer treats it as a Git spec (not an npm package name) and installs the
bundle from the repository root; the repository must be public and `main` must
already have code. See
[INSTALL.md](INSTALL.md#quick-install-official-entry-point-recommended).

### Pinned versions

Every release is tagged, so an install can pin one instead of tracking `main`:

```
https://github.com/Chenzhenyan0/dsh-github-repos#v1.2.0
```

Releases are described in [CHANGELOG.md](CHANGELOG.md).

### From the DSH Discover page

This repository also publishes a format-1 **plugin market index**, so DSH can list
this plugin in its Discover tab. Add one of these under
**Plugins → Discover → Index sources**:

- `https://raw.githubusercontent.com/Chenzhenyan0/dsh-github-repos/main/market/index.json`
  — the canonical GitHub copy, and the one measured working here.
- `https://cdn.jsdelivr.net/gh/Chenzhenyan0/dsh-github-repos@main/market/index.json`
  — a CDN copy. Useful where the canonical host is throttled, but it has been
  observed resetting connections from some networks; treat it as the spare.

Both serve the same file and either works as a source; only one is needed.

`dsh-market` keeps its own curated registry and does not read arbitrary indexes;
see [market/README.md](market/README.md) for that path.

Everything that talks to GitHub runs in the DSH Host process. The browser half
never receives a token: it asks the Host to perform an operation and gets back
only the result, plus a four-character preview such as `ghp_…4f2a` so you can
tell two saved tokens apart.

## Where to find it

- Plugin row and icon: **Plugins** page, entry `@local/github-repos`.
- Repository panel: the new **GitHub** row in the left sidebar. Clicking it opens
  the panel in the centre column, the same way the Plugins and Automation tasks
  rows work. The collapsed sidebar keeps the row as an icon.

## Install

The bundle lives in this directory. Install it one of two ways:

- With the `plugin_manager` tool: `action: "install_bundle"`, `target:` the
  absolute path of this directory.
- By hand: **Plugins** > **Add plugin**, then choose this directory.

Installing activates it immediately; no restart is needed. The row's switch in
**Plugins** turns it on and off.

To remove it, use `remove_bundle` or the row's uninstall action. Removing the
plugin does not delete the credential records it stored; sign out first if you
want them gone.

## Connect an account

The panel starts on a connect screen with two options.

### Option 1 — Personal access token (simplest)

The panel offers a **quick-apply row** that opens GitHub's own token page with the
permissions this plugin needs already selected, so you do not have to translate
the table below into checkboxes:

- **classic · repo + read:user** — manages private and public repositories.
- **classic · public repos only** — the least-privilege variant (`public_repo` + `read:user`).
- **fine-grained** — opens the fine-grained token form. GitHub does not allow
  preselecting permissions by URL, so set them from [Permissions](#permissions);
  the name and description are prefilled.

Each opens in a new tab; create the token there, then paste it back:

1. Open the panel and press the quick-apply link that matches what you manage.
2. On GitHub, confirm the permissions and generate the token.
3. Copy it, paste into **Personal access token**, and press **Check and save**.

The same quick-apply row is available under **Credentials** after you are
connected, so adding a second token never requires signing out first.

Prefilling is best effort: it relies on GitHub's query parameters for those
pages. If the form opens without the scopes selected, tick them from the table
under [Permissions](#permissions) — the link still lands on the right page.

Equivalent manual routes, if you prefer to start from scratch:

- Classic: <https://github.com/settings/tokens> > **Generate new token (classic)**.
- Fine-grained: <https://github.com/settings/personal-access-tokens/new>.

The token is validated against `GET /user` **before** it is stored, so a typo is
rejected while you are still looking at the field rather than saved as a broken
credential. On success the panel shows the GitHub login, the credential family
(classic / fine-grained / OAuth app token), and the scopes GitHub reports.

### Option 2 — GitHub OAuth device flow

The device flow needs a **GitHub App** whose client id you supply. A client id is
a public identifier, not a secret, which is why it is the only thing the panel
asks for.

1. Create a GitHub App: <https://github.com/settings/apps/new>.
   - **Webhook**: disable it. The plugin needs no webhook.
   - **Repository permissions**: `Metadata: Read` (always granted), plus
     `Contents: Read`, and `Administration: Read and write` if you want archive,
     edit and delete. See [Permissions](#permissions).
   - **Where can this app be installed**: only on your own account is enough.
   - **Enable device flow**: tick it, then **Save changes**.
2. Copy the **Client ID** from the App's settings page.
3. In the panel press **GitHub OAuth**, paste the client id into
   **GitHub App client id**, and save it. This value is stored in the DSH
   credential store, not in a file you edit.
4. Press **Authorize with GitHub**. The panel shows a short code such as
   `WDJB-MJHT` and a link to <https://github.com/login/device>. Open the link,
   enter the code, and approve.
5. The panel polls GitHub in the background and finishes the connection as soon
   as you approve.

A GitHub App installs on an account separately from authorizing a user: if the
App is not installed on the repositories you want, GitHub answers 404 for them.
Install the App from its settings page (**Install App**) after the first
authorization if the repository list comes back empty.

The plugin requests a `repo read:user` scope; GitHub ignores requested scopes for
GitHub Apps, where the App's own permissions decide instead.

## Permissions

Ask for the least that does the job.

### Classic personal access token

| Scope | Needed for | Required |
|---|---|---|
| `read:user` | Showing your login and avatar | Recommended, harmless |
| `public_repo` | Listing and managing **public** repositories only | Pick this or `repo` |
| `repo` | Private repositories: listing, editing, archiving | Required for private repos |
| `delete_repo` | Deleting a repository | **Only if you want deletion** |
| `workflow` | Not needed | No |

`public_repo` and `repo` overlap: `repo` includes everything `public_repo` does.
The plugin never requests any scope on your behalf; these are the scopes you tick
on GitHub.

### Fine-grained personal access token

| Permission | Level | Needed for |
|---|---|---|
| Metadata | Read | Always granted; listing and reading repository information |
| Contents | Read | Repository details and default branch |
| Administration | Read and write | Editing description/homepage, changing visibility, archiving, **deleting** |

Select **All repositories** (or the specific repositories you want to manage)
under **Repository access**. A fine-grained token cannot see repositories it was
not granted, and the panel will show a small list rather than an error.

Fine-grained tokens report no scope list; the panel says so instead of pretending
it knows.

### GitHub App (OAuth)

Set the App's permissions once on GitHub; the device flow cannot request more
than the App holds:

| Permission | Level | Needed for |
|---|---|---|
| Metadata | Read | Required baseline |
| Contents | Read | Repository details |
| Administration | Read and write | Edit, visibility, archive, delete |

Administration write is what allows deletion. Without it, a delete attempt comes
back as a permission error rather than disappearing quietly.

### Dangerous permissions

Deletion is gated twice: the panel asks you to type the repository name, and
GitHub still refuses the call unless the credential carries `delete_repo`
(classic) or Administration write (fine-grained / App). The plugin does not ask
for `delete_repo` at any point, and it cannot enable it for you.

## Use

Three tabs sit above the list:

- **My repos** — your own repositories: name, description, public/private,
  default branch, last update, language, stars, archive state. Search, sort
  (updated, pushed, created, name), direction, and **Load more**; **Refresh**
  reloads the current tab.
- **Starred** — the repositories you starred, newest star first.
- **Trending** — ranked by stars among repositories **created** inside the chosen
  window (24h / week / month / quarter / year / all time). See the limitation
  below: GitHub exposes no star velocity, so this is not a "gained the most stars
  this week" board, and the panel says so above the list.

- **Repository view (in-panel)**: clicking a repository name opens it inside DSH
  instead of a browser tab: header with stars, forks, default branch, language
  and last update; the README rendered the way GitHub renders it — headings,
  tables, images, `[!NOTE]`-style callouts, task and nested lists, footnotes, and
  syntax-highlighted code blocks; and a browsable file tree whose files preview as
  text. GitHub is still one click away from the row.
- **Create**: name, description, homepage, private/public, and optionally
  initialise with a README.
- **Edit**: description, homepage, visibility.
- **Archive / unarchive**: archived repositories are read-only on GitHub.
- **Delete**: type the repository name in the confirmation box. Irreversible.

Errors are reported in the panel's own language: `401` (credential rejected),
`403` (missing permission, or `rate-limited` with the reset time), `404` (not
found or no access), `422` (GitHub rejected the values), network failure, and
timeout are distinct messages.

## Managing credentials

- **Saved credentials** lists every connected account with its login, credential
  family, scope list, and a `ghp_…4f2a` preview. **Use** switches which one
  requests go through; **Remove** forgets one; **Sign out** forgets all.
- Credentials live in the DSH credential store (`ctx.credentials`) as records
  `github-repos/auth` (the tokens) and `github-repos/oauth-app` (the App client
  id). They are written through `modifyRecord`, which serializes concurrent
  writes, and are never written to a configuration file, a log line, or the page.
- The Host re-reads the active token per request, so changing or removing a
  credential takes effect without restarting DSH.

## Agent access (what DSH may do)

Installing the plugin also gives the DSH agent a tool named **`github_repos`**, but
it starts with **no capability granted**: the tool exists and every call is refused
until you allow it. The panel shows four switches under **Agent (DSH) access**:

| Switch | Lets the agent | Tool actions |
|---|---|---|
| Allow access | List, search and read repositories | `list`, `get` |
| Allow creating | Create a repository | `create` |
| Allow editing | Edit description/homepage/visibility, archive, unarchive, publish a local directory as one commit, tag a release | `update`, `archive`, `unarchive`, `publish`, `tag` |
| Allow deleting | Delete a repository | `delete` |

What follows from that design:

- The switches are enforced **on the Host**, in the same dispatcher the panel uses,
  so the tool and the panel can never disagree about an operation. A disabled
  capability is refused with a message naming the switch, not retried.
- **Your own actions in the panel are not limited** by these switches; they govern
  the agent only.
- Deleting needs both the switch **and** the exact repository name echoed back as
  `confirmName`, so an accidental delete would need two independent mistakes.
- Switches apply as soon as you flip them: the permission is a credential record
  read before each agent call, so the tool side needs no restart or page reload.
- Turning a switch off does not remove the tool from the agent's list; it changes
  the answer the tool gives. That keeps the model from concluding the capability
  vanished and looking for another route.
- `publish` writes repository contents through the GitHub **Git Data API**
  (blob → tree → commit → ref), so it works even where no usable Git client
  exists. It reads text files from a directory the caller names, skips binaries,
  `.git` and `node_modules`, and makes one commit. An empty repository is
  initialized through the Contents API first, because the Git Data API refuses to
  create blobs in a repository with no commits.

## Security notes

- **No token in the page.** The browser receives login, token family, scopes and
  a last-four preview. Nothing else. There is no endpoint that returns a token.
- **Same-origin only.** The single route `POST /api/github-repos/rpc` is
  registered with the default `auth: 'required'`, so the WebServer requires an
  authenticated Peer, which for the page means its same-origin `HttpOnly;
  SameSite=Strict` cookie. Another process on the machine without that cookie is
  refused.
- **CSRF.** The route accepts only `POST` with `application/json`. A cross-site
  form cannot send that content type without a CORS preflight, and the
  `SameSite=Strict` cookie is not attached to cross-site requests at all.
- **Input validation.** Owner and repository names are checked against GitHub's
  own naming rules before they are placed in a URL, bodies are capped at 64 KiB,
  and the action whitelist rejects anything unknown.
- **Redaction.** Token-shaped strings are scrubbed from every error message
  before it is returned or logged; the plugin never logs a request body.
- **Scope of the data.** Only `api.github.com` (and `github.com` for the device
  flow) is contacted, using the credential you supplied. No telemetry, no third
  party.

## Limitations

- One Host process memory holds in-flight device-flow attempts; restarting DSH
  cancels an authorization in progress and you start it again.
- The device flow needs a GitHub App client id. OAuth Apps would need a client
  secret, which this plugin deliberately does not accept.
- Repository listing reads `/user/repos` (owned repositories) or GitHub search
  when you type a query; it does not page the search API past GitHub's 1,000
  result cap.
- **Trending is a creation-window ranking, not a momentum metric.** GitHub
  publishes star totals only, so a "day/week/…" board means "repositories created
  in that window, ordered by stars", with a small star floor to keep empty
  repositories out. There is no honest way to rank "stars gained today".
- Repository search and the trending board use the search endpoint, which has its
  own quota (30 requests/minute authenticated). The list footer shows the
  remaining quota so a 403 is not mistaken for a permission problem.
- Deleting a repository requires the permission described above; the plugin
  cannot request it on your behalf.
- No Issue or Pull Request editing: the detail view links out to GitHub instead.

## Development

No dependencies and no build step: the checks are Node itself, so a clone can be
tested without installing anything.

```bash
npm run check   # manifest, patch, locales, icon, and a hardcoded-credential scan
npm test        # permission gate and publish collector
```

Both run in CI (`.github/workflows/check.yml`), which additionally runs
`node --check` over every module. The two test files pin behaviour that failed
once and would fail silently: the agent's capability gate never opening on its
own, and the publish collector dropping dotfiles or misreading multi-dot names.

## Files

```
package.json          manifest: dsh.bundle patch, dsh.client entry, exports, engines
cordis.patch.yml      inserts the `github-repos` plugin row
index.js              Host half: mounts POST /api/github-repos/rpc
src/host/github-api.js  GitHub REST wrapper; normalizes every failure
src/host/auth.js        the two auth providers behind one interface
src/host/store.js       credential records and the browser-safe state
src/host/access.js      the agent's four capability switches
src/host/publish.js     directory reading for publication (text only, bounded)
src/host/routes.js      action dispatcher shared by the panel and the tool
src/host/tools.js       the `github_repos` agent tool and its permission gate
client.js             Client half: sidebar row, panel, styles
locale/en.json        display title and description (English)
locale/zh.json        display title and description (Chinese)
scripts/validate.mjs  dependency-free manifest and bundle checks
test/*.mjs            permission gate and publish collector assertions
icon.svg              36x36 branch mark
README.zh.md          this document in Chinese
INSTALL.md            installation guide (English)
INSTALL.zh.md         installation guide (Chinese)
CHANGELOG.md          release notes (English)
CHANGELOG.zh.md       release notes (Chinese)
market/               format-1 market index and the curated-list submission entry
```
