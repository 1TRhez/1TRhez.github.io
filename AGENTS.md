# 墨笺 Studio 与 1TRhez 博客｜AI 维护手册

> **记录保留规则（2026-12-28 起）**
> - `AGENTS.md` 属于仓库文件：每次修改代码、内容或流程后，连同 `AGENTS.md` 一起提交、推送；未推送的更新不算完成。
> - 顶部交接和文末变更记录只保留最近 **72 小时**（滚动窗口，最多 6 条）。每次更新先归档旧文件到本机 `backups/`（已被 `.gitignore` 忽略），再删除早于窗口的条目；完整旧记录不长期留在本手册里。
> - 长期有效的规则写入固定章节，不要只写在交接里；仍未解决的事项即使超过窗口，也用一行「未完成」留在最新交接。这样可以避免旧会话细节反复注入占用上下文。
> - 本次精简前旧版已留档 `backups/AGENTS-20261228-before-prune.md`（仅本机，不推送）。

## 最近交接（72 小时滚动）

**2027-01-01 13:52 修复项目页缺少光选卡片（Worker 已部署并实测）**：用户报告正式站 `/projects/` 看不到光选。复现确认静态 HTML 已有卡片，但 `blog/source/js/space.js` 的 `managed($('.proj-grid'),'project',project)` 会用 `GET /api/space?kind=project&archive=1` 结果整体替换列表；线上 Worker 仍是旧基线，接口只返回 Focus Buzz、Spark Harness、LumistDo 三项，所以新卡片被刷掉。此前「后台未部署不影响项目列表」的判断有误。经用户授权完成 Cloudflare 设备 OAuth，在全新检出 `.review/guangxuan-hotfix-20270101`（基线 `4b0f442`）安装根与 `blog/` 依赖，`npm test` 82/82 通过；`npm run deploy` 成功构建并部署同一 `trhez-studio` Pages 项目（上传 9 个新文件，Worker 重新编译），未创建资源、未改绑定或生产数据。线上 API 已返回四个项目，光选 `project:guangxuan` 排第一。全新 Edge 会话实测：桌面视口 1424、页面宽 1424，四张卡片及封面均正常，光选标题/三项按钮/官网链接正确；390 宽移动端页面宽 390、同样四卡无横向溢出；`/projects/guangxuan/` 标题、首屏与滚动加载后的六张图片全部正常。本次修复代码已在既有 `2570c80` 中，补部署后仅同步本记录；OAuth 凭据只在本机 Wrangler 配置，不写入仓库。未关机。

**2027-01-01 05:23 光选开源文章与项目官网（静态博客与官网已上线；后台当时待部署，13:52 已补部署）**：在隔离 worktree `.review/guangxuan-20270101`（基于 `58a6a37`）发布新文章 `blog/source/_posts/guangxuan-open-source.md`（2027-01-01，标题「光选开源了，先让电脑替我翻一遍照片」），新增独立官网 `/projects/guangxuan/`（`blog/layout/project-guangxuan.pug`、`blog/source/projects/guangxuan/index.md`、独立 `blog/source/css/guangxuan-site.css` 与 `blog/source/js/guangxuan-site.js`）及对应截图/封面/图标资源，并在 `blog/source/_data/projects.yml` 置顶项目卡。官网无第三方依赖：响应式导航、三路推荐分栏、偏好演示冷暖切换与 28 张样本学习模拟、原片边界说明、下载与 SHA-256 校验入口；配色、字体和交互仅作用于新页 `.gx-*`，不改主题。项目新增 YAML 静态源后同步 `studio/archive.json` 为 14 项（9 变更、4 项目、1 友链），`test/space.test.js` 项目计数改 4；`studio/legacy.js` 的日期型项目发布时刻改按当日零点（原为中午，会让当天新项目在公开 Space 接口延迟到中午），既有项目仅时间戳提前 12 小时且已同步基线。验证：`npm test` 82/82、`npm run check:worker`、`COMMENTS_API=https://trhez-studio.pages.dev npm run build`（14 篇/167 文件）均通过；Edge CDP 本地检查官网 8 视口无横向溢出、图片全载、导航/分栏/学习模拟/回滚重置正常，文章桌面与 390 像素移动版正文两图全载且无溢出，项目列表桌面/移动版正常。提交 `2570c80f990c6e5dd3f7465bda50e6e0c4a6d215` 已推送 `origin/main`；GitHub Actions run 53040040194 的 build、deploy 均 success，正式站文章、官网、项目列表、CSS/JS 与全部新图片实测 HTTP 200，官网正文和区块完整。当时 Cloudflare 后台未部署：`npx wrangler whoami` 返回未登录，无可用非交互凭据，因此当时未执行 `npm run deploy`；当时误判该差异不影响项目列表，实际会因旧接口缺少光选而覆盖掉新卡片，已由上条补部署修复。本机 Git HTTPS 经系统本地代理 `http://127.0.0.1:10808` 才推送成功，直接连接曾多次 reset；维护记录另随文档提交推送。

