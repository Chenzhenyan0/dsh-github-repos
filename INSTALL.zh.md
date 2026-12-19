# 安装教程

[English](INSTALL.md) | **中文**

本插件是 DSH（DeepSeek Harness）的**本地 bundle**，纯 ESM，无第三方依赖：不需要 `npm install`，不需要构建步骤，也不需要联网安装任何包。

## 一键安装（官方入口，推荐）

DSH → **Plugins** 页 → 右上角 **添加插件** → 把下面这行粘进输入框 → **安装**：

```
https://github.com/Chenzhenyan0/dsh-github-repos
```

也接受 Git 简写形式：

```
github:Chenzhenyan0/dsh-github-repos
```

由 DSH 自己的安装器（plugin-manager）解析：它把这段识别为 **Git 规格**而不是 npm 包名，交给 pnpm 从仓库克隆，装上仓库根目录这份 bundle。安装源的「npm 官方源」下拉保持默认即可——Git 地址不经过 registry。

几点前置条件，缺一就会失败：

| 条件 | 说明 |
|---|---|
| 仓库**公开** | 安装前 DSH 会跑 `git ls-remote` 预检，且**禁用凭据助手**；私有仓库预检必然失败 |
| 机器能直连 `github.com:443` | 预检走 git 的 HTTP(S) 传输，与浏览器的网络栈不是一回事 |
| 分支 `main` 上已有代码 | 空仓库没有 `package.json`，pnpm 无从安装 |
| DSH ≥ `0.3.0-rc.4` | 低于此版本会被 `engines.dsh` 拒绝 |

安装成功后无需重启；**Plugins** 页出现 `@local/github-repos` 一行，侧栏出现 **GitHub 仓库** 入口。

## 0. 前提

| 项 | 要求 |
|---|---|
| DSH 版本 | ≥ `0.3.0-rc.4`（`package.json` 的 `engines.dsh` 已声明，低于此版本会被拒绝加载） |
| 宿主能力 | 需要 `webServer` 与 `credentials` 服务（桌面版与 Web 版都已具备） |
| 网络 | 能访问 `api.github.com`；OAuth 方式还需要 `github.com` |

## 1. 取得代码

```bash
git clone https://github.com/Chenzhenyan0/dsh-github-repos.git
cd dsh-github-repos
```

也可以直接下载 ZIP 解压。**注意**：插件目录必须是包含 `package.json` 的那一层。

## 2. 安装

三种方式任选其一，效果相同。

### 方式 A：图形界面（最省事）

DSH → **Plugins** 页 → **Add plugin** → 选择插件目录（`dsh-github-repos` 这一层）。

### 方式 B：交给 Agent

让 DSH 里的 Agent 调用：

```
plugin_manager  action: install_bundle
target: /绝对路径/dsh-github-repos
```

安装结果里 `application: applied` 表示已经生效，不需要重启。

### 方式 C：不要手改 profile

**不要**手动编辑 profile 目录下的 `cordis.patch.yml` 或 `package.json`。`install_bundle` / Add plugin 会正确完成包安装与 bundle 选择；手改容易和 profile 的其他改动互相覆盖。

## 3. 验证安装

1. **Plugins** 页出现一行 `@local/github-repos`，有图标与标题「GitHub 仓库 / GitHub repos」。
2. 左侧边栏出现 **GitHub 仓库** 这一行。
   - 若没看到：侧栏面板列表右上角的 **More（⋯）** 里找，或在该处把它固定回侧栏——当有插件注册了「More」菜单时，未固定的面板会被收进去。
3. 点开这一行，中央区域应显示 **连接 GitHub** 界面（不是空白、不是 401）。

连上账号后面板有三个标签页——**我的仓库**、**我 Star 的**、**热门榜**；点仓库名会在
DSH 内部打开 README 与文件树，而不是跳浏览器。

> 出现 `DSH refused this panel's request (401)`：说明当前页面没有带上 owner 会话凭据。刷新一次页面；仍如此则说明该部署的页面鉴权与服务端路由鉴权口径不一致，需要把路由改为自建围栏（见 README「Security notes」）。

## 4. 连接 GitHub 账号

### 4.1 个人访问令牌（推荐，最快）

面板里「个人访问令牌」标签下有一排**快速申请入口**，会跳到 GitHub 建令牌页并预选本插件需要的权限：

