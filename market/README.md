# Market listing

Two different things, because DSH has two ways to discover a plugin.

## 1. This repository as a plugin market index (works now)

`index.json` is a **format 1** plugin market index describing this bundle and its
published versions. Each version is pinned to the exact commit that contains it,
so an install is reproducible.

Add one of these once in DSH — **Plugins → Discover → Index sources**:

```
https://cdn.jsdelivr.net/gh/Chenzhenyan0/dsh-github-repos@main/market/index.json
https://raw.githubusercontent.com/Chenzhenyan0/dsh-github-repos/main/market/index.json
```

The first is the CDN copy; the second is canonical. Both return the same document
and either works as a source. Prefer the CDN where `raw.githubusercontent.com` is
throttled or reset mid-connection — that happened on the machine this index was
built on, and the CDN did not show it.

The Discover tab and the `plugin_market` agent tool then search it. This file is
validated with the Host's own validator (`@deepseek-ai/dsh-plugin-market-index`)
before it is published, and the validator is run against the published copy too.

## 2. The curated `dsh-market` list (needs a PR by you)

`dsh-market` does not read arbitrary indexes: it installs only from the curated
[awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin)
registry. Getting listed there is one file, added to **their** repository:

```
data/plugins/Chenzhenyan0__dsh-github-repos.yml
```

with the content in [`awesome-dsh-plugin-entry.yml`](awesome-dsh-plugin-entry.yml).

That repository is third-party and every submission is reviewed by a maintainer,
so the PR is yours to open — the plugin cannot do it, and this machine has no
working Git transport anyway. No `icon:` is declared: that catalog accepts raster
images only, and this bundle ships an SVG, so the card falls back to the owner's
avatar.