## 0. 开工前先看这五条

1. 仓库 `1TRhez/1TRhez.github.io`。公开站 https://1trhez.github.io/ 由 GitHub Actions 构建 `dist/`。文章唯一正式源是 `main:blog/source/_posts/*.md`。根目录旧 HTML、日期目录、`search.xml` 是切换前静态快照，不要编辑、批量清理或直接发布。不要用旧 `hexo d`、强推、硬重置或恢复整棵旧分支。
2. 管理端 https://trhez-studio.pages.dev/admin/ 是 **Cloudflare Pages 项目 `trhez-studio`**，高级模式 Worker，D1 **`trhez-blog`**，绑定 `DB`。不要操作独立圣诞项目 `1trhez`、`1trhez.pages.dev`、`winter-letters-1trhez`，也不要默认创建新资源、开通计费或切域名。
3. 站长可能正在手机上发布，远端会独立变化。先看工作树，再 fetch、比较，能快进且不干扰用户改动才 pull。不要 `git add .`、覆盖草稿、上传私有稿件或擅自提交本地资料。只写文档不代表获准上线；生产写入、推送、迁移、删除和密钥变更需在本次授权内。
4. 不输出、索要或提交令牌、Cookie、回调码、密钥、D1 备份或完整访客 IP。不把真实数据复制进测试。`.review/` 可能含旧私有文件，不要整包提交。`setup-turnstile.cmd` 会修改生产配置并部署，不是检查命令。
5. [原方案](./博客后台与留言功能方案.md) 是设计意向，[上线指南](./上线指南.md) 是历史开通记录，不要照着重复初始化。后者关于迁移数量、预览引擎、站长标识及待配置项目的部分已过时。D1 现已应用到 0012（0007 为普通留言的完整 IP、浏览器与设备字段；0008 为文章阅读量；0009 为评论点赞/点踩；0010 为每日统计；0011 为个人空间；0012 为留言网站字段，均已远程应用）、Marked + DOMPurify、站长可直接留言及回复，已配置 Turnstile，另有独立 `CAP_DB` 的 Cap 验证，图片默认 D1，R2 未启用。

## 1. 定位修改与上线范围

| 需求 | 先读 / 修改 | 发布端 |
|---|---|---|
| 文章正文、时间、标题、标签 | `blog/source/_posts/`；保留未知 front matter、旧 date 和 slug | GitHub |
| 文章正文图片排版 | `blog/source/css/appearance.css` 的 `#post > #article-container img`；相邻图片分组用根 `article-image-rows.cjs` + `blog/scripts/article-image-rows.js`；`test/image-layout.test.js`、`test/build-site.test.js` | GitHub |
| 博客配置、列表、主题、项目 | `blog/_config.yml`、`blog/_config.hexo-theme-butterfly-dev.yml`、`blog/themes/hexo-theme-butterfly-dev/`、`blog/scripts/`、`blog/layout/`、`blog/source/_data/projects.yml` | GitHub |
| 构建、评论脚本挂载、发布目录 | `build-site.mjs`、`.github/workflows/pages.yml` | GitHub |
| 访客界面、回复折叠、撤回、验证、月球头像 | 根 `comments.js`（样式也在此）；`/moon.ico` 来自主题 `source/moon.ico` | GitHub |
| 后台结构、样式、桌面图标 | `studio/public/admin/` 下 `index.html`、`studio.css`、`app.webmanifest`、图标 | Cloudflare |
| 自动保存、列表、审核、发稿与状态 | `studio/public/admin/studio.js` 的 `save`、`load`、`commentCard`、`watch` 和按钮处理器 | Cloudflare |
| 工具栏、移动键盘、图片压缩、大纲 | `studio/public/admin/writer.js`；Markdown-it 仍用于大纲 | Cloudflare |
| 预览 HTML、样式许可 | `studio/preview.js` → 生成 `studio/public/vendor/preview.js`；`writer.js` 挂载节点 | Cloudflare |
| 中文加粗、Markdown 引擎同步 | 根 `cjk-strong.cjs` 同时由 `blog/scripts/cjk-strong.js`、`studio/preview.js` 引入。根与 blog 有独立锁文件 | 两端 |
| 登录、路由、请求上限、图片 | `studio/auth.js`、`studio/worker.js`、`studio/http.js`、`studio/public/_routes.json`、`studio/public/_headers` | Cloudflare |
| GitHub API、草稿、发布冲突 | `studio/posts.js`，与前端字段、状态及 `pages.yml` 文件名联动 | Cloudflare |
| 留言接口与审核 | `studio/comments.js`（不是根同名文件），必要时 `studio/migrations/`；改响应要查两个客户端 | Cloudflare，按需 D1 + GitHub |
| 绑定、命令、依赖 | `wrangler.toml`、根 `package.json` / `package-lock.json`、`blog/package.json` / `blog/package-lock.json` | 按依赖使用端 |