- `classic · repo + read:user` —— 管理私有与公开仓库
- `classic · 仅公开仓库` —— 最小权限（`public_repo` + `read:user`）
- `fine-grained` —— 细粒度令牌（GitHub 不支持用 URL 预选权限，需按第 5 节勾选）

拿到令牌后粘贴回来 → **校验并保存**。保存前会先打 `GET /user` 校验，失败当场报错，不会存下坏凭据。

### 4.2 GitHub OAuth（设备码）

需要一个**你自己的 GitHub App**（OAuth App 的设备流需要 client secret，本插件不接受密钥输入，因此不支持）：

1. <https://github.com/settings/apps/new> 新建 App
2. **Repository permissions**：`Metadata: Read`（必选）+ `Contents: Read`；需要编辑/归档/删除再加 `Administration: Read and write`
3. **Enable device flow** 勾上 → Save changes
4. 复制 **Client ID** → 回到面板「GitHub OAuth」→ 填入并保存
5. 点 **使用 GitHub 授权** → 面板显示短码 → 打开 <https://github.com/login/device> 输入 → 面板自动轮询完成

> 常见坑：GitHub App 的「授权用户」与「安装 App」是两件事。**没有安装到目标仓库时列表会是空的或 404**，去 App 设置页点 **Install App**。

## 5. 最小权限

### classic PAT

| scope | 用于 | 是否必需 |
|---|---|---|
| `read:user` | 显示登录名与头像 | 建议 |
| `public_repo` | 只管理公开仓库 | 与 `repo` 二选一 |
| `repo` | 私有仓库的列表/编辑/归档 | 管理私有仓库时必需 |
| `delete_repo` | 删除仓库 | **仅在你需要删除时才勾** |

### fine-grained PAT

| 权限 | 级别 | 用于 |
|---|---|---|
| Metadata | Read | 基线，创建令牌时自动授予 |
| Contents | Read | 仓库详情与默认分支 |
| Administration | Read and write | 编辑/改可见性/归档/**删除** |

### GitHub App（OAuth）

权限在 App 侧配置，设备流无法临时申请更多；同上表。

> 插件**从不替你申请** `delete_repo` 等危险权限，也无法替你开启。

## 6. Agent 访问权限

安装后 Agent 会多一个工具 `github_repos`，但**默认四个开关全关**，调用会被明确拒绝。在面板「Agent（DSH）访问权限」里按需打开：访问（查看）、创建、修改（含归档与发布）、删除。

- 开关在 Host 侧每次调用前读取，**立即生效**，不需要重启。
- 你自己的面板操作不受这些开关限制。
- 删除需要「删除」开关 **且** 把仓库名原样回填确认，两次独立失误才会误删。

## 7. 更新

```bash
cd dsh-github-repos
git pull
```

然后在 **Plugins** 页把该行关掉再打开（或让 Agent 调 `plugin_manager` `set_plugin`，`enabled: true`）触发重载。客户端界面改动还需要**刷新一次页面**才会加载新代码。

## 8. 卸载

1. **Plugins** 页卸载该 bundle（或 `plugin_manager` `remove_bundle`）。
2. 先在面板里点 **退出登录**，把 DSH 凭据库里的令牌记录清掉——卸载插件**不会**自动删除凭据记录。

## 9. 排错

| 现象 | 原因与处理 |
|---|---|
| 面板内容超出屏幕、滚轮无效 | 刷新页面。若仍如此，把窗口高度/现象告诉维护者（滚动区依赖宿主给的高度） |
| 保存令牌后停在连接页 | 已修复的旧缺陷（返回结构不一致）；`git pull` 后刷新 |
| 列表为空 | fine-grained 令牌未授权该仓库，或 GitHub App 未安装 |
| 删除报 403 | 缺 `delete_repo`（classic）或 `Administration: write`（fine-grained / App） |
| 403 且提示 rate limit | GitHub API 限流，按提示的时间重试 |
| 401 | 令牌失效/被撤销；面板会提示重新连接 |
| 侧栏看不到入口 | 见第 3 节：检查 More 菜单与固定状态 |
| 一键安装报 `git ls-remote` 失败 | 本机连不上 `github.com:443`（git 传输与浏览器不同栈）；改用本地目录安装 |
