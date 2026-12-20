# GitHub 仓库

[English](README.md) | **中文**

[![check](https://github.com/Chenzhenyan0/dsh-github-repos/actions/workflows/check.yml/badge.svg)](https://github.com/Chenzhenyan0/dsh-github-repos/actions/workflows/check.yml)

一个 DeepSeek Harness（DSH）侧边栏插件，用来管理**你自己的** GitHub 仓库：通过
GitHub OAuth 设备码或个人访问令牌接入，然后在 DSH 内的面板里浏览、搜索、创建、
编辑、归档和删除仓库。

**安装步骤见 [INSTALL.zh.md](INSTALL.zh.md)**（要求 DSH ≥ `0.3.0-rc.4`，无第三方依赖、无需构建）。

### 一键安装

DSH → **Plugins** → **添加插件** → 粘贴仓库地址：

```
https://github.com/Chenzhenyan0/dsh-github-repos
```

安装器把它当作 Git 规格（不是 npm 包名），从仓库根目录装这份 bundle；仓库需公开、分支
`main` 上要有代码。详见 [INSTALL.zh.md](INSTALL.zh.md#一键安装官方入口推荐)。

### 钉版本

每个发布版本都打了 tag，安装可以钉到某一版而不必跟 `main`：

```
https://github.com/Chenzhenyan0/dsh-github-repos#v1.2.0
```

版本说明见 [CHANGELOG.zh.md](CHANGELOG.zh.md)。

### 在 DSH 的 Discover 页收录

仓库里同时发布了一份**格式 1 的插件市场索引**，DSH 的 Discover 页可以据此列出本插件。
在 **Plugins → Discover → 索引源（Index sources）** 里加**其中一个**即可：

- `https://raw.githubusercontent.com/Chenzhenyan0/dsh-github-repos/main/market/index.json`
  —— GitHub 原始副本，也是本机实测可用的那条。
- `https://cdn.jsdelivr.net/gh/Chenzhenyan0/dsh-github-repos@main/market/index.json`
  —— CDN 副本。原始站被限速时可用，但实测在部分网络会被重置连接，当备用。

两者内容相同，加一个就够。

`dsh-market` 用的是它自己的策展清单、不读任意索引；那条路见
[market/README.md](market/README.md)。

所有与 GitHub 的通信都发生在 DSH 的 Host 进程里。浏览器侧永远拿不到令牌：它只请求 Host
执行一次操作，拿回结果，外加一个形如 `ghp_…4f2a` 的四位预览，用来区分两个已保存的令牌。

## 在哪里看到它

- 插件行与图标：**Plugins** 页，条目 `@local/github-repos`。
- 仓库面板：左侧边栏新增的 **GitHub 仓库** 行。点它会在中栏打开面板，和 Plugins、
  自动化任务这两行的行为一致。侧边栏折叠时该行保留为图标。

## 安装

bundle 就在这个目录里，两种装法：

- 用 `plugin_manager` 工具：`action: "install_bundle"`，`target:` 填本目录的绝对路径。
- 手动：**Plugins** > **Add plugin**，选中本目录。

安装后立即生效，无需重启。**Plugins** 页该行的开关可以启停它。

卸载用 `remove_bundle` 或该行的卸载动作。卸载插件**不会**删除它写入的凭据记录；想一并
清掉请先在面板里「退出登录」。

## 连接账号

面板从连接界面开始，提供两种方式。

### 方式 1 —— 个人访问令牌（最简单）

面板提供一排**快速申请入口**，会用本插件需要的权限预选着打开 GitHub 自己的建令牌页，
省去你把下面的表格翻译成勾选项：

- **classic · repo + read:user** —— 管理私有与公开仓库。
- **classic · 仅公开仓库** —— 最小权限变体（`public_repo` + `read:user`）。
- **fine-grained** —— 打开细粒度令牌表单。GitHub 不支持用 URL 预选权限，请按
  [最小权限](#最小权限) 勾选；名称与描述会预填。

每个都在新标签页打开；建好后复制回来粘贴：

1. 打开面板，点与你要管理的范围匹配的快速申请链接。
2. 在 GitHub 确认权限并生成令牌。
3. 复制，粘贴到 **访问令牌**，点 **校验并保存**。

已连接后，**凭据** 卡片里也有同样的快速申请入口，因此加第二个令牌不必先退出登录。

预填是 best effort：它依赖 GitHub 这两个页面的查询参数。若表单打开时权限没被选中，照
[最小权限](#最小权限) 里的表格勾选即可——链接仍然落在正确的页面。

想从零开始的话，等价的手动路径：

- classic：<https://github.com/settings/tokens> > **Generate new token (classic)**。
- fine-grained：<https://github.com/settings/personal-access-tokens/new>。

令牌在保存**之前**会先打 `GET /user` 校验，所以拼错的令牌会在你面前当场被拒，而不是存成
一条坏凭据。成功后面板会显示 GitHub 登录名、凭据类型（classic / fine-grained / OAuth app
token）以及 GitHub 报告的权限范围。

### 方式 2 —— GitHub OAuth 设备码

设备码流程需要一个**你自己提供 client id 的 GitHub App**。client id 是公开标识符，不是
密钥，所以面板只问这一项。

1. 新建 GitHub App：<https://github.com/settings/apps/new>。
   - **Webhook**：关掉，插件不需要 webhook。
   - **Repository permissions**：`Metadata: Read`（默认必给），加 `Contents: Read`；若要
     归档、编辑与删除再加 `Administration: Read and write`。见 [最小权限](#最小权限)。
   - **Where can this app be installed**：只装到自己账号即可。
   - **Enable device flow**：勾上，然后 **Save changes**。
2. 从 App 设置页复制 **Client ID**。
3. 面板里点 **GitHub OAuth**，把 client id 填进 **GitHub App client id** 并保存。这个值
   存在 DSH 凭据库中，不是你手动编辑的文件。
4. 点 **使用 GitHub 授权**。面板会显示形如 `WDJB-MJHT` 的短码和
   <https://github.com/login/device> 链接。打开链接、输入短码、批准。
5. 面板在后台轮询 GitHub，你一批准连接就完成。

GitHub App 的「安装到账号」与「授权用户」是两件事：若 App 没安装到你想要的仓库上，GitHub
会对这些仓库回 404。首次授权后如果仓库列表是空的，去 App 设置页点 **Install App**。

插件会请求 `repo read:user` 范围；对 GitHub App，GitHub 会忽略请求的 scope，改由 App 自身
的权限决定。

## 最小权限

按够用原则申请。

### classic 个人访问令牌

| scope | 用于 | 是否必需 |
|---|---|---|
| `read:user` | 显示登录名与头像 | 建议，无副作用 |
| `public_repo` | 只列出与管理**公开**仓库 | 与 `repo` 二选一 |
| `repo` | 私有仓库：列表、编辑、归档 | 管理私有仓库时必需 |
| `delete_repo` | 删除仓库 | **仅在你需要删除时才勾** |
| `workflow` | 不需要 | 否 |

`public_repo` 与 `repo` 重叠：`repo` 包含 `public_repo` 的全部能力。插件从不代你申请任何
scope；这些是你在 GitHub 上自己勾的。

### 细粒度个人访问令牌

| 权限 | 级别 | 用于 |
|---|---|---|
| Metadata | Read | 默认授予；列出与读取仓库信息 |
| Contents | Read | 仓库详情与默认分支 |
| Administration | Read and write | 编辑描述/主页、改可见性、归档、**删除** |

在 **Repository access** 下选 **All repositories**（或你要管理的具体仓库）。细粒度令牌看
不到未授权的仓库，面板会显示一个更短的列表，而不是报错。

细粒度令牌不公布 scope 列表；面板会如实说明，而不是假装知道。

### GitHub App（OAuth）

在 GitHub 上一次性配好 App 的权限；设备码流程无法申请超过 App 已有的权限：

| 权限 | 级别 | 用于 |
|---|---|---|
| Metadata | Read | 必需的基线 |
| Contents | Read | 仓库详情 |
| Administration | Read and write | 编辑、可见性、归档、删除 |

能删除是因为 Administration 写权限。没有它，删除会以权限错误回来，而不是悄悄消失。

### 危险权限

删除有两道关：面板要你输入仓库名，而 GitHub 仍会在凭据缺少 `delete_repo`（classic）或
Administration 写权限（fine-grained / App）时拒绝。插件在任何时候都不申请 `delete_repo`，
也无法替你开启。

## 使用

列表上方有三个标签页：

- **我的仓库**：你自己的仓库——名称、描述、公开/私有、默认分支、最近更新、语言、star、
  归档状态。支持搜索、排序（最近更新、最近推送、创建时间、名称）、方向、**加载更多**；
  **刷新** 重载当前标签页。
- **我 Star 的**：你 Star 过的仓库，按 Star 时间倒序。
- **热门榜**：在所选时间窗（24 小时 / 周 / 月 / 季 / 年 / 总榜）内**新建**的仓库按 star 排序。
  注意下面的限制：GitHub 不提供 star 增速，所以这不是"本周涨星最多"榜，面板在列表上方
  也写清了这一点。

- **仓库详情（面板内）**：点仓库名**在 DSH 内部**打开，而不是跳浏览器：头部显示 star、
  fork、默认分支、语言、最近更新；README **按 GitHub 的方式渲染**——标题、表格、图片、
  `[!NOTE]` 类提示框、任务与多级列表、脚注、带语法高亮的代码块；下方是可浏览的文件树，
  文件可预览文本。想回 GitHub 时行内仍有直达链接。
- **创建**：名称、描述、主页、私有/公开，可选初始化一个 README。
- **编辑**：描述、主页、可见性。
- **归档 / 取消归档**：已归档仓库在 GitHub 上是只读的。
- **删除**：在确认框里输入仓库名。不可撤销。

错误用面板自己的语言报告：`401`（凭据被拒）、`403`（缺权限，或 `rate-limited` 并给出
重置时间）、`404`（找不到或无权访问）、`422`（GitHub 拒绝了字段值）、网络失败、超时，
各有独立文案。

## 管理凭据

- **凭据** 列出每个已连接账号的登录名、凭据类型、scope 列表与 `ghp_…4f2a` 预览。**使用**
  切换请求走哪一条；**移除** 忘记一条；**退出登录** 忘记全部。
- 凭据存在 DSH 凭据库（`ctx.credentials`）里，记录名 `github-repos/auth`（令牌）与
  `github-repos/oauth-app`（App client id）。写入走 `modifyRecord`，并发写会被串行化；它们
  永远不会写进配置文件、日志行或页面。
- Host 对每个请求重新读取当前令牌，所以改凭据或删凭据无需重启 DSH 即可生效。

## Agent 访问权限（DSH 能做什么）

安装插件同时会给 DSH 的 Agent 一个名为 **`github_repos`** 的工具，但它**默认不授予任何
能力**：工具存在，每次调用都被拒绝，直到你允许。面板在 **Agent（DSH）访问权限** 下有四个
开关：

| 开关 | 允许 Agent | 工具动作 |
|---|---|---|
| 允许访问 | 列出、搜索与读取仓库 | `list`、`get` |
| 允许创建 | 创建仓库 | `create` |
| 允许修改 | 编辑描述/主页/可见性、归档、取消归档、把本地目录发布为一次提交、打个发布 tag | `update`、`archive`、`unarchive`、`publish`、`tag` |
| 允许删除 | 删除仓库 | `delete` |

这个设计带来几点后果：

- 开关在 **Host 侧**强制，和面板走同一个分发器，所以工具与面板对同一操作不可能不一致。
  被禁用的能力会以指名开关的消息被拒绝，而不是重试。
- **你自己在面板里的操作不受这些开关限制**；它们只管 Agent。
- 删除既需要开关**也**需要把仓库名原样回填为 `confirmName`，所以误删需要两次独立失误。
- 拨动开关立即生效：权限是一条凭据记录，每次 Agent 调用前读取，所以工具侧不需要重启或
  刷新页面。
- 关掉开关不会把工具从 Agent 的列表里移除，只改变工具给出的答复。这样模型不会以为能力
  消失而另找路子。
- `publish` 通过 GitHub 的 **Git Data API**（blob → tree → commit → ref）写入仓库内容，
  因此在没有可用 Git 客户端的机器上也能工作。它从调用方指定的目录读取文本文件，跳过二进制、
  `.git` 与 `node_modules`，并生成一次提交。空仓库会先用 Contents API 初始化，因为 Git
  Data API 拒绝在没有任何提交的仓库上创建 blob。

## 安全说明

- **页面里没有令牌。** 浏览器只拿到登录名、凭据类型、scope 和末四位预览，别的一无所有。
  没有任何接口会返回令牌。
- **仅同源。** 唯一的接口 `POST /api/github-repos/rpc` 用默认的 `auth: 'required'` 注册，
  WebServer 因此要求一个已认证的 Peer——对页面来说就是它同源的
  `HttpOnly; SameSite=Strict` cookie。机器上没有该 cookie 的其它进程会被拒绝。
- **CSRF。** 接口只接受 `POST` 且 `content-type` 为 `application/json`。跨站表单无法在不
  触发 CORS 预检的情况下发送该 content-type，而 `SameSite=Strict` 的 cookie 根本不会附加到
  跨站请求上。
- **入参校验。** owner 与仓库名在拼进 URL 前按 GitHub 自身命名规则校验；请求体上限 64 KiB；
  动作白名单拒绝任何未知项。
- **脱敏。** 形似令牌的字符串在返回或记录前会被从每条错误消息中清除；插件从不记录请求体。
- **数据范围。** 只访问 `api.github.com`（设备码流程另加 `github.com`），用你提供的凭据。
  无遥测、无第三方。

## 限制

- 进行中的设备码尝试只存在一个 Host 进程的内存里；重启 DSH 会取消正在进行的授权，需要重开。
- 设备码流程需要 GitHub App 的 client id。OAuth App 需要 client secret，本插件刻意不接受。
- 仓库列表读 `/user/repos`（本人拥有的仓库），输入查询词时改走 GitHub 搜索；它不会翻过
  GitHub 搜索接口 1,000 条结果的上限。
- **热门榜是"创建时间窗内按 star 排序"，不是增速榜。** GitHub 只公布 star 总量，所以
  「日 / 周 / …」榜的定义是"该窗口内新建的仓库按 star 排序"，并设了一个很小的 star 下限，
  把空仓库挡掉。要诚实排"今天涨星最多"，没有数据可用。
- 仓库搜索与热门榜走的是搜索接口，它有独立配额（已认证 30 次/分钟）。列表底部会显示
  剩余配额，免得把 403 误判成权限问题。
- 删除仓库需要上文所述的权限；插件无法代你申请。
- 不支持编辑 Issue 或 Pull Request：详情视图改为外链到 GitHub。

## 开发

没有依赖、没有构建步骤：校验就是 Node 本身，克隆下来不装任何东西也能跑。

```bash
npm run check   # manifest、patch、locale、图标，以及硬编码凭据扫描
npm test        # 权限闸门与发布收集器
```

两者都在 CI 里跑（`.github/workflows/check.yml`），CI 另外对每个模块执行
`node --check`。那两个测试文件固定的是"踩过一次、且失败时是静默的"行为：Agent 能力
闸门不会自己放开，以及发布收集器会漏掉隐藏文件或读错多段文件名。

## 文件

```
package.json          manifest：dsh.bundle patch、dsh.client 入口、exports、engines
cordis.patch.yml      插入 `github-repos` 插件行
index.js              Host 半：挂载 POST /api/github-repos/rpc
src/host/github-api.js  GitHub REST 封装；把所有失败归一
src/host/auth.js        两种认证 provider，同一个接口
src/host/store.js       凭据记录与浏览器安全的状态
src/host/access.js      Agent 的四个能力开关
src/host/publish.js     目录读取（文本文件、二进制跳过、体积上限）
src/host/routes.js      面板与工具共用的动作分发器
src/host/tools.js       `github_repos` Agent 工具与它的权限闸门
client.js             客户端半：侧边栏行、面板、样式
locale/en.json        显示标题与描述（英文）
locale/zh.json        显示标题与描述（中文）
scripts/validate.mjs  零依赖的 manifest 与 bundle 校验
test/*.mjs            权限闸门与发布收集器的断言
icon.svg              36x36 分支图标记
README.md / README.zh.md   本文件（英 / 中）
INSTALL.md / INSTALL.zh.md 安装教程（英 / 中）
CHANGELOG.md / CHANGELOG.zh.md 变更记录（英 / 中）
market/            格式 1 市场索引，以及策展清单的提交件
```