**不要手改生成物**：`dist/`、`blog/public/`、`blog/db.json`、`studio/public/_worker.js`、`studio/public/vendor/`。Cloudflare 上传整个 `studio/public/`，即使未跟踪文件也可能被上传。部署前检查目录；`npm run deploy` 带 `--commit-dirty=true`，不会替你拦住脏工作树。

### 空间、动态与阅读体验（长期保留）

- `studio/legacy.js` 抽取旧九版日志、四项目、一友链，`studio/archive.json` 为 Worker 内置基线，测试比对两者；`studio/space.js` 通过 D1 space_entries 同 ID 覆盖基线（首次操作版本 1→2），公开列表须 `archive=1`，未公开、回收站 `trash:类型` 也会遮蔽旧条目。还原默认私密。旧静态 HTML 仍是离线/接口异常降级内容，移除并不抹除历史或独立详情页。后台管理优先，不要单独改 YAML/旧日志，否则需同步基线。近况、外观现支持多条，最新到期公开项生效，编辑留私密快照。`studio/library.js` 只管理图片元数据和库内显隐，不释放容量、不失效原链接。
- `studio/public/admin/changelog.js` 在构建时复制给公开站，与预览共用。`blog/source/js/space.js` 将公开记录渲染到原时间线和两种原生网格，`blog/source/js/discover.js` 搜索同步动态项目，`blog/source/js/status.js` 处理桌面、移动抽屉头像与时间，保留月亮彩蛋。
- 公开站：`build-site.mjs` 接入 `blog/source/js/` 下 reader、discover、series、offline、luna、space；`blog/scripts/series.js` 生成专栏，`blog/scripts/rss.js` 生成 RSS 与离线文字版，书架 `/offline/`；独立 Spark Harness 不注入博客控件。收藏、阅读进度按浏览器保存。友链申请走 `/friends/` 待审，不公开原文；片刻留言键 `/moments/<uuid>/`，公开详情为 `/moments/?id=<uuid>`。
- Studio：概览 `studio/dashboard.js` 统计从迁移起新增的每日数据，不追溯；通知需保持页面打开。历史恢复 `studio/history.js`、`studio/public/admin/history.js` 结合 Git 与本机未加密快照，恢复成新草稿。可视化为分块编辑源码，公式在 `studio/preview.js` 独立净化。空间 `studio/space.js` 和前后台 `space.js` 负责片刻、相册、近况、友链、项目、日志与外观；默认私密，图片链接仍公开，占用原 D1 配额。空间项目与友链是动态增补，原静态内容仍用 YAML 管理。未做年度报告。真实手机、站长登录后的生产写入需日常使用确认。

## 2. 本地检查（Windows PowerShell，仓库根目录）

```powershell
pwd
# 仅当系统找不到 git 时
$env:Path = "$env:LOCALAPPDATA\Programs\MinGit\cmd;$env:Path"
git status -sb
git branch --show-current
git log -3 --oneline
git fetch origin
git log --oneline --left-right HEAD...origin/main
# 确认在 main、没有冲突且需要同步后：
git pull --ff-only origin main
```

Node.js 24。新机器或锁文件变动后安装对应依赖；`npm ci` 会重装依赖，不要干扰正在运行的部署。不要随便更新主题 / 锁文件。

