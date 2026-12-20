/**
 * Client half of the github-repos bundle.
 *
 * A hand-written ModuleLoader module: no build step, and the only runtime
 * dependency is the `react` the shell already provides.
 *
 * It contributes two things:
 *  - a global sidebar row (`sidebar.panellist`), whose id is the panel key;
 *  - the panel itself in the layout's keyed `main` slot.
 *
 * All data comes from the plugin's own same-origin route
 * `POST /api/github-repos/rpc`, which is served by the same Host process. No
 * token is ever sent to this module.
 */
window.__ModuleLoader__.load({
  id: '@local/github-repos',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    const NS = 'github-repos'
    const PANEL_ID = 'github-repos'
    const API_PATH = '/api/github-repos/rpc'

    // ------------------------------------------------------------------ i18n

    /** Bilingual dictionary; the locale service requires zh and en together. */
    const zh = {
      'entry.label': 'GitHub 仓库',
      'page.title': 'GitHub 仓库',
      'page.intro': '查看并管理本人的 GitHub 仓库。令牌只保存在 DSH 凭据存储中，界面不会明文回显。',
      'state.loading': '正在加载…',
      'state.retry': '重试',
      'connect.title': '连接 GitHub',
      'connect.intro': '任选一种方式接入。令牌在保存前会先调用 GitHub 校验。',
      'connect.method.pat': '个人访问令牌',
      'connect.method.oauth': 'GitHub OAuth',
      'connect.pat.label': '访问令牌',
      'connect.pat.placeholder': 'ghp_… 或 github_pat_…',
      'connect.pat.hint': '支持 classic PAT 与 fine-grained PAT。粘贴后先校验再保存。',
      'connect.pat.submit': '校验并保存',
      'connect.pat.checking': '正在校验…',
      'connect.apply.title': '还没有令牌？一键去 GitHub 申请',
      'connect.apply.classicFull': 'classic · repo + read:user',
      'connect.apply.classicPublic': 'classic · 仅公开仓库',
      'connect.apply.fineGrained': 'fine-grained',
      'connect.apply.hint': '上面的链接已按本插件需求预选权限，新标签页创建后复制回来粘贴即可。删除仓库需额外勾选 delete_repo（classic）或 Administration 写权限（fine-grained），本插件不会替你申请。',
      'connect.oauth.clientId': 'GitHub App client id',
      'connect.oauth.clientIdHint': '在 GitHub App 设置里启用 device flow 后，把 Client ID 填到这里。',
      'connect.oauth.saveClientId': '保存 client id',
      'connect.oauth.authorize': '使用 GitHub 授权',
      'connect.oauth.code': '在 GitHub 输入此代码：',
      'connect.oauth.open': '打开 GitHub 设备授权页',
      'connect.oauth.waiting': '等待授权…',
      'connect.oauth.cancel': '取消',
      'connect.oauth.notReady': '需要先配置 GitHub App client id 才能使用 OAuth。',
      'account.connected': '已连接',
      'account.refresh': '刷新',
      'account.credentials': '凭据',
      'account.signOut': '退出登录',
      'account.use': '切换到此凭据',
      'account.remove': '移除',
      'account.active': '当前使用',
      'account.scopes': '权限',
      'account.noScopes': 'fine-grained 令牌不公布 scope 列表',
      'account.tokenType': '类型',
      'account.validated': '最近校验',
      'agent.title': 'Agent（DSH）访问权限',
      'agent.intro': '控制 DSH 里的 Agent 能通过本插件做什么。默认全部关闭，开关立即生效、无需重启；你自己在面板里的操作不受这些开关限制。',
      'agent.read': '允许访问（查看仓库与详情）',
      'agent.readDesc': '列出、搜索、读取仓库信息。',
      'agent.create': '允许创建仓库',
      'agent.createDesc': '新建仓库，可设置私有与初始化 README。',
      'agent.update': '允许修改仓库',
      'agent.updateDesc': '编辑描述 / 主页 / 可见性，归档与取消归档。',
      'agent.delete': '允许删除仓库',
      'agent.deleteDesc': '删除仓库，不可撤销；执行时仍需重复仓库名确认。',
      'repo.search': '搜索仓库',
      'repo.searchPlaceholder': '名称或描述…',
      'tab.mine': '我的仓库',
      'tab.starred': '我 Star 的',
      'tab.trending': '热门榜',
      'tab.trendingNote': 'GitHub 不提供 star 增速，所以「热门」= 该时间窗内新建的仓库按 star 排序。',
      'period.day': '日',
      'period.week': '周',
      'period.month': '月',
      'period.quarter': '季',
      'period.year': '年',
      'period.all': '总榜',
      'detail.back': '返回列表',
      'detail.loading': '正在加载仓库内容…',
      'detail.readme': 'README',
      'detail.noReadme': '这个仓库没有 README。',
      'detail.files': '文件',
      'detail.root': '根目录',
      'detail.fileTooLarge': '文件过大，未预览。',
      'detail.binary': '二进制文件，未预览。',
      'detail.truncated': '预览已截断。',
      'detail.footnotes': '脚注',
      'callout.note': '注意',
      'callout.tip': '提示',
      'callout.important': '重要',
      'callout.warning': '警告',
      'callout.caution': '谨慎',
      'detail.openFile': '在 GitHub 打开此文件',
      'detail.emptyDir': '这个目录是空的。',
      'repo.emptyStarred': '你还没有 Star 任何仓库。',
      'repo.emptyTrend': '该时间窗内没有符合条件的仓库。',
      'repo.sort': '排序',
      'repo.sort.updated': '最近更新',
      'repo.sort.pushed': '最近推送',
      'repo.sort.created': '创建时间',
      'repo.sort.name': '名称',
      'repo.sortAsc': '升序',
      'repo.sortDesc': '降序',
      'repo.includeForks': '包含 fork',
      'repo.loadMore': '加载更多',
      'repo.new': '新建仓库',
      'repo.empty': '没有匹配的仓库。',
      'repo.emptyAll': '这个账号下还没有仓库。',
      'repo.loaded': '已加载 {n} 个',
      'repo.total': '共 {n} 个',
      'rate.remaining': 'API 剩余 {n}',
      'rate.low': 'API 余额偏低：{n}',
      'repo.private': '私有',
      'repo.public': '公开',
      'repo.internal': '内部',
      'repo.archived': '已归档',
      'repo.fork': 'Fork',
      'repo.detail': '详情',
      'repo.hideDetail': '收起',
      'repo.open': '在 GitHub 打开',
      'repo.edit': '编辑',
      'repo.archive': '归档',
      'repo.unarchive': '取消归档',
      'repo.delete': '删除',
      'repo.issues': 'Issues',
      'repo.pulls': 'Pull requests',
      'repo.branch': '默认分支',
      'repo.language': '语言',
      'repo.stars': 'Star',
      'repo.forks': 'Fork',
      'repo.updated': '更新于',
      'repo.created': '创建于',
      'repo.homepage': '主页',
      'repo.description': '描述',
      'repo.noDescription': '暂无描述',
      'form.createTitle': '新建仓库',
      'form.editTitle': '编辑仓库',
      'form.name': '名称',
      'form.nameHint': '只允许字母、数字、点和下划线。',
      'form.description': '描述',
      'form.homepage': '主页',
      'form.private': '设为私有仓库',
      'form.autoInit': '初始化一个 README',
      'form.save': '保存',
      'form.saving': '保存中…',
      'form.cancel': '取消',
      'form.create': '创建',
      'delete.title': '删除仓库',
      'delete.warning': '此操作不可撤销，仓库及其全部内容会从 GitHub 删除。',
      'delete.prompt': '请输入仓库名 {name} 以确认：',
      'delete.confirm': '永久删除',
      'delete.deleting': '删除中…',
      'delete.permission': '需要 delete_repo（classic）或 Administration 写权限（fine-grained / GitHub App），否则 GitHub 会拒绝。',
      'vis.change': '可见性',
      'error.title': '操作失败',
      'error.unauthorized': '令牌已失效或被撤销，请重新连接。',
      'error.rateLimited': '已触发 GitHub 限流，稍后再试。',
      'error.forbidden': '权限不足，或令牌缺少所需 scope。',
      'error.notFound': '找不到该仓库，或令牌无权访问。',
      'error.network': '无法连接 GitHub，请检查网络。',
      'error.timeout': '请求超时。',
      'ok.saved': '已保存',
      'ok.created': '仓库已创建',
      'ok.deleted': '仓库已删除',
      'ok.archived': '仓库已归档',
      'ok.unarchived': '已取消归档',
    }
    const en = {
      'entry.label': 'GitHub repos',
      'page.title': 'GitHub repositories',
      'page.intro': 'Browse and manage your own GitHub repositories. Tokens stay in the DSH credential store and are never shown.',
      'state.loading': 'Loading…',
      'state.retry': 'Retry',
      'connect.title': 'Connect GitHub',
      'connect.intro': 'Pick either method. A token is validated against GitHub before it is saved.',
      'connect.method.pat': 'Personal access token',
      'connect.method.oauth': 'GitHub OAuth',
      'connect.pat.label': 'Access token',
      'connect.pat.placeholder': 'ghp_… or github_pat_…',
      'connect.pat.hint': 'Classic and fine-grained tokens are both supported. Validated before saving.',
      'connect.pat.submit': 'Check and save',
      'connect.pat.checking': 'Checking…',
      'connect.apply.title': 'No token yet? Create one on GitHub',
      'connect.apply.classicFull': 'classic · repo + read:user',
      'connect.apply.classicPublic': 'classic · public repos only',
      'connect.apply.fineGrained': 'fine-grained',
      'connect.apply.hint': 'These links preselect the permissions this plugin needs; create the token in the new tab, then paste it back here. Deleting a repository additionally needs delete_repo (classic) or Administration write (fine-grained) — the plugin never asks for that for you.',
      'connect.oauth.clientId': 'GitHub App client id',
      'connect.oauth.clientIdHint': 'Enable device flow in your GitHub App settings, then paste its Client ID here.',
      'connect.oauth.saveClientId': 'Save client id',
      'connect.oauth.authorize': 'Authorize with GitHub',
      'connect.oauth.code': 'Enter this code on GitHub:',
      'connect.oauth.open': 'Open the GitHub device page',
      'connect.oauth.waiting': 'Waiting for authorization…',
      'connect.oauth.cancel': 'Cancel',
      'connect.oauth.notReady': 'Set a GitHub App client id before using OAuth.',
      'account.connected': 'Connected',
      'account.refresh': 'Refresh',
      'account.credentials': 'Credentials',
      'account.signOut': 'Sign out',
      'account.use': 'Use this credential',
      'account.remove': 'Remove',
      'account.active': 'In use',
      'account.scopes': 'Scopes',
      'account.noScopes': 'Fine-grained tokens report no scope list',
      'account.tokenType': 'Type',
      'account.validated': 'Last validated',
      'agent.title': 'Agent (DSH) access',
      'agent.intro': 'Controls what the DSH agent may do through this plugin. Everything is off by default; switches apply immediately without a restart, and your own actions in the panel are unaffected.',
      'agent.read': 'Allow access (view repositories and details)',
      'agent.readDesc': 'List, search and read repository information.',
      'agent.create': 'Allow creating repositories',
      'agent.createDesc': 'Create a repository, optionally private and with a README.',
      'agent.update': 'Allow editing repositories',
      'agent.updateDesc': 'Edit description / homepage / visibility, archive and unarchive.',
      'agent.delete': 'Allow deleting repositories',
      'agent.deleteDesc': 'Delete a repository. Irreversible; the exact name must still be repeated as confirmation.',
      'repo.search': 'Search repositories',
      'repo.searchPlaceholder': 'Name or description…',
      'tab.mine': 'My repos',
      'tab.starred': 'Starred',
      'tab.trending': 'Trending',
      'tab.trendingNote': 'GitHub exposes no star velocity, so "trending" here means repositories created inside the window, ranked by stars.',
      'period.day': '24h',
      'period.week': 'Week',
      'period.month': 'Month',
      'period.quarter': 'Quarter',
      'period.year': 'Year',
      'period.all': 'All time',
      'detail.back': 'Back to list',
      'detail.loading': 'Loading repository contents…',
      'detail.readme': 'README',
      'detail.noReadme': 'This repository has no README.',
      'detail.files': 'Files',
      'detail.root': 'root',
      'detail.fileTooLarge': 'File too large to preview.',
      'detail.binary': 'Binary file, not previewed.',
      'detail.truncated': 'Preview truncated.',
      'detail.footnotes': 'Footnotes',
      'callout.note': 'Note',
      'callout.tip': 'Tip',
      'callout.important': 'Important',
      'callout.warning': 'Warning',
      'callout.caution': 'Caution',
      'detail.openFile': 'Open this file on GitHub',
      'detail.emptyDir': 'This directory is empty.',
      'repo.emptyStarred': 'No starred repositories yet.',
      'repo.emptyTrend': 'No repositories match in this window.',
      'repo.sort': 'Sort',
      'repo.sort.updated': 'Recently updated',
      'repo.sort.pushed': 'Recently pushed',
      'repo.sort.created': 'Created',
      'repo.sort.name': 'Name',
      'repo.sortAsc': 'Ascending',
      'repo.sortDesc': 'Descending',
      'repo.includeForks': 'Include forks',
      'repo.loadMore': 'Load more',
      'repo.new': 'New repository',
      'repo.empty': 'No repository matches.',
      'repo.emptyAll': 'This account has no repositories yet.',
      'repo.loaded': '{n} loaded',
      'repo.total': '{n} total',
      'rate.remaining': 'API remaining {n}',
      'rate.low': 'API quota low: {n}',
      'repo.private': 'Private',
      'repo.public': 'Public',
      'repo.internal': 'Internal',
      'repo.archived': 'Archived',
      'repo.fork': 'Fork',
      'repo.detail': 'Details',
      'repo.hideDetail': 'Hide',
      'repo.open': 'Open on GitHub',
      'repo.edit': 'Edit',
      'repo.archive': 'Archive',
      'repo.unarchive': 'Unarchive',
      'repo.delete': 'Delete',
      'repo.issues': 'Issues',
      'repo.pulls': 'Pull requests',
      'repo.branch': 'Default branch',
      'repo.language': 'Language',
      'repo.stars': 'Stars',
      'repo.forks': 'Forks',
      'repo.updated': 'Updated',
      'repo.created': 'Created',
      'repo.homepage': 'Homepage',
      'repo.description': 'Description',
      'repo.noDescription': 'No description',
      'form.createTitle': 'New repository',
      'form.editTitle': 'Edit repository',
      'form.name': 'Name',
      'form.nameHint': 'Letters, digits, dots and underscores only.',
      'form.description': 'Description',
      'form.homepage': 'Homepage',
      'form.private': 'Make this repository private',
      'form.autoInit': 'Initialize with a README',
      'form.save': 'Save',
      'form.saving': 'Saving…',
      'form.cancel': 'Cancel',
      'form.create': 'Create',
      'delete.title': 'Delete repository',
      'delete.warning': 'This cannot be undone: the repository and everything in it is removed from GitHub.',
      'delete.prompt': 'Type {name} to confirm:',
      'delete.confirm': 'Delete permanently',
      'delete.deleting': 'Deleting…',
      'delete.permission': 'Needs delete_repo (classic) or Administration write (fine-grained / GitHub App), or GitHub refuses.',
      'vis.change': 'Visibility',
      'error.title': 'Something went wrong',
      'error.unauthorized': 'The credential was rejected or revoked. Connect again.',
      'error.rateLimited': 'GitHub rate limit reached. Try again later.',
      'error.forbidden': 'Not allowed, or the token lacks a required scope.',
      'error.notFound': 'Not found, or the token has no access.',
      'error.network': 'Cannot reach GitHub. Check the network.',
      'error.timeout': 'The request timed out.',
      'ok.saved': 'Saved',
      'ok.created': 'Repository created',
      'ok.deleted': 'Repository deleted',
      'ok.archived': 'Repository archived',
      'ok.unarchived': 'Repository unarchived',
    }

    // ------------------------------------------------------------------- css

    /**
     * Every colour is a host theme token, so the panel follows the active scheme
     * without a light/dark branch. Class names carry a `gh-` prefix because this
     * stylesheet is global once injected.
     */
    const CSS = `
.gh-page { position: relative; display: flex; flex-direction: column;
  height: 100%; flex: 1 1 auto; min-height: 0; box-sizing: border-box;
  overflow: hidden;
  color: var(--dsw-alias-label-primary); font-size: 14px; line-height: 20px; }
/* The scroll region. The centre column clips its content and never scrolls
   (AppFrame .centerCol is overflow:hidden), so the entry owns the scrolling —
   the same split the Plugin Manager page uses with .page / .pageBody. */
.gh-scroll { flex: 1 1 auto; min-height: 0; box-sizing: border-box;
  display: flex; flex-direction: column; gap: 16px;
  padding: 28px clamp(24px, 4vw, 48px) 48px;
  overflow-y: auto; overflow-x: hidden; }
/* Content keeps its natural height and overflows the scroller instead of being
   compressed to fit it. */
.gh-scroll > * { flex: 0 0 auto; }
.gh-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.gh-headText { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.gh-title { margin: 0; font-size: 20px; font-weight: 500; line-height: 28px; }
.gh-intro { margin: 0; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary); max-width: 62ch; }
.gh-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }

.gh-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  height: 32px; padding: 0 12px; border: 0.5px solid transparent; border-radius: var(--dsw-radius-md);
  background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px;
  cursor: pointer; white-space: nowrap; }
.gh-btn:focus-visible { outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-alias-state-business-primary); outline-offset: 2px; }
.gh-btn[disabled] { opacity: 0.55; cursor: default; }
.gh-btn-primary { background: var(--dsw-alias-button-primary-fill); color: var(--dsw-alias-label-primary-foreground); }
.gh-btn-outline { border-color: var(--dsw-alias-border-l4); background: var(--dsw-alias-bg-layer-1); }
.gh-btn-ghost { color: var(--dsw-alias-label-secondary); }
.gh-btn-sm { height: 26px; padding: 0 8px; font-size: 12px; border-radius: var(--dsw-radius-sm); }
.gh-btn-danger { background: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-label-primary-foreground); }
.gh-btn-dangerOutline { border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 45%, transparent);
  color: var(--dsw-alias-state-error-primary); }
@media (hover: hover) {
  .gh-btn-ghost:hover, .gh-btn-outline:hover { background: var(--dsw-alias-interactive-bg-hover); }
  .gh-btn-primary:hover { background: var(--dsw-alias-button-primary-hover); }
  .gh-btn-danger:hover { background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 86%, black); }
  .gh-btn-dangerOutline:hover { background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent); }
  .gh-row:hover { background: var(--dsw-alias-card-fill-hover, var(--dsw-alias-interactive-bg-hover)); }
}

.gh-card { border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-xl);
  background: var(--dsw-alias-bg-layer-1); }
.gh-card-pad { padding: 16px; }
.gh-toolbar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 12px 16px; }
.gh-toolbar-grow { flex: 1 1 240px; min-width: 180px; }

.gh-input { height: 32px; min-width: 0; padding: 0 10px; box-sizing: border-box;
  border: 0.5px solid var(--dsw-alias-border-l4); border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-3); color: var(--dsw-alias-label-primary);
  font: inherit; font-size: 13px; }
.gh-input:focus-visible { outline: none; border-color: var(--dsw-alias-state-business-primary);
  box-shadow: 0 0 0 1px var(--dsw-alias-state-business-primary); }
.gh-input[aria-invalid='true'] { border-color: var(--dsw-alias-state-error-primary); }
.gh-textarea { min-height: 64px; padding: 8px 10px; resize: vertical; line-height: 18px; height: auto; }
.gh-select { height: 32px; padding: 0 8px; border: 0.5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-3);
  color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; }
.gh-field { display: flex; flex-direction: column; gap: 6px; }
.gh-fieldHead { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.gh-label { font-size: 13px; font-weight: 500; color: var(--dsw-alias-label-primary); }
.gh-hint { margin: 0; font-size: 12px; line-height: 16px; color: var(--dsw-alias-label-tertiary); }
.gh-rowCtl { display: flex; align-items: center; gap: 8px; }
.gh-switch { position: relative; flex: 0 0 auto; width: 36px; height: 20px; padding: 2px;
  border: 0; border-radius: 999px; background: var(--dsw-alias-border-l3); cursor: pointer;
  transition: background var(--ds-transition-duration-fast, 0.1s) ease; }
.gh-switch[aria-checked='true'] { background: var(--dsw-alias-brand-primary); }
.gh-switchThumb { display: block; width: 16px; height: 16px; border-radius: 50%;
  background: var(--dsw-alias-label-primary-foreground); transition: transform var(--ds-transition-duration-fast, 0.1s) ease; }
.gh-switch[aria-checked='true'] .gh-switchThumb { transform: translateX(16px); }
.gh-switch:focus-visible { outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-alias-state-business-primary); outline-offset: 2px; }

.gh-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
.gh-list > li + li { border-top: 0.5px solid var(--dsw-alias-border-l1); }
.gh-row { display: flex; align-items: flex-start; gap: 12px; padding: 12px 16px; }
.gh-rowMain { display: flex; flex-direction: column; gap: 4px; min-width: 0; flex: 1; }
.gh-rowTop { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.gh-repoName { font-size: 14px; font-weight: 500; line-height: 20px; color: var(--dsw-alias-label-primary);
  text-decoration: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%; }
.gh-repoName:hover { text-decoration: underline; }
.gh-nameButton { border: 0; padding: 0; background: transparent; font: inherit;
  font-size: 14px; font-weight: 500; line-height: 20px; text-align: start; cursor: pointer;
  color: var(--dsw-alias-label-primary); }
.gh-desc { font-size: 13px; line-height: 18px; color: var(--dsw-alias-label-tertiary);
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.gh-meta { display: flex; align-items: center; gap: 12px; flex-wrap: wrap;
  font-size: 12px; line-height: 16px; color: var(--dsw-alias-label-tertiary); }
.gh-metaItem { display: inline-flex; align-items: center; gap: 4px; }
.gh-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--dsw-alias-brand-primary); flex: 0 0 auto; }
.gh-badge { display: inline-flex; align-items: center; height: 18px; padding: 0 6px;
  border-radius: var(--dsw-radius-xs); font-size: 11px; line-height: 1;
  border: 0.5px solid var(--dsw-alias-border-l3); color: var(--dsw-alias-label-secondary);
  background: var(--dsw-alias-bg-layer-2); white-space: nowrap; }
.gh-badge-private { color: var(--dsw-alias-state-warn-primary);
  border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 40%, transparent); }
.gh-badge-archived { color: var(--dsw-alias-label-tertiary); }

.gh-detail { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 10px 20px;
  padding: 4px 16px 16px 40px; }
.gh-detailItem { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.gh-detailKey { font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em;
  color: var(--dsw-alias-label-tertiary); }
.gh-detailValue { font-size: 13px; color: var(--dsw-alias-label-primary); word-break: break-word; }

.gh-banner { display: flex; align-items: flex-start; gap: 8px; padding: 10px 14px;
  border-radius: var(--dsw-radius-md); border: 0.5px solid var(--dsw-alias-state-error-primary);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, transparent);
  color: var(--dsw-alias-label-primary); font-size: 13px; line-height: 18px; }
.gh-note { padding: 10px 14px; border-radius: var(--dsw-radius-md);
  border: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 18px; }
.gh-empty { padding: 32px 16px; text-align: center; color: var(--dsw-alias-label-tertiary); font-size: 13px; }
.gh-spinner { width: 14px; height: 14px; border-radius: 50%; flex: 0 0 auto;
  border: 2px solid var(--dsw-alias-border-l3); border-top-color: var(--dsw-alias-brand-primary);
  animation: gh-spin 0.7s linear infinite; }
@keyframes gh-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .gh-spinner { animation-duration: 2.4s; } }

/* Fixed, not absolute: the panel is now its own scroll container, so a dialog
   anchored inside it would scroll away from the user. */
.gh-modalLayer { position: fixed; inset: 0; z-index: 200; display: flex; align-items: flex-start;
  justify-content: center; padding: 48px 16px; overflow-y: auto; }
.gh-modalMask { position: absolute; inset: 0; background: var(--dsw-alias-bg-mask-1);
  border: 0; padding: 0; cursor: default; }
.gh-dialog { position: relative; width: min(460px, 100%); display: flex; flex-direction: column;
  gap: 16px; padding: 20px 20px 18px; border-radius: var(--dsw-radius-panel);
  background: var(--dsw-alias-bg-layer-2); box-shadow: var(--dsw-elevation-prominent); }
.gh-dialogTitle { margin: 0; font-size: 16px; font-weight: 500; line-height: 24px; }
.gh-dialogFoot { display: flex; align-items: center; justify-content: flex-end; gap: 8px; }
.gh-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 13px;
  letter-spacing: 0.06em; padding: 6px 10px; border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-layer-3); border: 0.5px solid var(--dsw-alias-border-l2);
  display: inline-block; }

.gh-quick { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px;
  border-radius: var(--dsw-radius-md); border: 0.5px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-2); }
.gh-quickLinks { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.gh-applyLink { text-decoration: none; }
@media (hover: hover) { .gh-applyLink:hover { background: var(--dsw-alias-interactive-bg-hover); } }

.gh-tabs { display: inline-flex; padding: 2px; gap: 2px; border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-2); border: 0.5px solid var(--dsw-alias-border-l2); }
.gh-tab { height: 28px; padding: 0 12px; border: 0; border-radius: var(--dsw-radius-sm);
  background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 13px; cursor: pointer; }
.gh-tab[aria-selected='true'] { background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary);
  box-shadow: 0 1px 2px color-mix(in srgb, var(--dsw-alias-label-primary) 12%, transparent); }
.gh-tab:focus-visible { outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-alias-state-business-primary); outline-offset: 1px; }

.gh-creds { display: flex; flex-direction: column; gap: 8px; }
.gh-tabbar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.gh-chips { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.gh-chip { height: 26px; padding: 0 10px; border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: 999px; background: transparent; color: var(--dsw-alias-label-secondary);
  font: inherit; font-size: 12px; cursor: pointer; }
.gh-chip[aria-pressed='true'] { background: var(--dsw-alias-brand-primary);
  border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-label-primary-foreground); }
.gh-chip:focus-visible { outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-alias-state-business-primary); outline-offset: 2px; }
.gh-back { display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 10px;
  border: 0.5px solid var(--dsw-alias-border-l4); border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary);
  font: inherit; font-size: 12px; cursor: pointer; }
@media (hover: hover) { .gh-back:hover { background: var(--dsw-alias-interactive-bg-hover); } }
.gh-stats { display: flex; gap: 16px; flex-wrap: wrap; font-size: 12px; color: var(--dsw-alias-label-tertiary); }
.gh-crumbs { display: flex; align-items: center; gap: 4px; flex-wrap: wrap;
  font-size: 12px; color: var(--dsw-alias-label-tertiary); }
.gh-crumb { border: 0; background: transparent; padding: 0; font: inherit; font-size: 12px;
  color: var(--dsw-alias-brand-primary); cursor: pointer; }
.gh-crumb[disabled] { color: var(--dsw-alias-label-secondary); cursor: default; }
.gh-fileRow { display: flex; align-items: center; gap: 8px; width: 100%; padding: 6px 8px;
  border: 0; border-radius: var(--dsw-radius-sm); background: transparent;
  font: inherit; font-size: 13px; color: var(--dsw-alias-label-primary);
  cursor: pointer; text-align: start; }
@media (hover: hover) { .gh-fileRow:hover { background: var(--dsw-alias-interactive-bg-hover); } }
.gh-fileType { flex: 0 0 auto; width: 34px; font-size: 11px; color: var(--dsw-alias-label-tertiary); }
.gh-fileName { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gh-fileSize { flex: 0 0 auto; font-size: 11px; color: var(--dsw-alias-label-tertiary); }
/* README body, sized and spaced like a GitHub README: larger headings with
   divider rules, 16px block rhythm, tables with header fills, callouts. */
.gh-md { font-size: 14px; line-height: 1.6; color: var(--dsw-alias-label-primary); }
.gh-md > *:first-child { margin-top: 0; }
.gh-md > *:last-child { margin-bottom: 0; }
.gh-md h1, .gh-md h2, .gh-md h3, .gh-md h4, .gh-md h5, .gh-md h6 {
  font-weight: 600; line-height: 1.25; margin: 24px 0 16px; }
.gh-md h1 { font-size: 1.75em; padding-bottom: .3em;
  border-bottom: 1px solid var(--dsw-alias-border-l3); }
.gh-md h2 { font-size: 1.4em; padding-bottom: .3em;
  border-bottom: 1px solid var(--dsw-alias-border-l2); }
.gh-md h3 { font-size: 1.2em; }
.gh-md h4 { font-size: 1em; }
.gh-md h5 { font-size: .9em; }
.gh-md h6 { font-size: .85em; color: var(--dsw-alias-label-secondary); }
.gh-md p { margin: 0 0 16px; }
.gh-md ul, .gh-md ol { margin: 0 0 16px; padding-left: 2em; }
.gh-md li + li { margin-top: .25em; }
.gh-md .gh-taskItem { list-style: none; margin-left: -1.4em; }
.gh-md .gh-taskItem input { margin-right: .5em; vertical-align: middle; }
.gh-md a { color: var(--dsw-alias-brand-primary); text-decoration: none; }
.gh-md a:hover { text-decoration: underline; }
.gh-md strong { font-weight: 600; }
.gh-md code { font-family: var(--ds-font-family-code, ui-monospace, Consolas, monospace);
  font-size: .9em; padding: .2em .4em; border-radius: var(--dsw-radius-xs);
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 10%, transparent); }
.gh-md pre { overflow-x: auto; margin: 0 0 16px; padding: 14px 16px;
  border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-3);
  border: 0.5px solid var(--dsw-alias-border-l2); }
.gh-md pre code { padding: 0; background: transparent; font-size: 12px; line-height: 1.5; }
.gh-md blockquote { margin: 0 0 16px; padding: 0 1em; color: var(--dsw-alias-label-secondary);
  border-left: .25em solid var(--dsw-alias-border-l3); }
.gh-md hr { height: .25em; margin: 24px 0; border: 0;
  background: var(--dsw-alias-border-l2); }
.gh-md .gh-align-center { text-align: center; }
.gh-md .gh-align-right { text-align: right; }
.gh-md .gh-align-left { text-align: left; }
.gh-md .gh-mdImg { max-width: 100%; height: auto; border-radius: var(--dsw-radius-sm); }
.gh-md .gh-tableWrap { overflow-x: auto; margin: 0 0 16px; }
.gh-md .gh-mdTable { border-collapse: collapse; width: 100%; font-size: 13px; }
.gh-md .gh-mdTable th, .gh-md .gh-mdTable td { padding: 6px 13px;
  border: 1px solid var(--dsw-alias-border-l2); }
.gh-md .gh-mdTable th { background: var(--dsw-alias-bg-layer-2); font-weight: 600; }
.gh-md .gh-mdTable tbody tr:nth-child(2n) td { background: var(--dsw-alias-bg-layer-1); }
.gh-md .gh-callout { display: flex; flex-direction: column; gap: 4px;
  margin: 0 0 16px; padding: 10px 12px; border-radius: var(--dsw-radius-sm);
  border-left: .25em solid var(--dsw-alias-brand-primary);
  background: var(--dsw-alias-bg-layer-2); }
.gh-md .gh-calloutLabel { font-size: 12px; font-weight: 600;
  color: var(--dsw-alias-brand-primary); }
.gh-md .gh-calloutBody > *:last-child { margin-bottom: 0; }
.gh-md .gh-callout-tip { border-left-color: var(--dsw-alias-state-success-primary); }
.gh-md .gh-callout-tip .gh-calloutLabel { color: var(--dsw-alias-state-success-primary); }
.gh-md .gh-callout-warning { border-left-color: var(--dsw-alias-state-warn-primary); }
.gh-md .gh-callout-warning .gh-calloutLabel { color: var(--dsw-alias-state-warn-primary); }
.gh-md .gh-callout-caution { border-left-color: var(--dsw-alias-state-error-primary); }
.gh-md .gh-callout-caution .gh-calloutLabel { color: var(--dsw-alias-state-error-primary); }
/* Code token colours. Muted enough to stay readable in both schemes; the
   syntax classes come from the tokenizer, which never emits markup. */
.gh-md .gh-codeLine { display: inline; }
.gh-md .gh-token-kw { color: var(--dsw-alias-brand-primary); }
.gh-md .gh-token-str { color: var(--dsw-alias-state-success-primary); }
.gh-md .gh-token-com { color: var(--dsw-alias-label-tertiary); font-style: italic; }
.gh-md .gh-token-num { color: var(--dsw-alias-state-warn-primary); }
.gh-md .gh-token-fn { color: var(--dsw-alias-state-business-primary); }
.gh-md .gh-token-tag { color: var(--dsw-alias-brand-primary); }
.gh-md .gh-token-attr { color: var(--dsw-alias-state-warn-primary); }
.gh-md .gh-token-punc { color: var(--dsw-alias-label-secondary); }
.gh-md .gh-fnRef { font-size: .75em; vertical-align: super; line-height: 0; }
.gh-md .gh-fnRef a { text-decoration: none; }
.gh-md .gh-footnotes { margin-top: 24px; padding-top: 12px;
  border-top: 1px solid var(--dsw-alias-border-l2); }
.gh-md .gh-footnotesTitle { font-size: 1em; margin: 0 0 8px; padding: 0; border: 0; }
.gh-md .gh-footnotes ol { margin: 0; padding-left: 1.6em; font-size: 13px;
  color: var(--dsw-alias-label-secondary); }
.gh-md .gh-footnotes li + li { margin-top: .4em; }
.gh-pre { margin: 0; max-height: 420px; overflow: auto; padding: 10px 12px;
  border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-3);
  border: 0.5px solid var(--dsw-alias-border-l2);
  font-family: var(--ds-font-family-code, ui-monospace, Consolas, monospace);
  font-size: 12px; line-height: 18px; white-space: pre; }
.gh-agentRows { display: flex; flex-direction: column; }
.gh-agentRow { display: flex; align-items: center; gap: 12px; padding: 10px 0; }
.gh-agentRow + .gh-agentRow { border-top: 0.5px solid var(--dsw-alias-border-l1); }
.gh-cred { display: flex; align-items: center; gap: 10px; padding: 8px 10px;
  border-radius: var(--dsw-radius-md); border: 0.5px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1); }
.gh-credMain { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1; }
.gh-credName { font-size: 13px; font-weight: 500; }
.gh-credMeta { font-size: 12px; color: var(--dsw-alias-label-tertiary); word-break: break-all; }
.gh-avatar { width: 28px; height: 28px; border-radius: 50%; flex: 0 0 auto;
  border: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-3); }
.gh-stack { display: flex; flex-direction: column; gap: 12px; }
@media (pointer: coarse) { .gh-input, .gh-select { font-size: 16px; } }
`

    /**
     * Inject the stylesheet, and keep it current across a client reload.
     *
     * The id guard alone is not enough: when this module is re-evaluated without
     * a full page reload, the tag from the previous instance is still in the
     * head, so an id-only check would leave the stale stylesheet in place and
     * every later CSS fix would silently never appear.
     */
    const STYLE_ID = 'github-repos/panel.css'
    function injectStyles(doc) {
      if (!doc) return
      const existing = doc.getElementById(STYLE_ID)
      if (existing) {
        if (existing.textContent !== CSS) existing.textContent = CSS
        return
      }
      const style = doc.createElement('style')
      style.id = STYLE_ID
      style.textContent = CSS
      doc.head.appendChild(style)
    }

    /**
     * Size the panel to the box its host actually gives it.
     *
     * The centre column clips its content and does not scroll, so a slot entry
     * has to be exactly the height of that box and scroll inside it. A
     * percentage height only resolves when every ancestor has a definite
     * height, which a slot entry cannot assume, so measure the nearest clipping
     * ancestor instead and fall back to it on every resize.
     */
    function useFillHeight(ref) {
      useEffect(() => {
        const el = ref.current
        if (!el || typeof ResizeObserver === 'undefined') return undefined
        let clip = null
        let node = el.parentElement
        while (node && node !== document.body) {
          if (getComputedStyle(node).overflowY !== 'visible') {
            clip = node
            break
          }
          node = node.parentElement
        }
        const target = clip ?? document.documentElement
        const apply = () => {
          const height = target.clientHeight
          if (height > 0 && Math.abs(el.clientHeight - height) > 1) {
            el.style.height = `${height}px`
          }
        }
        apply()
        const observer = new ResizeObserver(apply)
        observer.observe(target)
        return () => {
          observer.disconnect()
          el.style.height = ''
        }
      }, [ref])
    }

    /**
     * Panel shell.
     *
     * The root fills the clipped column and the inner element owns the scroll
     * region, mirroring the host's own management page. Overlays stay inside the
     * root but are positioned fixed, so they never move with the page scroll.
     */
    function PageFrame({ children }) {
      const ref = useRef(null)
      useFillHeight(ref)
      return h('div', { className: 'gh-page', ref },
        h('div', { className: 'gh-scroll' }, ...(Array.isArray(children) ? children : [children])))
    }

    // ------------------------------------------------------------------- api

    /**
     * Resolve the plugin route against the document base so a deployment behind
     * a path prefix still reaches the Host.
     */
    function apiUrl() {
      try {
        return new URL(API_PATH.slice(1), document.baseURI).href
      } catch {
        return API_PATH
      }
    }

    /** A failure the panel can render; `kind` decides which hint is shown. */
    class ApiError extends Error {
      constructor(message, kind) {
        super(message)
        this.name = 'ApiError'
        this.kind = kind ?? 'error'
      }
    }

    /**
     * Call one Host action.
     * The body is JSON and only the parsed envelope crosses back; a protocol
     * error is turned into an ApiError rather than surfacing a raw TypeError.
     */
    async function call(action, payload, signal) {
      let response
      try {
        response = await fetch(apiUrl(), {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action, payload: payload ?? {} }),
          signal,
        })
      } catch (error) {
        if (error?.name === 'AbortError') throw error
        throw new ApiError('Cannot reach the plugin Host API.', 'network')
      }
      let body = null
      try {
        body = await response.json()
      } catch {
        // The WebServer answers an unauthenticated Peer before the handler runs,
        // with a plain-text status instead of this plugin's JSON envelope.
        if (response.status === 401) {
          throw new ApiError('DSH refused this panel\'s request (401): the page is not authenticated as the owner.', 'unauthorized')
        }
        if (response.status === 403) {
          throw new ApiError('DSH refused this request (403).', 'forbidden')
        }
        throw new ApiError(`The plugin Host answered ${response.status} without JSON.`, 'internal')
      }
      if (!body || body.ok !== true) {
        const detail = body?.error ?? {}
        throw new ApiError(detail.message ?? `Request failed (${response.status}).`, detail.kind ?? 'error')
      }
      return body.value
    }

    // --------------------------------------------------------------- helpers

    /**
     * Deep link to GitHub's own token-creation page.
     *
     * Both pages accept query parameters, so the link can preselect exactly the
     * scopes this plugin needs instead of making the user re-derive them from the
     * README. Fine-grained tokens cannot prefill permissions by URL, so that link
     * only carries the name and description.
     * @param {'classic'|'public'|'fine'} kind
     */
    function tokenApplyUrl(kind) {
      const description = 'Used by the DSH GitHub repositories panel'
      if (kind === 'fine') {
        const params = new URLSearchParams({ name: 'DSH GitHub repositories', description })
        return `https://github.com/settings/personal-access-tokens/new?${params}`
      }
      // `public` is the least-privilege variant for accounts that only work with
      // public repositories; `repo` is needed to see and edit private ones.
      const scopes = kind === 'public' ? 'public_repo,read:user' : 'repo,read:user'
      const params = new URLSearchParams({ scopes, description })
      return `https://github.com/settings/tokens/new?${params}`
    }

    /** Quick-apply block: straight to GitHub with the right scopes preselected. */
    function QuickApply({ t, compact }) {
      const link = (kind, label) => h('a', {
        className: 'gh-btn gh-btn-outline gh-btn-sm gh-applyLink',
        href: tokenApplyUrl(kind),
        target: '_blank',
        rel: 'noreferrer noopener',
      }, label)
      return h('div', { className: 'gh-quick' },
        h('span', { className: 'gh-label' }, t('connect.apply.title')),
        h('div', { className: 'gh-quickLinks' },
          link('classic', t('connect.apply.classicFull')),
          link('public', t('connect.apply.classicPublic')),
          link('fine', t('connect.apply.fineGrained'))),
        compact ? null : h('p', { className: 'gh-hint' }, t('connect.apply.hint')))
    }

    function formatDate(value) {
      if (!value) return '—'
      const parsed = new Date(value)
      if (Number.isNaN(parsed.getTime())) return '—'
      return parsed.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
    }

    /** Translate a Host failure kind into the guidance the panel shows. */
    function hintFor(error, t) {
      switch (error?.kind) {
        case 'unauthorized':
        case 'credential-store':
          return t('error.unauthorized')
        case 'rate-limited':
          return t('error.rateLimited')
        case 'forbidden':
          return t('error.forbidden')
        case 'not-found':
          return t('error.notFound')
        case 'network':
          return t('error.network')
        case 'timeout':
          return t('error.timeout')
        default:
          return undefined
      }
    }

    // ------------------------------------------------------------ components

    /** Sidebar row glyph: a branch graph, drawn at the size the shell asks for. */
    function Icon({ size = 16, active = false }) {
      const stroke = active ? 'var(--dsw-alias-brand-primary)' : 'var(--dsw-alias-label-secondary)'
      return h('svg', {
        width: size, height: size, viewBox: '0 0 36 36', 'aria-hidden': true,
        style: { display: 'block' },
      },
      h('g', { fill: 'none', stroke, 'stroke-width': 3.4, 'stroke-linecap': 'round' },
        h('path', { d: 'M12 11.5v13' }),
        h('path', { d: 'M12 20c0-2.6 2.2-3.2 4.4-3.2h5.1' })),
      h('g', { fill: stroke },
        h('circle', { cx: 12, cy: 10.5, r: 3.4 }),
        h('circle', { cx: 12, cy: 26, r: 3.4 }),
        h('circle', { cx: 25.2, cy: 16.8, r: 3.4 })))
    }

    function Button({ variant = 'ghost', size, danger, children, ...rest }) {
      const classes = ['gh-btn']
      if (variant === 'primary') classes.push('gh-btn-primary')
      else if (variant === 'outline') classes.push('gh-btn-outline')
      else if (variant === 'ghost') classes.push('gh-btn-ghost')
      if (size === 'sm') classes.push('gh-btn-sm')
      if (danger) classes.push(variant === 'primary' ? 'gh-btn-danger' : 'gh-btn-dangerOutline')
      return h('button', { type: 'button', className: classes.join(' '), ...rest }, children)
    }

    /** Accessible switch mirroring the shell's control. */
    function Switch({ checked, label, onChange, disabled }) {
      return h('button', {
        type: 'button', role: 'switch', 'aria-checked': checked ? 'true' : 'false',
        'aria-label': label, disabled, className: 'gh-switch', onClick: () => onChange(!checked),
      }, h('span', { className: 'gh-switchThumb' }))
    }

    function Field({ label, hint, htmlFor, children }) {
      return h('div', { className: 'gh-field' },
        h('div', { className: 'gh-fieldHead' }, h('label', { className: 'gh-label', htmlFor }, label)),
        children,
        hint ? h('p', { className: 'gh-hint' }, hint) : null)
    }

    /** Error banner plus the specific hint for a known failure kind. */
    function ErrorBanner({ error, t }) {
      if (!error) return null
      const hint = hintFor(error, t)
      return h('div', { className: 'gh-banner', role: 'alert' },
        h('div', null,
          h('strong', null, t('error.title'), ': '),
          h('span', null, error.message),
          hint ? h('div', { className: 'gh-hint', style: { marginTop: 4 } }, hint) : null))
    }

    /**
     * Modal dialog.
     *
     * Deliberately positioned inside the panel instead of portalled: the panel is
     * the whole centre column, so an absolutely positioned layer covers the same
     * area without depending on the shell's portal API. Escape closes, focus is
     * moved in on open and restored on close, and Tab is trapped.
     */
    function Dialog({ title, children, footer, onClose, t }) {
      const ref = useRef(null)
      const restoreTo = useRef(null)

      useEffect(() => {
        restoreTo.current = document.activeElement
        const node = ref.current
        const focusable = node?.querySelector('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href]')
        focusable?.focus?.()
        const onKeyDown = (event) => {
          if (event.key === 'Escape') {
            event.stopPropagation()
            onClose()
            return
          }
          if (event.key !== 'Tab' || !node) return
          const items = Array.from(node.querySelectorAll('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href]'))
          if (items.length === 0) return
          const first = items[0]
          const last = items[items.length - 1]
          if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault()
            first.focus()
          } else if (event.shiftKey && document.activeElement === first) {
            event.preventDefault()
            last.focus()
          }
        }
        document.addEventListener('keydown', onKeyDown, true)
        return () => {
          document.removeEventListener('keydown', onKeyDown, true)
          const previous = restoreTo.current
          if (previous && typeof previous.focus === 'function') previous.focus()
        }
      }, [onClose])

      return h('div', { className: 'gh-modalLayer' },
        h('button', { type: 'button', className: 'gh-modalMask', 'aria-label': t('form.cancel'), onClick: onClose }),
        h('div', { className: 'gh-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': title, ref },
          h('h2', { className: 'gh-dialogTitle' }, title),
          children,
          footer ? h('div', { className: 'gh-dialogFoot' }, footer) : null))
    }

    // ------------------------------------------------------------ connect view

    /** Connect screen: choose OAuth or a pasted token. */
    function ConnectView({ state, onConnected, t }) {
      const [method, setMethod] = useState(state?.oauth?.configured ? 'oauth' : 'pat')
      const [token, setToken] = useState('')
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState(null)
      const [clientId, setClientId] = useState('')
      const [savingClient, setSavingClient] = useState(false)
      const [attempt, setAttempt] = useState(null)
      const [status, setStatus] = useState('')

      const oauthReady = Boolean(state?.oauth?.configured)

      const submitToken = async (event) => {
        event.preventDefault()
        if (busy) return
        setBusy(true)
        setError(null)
        try {
          const result = await call('connectPat', { token })
          // The field is cleared as soon as the value is safely stored.
          setToken('')
          onConnected(result.state)
        } catch (failure) {
          setError(failure)
        } finally {
          setBusy(false)
        }
      }

      const saveClientId = async () => {
        setSavingClient(true)
        setError(null)
        try {
          const next = await call('setClientId', { clientId })
          setClientId('')
          onConnected(next)
        } catch (failure) {
          setError(failure)
        } finally {
          setSavingClient(false)
        }
      }

      const authorize = async () => {
        setError(null)
        setStatus('')
        try {
          const started = await call('oauth.start')
          setAttempt(started)
        } catch (failure) {
          setError(failure)
        }
      }

      // Poll only while an attempt is open; the Host owns the device code and
      // tells us how long to wait between checks.
      useEffect(() => {
        if (!attempt) return undefined
        let cancelled = false
        let timer = null
        const tick = async () => {
          if (cancelled) return
          try {
            const result = await call('oauth.poll', { attemptId: attempt.attemptId })
            if (cancelled) return
            if (result.status === 'authorized') {
              setAttempt(null)
              setStatus('')
              onConnected(result.state)
              return
            }
            timer = setTimeout(tick, Math.max(result.interval ?? attempt.interval ?? 5, 5) * 1000)
          } catch (failure) {
            if (cancelled) return
            setAttempt(null)
            setError(failure)
          }
        }
        setStatus(t('connect.oauth.waiting'))
        timer = setTimeout(tick, Math.max(attempt.interval ?? 5, 5) * 1000)
        return () => {
          cancelled = true
          if (timer) clearTimeout(timer)
        }
      }, [attempt, onConnected, t])

      const cancelAttempt = async () => {
        const current = attempt
        setAttempt(null)
        setStatus('')
        if (current) {
          try {
            await call('oauth.cancel', { attemptId: current.attemptId })
          } catch {
            // Cancelling is best effort; the attempt expires on its own.
          }
        }
      }

      return h(PageFrame, null,
        h('div', { className: 'gh-head' },
          h('div', { className: 'gh-headText' },
            h('h1', { className: 'gh-title' }, t('connect.title')),
            h('p', { className: 'gh-intro' }, t('connect.intro')))),
        h(ErrorBanner, { error, t }),
        h('div', { className: 'gh-tabs', role: 'tablist' },
          h('button', {
            type: 'button', role: 'tab', className: 'gh-tab',
            'aria-selected': method === 'pat' ? 'true' : 'false',
            onClick: () => { setMethod('pat'); setError(null) },
          }, t('connect.method.pat')),
          h('button', {
            type: 'button', role: 'tab', className: 'gh-tab',
            'aria-selected': method === 'oauth' ? 'true' : 'false',
            onClick: () => { setMethod('oauth'); setError(null) },
          }, t('connect.method.oauth'))),

        method === 'pat'
          ? h('div', { className: 'gh-card gh-card-pad' },
            h('div', { className: 'gh-stack' },
              h(QuickApply, { t }),
              h('form', { className: 'gh-stack', onSubmit: submitToken },
              h(Field, {
                label: t('connect.pat.label'),
                hint: t('connect.pat.hint'),
                htmlFor: 'gh-token',
              }, h('input', {
                id: 'gh-token', className: 'gh-input', type: 'password',
                autoComplete: 'off', spellCheck: false,
                placeholder: t('connect.pat.placeholder'),
                value: token, onChange: (event) => setToken(event.target.value),
              })),
              h('div', { className: 'gh-actions' },
                h(Button, { variant: 'primary', type: 'submit', disabled: busy || token.trim().length === 0 },
                  busy ? h('span', { className: 'gh-spinner', 'aria-hidden': 'true' }) : null,
                  busy ? t('connect.pat.checking') : t('connect.pat.submit'))))))
          : h('div', { className: 'gh-card gh-card-pad' },
            h('div', { className: 'gh-stack' },
              h(Field, {
                label: t('connect.oauth.clientId'),
                hint: t('connect.oauth.clientIdHint'),
                htmlFor: 'gh-client',
              }, h('div', { className: 'gh-rowCtl' },
                h('input', {
                  id: 'gh-client', className: 'gh-input', style: { flex: 1 },
                  autoComplete: 'off', spellCheck: false, placeholder: 'Iv1.0123456789abcdef',
                  value: clientId, onChange: (event) => setClientId(event.target.value),
                }),
                h(Button, {
                  variant: 'outline', disabled: savingClient || clientId.trim().length === 0,
                  onClick: saveClientId,
                }, t('connect.oauth.saveClientId')))),
              !oauthReady
                ? h('p', { className: 'gh-hint' }, t('connect.oauth.notReady'))
                : null,
              attempt
                ? h('div', { className: 'gh-stack' },
                  h('p', { className: 'gh-hint' }, t('connect.oauth.code')),
                  h('div', null, h('code', { className: 'gh-mono' }, attempt.userCode)),
                  h('a', {
                    className: 'gh-btn gh-btn-outline', href: attempt.verificationUri,
                    target: '_blank', rel: 'noreferrer noopener',
                    style: { alignSelf: 'flex-start', textDecoration: 'none' },
                  }, t('connect.oauth.open')),
                  h('div', { className: 'gh-actions' },
                    h('span', { className: 'gh-spinner', 'aria-hidden': 'true' }),
                    h('span', { className: 'gh-hint' }, status || t('connect.oauth.waiting')),
                    h(Button, { variant: 'ghost', size: 'sm', onClick: cancelAttempt }, t('connect.oauth.cancel'))))
                : h('div', { className: 'gh-actions' },
                  h(Button, { variant: 'primary', disabled: !oauthReady, onClick: authorize }, t('connect.oauth.authorize'))))))
    }

    // ------------------------------------------------------------ credentials

    /** Credential list: switch, remove, or sign out entirely. */
    function CredentialList({ auth = { entries: [], activeId: null }, onState, t }) {
      const [busyId, setBusyId] = useState(null)
      const [error, setError] = useState(null)

      const act = async (id, fn) => {
        setBusyId(id)
        setError(null)
        try {
          const result = await fn(id)
          onState(result.state ?? result)
        } catch (failure) {
          setError(failure)
        } finally {
          setBusyId(null)
        }
      }

      return h('div', { className: 'gh-card gh-card-pad' },
        h('div', { className: 'gh-stack' },
          h('div', { className: 'gh-actions', style: { justifyContent: 'space-between' } },
            h('span', { className: 'gh-label' }, t('account.credentials')),
            h(Button, {
              variant: 'outline', size: 'sm',
              onClick: () => act('all', () => call('signOut')),
            }, t('account.signOut'))),
          // Also reachable while connected: adding a second token should not
          // require signing out first.
          h(QuickApply, { t, compact: true }),
          h(ErrorBanner, { error, t }),
          h('ul', { className: 'gh-creds', style: { listStyle: 'none', margin: 0, padding: 0 } },
            auth.entries.map((entry) => h('li', { key: entry.id, className: 'gh-cred' },
              entry.avatarUrl
                ? h('img', { className: 'gh-avatar', src: entry.avatarUrl, alt: '', loading: 'lazy' })
                : h('span', { className: 'gh-avatar', 'aria-hidden': 'true' }),
              h('div', { className: 'gh-credMain' },
                h('div', { className: 'gh-credName' },
                  entry.login ?? '—',
                  entry.id === auth.activeId
                    ? h('span', { className: 'gh-badge', style: { marginLeft: 8 } }, t('account.active'))
                    : null),
                h('div', { className: 'gh-credMeta' },
                  `${entry.tokenType} · ${entry.preview}`),
                h('div', { className: 'gh-credMeta' },
                  entry.scopesKnown
                    ? `${t('account.scopes')}: ${entry.scopes.join(', ') || '—'}`
                    : t('account.noScopes'))),
              h('div', { className: 'gh-actions' },
                entry.id === auth.activeId
                  ? null
                  : h(Button, {
                    variant: 'outline', size: 'sm', disabled: busyId !== null,
                    onClick: () => act(entry.id, (id) => call('setActive', { id })),
                  }, t('account.use')),
                h(Button, {
                  variant: 'ghost', size: 'sm', disabled: busyId !== null,
                  onClick: () => act(entry.id, (id) => call('removeCredential', { id })),
                }, t('account.remove')))))
          )))
    }

    // ------------------------------------------------------------- repo views

    /**
     * Permission switches for the agent.
     *
     * These are the only control the user has over what the Host tool may do, so
     * each row states the concrete effect rather than a bare capability name.
     */
    function AgentAccess({ access, busy, onChange, t }) {
      const rows = [
        { id: 'read', label: t('agent.read'), desc: t('agent.readDesc') },
        { id: 'create', label: t('agent.create'), desc: t('agent.createDesc') },
        { id: 'update', label: t('agent.update'), desc: t('agent.updateDesc') },
        { id: 'delete', label: t('agent.delete'), desc: t('agent.deleteDesc') },
      ]
      return h('div', { className: 'gh-card gh-card-pad' },
        h('div', { className: 'gh-stack' },
          h('div', null,
            h('span', { className: 'gh-label' }, t('agent.title')),
            h('p', { className: 'gh-hint', style: { marginTop: 4 } }, t('agent.intro'))),
          h('div', { className: 'gh-agentRows' },
            rows.map((row) => h('div', { key: row.id, className: 'gh-agentRow' },
              h('div', { className: 'gh-credMain' },
                h('span', { className: 'gh-credName' }, row.label),
                h('span', { className: 'gh-credMeta' }, row.desc)),
              h(Switch, {
                checked: Boolean(access?.[row.id]),
                label: row.label,
                disabled: busy,
                onChange: (value) => onChange({ ...(access ?? {}), [row.id]: value }),
              }))))))
    }

    function VisibilityBadge({ repo, t }) {
      const label = repo.private ? t('repo.private') : repo.visibility === 'internal' ? t('repo.internal') : t('repo.public')
      return h('span', { className: `gh-badge${repo.private ? ' gh-badge-private' : ''}` }, label)
    }

    function RepoRow({ repo, t, onOpen, onEdit, onArchive, onDelete }) {
      const [open, setOpen] = useState(false)
      return h('li', null,
        h('div', { className: 'gh-row' },
          h('div', { className: 'gh-rowMain' },
            h('div', { className: 'gh-rowTop' },
              // The name opens the in-panel view; the external link stays in the
              // row actions so GitHub is still one click away.
              h('button', {
                type: 'button', className: 'gh-repoName gh-nameButton', onClick: onOpen,
              }, repo.fullName),
              h(VisibilityBadge, { repo, t }),
              repo.archived ? h('span', { className: 'gh-badge gh-badge-archived' }, t('repo.archived')) : null,
              repo.fork ? h('span', { className: 'gh-badge' }, t('repo.fork')) : null),
            h('span', { className: 'gh-desc' }, repo.description || t('repo.noDescription')),
            h('div', { className: 'gh-meta' },
              repo.language
                ? h('span', { className: 'gh-metaItem' },
                  h('span', { className: 'gh-dot', 'aria-hidden': 'true' }), repo.language)
                : null,
              h('span', { className: 'gh-metaItem' }, `${t('repo.stars')} ${repo.stargazers}`),
              h('span', { className: 'gh-metaItem' }, `${t('repo.updated')} ${formatDate(repo.updatedAt)}`))),
          h('div', { className: 'gh-actions' },
            h('a', {
              className: 'gh-btn gh-btn-ghost gh-btn-sm',
              style: { textDecoration: 'none' },
              href: repo.htmlUrl, target: '_blank', rel: 'noreferrer noopener',
            }, t('repo.open')),
            h(Button, { variant: 'ghost', size: 'sm', onClick: () => setOpen((v) => !v) },
              open ? t('repo.hideDetail') : t('repo.detail')),
            h(Button, { variant: 'ghost', size: 'sm', onClick: () => onEdit(repo) }, t('repo.edit')),
            h(Button, {
              variant: 'ghost', size: 'sm',
              onClick: () => onArchive(repo),
            }, repo.archived ? t('repo.unarchive') : t('repo.archive')),
            h(Button, {
              variant: 'ghost', size: 'sm', danger: true,
              onClick: () => onDelete(repo),
            }, t('repo.delete')))),
        open
          ? h('div', { className: 'gh-detail' },
            h('div', { className: 'gh-detailItem' },
              h('span', { className: 'gh-detailKey' }, t('repo.description')),
              h('span', { className: 'gh-detailValue' }, repo.description || t('repo.noDescription'))),
            h('div', { className: 'gh-detailItem' },
              h('span', { className: 'gh-detailKey' }, t('repo.branch')),
              h('span', { className: 'gh-detailValue' }, repo.defaultBranch ?? '—')),
            h('div', { className: 'gh-detailItem' },
              h('span', { className: 'gh-detailKey' }, t('repo.homepage')),
              h('span', { className: 'gh-detailValue' }, repo.homepage || '—')),
            h('div', { className: 'gh-detailItem' },
              h('span', { className: 'gh-detailKey' }, t('repo.created')),
              h('span', { className: 'gh-detailValue' }, formatDate(repo.createdAt))),
            h('div', { className: 'gh-detailItem' },
              h('span', { className: 'gh-detailKey' }, t('repo.forks')),
              h('span', { className: 'gh-detailValue' }, String(repo.forks))),
            h('div', { className: 'gh-detailItem' },
              h('span', { className: 'gh-detailKey' }, t('repo.issues')),
              h('span', { className: 'gh-detailValue' },
                h('a', {
                  href: `${repo.htmlUrl}/issues`, target: '_blank', rel: 'noreferrer noopener',
                  style: { color: 'var(--dsw-alias-brand-primary)' },
                }, t('repo.issues')),
                ' · ',
                h('a', {
                  href: `${repo.htmlUrl}/pulls`, target: '_blank', rel: 'noreferrer noopener',
                  style: { color: 'var(--dsw-alias-brand-primary)' },
                }, t('repo.pulls')))))
          : null)
    }

    /** Create form. */
    function CreateDialog({ t, onClose, onCreated }) {
      const [name, setName] = useState('')
      const [description, setDescription] = useState('')
      const [homepage, setHomepage] = useState('')
      const [isPrivate, setPrivate] = useState(true)
      const [autoInit, setAutoInit] = useState(true)
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState(null)

      const submit = async (event) => {
        event.preventDefault()
        if (busy) return
        setBusy(true)
        setError(null)
        try {
          const repo = await call('repos.create', { name, description, homepage, private: isPrivate, autoInit })
          onCreated(repo)
        } catch (failure) {
          setError(failure)
        } finally {
          setBusy(false)
        }
      }

      return h(Dialog, {
        title: t('form.createTitle'), t, onClose,
        footer: [
          h(Button, { key: 'cancel', variant: 'ghost', onClick: onClose }, t('form.cancel')),
          h(Button, { key: 'ok', variant: 'primary', type: 'submit', form: 'gh-create', disabled: busy || name.trim().length === 0 },
            busy ? t('form.saving') : t('form.create')),
        ],
      },
      h(ErrorBanner, { error, t }),
      h('form', { id: 'gh-create', className: 'gh-stack', onSubmit: submit },
        h(Field, { label: t('form.name'), hint: t('form.nameHint'), htmlFor: 'gh-new-name' },
          h('input', {
            id: 'gh-new-name', className: 'gh-input', value: name, autoComplete: 'off',
            onChange: (event) => setName(event.target.value),
          })),
        h(Field, { label: t('form.description'), htmlFor: 'gh-new-desc' },
          h('textarea', {
            id: 'gh-new-desc', className: 'gh-input gh-textarea', value: description,
            onChange: (event) => setDescription(event.target.value),
          })),
        h(Field, { label: t('form.homepage'), htmlFor: 'gh-new-home' },
          h('input', {
            id: 'gh-new-home', className: 'gh-input', value: homepage, autoComplete: 'off',
            onChange: (event) => setHomepage(event.target.value),
          })),
        h('div', { className: 'gh-rowCtl' },
          h(Switch, { checked: isPrivate, label: t('form.private'), onChange: setPrivate }),
          h('span', { className: 'gh-label' }, t('form.private'))),
        h('div', { className: 'gh-rowCtl' },
          h(Switch, { checked: autoInit, label: t('form.autoInit'), onChange: setAutoInit }),
          h('span', { className: 'gh-label' }, t('form.autoInit')))))
    }

    /** Edit description, homepage and visibility. */
    function EditDialog({ repo, t, onClose, onSaved }) {
      const [description, setDescription] = useState(repo.description ?? '')
      const [homepage, setHomepage] = useState(repo.homepage ?? '')
      const [isPrivate, setPrivate] = useState(Boolean(repo.private))
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState(null)

      const submit = async (event) => {
        event.preventDefault()
        if (busy) return
        setBusy(true)
        setError(null)
        const patch = { description, homepage }
        // Visibility is only sent when it actually changed, so an unrelated edit
        // never trips the extra permission a visibility change needs.
        if (isPrivate !== Boolean(repo.private)) patch.private = isPrivate
        try {
          const updated = await call('repos.update', { owner: repo.owner, repo: repo.name, patch })
          onSaved(updated)
        } catch (failure) {
          setError(failure)
        } finally {
          setBusy(false)
        }
      }

      return h(Dialog, {
        title: t('form.editTitle'), t, onClose,
        footer: [
          h(Button, { key: 'cancel', variant: 'ghost', onClick: onClose }, t('form.cancel')),
          h(Button, { key: 'ok', variant: 'primary', type: 'submit', form: 'gh-edit', disabled: busy },
            busy ? t('form.saving') : t('form.save')),
        ],
      },
      h(ErrorBanner, { error, t }),
      h('form', { id: 'gh-edit', className: 'gh-stack', onSubmit: submit },
        h(Field, { label: t('form.description'), htmlFor: 'gh-edit-desc' },
          h('textarea', {
            id: 'gh-edit-desc', className: 'gh-input gh-textarea', value: description,
            onChange: (event) => setDescription(event.target.value),
          })),
        h(Field, { label: t('form.homepage'), htmlFor: 'gh-edit-home' },
          h('input', {
            id: 'gh-edit-home', className: 'gh-input', value: homepage, autoComplete: 'off',
            onChange: (event) => setHomepage(event.target.value),
          })),
        h('div', { className: 'gh-rowCtl' },
          h(Switch, { checked: isPrivate, label: t('form.private'), onChange: setPrivate }),
          h('span', { className: 'gh-label' }, t('vis.change')))))
    }

    /** Delete confirmation: the typed name must match exactly. */
    function DeleteDialog({ repo, t, onClose, onDeleted }) {
      const [typed, setTyped] = useState('')
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState(null)
      const matches = typed.trim() === repo.name

      const submit = async (event) => {
        event.preventDefault()
        if (busy || !matches) return
        setBusy(true)
        setError(null)
        try {
          await call('repos.delete', { owner: repo.owner, repo: repo.name, confirmName: typed.trim() })
          onDeleted(repo)
        } catch (failure) {
          setError(failure)
        } finally {
          setBusy(false)
        }
      }

      return h(Dialog, {
        title: t('delete.title'), t, onClose,
        footer: [
          h(Button, { key: 'cancel', variant: 'ghost', onClick: onClose }, t('form.cancel')),
          h(Button, {
            key: 'ok', variant: 'primary', danger: true, type: 'submit', form: 'gh-delete',
            disabled: busy || !matches,
          }, busy ? t('delete.deleting') : t('delete.confirm')),
        ],
      },
      h(ErrorBanner, { error, t }),
      h('div', { className: 'gh-banner', role: 'alert' }, h('span', null, t('delete.warning'))),
      h('p', { className: 'gh-hint' }, t('delete.permission')),
      h('form', { id: 'gh-delete', className: 'gh-stack', onSubmit: submit },
        h(Field, {
          label: t('delete.prompt', { name: repo.name }),
          htmlFor: 'gh-del-name',
        }, h('input', {
          id: 'gh-del-name', className: 'gh-input', value: typed, autoComplete: 'off',
          'aria-invalid': typed.length > 0 && !matches ? 'true' : 'false',
          onChange: (event) => setTyped(event.target.value),
        }))))
    }

    // ------------------------------------------------------------ markdown

    /**
     * One read-only row in the starred or trending board.
     *
     * These repositories are not the user's, so no edit/archive/delete actions
     * appear: the row opens the in-panel view or the GitHub page.
     */
    function BoardRow({ repo, t, onOpen }) {
      return h('li', null,
        h('div', { className: 'gh-row' },
          h('div', { className: 'gh-rowMain' },
            h('div', { className: 'gh-rowTop' },
              h('button', {
                type: 'button', className: 'gh-repoName gh-nameButton', onClick: onOpen,
              }, repo.fullName),
              h(VisibilityBadge, { repo, t }),
              repo.archived ? h('span', { className: 'gh-badge gh-badge-archived' }, t('repo.archived')) : null),
            h('span', { className: 'gh-desc' }, repo.description || t('repo.noDescription')),
            h('div', { className: 'gh-meta' },
              repo.language
                ? h('span', { className: 'gh-metaItem' },
                  h('span', { className: 'gh-dot', 'aria-hidden': 'true' }), repo.language)
                : null,
              h('span', { className: 'gh-metaItem' }, `${t('repo.stars')} ${repo.stargazers}`),
              h('span', { className: 'gh-metaItem' }, `${t('repo.updated')} ${formatDate(repo.updatedAt)}`))),
          h('div', { className: 'gh-actions' },
            h(Button, { variant: 'ghost', size: 'sm', onClick: onOpen }, t('repo.detail')),
            h('a', {
              className: 'gh-btn gh-btn-ghost gh-btn-sm',
              style: { textDecoration: 'none' },
              href: repo.htmlUrl, target: '_blank', rel: 'noreferrer noopener',
            }, t('repo.open')))))
    }

    /* markdown-parser:start */

    /**
     * README parser, read the way GitHub reads a README.
     *
     * Two layers on purpose: this half produces a plain AST and knows nothing about
     * React, so it can be unit-tested outside the browser; the renderer below turns
     * the AST into React nodes. Nothing here ever produces HTML text, so a README
     * cannot inject markup — the HTML subset it understands is decoded into nodes.
     *
     * Supported HTML, which is what the GitHub-flavoured READMEs in the wild use:
     * `<div align>` regions, `<h1>`–`<h6>`, `<p align>`, `<br>`, `<a href>`,
     * `<img src alt>`, `<strong>/<b>`, `<em>/<i>`, `<code>`, and comments. Any other
     * tag is dropped while its text content survives, as GitHub's sanitizer does.
     */

    /** Remove tags from a fragment whose inner text is taken literally. */
    function stripTags(value) {
      return String(value ?? '').replace(/<[^>]*>/g, '')
    }

    /**
     * Allow only hrefs that cannot execute: http(s), mailto, fragments, and
     * relative paths. Anything with a scheme outside that list becomes `#`.
     */
    function safeHref(value) {
      const url = String(value ?? '').trim()
      if (url === '') return ''
      if (/^(?:https?:|mailto:)/i.test(url)) return url
      if (/^(?:#|\/|\.{1,2}\/)/.test(url)) return url
      if (/^[^:]+$/.test(url)) return url
      return '#'
    }

    /**
     * Resolve a README-relative URL the way GitHub does: images through raw
     * content, everything else through the blob view.
     *
     * Without this a relative image would be requested from the DSH page origin and
     * simply fail, which is why relative images never appeared before.
     * @param {{owner?: string, repo?: string, branch?: string} | null} base
     * @param {string} value
     * @param {'image'|'link'} kind
     */
    function resolveRepoUrl(base, value, kind) {
      const url = String(value ?? '').trim()
      if (url === '') return ''
      if (/^(?:https?:|mailto:)/i.test(url)) return url
      if (url.startsWith('#')) return url
      if (!base || !base.owner || !base.repo) return url
      const branch = base.branch || 'main'
      const clean = url.replace(/^\.?\//, '')
      return kind === 'image'
        ? `https://raw.githubusercontent.com/${base.owner}/${base.repo}/${branch}/${clean}`
        : `https://github.com/${base.owner}/${base.repo}/blob/${branch}/${clean}`
    }

    // --------------------------------------------------------------- highlight

    /** Fence language -> tokenizer family. Unknown languages stay plain. */
    const HL_FAMILIES = {
      js: 'clike', javascript: 'clike', mjs: 'clike', ts: 'clike', typescript: 'clike', jsx: 'clike', tsx: 'clike',
      java: 'clike', c: 'clike', h: 'clike', cpp: 'clike', 'c++': 'clike', cc: 'clike', cs: 'clike', csharp: 'clike',
      go: 'clike', rust: 'clike', rs: 'clike', kotlin: 'clike', kt: 'clike', swift: 'clike', scala: 'clike',
      php: 'clike', dart: 'clike', py: 'python', python: 'python', rb: 'python', ruby: 'python',
      yaml: 'yaml', yml: 'yaml', json: 'json', jsonc: 'json', ini: 'ini', toml: 'ini',
      sh: 'shell', bash: 'shell', zsh: 'shell', shell: 'shell', console: 'shell',
      powershell: 'shell', pwsh: 'shell', ps1: 'shell',
      md: 'markup', markdown: 'markup', html: 'markup', htm: 'markup', xml: 'markup', svg: 'markup', vue: 'markup',
      css: 'css', scss: 'css', less: 'css',
    }

    /** Keyword sets per family; anything not listed is treated as an identifier. */
    const HL_KEYWORDS = {
      clike: new Set('const let var function return if else for while do switch case break continue class new this async await import export from default try catch finally throw typeof instanceof extends super yield of in null undefined true false void delete static get set interface type enum public private protected readonly struct fn impl mut pub use mod match where trait self'.split(' ')),
      python: new Set('def class return if elif else for while in not and or import from as try except finally raise with lambda yield pass break continue True False None self async await global nonlocal assert del is'.split(' ')),
      shell: new Set('if then elif else fi for while do done case esac function return export local readonly in echo cd set source sudo exit'.split(' ')),
      json: new Set('true false null'.split(' ')),
      yaml: new Set('true false null yes no on off'.split(' ')),
      css: new Set('important media import from to'.split(' ')),
      ini: new Set('true false'.split(' ')),
    }

    /** Comment and string syntax per family. */
    const HL_SYNTAX = {
      clike: { line: '//', block: ['/*', '*/'], quotes: ['"', "'", '`'] },
      python: { line: '#', block: null, quotes: ['"', "'"] },
      shell: { line: '#', block: null, quotes: ['"', "'"] },
      json: { line: null, block: null, quotes: ['"'] },
      yaml: { line: '#', block: null, quotes: ['"', "'"] },
      css: { line: null, block: ['/*', '*/'], quotes: ['"', "'"] },
      ini: { line: '#', block: null, quotes: ['"', "'"] },
    }

    /**
     * Split a fenced code block into highlighted lines.
     *
     * Returns one token array per line, each token `{ type, text }` where type is
     * `kw`, `str`, `num`, `com`, `fn`, `tag`, `attr`, `punc` or `plain`. The
     * renderer maps those to classes, so a language this does not know renders
     * plain instead of breaking — highlighting is a reading aid, not a parser.
     */
    function tokenizeCode(code, lang) {
      const lines = String(code ?? '').split('\n')
      const family = HL_FAMILIES[String(lang ?? '').toLowerCase().trim()] ?? null
      if (family === null) return lines.map((line) => [{ type: 'plain', text: line }])
      if (family === 'markup') return lines.map(tokenizeMarkupLine)

      const syntax = HL_SYNTAX[family]
      const keywords = HL_KEYWORDS[family] ?? new Set()
      let inBlock = false
      return lines.map((line) => {
        const tokens = []
        const push = (type, text) => { if (text !== '') tokens.push({ type, text }) }
        let i = 0
        while (i < line.length) {
          if (inBlock) {
            const end = line.indexOf(syntax.block[1], i)
            if (end === -1) { push('com', line.slice(i)); i = line.length; break }
            push('com', line.slice(i, end + syntax.block[1].length))
            i = end + syntax.block[1].length
            inBlock = false
            continue
          }
          const rest = line.slice(i)
          if (syntax.block && rest.startsWith(syntax.block[0])) {
            const end = line.indexOf(syntax.block[1], i + syntax.block[0].length)
            if (end === -1) { push('com', rest); inBlock = true; i = line.length; break }
            push('com', line.slice(i, end + syntax.block[1].length))
            i = end + syntax.block[1].length
            continue
          }
          if (syntax.line && rest.startsWith(syntax.line)) { push('com', rest); break }
          const head = rest[0]
          if (syntax.quotes.includes(head)) {
            // A string runs to its own quote, or to end of line when unterminated.
            let end = i + 1
            while (end < line.length) {
              if (line[end] === '\\') { end += 2; continue }
              if (line[end] === head) { end += 1; break }
              end += 1
            }
            push('str', line.slice(i, end))
            i = end
            continue
          }
          const number = /^\d+(?:\.\d+)?(?:e[+-]?\d+)?/i.exec(rest)
          if (number) { push('num', number[0]); i += number[0].length; continue }
          const word = /^[A-Za-z_$][\w$]*/.exec(rest)
          if (word) {
            const value = word[0]
            const after = line.slice(i + value.length)
            if (keywords.has(value)) push('kw', value)
            else if (/^\s*\(/.test(after)) push('fn', value)
            else push('plain', value)
            i += value.length
            continue
          }
          push(/^[{}()[\];:,.<>=+\-*/%!&|^~?]/.test(rest) ? 'punc' : 'plain', head)
          i += 1
        }
        return tokens.length > 0 ? tokens : [{ type: 'plain', text: '' }]
      })
    }

    /** Tags, attributes and comments for html/xml/svg fences. */
    function tokenizeMarkupLine(line) {
      const tokens = []
      const push = (type, text) => { if (text !== '') tokens.push({ type, text }) }
      let i = 0
      while (i < line.length) {
        const rest = line.slice(i)
        if (rest.startsWith('<!--')) {
          const end = line.indexOf('-->', i)
          const stop = end === -1 ? line.length : end + 3
          push('com', line.slice(i, stop))
          i = stop
          continue
        }
        const tag = /^<\/?[A-Za-z][\w:-]*/.exec(rest)
        if (tag) { push('tag', tag[0]); i += tag[0].length; continue }
        const attr = /^[A-Za-z_:][\w:.-]*=/.exec(rest)
        if (attr) { push('attr', attr[0].slice(0, -1)); push('punc', '='); i += attr[0].length; continue }
        const quoted = /^(?:"[^"]*"|'[^']*')/.exec(rest)
        if (quoted) { push('str', quoted[0]); i += quoted[0].length; continue }
        if (rest[0] === '>') { push('punc', '>'); i += 1; continue }
        push('plain', rest[0])
        i += 1
      }
      return tokens.length > 0 ? tokens : [{ type: 'plain', text: '' }]
    }

    function parseInline(text) {
      const out = []
      let i = 0
      let match
      const pushText = (value) => { if (value) out.push({ type: 'text', value }) }
      while (i < text.length) {
        const rest = text.slice(i)

        if (rest[0] === '`' && (match = /^`([^`\n]+)`/.exec(rest))) {
          out.push({ type: 'code', value: match[1] })
          i += match[0].length
          continue
        }
        if (rest.startsWith('![') && (match = /^!\[([^\]]*)\]\(\s*([^)\s]+)(?:\s+"[^"]*")?\s*\)/.exec(rest))) {
          out.push({ type: 'image', alt: match[1], src: match[2] })
          i += match[0].length
          continue
        }
        if (rest.startsWith('[^') && (match = /^\[\^([^\]\s]+)\]/.exec(rest))) {
          out.push({ type: 'footnoteRef', id: match[1] })
          i += match[0].length
          continue
        }
        if (rest[0] === '[' && (match = /^\[([^\]]+)\]\(\s*([^)\s]*)(?:\s+"[^"]*")?\s*\)/.exec(rest))) {
          out.push({ type: 'link', href: match[2], children: parseInline(match[1]) })
          i += match[0].length
          continue
        }
        if (rest[0] === '<' && (match = /^<(https?:\/\/[^>\s]+)>/.exec(rest))) {
          out.push({ type: 'link', href: match[1], children: [{ type: 'text', value: match[1] }] })
          i += match[0].length
          continue
        }
        if (rest.startsWith('<!--')) {
          const end = rest.indexOf('-->')
          i += end === -1 ? rest.length : end + 3
          continue
        }
        if (/^<br\s*\/?>/i.test(rest)) {
          match = /^<br\s*\/?>/i.exec(rest)
          out.push({ type: 'br' })
          i += match[0].length
          continue
        }
        if ((match = /^<a\s[^>]*href=["']([^"']*)["'][^>]*>([\s\S]*?)<\/a>/i.exec(rest))) {
          out.push({ type: 'link', href: match[1], children: [{ type: 'text', value: stripTags(match[2]) }] })
          i += match[0].length
          continue
        }
        if ((match = /^<(strong|b)>([\s\S]*?)<\/\1>/i.exec(rest))) {
          out.push({ type: 'strong', children: [{ type: 'text', value: stripTags(match[2]) }] })
          i += match[0].length
          continue
        }
        if ((match = /^<(em|i)>([\s\S]*?)<\/\1>/i.exec(rest))) {
          out.push({ type: 'em', children: [{ type: 'text', value: stripTags(match[2]) }] })
          i += match[0].length
          continue
        }
        if ((match = /^<code>([\s\S]*?)<\/code>/i.exec(rest))) {
          out.push({ type: 'code', value: stripTags(match[1]) })
          i += match[0].length
          continue
        }
        if ((match = /^<img\s[^>]*>/i.exec(rest))) {
          const src = /src=["']([^"']*)["']/i.exec(match[0])
          const alt = /alt=["']([^"']*)["']/i.exec(match[0])
          if (src) out.push({ type: 'image', alt: alt ? alt[1] : '', src: src[1] })
          i += match[0].length
          continue
        }
        // Any other tag is dropped; its text content arrives as ordinary text.
        if ((match = /^<\/?[a-zA-Z][^>]*>/.exec(rest))) {
          i += match[0].length
          continue
        }
        if (rest.startsWith('**') && (match = /^\*\*([^\n]+?)\*\*/.exec(rest))) {
          out.push({ type: 'strong', children: parseInline(match[1]) })
          i += match[0].length
          continue
        }
        if (rest.startsWith('__') && (match = /^__([^\n]+?)__/.exec(rest))) {
          out.push({ type: 'strong', children: parseInline(match[1]) })
          i += match[0].length
          continue
        }
        if (rest.startsWith('~~') && (match = /^~~([^\n]+?)~~/.exec(rest))) {
          out.push({ type: 'del', children: parseInline(match[1]) })
          i += match[0].length
          continue
        }
        if (rest[0] === '*' && (match = /^\*([^*\n]+)\*/.exec(rest))) {
          out.push({ type: 'em', children: parseInline(match[1]) })
          i += match[0].length
          continue
        }
        if (rest[0] === '_' && (match = /^_([^_\n]+)_/.exec(rest))) {
          out.push({ type: 'em', children: parseInline(match[1]) })
          i += match[0].length
          continue
        }

        let next = i + 1
        while (next < text.length && !'`![<*_~'.includes(text[next])) next++
        pushText(text.slice(i, next))
        i = next
      }
      return out
    }

    /** True for a line that opens a block, so a paragraph knows where it stops. */
    function startsBlock(value, nextValue) {
      if (/^\s*$/.test(value)) return true
      if (/^```/.test(value)) return true
      if (/^#{1,6}\s/.test(value)) return true
      if (/^\s*>\s?/.test(value)) return true
      if (/^\s*[-*+]\s+/.test(value) || /^\s*\d+[.)]\s+/.test(value)) return true
      if (/^\[\^[^\]\s]+\]:/.test(value)) return true
      if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(value)) return true
      if (/^\s*<\/?div\b/i.test(value) || /^\s*<h[1-6]\b/i.test(value) || /^\s*<p\b/i.test(value)) return true
      if (/^\s*<br\s*\/?>\s*$/i.test(value)) return true
      if (value.includes('|') && /^\s*\|?\s*:?-{1,}:?\s*(?:\|\s*:?-{1,}:?\s*)*\|?\s*$/.test(nextValue ?? '')) return true
      return false
    }

    function parseTableRow(value) {
      return value.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim())
    }

    function parseMarkdown(text) {
      const lines = String(text ?? '').split(/\r?\n/)
      const blocks = []
      const footnotes = []
      let i = 0
      let align = null
      while (i < lines.length) {
        const line = lines[i]
        const next = lines[i + 1]
        if (/^\s*$/.test(line)) { i++; continue }
        let match

        // <div align="center"> opens a region that centres everything inside it.
        if ((match = /^\s*<div\b([^>]*)>\s*$/i.exec(line))) {
          const found = /align=["']?(center|right|left)/i.exec(match[1])
          if (found) align = found[1].toLowerCase()
          i++
          continue
        }
        if (/^\s*<\/div>\s*$/i.test(line)) { align = null; i++; continue }
        if (/^\s*<br\s*\/?>\s*$/i.test(line)) { i++; continue }

        if ((match = /^\s*<h([1-6])\b[^>]*>([\s\S]*)<\/h\1>\s*$/i.exec(line))) {
          blocks.push({ type: 'heading', depth: Number(match[1]), align, inline: parseInline(match[2].trim()) })
          i++
          continue
        }
        if ((match = /^\s*<p\b([^>]*)>([\s\S]*)<\/p>\s*$/i.exec(line))) {
          const found = /align=["']?(center|right|left)/i.exec(match[1])
          blocks.push({
            type: 'paragraph',
            align: found ? found[1].toLowerCase() : align,
            inline: parseInline(match[2].trim()),
          })
          i++
          continue
        }

        if (/^```/.test(line)) {
          // The info string names the language; anything else on it is ignored.
          const info = /^```+\s*([\w+#.-]*)/.exec(line)
          const code = []
          i++
          while (i < lines.length && !/^```/.test(lines[i])) { code.push(lines[i]); i++ }
          i++
          blocks.push({ type: 'code', text: code.join('\n'), lang: info ? info[1] : '' })
          continue
        }

        // A footnote definition is collected and rendered once, at the end.
        if ((match = /^\[\^([^\]\s]+)\]:\s*(.*)$/.exec(line))) {
          const id = match[1]
          const body = [match[2]]
          i++
          while (i < lines.length && /^\s{2,}\S/.test(lines[i])) { body.push(lines[i].trim()); i++ }
          footnotes.push({ id, blocks: parseMarkdown(body.join('\n')) })
          continue
        }

        if (line.includes('|') && /^\s*\|?\s*:?-{1,}:?\s*(?:\|\s*:?-{1,}:?\s*)*\|?\s*$/.test(next ?? '')) {
          const aligns = parseTableRow(next).map((cell) => {
            const left = cell.startsWith(':')
            const right = cell.endsWith(':')
            return left && right ? 'center' : right ? 'right' : left ? 'left' : null
          })
          const header = parseTableRow(line).map((cell) => parseInline(cell))
          i += 2
          const rows = []
          while (i < lines.length && lines[i].includes('|') && !/^\s*$/.test(lines[i])) {
            rows.push(parseTableRow(lines[i]).map((cell) => parseInline(cell)))
            i++
          }
          blocks.push({ type: 'table', align: aligns, header, rows })
          continue
        }

        if ((match = /^(#{1,6})\s+(.*)$/.exec(line))) {
          blocks.push({ type: 'heading', depth: match[1].length, align, inline: parseInline(match[2].trim()) })
          i++
          continue
        }
        if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
          blocks.push({ type: 'hr' })
          i++
          continue
        }

        if (/^\s*>\s?/.test(line)) {
          const quoted = []
          while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
            quoted.push(lines[i].replace(/^\s*>\s?/, ''))
            i++
          }
          const callout = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/i.exec(quoted[0] ?? '')
          if (callout) {
            blocks.push({
              type: 'callout',
              kind: callout[1].toLowerCase(),
              blocks: parseMarkdown(quoted.slice(1).join('\n')),
            })
          } else {
            blocks.push({ type: 'quote', blocks: parseMarkdown(quoted.join('\n')) })
          }
          continue
        }

        const markerMatch = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(line)
        if (markerMatch) {
          const list = parseList(lines, i)
          blocks.push(list.block)
          i = list.next
          continue
        }

        const paragraph = []
        while (i < lines.length && !startsBlock(lines[i], lines[i + 1])) {
          paragraph.push(lines[i])
          i++
        }
        if (paragraph.length === 0) { i++; continue }
        const inline = []
        paragraph.forEach((entry, index) => {
          if (index > 0) inline.push({ type: 'br' })
          inline.push(...parseInline(entry))
        })
        blocks.push({ type: 'paragraph', align, inline })
      }
      // Definitions are rendered once, after the body, the way GitHub does.
      if (footnotes.length > 0) blocks.push({ type: 'footnotes', items: footnotes })
      return blocks
    }

    /**
     * Parse one list, including the nested lists inside its items.
     *
     * Nesting is indentation: a marker deeper than the item above it becomes that
     * item's child list, which is how Markdown reads it. Continuation lines
     * indented under an item join that item's own text.
     * @param {string[]} lines
     * @param {number} start index of the first marker
     * @returns {{block: object, next: number}}
     */
    function parseList(lines, start) {
      const marker = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/
      const first = marker.exec(lines[start])
      const baseIndent = first[1].length
      const ordered = /\d/.test(first[2])
      const items = []
      let i = start
      while (i < lines.length) {
        const match = marker.exec(lines[i])
        if (!match) break
        const indent = match[1].length
        if (indent < baseIndent) break
        if (indent > baseIndent) {
          if (items.length === 0) break
          const nested = parseList(lines, i)
          items[items.length - 1].children.push(nested.block)
          i = nested.next
          continue
        }
        // A different marker kind at the same depth starts a separate list.
        if (/\d/.test(match[2]) !== ordered) break
        let content = match[3]
        let checked = null
        const task = /^\[([ xX])\]\s+([\s\S]*)$/.exec(content)
        if (task) {
          checked = task[1].toLowerCase() === 'x'
          content = task[2]
        }
        items.push({ checked, inline: parseInline(content), children: [] })
        i++
        const contentIndent = indent + match[2].length + 1
        while (i < lines.length) {
          const continuation = lines[i]
          if (/^\s*$/.test(continuation) || marker.test(continuation)) break
          if (continuation.search(/\S/) < contentIndent) break
          items[items.length - 1].inline.push({ type: 'br' }, ...parseInline(continuation.trim()))
          i++
        }
      }
      return { block: { type: 'list', ordered, items }, next: i }
    }

    /* markdown-parser:end */

    /** Render parsed inline nodes. Text becomes text, never markup. */
    function renderInline(nodes, base) {
      return nodes.map((node, index) => {
        const key = `i-${index}`
        switch (node.type) {
          case 'text': return node.value
          case 'code': return h('code', { key }, node.value)
          case 'strong': return h('strong', { key }, renderInline(node.children, base))
          case 'em': return h('em', { key }, renderInline(node.children, base))
          case 'del': return h('del', { key }, renderInline(node.children, base))
          case 'br': return h('br', { key })
          case 'footnoteRef': return h('sup', { key, className: 'gh-fnRef' },
            h('a', { href: `#gh-fn-${node.id}` }, node.id))
          case 'link': return h('a', {
            key,
            href: safeHref(resolveRepoUrl(base, node.href, 'link')),
            target: '_blank',
            rel: 'noreferrer noopener',
          }, renderInline(node.children, base))
          case 'image': {
            const src = safeHref(resolveRepoUrl(base, node.src, 'image'))
            if (!/^https?:/i.test(src) && !/^[^:]+$/.test(src)) return h('span', { key, className: 'gh-hint' }, node.alt)
            return h('img', {
              key,
              src,
              alt: node.alt ?? '',
              loading: 'lazy',
              referrerPolicy: 'no-referrer',
              className: 'gh-mdImg',
            })
          }
          default: return null
        }
      })
    }

    const alignClass = (value) => (value ? `gh-align-${value}` : undefined)

    /** Render parsed blocks as React nodes. */
    function renderBlocks(blocks, t, base) {
      return blocks.map((block, index) => {
        const key = `b-${index}`
        switch (block.type) {
          case 'heading':
            return h(`h${Math.min(6, Math.max(1, block.depth))}`, { key, className: alignClass(block.align) }, renderInline(block.inline, base))
          case 'paragraph':
            return h('p', { key, className: alignClass(block.align) }, renderInline(block.inline, base))
          case 'code': {
            const codeLines = tokenizeCode(block.text, block.lang)
            const children = []
            codeLines.forEach((tokens, lineIndex) => {
              children.push(h('span', { key: `l${lineIndex}`, className: 'gh-codeLine' },
                tokens.map((token, tokenIndex) => (token.type === 'plain'
                  ? token.text
                  : h('span', {
                    key: `t${lineIndex}-${tokenIndex}`,
                    className: `gh-token-${token.type}`,
                  }, token.text)))))
              // A real newline between line spans keeps copied text correct.
              if (lineIndex < codeLines.length - 1) children.push('\n')
            })
            return h('pre', { key }, h('code', null, children))
          }
          case 'hr':
            return h('hr', { key })
          case 'quote':
            return h('blockquote', { key }, renderBlocks(block.blocks, t, base))
          case 'callout':
            return h('div', { key, className: `gh-callout gh-callout-${block.kind}` },
              h('span', { className: 'gh-calloutLabel' }, t(`callout.${block.kind}`)),
              h('div', { className: 'gh-calloutBody' }, renderBlocks(block.blocks, t, base)))
          case 'list':
            return h(block.ordered ? 'ol' : 'ul', { key },
              block.items.map((item, n) => h('li', {
                key: n,
                className: item.checked === null ? undefined : 'gh-taskItem',
              },
              item.checked === null
                ? null
                : h('input', {
                  type: 'checkbox',
                  checked: item.checked,
                  disabled: true,
                  readOnly: true,
                  tabIndex: -1,
                  'aria-hidden': 'true',
                }),
              renderInline(item.inline, base),
              // A nested list renders inside its parent item, as Markdown means it.
              (item.children ?? []).length > 0 ? renderBlocks(item.children, t, base) : null)))
          case 'footnotes':
            return h('section', { key, className: 'gh-footnotes' },
              h('h2', { className: 'gh-footnotesTitle' }, t('detail.footnotes')),
              h('ol', null, block.items.map((item, n) => h('li', {
                key: n,
                id: `gh-fn-${item.id}`,
              }, renderBlocks(item.blocks, t, base)))))
          case 'table':
            return h('div', { key, className: 'gh-tableWrap' },
              h('table', { className: 'gh-mdTable' },
                h('thead', null,
                  h('tr', null, block.header.map((cell, n) => h('th', {
                    key: n,
                    style: block.align[n] ? { textAlign: block.align[n] } : undefined,
                  }, renderInline(cell, base))))),
                h('tbody', null,
                  block.rows.map((row, r) => h('tr', { key: r },
                    row.map((cell, c) => h('td', {
                      key: c,
                      style: block.align[c] ? { textAlign: block.align[c] } : undefined,
                    }, renderInline(cell, base))))))))
          default:
            return null
        }
      })
    }

    /** Entry point used by the repository view. */
    function renderMarkdown(text, t, base) {
      return renderBlocks(parseMarkdown(text), t, base)
    }

    // --------------------------------------------------------------- detail

    const PAGE_SIZE = 20
    const PERIOD_KEYS = ['day', 'week', 'month', 'quarter', 'year', 'all']

    /** Window selector for the trending board. */
    function PeriodChips({ value, onChange, t }) {
      return h('div', { className: 'gh-chips', role: 'group', 'aria-label': t('tab.trending') },
        PERIOD_KEYS.map((period) => h('button', {
          key: period,
          type: 'button',
          className: 'gh-chip',
          'aria-pressed': value === period ? 'true' : 'false',
          onClick: () => onChange(period),
        }, t(`period.${period}`))))
    }

    /**
     * In-panel repository view: header, README, and a browsable file tree.
     *
     * Everything is fetched through the Host, so a private repository reads the
     * same way a public one does and the panel never talks to GitHub directly.
     */
    function RepoDetail({ target, t, canManage, onBack, onEdit, onArchive, onDelete }) {
      const [repo, setRepo] = useState(null)
      // undefined = still loading, null = the repository has no README
      const [readme, setReadme] = useState(undefined)
      const [dirPath, setDirPath] = useState('')
      const [listing, setListing] = useState(null)
      const [preview, setPreview] = useState(null)
      const [error, setError] = useState(null)

      useEffect(() => {
        let cancelled = false
        setRepo(null)
        setReadme(undefined)
        setError(null)
        const run = async () => {
          try {
            const info = await call('repos.get', { owner: target.owner, repo: target.name })
            if (!cancelled) setRepo(info)
          } catch (failure) {
            if (!cancelled) { setError(failure); setReadme(null) }
            return
          }
          try {
            const read = await call('repos.readme', { owner: target.owner, repo: target.name })
            if (!cancelled) setReadme(read)
          } catch (failure) {
            if (!cancelled) { setReadme(null); setError(failure) }
          }
        }
        run()
        return () => { cancelled = true }
      }, [target.owner, target.name])

      useEffect(() => {
        let cancelled = false
        setListing(null)
        setPreview(null)
        const run = async () => {
          try {
            const result = await call('repos.contents', { owner: target.owner, repo: target.name, path: dirPath })
            if (!cancelled) setListing(result)
          } catch (failure) {
            if (!cancelled) setError(failure)
          }
        }
        run()
        return () => { cancelled = true }
      }, [target.owner, target.name, dirPath])

      const openEntry = async (entry) => {
        setError(null)
        if (entry.type === 'dir') { setDirPath(entry.path); return }
        try {
          const result = await call('repos.contents', { owner: target.owner, repo: target.name, path: entry.path })
          setPreview(result)
        } catch (failure) {
          setError(failure)
        }
      }

      const segments = dirPath.split('/').filter(Boolean)
      const crumbs = [h('button', {
        key: 'root', type: 'button', className: 'gh-crumb', disabled: dirPath === '',
        onClick: () => setDirPath(''),
      }, t('detail.root'))]
      segments.forEach((segment, index) => {
        const path = segments.slice(0, index + 1).join('/')
        crumbs.push(h('span', { key: `sep-${index}`, 'aria-hidden': 'true' }, '/'))
        crumbs.push(h('button', {
          key: `crumb-${index}`,
          type: 'button',
          className: 'gh-crumb',
          disabled: index === segments.length - 1,
          onClick: () => setDirPath(path),
        }, segment))
      })

      return [
        h('div', { key: 'head', className: 'gh-actions', style: { justifyContent: 'space-between' } },
          h('button', { type: 'button', className: 'gh-back', onClick: onBack }, `← ${t('detail.back')}`),
          h('div', { className: 'gh-actions' },
            h(Button, {
              variant: 'outline', size: 'sm',
              onClick: () => window.open(target.htmlUrl ?? `https://github.com/${target.owner}/${target.name}`, '_blank', 'noopener'),
            }, t('repo.open')),
            canManage
              ? h(Button, { variant: 'ghost', size: 'sm', onClick: () => onEdit(repo ?? target) }, t('repo.edit'))
              : null,
            canManage
              ? h(Button, { variant: 'ghost', size: 'sm', onClick: () => onArchive(repo ?? target) },
                (repo ?? target).archived ? t('repo.unarchive') : t('repo.archive'))
              : null,
            canManage
              ? h(Button, { variant: 'ghost', size: 'sm', danger: true, onClick: () => onDelete(repo ?? target) }, t('repo.delete'))
              : null)),

        error ? h(ErrorBanner, { key: 'err', error, t }) : null,

        h('div', { key: 'title', className: 'gh-card gh-card-pad' },
          h('div', { className: 'gh-stack' },
            h('div', { className: 'gh-rowTop' },
              h('a', {
                className: 'gh-repoName', href: target.htmlUrl ?? `https://github.com/${target.owner}/${target.name}`,
                target: '_blank', rel: 'noreferrer noopener', style: { fontSize: 16 },
              }, `${target.owner}/${target.name}`),
              repo ? h(VisibilityBadge, { repo, t }) : null,
              repo?.archived ? h('span', { className: 'gh-badge gh-badge-archived' }, t('repo.archived')) : null),
            h('div', { className: 'gh-desc', style: { WebkitLineClamp: 'unset' } },
              repo?.description || target.description || t('repo.noDescription')),
            h('div', { className: 'gh-stats' },
              h('span', { className: 'gh-metaItem' }, `${t('repo.stars')} ${repo?.stargazers ?? target.stargazers ?? 0}`),
              h('span', { className: 'gh-metaItem' }, `${t('repo.forks')} ${repo?.forks ?? target.forks ?? 0}`),
              h('span', { className: 'gh-metaItem' }, `${t('repo.branch')} ${repo?.defaultBranch ?? target.defaultBranch ?? '—'}`),
              repo?.language ? h('span', { className: 'gh-metaItem' },
                h('span', { className: 'gh-dot', 'aria-hidden': 'true' }), repo.language) : null,
              h('span', { className: 'gh-metaItem' }, `${t('repo.updated')} ${formatDate(repo?.updatedAt ?? target.updatedAt)}`)),
            h('div', { className: 'gh-actions' },
              h('a', {
                className: 'gh-btn gh-btn-outline gh-btn-sm', style: { textDecoration: 'none' },
                href: `${target.htmlUrl ?? `https://github.com/${target.owner}/${target.name}`}/issues`,
                target: '_blank', rel: 'noreferrer noopener',
              }, t('repo.issues')),
              h('a', {
                className: 'gh-btn gh-btn-outline gh-btn-sm', style: { textDecoration: 'none' },
                href: `${target.htmlUrl ?? `https://github.com/${target.owner}/${target.name}`}/pulls`,
                target: '_blank', rel: 'noreferrer noopener',
              }, t('repo.pulls'))))),

        h('div', { key: 'readme', className: 'gh-card gh-card-pad' },
          h('div', { className: 'gh-stack' },
            h('span', { className: 'gh-label' }, t('detail.readme')),
            readme === undefined
              ? h('div', { className: 'gh-empty' },
                h('span', { className: 'gh-spinner', 'aria-hidden': 'true' }),
                h('span', { style: { marginLeft: 8 } }, t('detail.loading')))
              : readme === null
                ? h('p', { className: 'gh-hint' }, t('detail.noReadme'))
                : h('div', { className: 'gh-md' },
                  renderMarkdown(readme.text, t, {
                    owner: target.owner,
                    repo: target.name,
                    branch: repo?.defaultBranch ?? target.defaultBranch ?? 'main',
                  }),
                  readme.truncated ? h('p', { className: 'gh-hint' }, t('detail.truncated')) : null))),

        h('div', { key: 'files', className: 'gh-card gh-card-pad' },
          h('div', { className: 'gh-stack' },
            h('div', { className: 'gh-actions', style: { justifyContent: 'space-between' } },
              h('span', { className: 'gh-label' }, t('detail.files')),
              h('div', { className: 'gh-crumbs' }, crumbs)),
            listing === null
              ? h('div', { className: 'gh-empty' },
                h('span', { className: 'gh-spinner', 'aria-hidden': 'true' }),
                h('span', { style: { marginLeft: 8 } }, t('detail.loading')))
              : listing.kind === 'dir'
                ? (listing.items.length === 0
                  ? h('p', { className: 'gh-hint' }, t('detail.emptyDir'))
                  : h('div', null, listing.items.map((entry) => h('button', {
                    key: entry.path,
                    type: 'button',
                    className: 'gh-fileRow',
                    onClick: () => openEntry(entry),
                  },
                  h('span', { className: 'gh-fileType', 'aria-hidden': 'true' }, entry.type === 'dir' ? 'DIR' : 'FILE'),
                  h('span', { className: 'gh-fileName' }, entry.name),
                  h('span', { className: 'gh-fileSize' },
                    entry.type === 'dir' ? '›' : (entry.size === null ? '' : `${Math.round(entry.size / 1024)} KB`))))))
                : h('p', { className: 'gh-hint' }, entryNote(listing, t)))),

        preview
          ? h('div', { key: 'preview', className: 'gh-card gh-card-pad' },
            h('div', { className: 'gh-stack' },
              h('div', { className: 'gh-actions', style: { justifyContent: 'space-between' } },
                h('span', { className: 'gh-label' }, preview.path),
                preview.htmlUrl
                  ? h('a', {
                    className: 'gh-btn gh-btn-outline gh-btn-sm', style: { textDecoration: 'none' },
                    href: preview.htmlUrl, target: '_blank', rel: 'noreferrer noopener',
                  }, t('detail.openFile'))
                  : null),
              preview.text
                ? h('pre', { className: 'gh-pre' }, preview.text)
                : h('p', { className: 'gh-hint' }, entryNote(preview, t)),
              preview.truncated ? h('p', { className: 'gh-hint' }, t('detail.truncated')) : null))
          : null,
      ]
    }

    /** Explain why a file has no preview instead of showing an empty box. */
    function entryNote(file, t) {
      if (file?.tooLarge) return t('detail.fileTooLarge')
      if (file?.binary) return t('detail.binary')
      return t('detail.emptyDir')
    }

    // ---------------------------------------------------------------- panel

    /** The panel: connect, or browse and manage repositories. */
    function GitHubPanel({ t }) {
      const [state, setState] = useState(null)
      const [error, setError] = useState(null)
      const [repos, setRepos] = useState([])
      const [page, setPage] = useState(1)
      const [hasMore, setHasMore] = useState(false)
      const [total, setTotal] = useState(null)
      const [loading, setLoading] = useState(false)
      const [loadingMore, setLoadingMore] = useState(false)
      const [query, setQuery] = useState('')
      const [sort, setSort] = useState('updated')
      const [direction, setDirection] = useState('desc')
      const [includeForks, setIncludeForks] = useState(false)
      const [notice, setNotice] = useState('')
      const [rateLimit, setRateLimit] = useState(null)
      const [dialog, setDialog] = useState(null)
      const [accessBusy, setAccessBusy] = useState(false)
      // Which list the panel shows; `detail` is an in-panel repository view that
      // replaces the list rather than leaving DSH.
      const [tab, setTab] = useState('mine')
      const [period, setPeriod] = useState('week')
      const [detail, setDetail] = useState(null)
      const [board, setBoard] = useState({ items: [], page: 1, hasMore: false, loading: false, error: null, total: null })

      const connected = Boolean(state?.auth?.configured)

      const loadState = useCallback(async () => {
        try {
          const next = await call('state')
          setState(next)
          return next
        } catch (failure) {
          setError(failure)
          return null
        }
      }, [])

      useEffect(() => {
        injectStyles(document)
        loadState()
      }, [loadState])

      /**
       * Load one page. `replace` resets the list (first page, refresh, new
       * filter); otherwise the page is appended.
       */
      const loadRepos = useCallback(async ({ nextPage = 1, replace = true, effectiveQuery = query, effectiveSort = sort, effectiveDirection = direction, effectiveForks = includeForks } = {}) => {
        if (replace) setLoading(true)
        else setLoadingMore(true)
        setError(null)
        try {
          const result = await call('repos.list', {
            page: nextPage,
            perPage: 30,
            query: effectiveQuery,
            sort: effectiveSort,
            direction: effectiveDirection,
            includeForks: effectiveForks,
          })
          setRepos((current) => (replace ? result.items : [...current, ...result.items]))
          setPage(result.page)
          setHasMore(Boolean(result.hasMore))
          setTotal(typeof result.total === 'number' ? result.total : null)
          // GitHub reports the remaining quota on every response; showing it is
          // what separates "no permission" from "throttled" when a 403 arrives.
          setRateLimit(result.rateLimit ?? null)
        } catch (failure) {
          setError(failure)
        } finally {
          setLoading(false)
          setLoadingMore(false)
        }
      }, [query, sort, direction, includeForks])

      // Search is debounced so typing does not fire a request per keystroke.
      const firstRender = useRef(true)
      useEffect(() => {
        if (!connected) return undefined
        if (firstRender.current) {
          firstRender.current = false
          return undefined
        }
        const timer = setTimeout(() => { loadRepos({ nextPage: 1, replace: true }) }, 350)
        return () => clearTimeout(timer)
      }, [query, sort, direction, includeForks]) // eslint-disable-line react-hooks/exhaustive-deps

      useEffect(() => {
        if (connected && repos.length === 0 && !loading) {
          loadRepos({ nextPage: 1, replace: true })
        }
      }, [connected]) // eslint-disable-line react-hooks/exhaustive-deps

      // Clear a stale success notice after a moment.
      useEffect(() => {
        if (!notice) return undefined
        const timer = setTimeout(() => setNotice(''), 2600)
        return () => clearTimeout(timer)
      }, [notice])

      /**
       * Accept either the full panel state or a bare auth payload.
       *
       * The Host answers every action with `{ auth, oauth, providers }`, but
       * normalizing here means an older Host build — or a future action that
       * returns only the credential part — cannot leave the panel stranded on
       * the connect screen after a successful sign-in.
       */
      const onConnected = useCallback((nextState) => {
        setState((previous) => {
          if (!nextState || typeof nextState !== 'object') return previous
          if (nextState.auth) return nextState
          return { ...(previous ?? {}), auth: nextState }
        })
        setError(null)
        setRepos([])
        setPage(1)
        setHasMore(false)
        firstRender.current = true
      }, [])

      /** Apply a mutation's state without discarding the loaded repository list. */
      const applyServerState = useCallback((next) => {
        setState((previous) => {
          if (!next || typeof next !== 'object') return previous
          return next.auth ? next : { ...(previous ?? {}), auth: next }
        })
      }, [])

      const setAgentAccess = async (next) => {
        setAccessBusy(true)
        setError(null)
        try {
          const result = await call('agent.setAccess', { access: next })
          applyServerState(result.state)
          setNotice(t('ok.saved'))
        } catch (failure) {
          setError(failure)
        } finally {
          setAccessBusy(false)
        }
      }

      const refresh = () => loadRepos({ nextPage: 1, replace: true })

      /**
       * Load the starred or trending board.
       *
       * Both read-only lists share one loader and one state block; only the action
       * and the extra `period` argument differ.
       */
      const loadBoard = useCallback(async ({ nextPage = 1, replace = true, which = tab, window = period } = {}) => {
        if (which === 'mine') return
        setBoard((current) => ({ ...current, loading: true, error: null }))
        try {
          const result = which === 'starred'
            ? await call('starred.list', { page: nextPage, perPage: PAGE_SIZE })
            : await call('trending.list', { period: window, page: nextPage, perPage: PAGE_SIZE })
          setBoard((current) => ({
            items: replace ? result.items : [...current.items, ...result.items],
            page: result.page,
            hasMore: Boolean(result.hasMore),
            total: typeof result.total === 'number' ? result.total : null,
            loading: false,
            error: null,
          }))
        } catch (failure) {
          setBoard((current) => ({ ...current, loading: false, error: failure }))
        }
      }, [tab, period])

      // Reload whenever the tab or the trending window changes.
      useEffect(() => {
        if (tab === 'mine' || !connected) return
        setBoard({ items: [], page: 1, hasMore: false, loading: true, error: null, total: null })
        loadBoard({ nextPage: 1, replace: true, which: tab, window: period })
      }, [tab, period, connected]) // eslint-disable-line react-hooks/exhaustive-deps
      const activeEntry = useMemo(
        () => state?.auth?.entries?.find((entry) => entry.id === state.auth.activeId) ?? null,
        [state],
      )

      if (!state) {
        return h(PageFrame, null,
          h(ErrorBanner, { error, t }),
          h('div', { className: 'gh-empty' },
            error ? h(Button, { variant: 'outline', onClick: loadState }, t('state.retry')) : t('state.loading')))
      }

      if (!connected) return h(ConnectView, { state, onConnected, t })

      /** Archive or unarchive from the list or from the detail view. */
      const archiveRepo = async (target) => {
        setError(null)
        try {
          const updated = await call('repos.archive', {
            owner: target.owner, repo: target.name, archived: !target.archived,
          })
          setRepos((current) => current.map((item) => (item.id === updated.id ? updated : item)))
          setBoard((current) => ({
            ...current,
            items: current.items.map((item) => (item.id === updated.id ? updated : item)),
          }))
          setNotice(target.archived ? t('ok.unarchived') : t('ok.archived'))
        } catch (failure) {
          setError(failure)
        }
      }

      // One dialog set serves both the list and the detail view.
      const dialogNodes = [
        dialog?.kind === 'create'
          ? h(CreateDialog, {
            key: 'create',
            t,
            onClose: () => setDialog(null),
            onCreated: (repo) => {
              setDialog(null)
              setNotice(t('ok.created'))
              setRepos((current) => [repo, ...current])
              setTotal((value) => (typeof value === 'number' ? value + 1 : value))
            },
          })
          : null,
        dialog?.kind === 'edit'
          ? h(EditDialog, {
            key: 'edit',
            repo: dialog.repo, t,
            onClose: () => setDialog(null),
            onSaved: (repo) => {
              setDialog(null)
              setNotice(t('ok.saved'))
              setRepos((current) => current.map((item) => (item.id === repo.id ? repo : item)))
              setBoard((current) => ({
                ...current,
                items: current.items.map((item) => (item.id === repo.id ? repo : item)),
              }))
            },
          })
          : null,
        dialog?.kind === 'delete'
          ? h(DeleteDialog, {
            key: 'delete',
            repo: dialog.repo, t,
            onClose: () => setDialog(null),
            onDeleted: (repo) => {
              setDialog(null)
              setNotice(t('ok.deleted'))
              setRepos((current) => current.filter((item) => item.id !== repo.id))
              setBoard((current) => ({
                ...current,
                items: current.items.filter((item) => item.id !== repo.id),
              }))
              setTotal((value) => (typeof value === 'number' ? Math.max(value - 1, 0) : value))
            },
          })
          : null,
      ]

      const refreshAll = () => {
        if (tab === 'mine') refresh()
        else loadBoard({ nextPage: 1, replace: true })
      }

      const header = h('div', { className: 'gh-head' },
        h('div', { className: 'gh-headText' },
          h('h1', { className: 'gh-title' }, t('page.title')),
          h('p', { className: 'gh-intro' }, t('page.intro'))),
        h('div', { className: 'gh-actions' },
          activeEntry?.avatarUrl
            ? h('img', { className: 'gh-avatar', src: activeEntry.avatarUrl, alt: '', loading: 'lazy' })
            : null,
          h('span', { className: 'gh-hint' }, activeEntry?.login ?? t('account.connected')),
          h(Button, { variant: 'outline', onClick: refreshAll, disabled: loading || board.loading }, t('account.refresh')),
          h(Button, { variant: 'primary', onClick: () => setDialog({ kind: 'create' }) }, t('repo.new'))))

      // Detail replaces the list rather than opening a browser tab; back returns.
      if (detail) {
        return h(PageFrame, null,
          header,
          h(RepoDetail, {
            target: detail,
            t,
            canManage: Boolean(detail.canManage),
            onBack: () => setDetail(null),
            onEdit: (target) => setDialog({ kind: 'edit', repo: target }),
            onArchive: archiveRepo,
            onDelete: (target) => setDialog({ kind: 'delete', repo: target }),
          }),
          ...dialogNodes)
      }

      const tabBar = h('div', { className: 'gh-tabbar' },
        h('div', { className: 'gh-tabs', role: 'tablist' },
          [['mine', t('tab.mine')], ['starred', t('tab.starred')], ['trending', t('tab.trending')]]
            .map(([key, label]) => h('button', {
              key,
              type: 'button',
              role: 'tab',
              className: 'gh-tab',
              'aria-selected': tab === key ? 'true' : 'false',
              onClick: () => setTab(key),
            }, label))),
        tab === 'trending' ? h(PeriodChips, { value: period, onChange: setPeriod, t }) : null)

      const mineCard = h('div', { className: 'gh-card' },
        h('div', { className: 'gh-toolbar' },
          h('input', {
            className: 'gh-input gh-toolbar-grow', type: 'search',
            placeholder: t('repo.searchPlaceholder'), 'aria-label': t('repo.search'),
            value: query, onChange: (event) => setQuery(event.target.value),
          }),
          h('label', { className: 'gh-hint', htmlFor: 'gh-sort' }, t('repo.sort')),
          h('select', {
            id: 'gh-sort', className: 'gh-select', value: sort,
            onChange: (event) => setSort(event.target.value),
          },
          h('option', { value: 'updated' }, t('repo.sort.updated')),
          h('option', { value: 'pushed' }, t('repo.sort.pushed')),
          h('option', { value: 'created' }, t('repo.sort.created')),
          h('option', { value: 'name' }, t('repo.sort.name'))),
          h(Button, {
            variant: 'outline',
            onClick: () => setDirection((value) => (value === 'desc' ? 'asc' : 'desc')),
          }, direction === 'desc' ? t('repo.sortDesc') : t('repo.sortAsc')),
          h('span', { className: 'gh-rowCtl' },
            h(Switch, { checked: includeForks, label: t('repo.includeForks'), onChange: setIncludeForks }),
            h('span', { className: 'gh-hint' }, t('repo.includeForks')))),

        loading
          ? h('div', { className: 'gh-empty' },
            h('span', { className: 'gh-spinner', 'aria-hidden': 'true' }),
            h('span', { style: { marginLeft: 8 } }, t('state.loading')))
          : repos.length === 0
            ? h('div', { className: 'gh-empty' }, query ? t('repo.empty') : t('repo.emptyAll'))
            : h('ul', { className: 'gh-list' },
              repos.map((repo) => h(RepoRow, {
                key: repo.id,
                repo,
                t,
                onOpen: () => setDetail({ ...repo, canManage: true }),
                onEdit: (target) => setDialog({ kind: 'edit', repo: target }),
                onArchive: archiveRepo,
                onDelete: (target) => setDialog({ kind: 'delete', repo: target }),
              }))),

        h('div', { className: 'gh-toolbar', style: { justifyContent: 'space-between' } },
          h('span', { className: 'gh-hint' },
            total !== null ? t('repo.total', { n: total }) : t('repo.loaded', { n: repos.length }),
            rateLimit && typeof rateLimit.remaining === 'number'
              ? h('span', {
                style: {
                  marginLeft: 10,
                  color: rateLimit.remaining <= 100 ? 'var(--dsw-alias-state-warn-primary)' : undefined,
                },
              }, rateLimit.remaining <= 100
                ? t('rate.low', { n: rateLimit.remaining })
                : t('rate.remaining', { n: rateLimit.remaining }))
              : null),
          hasMore
            ? h(Button, {
              variant: 'outline', disabled: loadingMore,
              onClick: () => loadRepos({ nextPage: page + 1, replace: false }),
            }, loadingMore ? t('state.loading') : t('repo.loadMore'))
            : null))

      const boardCard = h('div', { className: 'gh-card' },
        tab === 'trending'
          ? h('div', { className: 'gh-toolbar' }, h('span', { className: 'gh-hint' }, t('tab.trendingNote')))
          : null,
        board.loading
          ? h('div', { className: 'gh-empty' },
            h('span', { className: 'gh-spinner', 'aria-hidden': 'true' }),
            h('span', { style: { marginLeft: 8 } }, t('state.loading')))
          : board.error
            ? h('div', { className: 'gh-card-pad' }, h(ErrorBanner, { error: board.error, t }))
            : board.items.length === 0
              ? h('div', { className: 'gh-empty' },
                tab === 'starred' ? t('repo.emptyStarred') : t('repo.emptyTrend'))
              : h('ul', { className: 'gh-list' },
                board.items.map((repo) => h(BoardRow, {
                  key: repo.id ?? repo.fullName,
                  repo,
                  t,
                  onOpen: () => setDetail({ ...repo, canManage: false }),
                }))),
        h('div', { className: 'gh-toolbar', style: { justifyContent: 'space-between' } },
          h('span', { className: 'gh-hint' },
            board.total !== null ? t('repo.total', { n: board.total }) : t('repo.loaded', { n: board.items.length })),
          board.hasMore
            ? h(Button, {
              variant: 'outline', disabled: board.loading,
              onClick: () => loadBoard({ nextPage: board.page + 1, replace: false }),
            }, board.loading ? t('state.loading') : t('repo.loadMore'))
            : null))

      return h(PageFrame, null,
        header,
        error ? h(ErrorBanner, { error, t }) : null,
        notice ? h('div', { className: 'gh-note', role: 'status' }, notice) : null,
        h(CredentialList, { auth: state.auth, onState: onConnected, t }),
        h(AgentAccess, {
          access: state.agent,
          busy: accessBusy,
          onChange: setAgentAccess,
          t,
        }),
        tabBar,
        tab === 'mine' ? mineCard : boardCard,
        ...dialogNodes)
    }

    // ------------------------------------------------------------------ apply

    return {
      // `locale` installs ctx.locale; `slots` is the rendering surface.
      inject: ['slots', 'locale'],
      apply(ctx) {
        injectStyles(typeof document === 'undefined' ? undefined : document)

        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'github-repos: dictionaries')

        const t = ctx.locale.bind(NS)

        // Sidebar row. Its id is the key the layout dispatches into `main`; the
        // label is a thunk so it follows the active locale.
        ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 40,
          label: () => t('entry.label'),
          locale: NS,
        }, Icon)), 'github-repos: sidebar entry')

        // The panel itself: a root-scoped keyed `main` entry.
        ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
        }, GitHubPanel)), 'github-repos: main panel')
      },
    }
  },
})
