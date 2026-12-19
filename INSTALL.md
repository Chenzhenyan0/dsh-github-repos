# Installation

**English** | [中文](INSTALL.zh.md)

This is a **local bundle** for DSH (DeepSeek Harness). It is pure ESM with no
third-party dependencies: no `npm install`, no build step, and no package
download at install time.

## Quick install (official entry point, recommended)

DSH → **Plugins** → **Add plugin** (top right) → paste this into the field → **Install**:

```
https://github.com/Chenzhenyan0/dsh-github-repos
```

The Git shorthand is accepted as well:

```
github:Chenzhenyan0/dsh-github-repos
```

DSH's own installer (plugin-manager) parses this: it recognises a **Git spec**
rather than an npm package name, hands it to pnpm to clone, and installs the
bundle from the repository root. Leave the source selector on its default (the
npm official source) — a Git address does not go through the registry.

Four preconditions; missing any one fails the install:

| Requirement | Why |
|---|---|
| The repository is **public** | Before installing, DSH runs `git ls-remote` with **credential helpers disabled**; a private repository cannot pass that check |
| The machine reaches `github.com:443` | The check uses git's HTTP(S) transport, which is a different network stack from the browser |
| `main` already has code | An empty repository has no `package.json` for pnpm to install |
| DSH ≥ `0.3.0-rc.4` | Older versions are refused by `engines.dsh` |

No restart is needed afterwards: a row appears on the **Plugins** page and a
**GitHub repos** entry appears in the sidebar.

## 0. Requirements

| Item | Requirement |
|---|---|
| DSH version | ≥ `0.3.0-rc.4` (declared in `engines.dsh`; older versions refuse to load it) |
| Host services | `webServer` and `credentials` (both present in Desktop and Web builds) |
| Network | Reach `api.github.com`; the OAuth path also needs `github.com` |

## 1. Get the code

```bash
git clone https://github.com/Chenzhenyan0/dsh-github-repos.git
cd dsh-github-repos
```

Downloading and unzipping the ZIP works too. **Note**: the plugin directory is
the one that contains `package.json`.

## 2. Install

Pick one of the three; they are equivalent.

### Option A — the UI (least work)

DSH → **Plugins** → **Add plugin** → choose the plugin directory
(the `dsh-github-repos` level).

### Option B — let the agent do it

Ask the agent in DSH to call:

```
plugin_manager  action: install_bundle
target: /absolute/path/dsh-github-repos
```

`application: applied` in the result means it is live; no restart needed.

### Option C — do not hand-edit the profile

Do **not** edit `cordis.patch.yml` or `package.json` inside the profile
directory. `install_bundle` / Add plugin perform the package installation and
bundle selection correctly; hand edits tend to fight with other profile changes.

## 3. Verify the install

1. The **Plugins** page lists `@local/github-repos` with an icon and the title
   "GitHub repositories / GitHub 仓库".
2. The sidebar shows a **GitHub repos** row.
   - If it is missing: look in the panel list's **More (⋯)** menu, or pin it back
     from there — when any plugin registers that menu, unpinned panels are folded
     into it.
3. Open the row: the centre column should show the **Connect GitHub** screen
   (not blank, not a 401).

After connecting, the panel has three tabs — **My repos**, **Starred**, and
**Trending** — and clicking a repository name opens its README and file tree
inside DSH rather than a browser tab.

> `DSH refused this panel's request (401)` means the page did not carry the owner
> session credential. Refresh once; if it persists, the deployment's page
> authentication and its route authentication disagree, and the route needs its
> own fence (see "Security notes" in the README).

## 4. Connect a GitHub account

### 4.1 Personal access token (simplest, fastest)

The "Personal access token" tab has a **quick-apply row** that opens GitHub's
token page with this plugin's permissions preselected:

- `classic · repo + read:user` — private and public repositories
- `classic · public repos only` — least privilege (`public_repo` + `read:user`)
- `fine-grained` — fine-grained token (GitHub does not allow preselecting
  permissions by URL; tick them per section 5)

Paste the token back → **Check and save**. It is validated against `GET /user`
before being stored, so a broken credential is never saved.

### 4.2 GitHub OAuth (device flow)

Needs a **GitHub App of your own** (an OAuth App's device flow requires a client
secret, which this plugin deliberately does not accept):

1. Create an App at <https://github.com/settings/apps/new>
2. **Repository permissions**: `Metadata: Read` (mandatory) + `Contents: Read`;
   add `Administration: Read and write` if you want edit, archive and delete
3. Tick **Enable device flow** → **Save changes**
4. Copy the **Client ID** → panel → **GitHub OAuth** → paste and save
5. Press **Authorize with GitHub** → a short code appears → open
   <https://github.com/login/device>, enter it → the panel finishes the polling

> Common trap: authorizing a user and installing the App are two different
> things. **Without an installation on the target repositories the list is empty
> or 404**; press **Install App** on the App's settings page.

## 5. Least privilege

### Classic PAT

| scope | Used for | Required |
|---|---|---|
| `read:user` | Showing the login and avatar | Recommended |
| `public_repo` | Public repositories only | Either this or `repo` |
| `repo` | Private repositories: list/edit/archive | Required for private repos |
| `delete_repo` | Deleting a repository | **Only if you want deletion** |

### Fine-grained PAT

| Permission | Level | Used for |
|---|---|---|
| Metadata | Read | Baseline, granted automatically |
| Contents | Read | Repository details and default branch |
| Administration | Read and write | Edit, visibility, archive, **delete** |

### GitHub App (OAuth)

Permissions are configured on the App; the device flow cannot request more. Same
table as above.

> The plugin **never requests** dangerous scopes such as `delete_repo`, and
> cannot enable them for you.

## 6. Agent access

Installing adds a `github_repos` tool for the DSH agent, but **all four switches
start off** and every call is refused. Enable what you need under **Agent (DSH)
access** in the panel: access (view), create, edit (including archive and
publish), delete.

- Switches are read on the Host before each call, so they take effect
  **immediately** — no restart.
- Your own actions in the panel are not limited by them.
- Deleting needs the delete switch **and** the repository name echoed back as
  confirmation; two independent mistakes would be required.

## 7. Update

```bash
cd dsh-github-repos
git pull
```

Then toggle the row off and on in **Plugins** (or have the agent call
`plugin_manager` `set_plugin` with `enabled: true`) to reload. Client-side changes
additionally need **one page refresh** to load the new code.

## 8. Uninstall

1. Uninstall the bundle from **Plugins** (or `plugin_manager` `remove_bundle`).
2. Press **Sign out** in the panel first to clear the token records from the DSH
   credential store — uninstalling the plugin does **not** delete them.

## 9. Troubleshooting

| Symptom | Cause and fix |
|---|---|
| Panel content runs off screen; wheel does nothing | Refresh the page. If it persists, report the window height — the scroll region depends on the box the host allocates |
| Token saved but the panel stays on the connect screen | An old, fixed defect (mismatched response envelope); `git pull`, then refresh |
| Empty repository list | The fine-grained token is not granted those repositories, or the GitHub App is not installed |
| Delete answers 403 | Missing `delete_repo` (classic) or `Administration: write` (fine-grained / App) |
| 403 mentioning the rate limit | GitHub throttling; retry at the stated time |
| 401 | Token invalid or revoked; the panel asks you to reconnect |
| No sidebar entry | See section 3 — check the More menu and the pinned state |
| Quick install fails at `git ls-remote` | This machine cannot reach `github.com:443` over git's transport (a different stack from the browser); install from a local directory instead |