```powershell
npm ci
npm ci --prefix blog --registry=https://registry.npmjs.org --replace-registry-host=always
npm test
npm run check:worker
# 需要本地检查完整博客时，在专用终端设置，以下只构建，不上传
$env:COMMENTS_API = 'https://trhez-studio.pages.dev'
npm run build
```

`npm run build` 清理再生成 `blog/public`、`dist`；确认是本项目的生成目录。未设置 `COMMENTS_API` 的本地构建不挂留言；Actions 默认挂正式接口。仅允许 HTTPS origin 或 `off`，本地地址不能靠放宽生产 CORS 来联调。`npm run dev` 是本地 Pages 开发，不提供免登录；无需为跑测试拉取真实凭据。GitHub CI 只装 `blog/` 依赖，根构站脚本和共享模块不得暗依赖根 `node_modules`。当前 CI 不代跑根测试。

### 验收矩阵

- `node --test test/build-site.test.js`：隔离临时目录构建两遍；日期、中文强调、首页、搜索、标签、项目页、留言开关、删除残留。引入新根文件须同步测试复制清单。
- `node --test test/studio.test.js`：Miniflare + 模拟 GitHub、D1/R2；登录、图片、正式稿与草稿、权限、空请求等。
- `node --test test/comments.test.js test/avatar.test.js`：留言 SQL、审核、限流、匿名撤回、站长与访客头像。
- `node --test test/preview.test.js`：原更新日志、引号加粗、代码、过滤。测试读真实 `My-First-Blog.md`；若日后改版，先确认是否应改为固定样例。测试不是手机真机、真实 OAuth 或生产 Turnstile 验收。
- 发版前 `git diff --check`，逐个暂存本次文件，再看 `git diff --cached --stat`、`git diff --cached --check` 和实际补丁，必要时完整 `npm test`。不要为测试发真实文章、删真实留言或导出生产数据。

## 3. 必须保持的行为

**权限和接口**：`_routes.json` 只把 `/`、`/auth/*`、`/api/*`、`/media/*` 交给 Worker。`/auth/status` 只说明配置就绪；`/auth/login`、`/auth/callback` 用 GitHub OAuth、state、PKCE 和数字账号 ID 判定站长。D1 存会话摘要，约一周过期。`/api/admin/*` 必须 `requireOwner`，写请求校验同源。`/api/comments` 是面向 `BLOG_ORIGIN` 的公开跨域 API，Origin 不是身份凭据。不要用通配 CORS；保留请求大小限制和空 DELETE / logout 兼容。

**存储和并发**：`drafts` 的 `id + version` 防止跨设备覆盖；GitHub 文件 `sha` 用于修改 / 删除；`commit` 用于查 Actions，三者不能互换。发布先存草稿，再提交 Git，成功后按版本移除旧草稿，构建状态另查。409 不可盲重试；另存副本会清空旧稿关联，直接发布将创建新文章。确认保留原链接时把差异合回最新原稿。删除需 `confirm === slug` 和有效 SHA。文章路径是留言关联键，改名、时区、永久链接时须同时设计旧地址跳转和留言归属。删除 Markdown 不会级联清理 D1 或 Git 历史。

**预览与图片**：只插入净化后的片段，保留标签和 CSS 白名单；不能把原 HTML 直接塞进管理端。预览不是完整 Hexo 模板；公式、主题插件、原始 HTML 的最终表现以构建为准。访客留言只能按纯文本输出。图片由浏览器重编码为 WebP/JPEG；D1 限单张 512 KiB、总计 100 MiB。`/media/` 链接公开，删除草稿不删图。可选 R2 `IMAGES` 有读旧图回退，不能丢掉旧域名和 D1。

**文章图片并排**：Hexo `after_post_render` 经根 `article-image-rows.cjs` 只给同一父节点内连续的 `img` 串联加 `span.article-image-row`（两个 `img` 之间只容空白或注释）；不得改写 `src`、尺寸/alt、正文文字或已有行的结构，重复渲染须幂等，单图/文字隔开/不同块/代码样例不动。`appearance.css` 的 flex 增强必须有 `@supports (display: flex)`，允许换行、整行居中、行间 `row-gap:20px`，末尾 `margin-bottom:20px` 与原先段落节奏一致；每图横向 5px 间距，继续服从 `max-width`/`max-height` 与数字 width 上限，不得为并排放大或拉伸。根 `article-image-rows.cjs` 是新增根文件，`.github` CI 无根依赖，`test/build-site.test.js` 的临时复制清单须保留它。

**留言**：客户端 `comments.js` 处理展示，服务端 `studio/comments.js` 决定身份和权限。访客 1–24 昵称，1–2000 正文，超两条链接拒绝，有链接、疑似广告或冒用站主进 `pending`。Turnstile 校验 hostname 与 action `comment`。同一限流键 30 秒 1 条、小时最多 10 条（按保留记录）；同一 SQL 检查父留言可见、同文章及限流。普通访客留言的 `ip` 字段保存完整 IP，`browser`/`device` 保存由 `User-Agent` 解析出的标签（不保存原始 UA），`location` 保存 `request.cf.region || request.cf.country`；`ip_hash` 仍用于限流和撤回。**`/api/comments` 公开响应只返回 `location`、`browser`、`device`，绝不返回 `ip`、`legacyIp` 或 `ip_hash`；完整 IP 只在 `/api/admin/*`（`requireOwner`）返回并供站长后台显示。** `list()` 用 `regionOnly()` 把旧版 `mask · 地区` 的 `location` 归一到地区（纯 mask 归为空），公开和后台显示归一后的属地；后台另用 `legacyMask()` 显示旧版脱敏前缀（旧记录完整 IP 不可恢复）。前台显示 `IP属地：…` 及浏览器、设备图标（旧记录无这两项）；后台 `commentCard()` 显示 IP属地、完整 IP/旧记录前缀/未记录、浏览器、设备、时间。按 ID 倒序每页 30，线程基于已加载集合重组。`is_owner` 是站长独立留言，`reply` 是原记录附带的站长回复，`parent_id` 是独立子留言。撤回只适用于同路径同凭证最新且未满 120 秒的普通留言；清空内容及附带 `reply`，同时清空 `ip`/`browser`/`device`，保留隐藏限流记录和独立子留言。勿将其描述成用户账号或彻底物理删除。**匿名点赞/点踩**：`POST /api/comments` 传 `{action:'react', path, id, value}`（`value` 1=赞、-1=踩、0=取消），无需登录、Turnstile 或 Cap；目标须是同路径、已批准、未撤回的普通留言（不含问答）。`comment_reactions` 以 `(comment_id, ip_hash)` 为主键，`ip_hash = fingerprint(env.IP_SECRET, 'reaction:' + ip.key)`，不保存原始 IP/UA；每个 IP 对每条留言始终最多一票，可取消或直接改票：赞/踩首次 201，同票重放 200 幂等，`value: 0` 删除该票并返回 200（重复取消也幂等），赞与踩互改为 200 更新同一行、不产生第二票；非法 400，目标不可见或错路径 404。`list()` 为公开普通留言附加 `likes`、`dislikes`、`reaction`（当前 IP 的选择 0/1/-1；后台不附加）；前台在元信息行显示两个 SVG 胶囊按钮与计数（选中态 `aria-pressed=true`，`aria-label` 改为「取消点赞，当前 N 个赞」/「取消点踩，当前 N 个踩」），按钮不设 `title`、不显示任何悬浮限制提示；点击已选按钮发送 0 取消，点击另一项发送相反值直接改票，仅请求进行中禁用按钮，无 siteKey/Cap 也可用；`recallComment()` 与后台 DELETE 会清理该留言的 reactions。不要输出完整访客 IP、原始 UA 或 D1 备份内容。

## 4. 生产操作手册（仅在获授权后）

- **GitHub**：明确暂存 → 审核 → 提交 → `git push origin main`。被拒先查新稿，不强推。进入 [Actions](https://github.com/1TRhez/1TRhez.github.io/actions/workflows/pages.yml) 核对目标 commit 的 build 和 deploy，再查正式页面、搜索和脚本响应。不要改成发布仓库根目录。
- **Cloudflare**：核对 Wrangler 登录账号及 `wrangler.toml`，`npm run deploy`。Git push 不会替你部署后台，此命令也不替你推 Git。用正式域名查 `/admin/`、`/auth/status`、改过的 JS 文件和 `/media/`；预览域名成功不能替代正式域名验证。两端改接口时，先向后兼容服务端，再发客户端，考虑旧缓存。
- **D1**：已应用 0001 会话/草稿，0002 留言，0003 图片，0004 站长，0005 父留言，0006 撤回，0007 评论元数据（`ip`、`browser`、`device`，旧记录新列为空），0008 文章阅读量（`studio/migrations/0008_article_views.sql`，主库 `DB`，非 `CAP_DB`），0009 评论点赞/点踩（`studio/migrations/0009_comment_reactions.sql`，表 `comment_reactions(comment_id, ip_hash, value, created_ms)`，主键 `(comment_id, ip_hash)`；2026-12-24 先私有导出备份到 `%LOCALAPPDATA%\trhez-private-backups\pre-0009-20261224-211733\trhez-blog.sql`，再远程应用，复查无待迁移项）。此后又已应用 0010_daily_views、0011_space、0012_comment_website，当前无待迁移项。不要重写历史迁移。新增按顺序创建 SQL，在隔离环境验证并更新测试初始化。先安排私有备份并确认恢复路径，再检查 `npx wrangler d1 migrations list trhez-blog --remote`，确认目标和待执行项后才可 `npx wrangler d1 migrations apply trhez-blog --remote`。远端迁移可能短暂停用数据库。优先增量兼容，删字段另排窗口。
- **配置**：`wrangler.toml` 放非秘密标识。Pages 绑定 `GITHUB_CLIENT_SECRET`（OAuth）、`GITHUB_TOKEN`（单仓库 Contents 读写、Actions 只读）、`IP_SECRET`（限流和撤回摘要）、`TURNSTILE_SITE_KEY`（展示公钥）、`TURNSTILE_SECRET`（服务端校验）。不重新生成已配置值。轮换由站长通过本机私密提示或控制台执行，再部署并验证。轮换 `IP_SECRET` 会影响历史限流匹配和尚有效的撤回凭证。

只读冒烟示例，不打印真实留言：

```powershell
$base = 'https://trhez-studio.pages.dev'
(Invoke-RestMethod "$base/auth/status").ready
$r = Invoke-RestMethod "$base/api/comments?path=/2026/12/20/guangxuan/" -Headers @{Origin='https://1trhez.github.io'}
@{ count = @($r.items).Count; configured = [bool]$r.siteKey }
```

## 5. 故障和恢复

| 症状 | 先确认 | 不要做 |
|---|---|---|
| 登录成功却不能发文 | OAuth 与 PAT 分开；核对 PAT 有效期、目标仓库、分支规则、Actions 读取权限 | 把 PAT 放进浏览器或发到聊天 |
| 发布超时、提示草稿未清理 | 看仓库提交和工作流；已提交只处理残留草稿 | 再点一次发布 |
| 预览空白、工具栏失效 | 查模块及 `vendor/preview.js` 返回类型、CSP、构建产物 | 关掉净化或只改生成包 |
| 留言区不见/403/429 | 依次查页面挂载、API Origin、site key、Turnstile 主机名和限流 | 把后台域名当公开博客来源 |
| 老文章图片失效 | 区分静态 `/Blogimg/` 与后台 `/media/`，查路径、域名和绑定 | 为修链接清空图片库 |
| 新旧表现混杂 | 核对 Git SHA、Pages 正式项目、缓存、两端发布时间 | 只看一次命令退出码就宣布上线 |

紧急隐藏前台留言可设置 Actions 变量 `COMMENTS_API=off` 并重新构建；**不等于关闭 API**。回滚优先只撤销问题补丁并重新部署相应端；保留之后发的文章。`backup/static-20261223` 是本地旧静态快照，不包含后续新稿、接口或数据库。Git 回滚不会回滚 D1。D1 私有导出含敏感草稿、会话摘要与图像，使用隔离库恢复演练，R2 若启用需另备。交付时分清本地、已提交、已推送、已上线、已验证以及未验证事项；更新本文基线与变更说明。

## 变更记录

- **2027-01-01 光选开源文章与项目官网**：新增 2027-01-01 开源文章及 Windows Beta 2 下载/校验说明，独立响应式产品页上线并添加项目卡、封面与演示资源；`archive.json`/`legacy.js` 同步第四个静态项目并将日期型项目发布时刻改为本地零点。82 项测试、Worker 检查、正式构建及本地 Edge 桌面/移动验收通过；提交 `2570c80` 已推送 main，GitHub Pages 的 Actions build/deploy 成功，静态站资源与内容已核验；Cloudflare 后台因本机 Wrangler 未登录而未部署，后续登录后执行 `npm run deploy` 同步。
