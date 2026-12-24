# 创意看板 · 动态网页版（Vercel 自定义域名 / GitHub Pages 静态托管）

创意部门产出看板：图表为纯内联 SVG、零 CDN、无需自建后端，**导入的表格数据直连写入 Supabase**。上传到 GitHub 仓库并开启 Pages 后，直接用链接打开就能交互使用；也可以双击 `index.html` 本地打开。

**界面与本机 `http://localhost:8501/` 对齐**：顶栏三个页签卡片 + 居中「创意看板」+ 右上「☰ 面板」下拉；面板里放数据管理与系统页面。表格导入、明细修正、Excel/CSV 导出、AI 自动归类、系统设置都在网页版里可用。

- 正式地址：<https://umvqmqk.cn/>（Vercel 自定义域名，配置见 [三点五](#三五部署到自定义域名-umvqmqkcn--vercel--supabase)）
- GitHub Pages 备份：<https://just-younth-life.github.io/ai-ecommerce/creative-dashboard/>
- 云端数据：`ck_tasks`（任务明细）/ `ck_batches`（导入批次）/ `ck_state`（共享状态），见 [Supabase 云端数据](#二点五supabase-云端数据)
- 浏览器：Chrome / Edge / Safari / Firefox 近两年版本；手机可看，拖拽与复杂交互建议在电脑上

---

## 一、目录结构（按类别分好）

```
creative-dashboard/
├── index.html                    # 站点入口（单页应用，hash 路由，见下方页面清单）
├── .nojekyll                     # 告诉 GitHub Pages 不要用 Jekyll 处理，避免构建异常
├── .gitignore
├── README.md                     # 本说明
├── vercel.json                   # Vercel 静态部署配置（跳过构建、cleanUrls、缓存头）
├── supabase/
│   └── schema.sql                 # 建表 + RLS 脚本（在 Supabase SQL Editor 执行一次）
└── assets/
    ├── css/
    │   ├── base.css              # 变量、顶栏/面板导航、通用控件、表格、弹窗
    │   ├── pages.css             # 人员抽屉、任务进度
    │   ├── data.css              # 原始明细 / AI 归类 / 系统设置
    │   └── report.css            # 报表页样式 + 打印 / 另存 PDF 样式
    ├── js/
    │   ├── core.js               # 工具、数据层（云端/导入/修正/状态覆盖）、词典解析规则、筛选
    │   ├── supabase-config.js    # Supabase URL / publishable key / 表名（公开密钥，可放前端）
    │   ├── supabase.js           # PostgREST 云同步层：探测、分页拉取、批量 upsert、批次删除、共享状态
    │   ├── charts.js             # 内联 SVG 图表：折线 / 环形 / 堆叠条 / 时长散点 / 分组柱 / 桑基 / 热力
    │   ├── export.js             # CSV、多 Sheet Excel（纯前端生成 .xlsx）、独立网页版报表
    │   ├── importer.js           # 纯前端 xlsx（ZIP+XML 解压）与 CSV 解析
    │   ├── cockpit.js            # 数据总览
    │   ├── people.js             # 人员×品牌渠道 + 侧边抽屉三级下钻
    │   ├── kanban.js             # 任务进度（改状态 / 拖拽分流）
    │   ├── report.js             # 报表导出（动态筛选、视图切换、导出）
    │   ├── rawdata.js            # 原始明细 / 导入（三 Tab、明细修正、批次、导出）
    │   ├── classify.js           # AI 自动归类（待归类项 / 本地批量归类 / 学习词典）
    │   ├── settings.js           # 系统设置（云端连接、阈值、数据源、恢复、词典说明）
    │   ├── server.js             # 可选：本地 Node 零依赖服务（http://localhost:3000 离线备用）
    │   ├── package.json          # 本地服务的启动脚本
    │   └── app.js                # 启动、路由、面板下拉、分段控件、云端状态提示条
    └── data/
        ├── tasks.js              # 840 条任务数据 + 元信息（由 build_site.py 生成）
        └── dict.js               # 与 engine.py 同源的维度词典 / 规则（由 build_site.py 生成）
```

页面路由：顶栏 `#/cockpit` `#/people` `#/kanban`；面板下拉 `#/report` `#/rawdata` `#/classify` `#/settings`。

---

## 二、怎么上传到 GitHub 并用链接打开

1. 新建仓库，建议用**英文小写名**，例如 `creative-dashboard`（中文名也能用，但链接会被 URL 编码）。
2. 把本目录**里面的全部内容**（不是外层文件夹）上传到仓库根目录，保持 `index.html` 与 `assets/` 同级。
   - 网页端：仓库页 → **Add file** → **Upload files** → 把文件拖进去 → Commit。
   - 命令行：
     ```bash
     git init
     git add .
     git commit -m "creative dashboard"
     git branch -M main
     git remote add origin https://github.com/你的用户名/creative-dashboard.git
     git push -u origin main
     ```
3. 仓库页 → **Settings** → **Pages** → Build and deployment：
   - Source 选 **Deploy from a branch**
   - Branch 选 `main`，目录选 `/ (root)`，点 **Save**
4. 等 1～2 分钟，打开：

   ```
   https://你的用户名.github.io/creative-dashboard/
   ```

免费账号的仓库需要是 **Public** 才能开 Pages；Private 仓库要 Pro 套餐。**仓库是 Public 时，数据文件 `assets/data/tasks.js` 任何人可见**——如果含敏感数据，请用 Private 仓库或只在本机使用。

### Gitee Pages（备选）

1. 新建仓库，上传同样内容。
2. 仓库页 → **服务** → **Gitee Pages** → 选 `main` 分支 → 部署。
3. 打开 `https://gitee.com/你的用户名/creative-dashboard`。首次部署通常需要实名认证与人工审核。

---

## 二点五、Supabase 云端数据（导入表格后数据存这里）

网页不经过任何自建后端，直接用 `fetch` 调 Supabase 的 PostgREST 接口读写。环境变量对应关系：

| 环境变量 | 前端配置 |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL=https://ybwwdogsduxizahjggtr.supabase.co` | `assets/js/supabase-config.js` → `url` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...` | `assets/js/supabase-config.js` → `key` |

### 首次启用（只需一次）

1. 打开 [SQL Editor 直达链接](https://supabase.com/dashboard/project/ybwwdogsduxizahjggtr/sql/new)（或控制台 → 左侧 **SQL Editor** → **New query**）。
2. 粘贴 `supabase/schema.sql` 的全部内容，点 **Run**（也可在页面顶部提示条点【复制建表 SQL】）。
3. 刷新页面，顶部出现绿色「☁ Supabase 已连接」即成功；此后导入的表格会直接写进云端表。

> 建表只能用 SQL Editor 或 Management API（个人访问令牌 PAT），**不能用 `sb_secret_...` 密钥代替**：secret key 是数据面的 `service_role` 密钥，可读写数据、绕过 RLS，但 PostgREST 不提供 DDL 接口，`api.supabase.com` 也不接受它（返回 `JWT could not be decoded`）。

### 表结构

| 表 | 用途 | 主要列 |
| --- | --- | --- |
| `public.ck_tasks` | 任务明细（**导入的表格数据存这里**） | `id`、`owner`、`product`、`status`、`brand_label`、`channel_label`、`spec`、`pack`、`kind`、`import_batch`、`payload`(完整行 jsonb) 等 |
| `public.ck_batches` | 导入批次 | `id`、`time`、`files`、`total`、`added`、`duplicates`、`meta` |
| `public.ck_state` | 共享状态（跨设备） | `key` = `overrides` / `edits` / `learn` / **`settings`**（`{"threshold": 7}`），`value` = jsonb |

### 数据流

```
导入 Excel/CSV → CK.importRows（本地即时生效）
              → CK.SB.pushImport → POST /rest/v1/ck_tasks（按 id upsert，每批 200 条）
                                → POST /rest/v1/ck_batches（批次记录）
打开页面      → CK.SB.boot → GET /rest/v1/ck_tasks（分页 1000 条）
                          → GET /rest/v1/ck_batches、/ck_state → CK.applyRemote → 全站刷新
改状态/修正   → CK.SB.scheduleState → /rest/v1/ck_state（600ms 节流）
改交付阈值   → CK.setThreshold → localStorage + scheduleState("settings", {threshold})
              → 写入 ck_state 的 settings 键，其他设备 boot() 时回填
删除批次     → DELETE /rest/v1/ck_tasks?import_batch=eq.xxx + /ck_batches?id=eq.xxx
```

本地 localStorage 仍保留一份副本作为离线兜底；云端未连接时导入依然可用，系统设置里有【把本地数据推送到云端】补传。

### 安全边界（重要）

`sb_publishable_...` 是**公开密钥**，本来就要放在前端；真正的数据边界由 RLS 决定。当前 `schema.sql` 给 `anon` 开了 `for all ... using (true)`，意味着**任何拿到页面地址的人都能读写这三张表**。若用于真实生产：

- 收紧 RLS：只允许 `select` / `insert`，禁用 `delete` / `update`；或按 `import_batch` 限制。
- 或引入 Supabase Auth 登录，再写 `to authenticated` 的策略。
- 或把写操作移到 Edge Function，用 `service_role` 密钥在服务端校验。
- 不要改动 `supabase-config.js` 里的密钥为 `service_role` / `secret` 密钥。

**关于 `sb_secret_...`（secret key）**：它等价于数据库管理员权限，任何拿到它的人都能绕过 RLS 读写、删除三张表的全部数据。GitHub Pages 是公开静态站，前端源码人人可见，所以：

- 前端只用 `sb_publishable_...`；secret key **绝不写进 `assets/` 下任何文件、不提交到仓库、不写进 ZIP**。
- 本机运维可用工作区根目录的 `supabase_admin.py`（密钥放在同级 `.supabase_secret` 或环境变量 `SUPABASE_SECRET_KEY`）：
  - `python supabase_admin.py verify` — 检测密钥与三表状态、行数；
  - `python supabase_admin.py push-builtin` — 建表后把 840 条内置快照写入云端；
  - `python supabase_admin.py ddl` — 提供 `SUPABASE_ACCESS_TOKEN`（PAT，需 `database_migrations_write` 权限）时通过迁移端点自动建表。注意 `/database/query` 固定连接只读用户，不能用来执行 DDL。
- 一旦怀疑密钥泄露，到控制台 **Project Settings → API Keys** 里 rotate。

### 页面上的入口

- 顶部绿色/橙色提示条：连接状态、【重新检测】、【复制建表 SQL】（表未建时出现）。
- 「☰ 面板 → 系统设置」：测试连接、从云端重新载入、把本地数据推送到云端、复制建表 SQL。
- 「☰ 面板 → 原始明细 / 导入 → 导入批次」：云端同步状态、测试连接、复制建表 SQL。

---

## 三、页面上能做什么（动态功能）

### 数据总览
- 全局筛选：起止日期、部门、人员（多选）；口径 = 创建日期或完成日期落在区间内。
- 指标分组（任务情况 / 品类 / 效率）、趋势粒度（日/周/月/季/年）、占比维度（渠道/品类/对接人/任务类型/规格/包装形式）。
- 两段式交互：点图表只「选中」，点选中条上的「查看明细」才弹明细表；空白维度显式标为「未标注XX」并计入占比。

### 人员×品牌渠道
- 点执行人（或对接关系任意一行）打开右侧**侧边抽屉**，不占用主页面。
- 抽屉三个 Tab：**【品牌概览】【阻塞风险明细】【全量明细清单】**，默认【品牌概览】。
- 第 1 层品牌汇总（名称 / 任务总量 / 阻塞数量 / 完成率）→ 点品牌进入品类列表（前 30 个 + 搜索 + 显示全部）→ 点品类进入规格 × 包装形式组合；所有下级默认收起。
- 风险标色：**橙底 = 阻塞数量 > 0**；**红底 = 完成率 < 60% 且任务量 ≥ 3**；「未标注品类」固定排最后一行灰底。
- 规格 / 渠道 / 包装 / 对接人 / 任务类型等次要信息收在每行【详情】浮层。
- 【阻塞风险明细】默认只显示阻塞任务（可取消勾选看全部，阻塞优先）；每个 Tab 右上角【导出当前明细】现场生成 CSV。

### 任务进度（可改状态，跨页联动）
- 紧凑清单 / 拖拽分流 / 卡片三种视图；紧凑清单用状态下拉改状态，拖拽分流把卡片拖到另一列即改状态。
- 状态修改即时生效，并同步影响总览、人员、报表的口径；标记「已完成」会写入今天为完成日期并重算时长。
- 修改先写当前浏览器 localStorage（刷新后仍在），再节流同步到 `ck_state` 供其他设备读取；页面顶部黄色条可查看修改条数并一键「恢复原始数据」。

### 报表导出（对齐本地 `http://localhost:8501/reports`）
- 独立统计区间：快捷区间（自定义 / 近7天 / 近30天 / 本月 / 上月 / 本季 / 本年）+ 自定义起止日期，不受页面顶部筛选影响。
- 核心产出卡片：**完成量** + **新老品结构**合并卡；人力 / 品类 / 工作量 / 时长缺失收进折叠组；**交付时效阈值可调**（1~90 天，默认 7，自动记住）；**平均交付时长风险卡**（绿 = 达标、黄 = 超阈值、红 = 超 1.5 倍）。
- 平均时长口径：**已完成任务总耗时 ÷ 已完成任务数**（缺时长的任务计入分母，并单列「时长缺失」）。
- 四个板块均可切视图：
  1. **按人员汇总**：图表 = 新品/老品堆叠横条 + 该行上的时长散点（圆点新品、菱形老品、红色虚线 = 阈值，不再跨人连线）；明细 = 人员汇总表；两者都要。
  2. **品类 × 渠道**：热力图 / 分组柱状图 / 桑基图 / 明细矩阵 / 两者都要。
  3. **任务类型分布**：环形图 + 横向条形 / 明细表格 / 两者都要。
  4. **在办 / 阻塞**：状态构成环形图 + 按执行人堆叠横条 / 明细清单（阻塞在前，带原因）/ 两者都要。
- **五、完成明细**：搜索、每页 20/50/100/200 条、分页、按当前筛选导出 CSV。
- **导出**：
  - 【打印 / 另存为 PDF】：调用浏览器打印，目标选「另存为 PDF」；打印时自动隐藏导航与控件、展开折叠组、保留图表颜色。
  - 【导出网页版 HTML】：导出当前视图的独立 HTML 文件（内联样式与 SVG 图表），双击即可打开/转发/再打印。
  - 【导出 Excel（多表）】：纯前端生成 `.xlsx`，含 概况 / 人员汇总 / 品类×渠道 / 任务类型 / 在办阻塞 / 完成明细 六个 Sheet。
  - 【导出完成明细 CSV】：带 BOM 的 UTF-8 CSV，Excel 直接打开不乱码。

### 原始明细 / 导入（补齐表格导入导出）
- 三个 Tab：**导入 Excel**、**数据明细**、**导入批次**，与工作台「原始明细 / 导入」页一致。
- **导入 Excel / CSV**：选择 `.xlsx` / `.csv`，纯前端解析（ZIP + OOXML，`DecompressionStream` 解压；CSV 自动识别 UTF-8 / GBK）；一张 sheet = 一个执行人，「对接部门／负责人」列 = 对接人；列名按别名匹配，合并单元格日期向下填充。
- 显示**识别结果**（工作表 / 识别负责人 / 部门 / 有效行数 / 表头）、选项（以工作表名作为负责人、部门、默认年份、追加 / 替换）、**预览第一张工作表**、**确认导入**；按「执行人 + 产品 + 日期 + 对接人」去重，跳过重复行。
- 导入后全站立即生效（总览 / 人员 / 任务进度 / 报表一起变），同时写入 Supabase `ck_tasks` / `ck_batches`；本机 localStorage 保留一份副本。
- **部门与人员选项自动扩展**：每张工作表按自己的标题 / 文件名 / 产品名分别识别部门（不再用整批出现最多的部门覆盖），工作表名不是人名时（CSV / 汇总表）从「对接部门／负责人」列解析人名；导入后全局筛选的部门、人员 chips 与日期区间立即刷新。导入页「本批任务所属部门」下拉会合并词典、已有数据与本批识别到的部门。
- **数据明细**：13 个字段可直接编辑、搜索、分页、保存修正；导出【明细 Excel】【全量工作簿（按人员分 sheet）】【明细 CSV】。
- **导入批次**：查看批次号、来源文件、条数、时间、云端同步状态，可删除该批次（云端同步删除）；一键清空全部本地数据。

### AI 自动归类
- **待归类项** → **本地批量归类**（与工作台同源词典，离线可用，只覆盖识别为具体值的字段，确认后写入本地修正）→ **人工确认学习**（关键词 → 维度值规则，越用越准）。
- 大模型归类需要密钥与后端，公开 Pages 版不提供；页面内已如实说明。

### 系统设置
- Supabase 云端连接卡片（测试连接 / 从云端重新载入 / 把本地数据推送到云端 / 复制建表 SQL）、**交付时效阈值（存云端 `ck_state.settings`，跨设备共享；带「立即同步到云端」按钮）**、数据源与修改统计、导入方式切换、清空明细修正 / 状态修改 / 清空全部数据、维度词典说明。

---

## 三点五、部署到自定义域名 `umvqmqk.cn` + Vercel + Supabase

**目标**：`https://umvqmqk.cn/` 根路径直接打开看板，导入的表格写入 Supabase `ck_tasks`。

**当前仓库结构**：28 个文件在 `Just-younth-life/ai-ecommerce` 的 **`creative-dashboard/` 子目录**，所以 Pages 地址是 `https://just-younth-life.github.io/ai-ecommerce/creative-dashboard/`；Vercel 的 Root Directory 必须填 `creative-dashboard`。

**必须保证 `assets/` 目录完整**：`index.html` 引用 `assets/js/*.js` 与 `assets/css/*.css`。上一次上传曾把 13 个文件**平铺**到仓库根目录（`assets/` 丢失），导致脚本 404 白屏——整体打包上传时要先把 zip 解压成 `creative-dashboard/` 文件夹，再把**整个文件夹**拖进仓库根目录的 Upload files。正确结构：`assets/js/` 16 个、`assets/css/` 4 个、`assets/data/` 2 个。上传后页面顶部应出现「☁ Supabase 已连接」。

### 第 1 步：把文件推到 GitHub

会话内的 GitHub 连接器是**只读 GitHub App**（`push_files` / `create_or_update_file` 均返回 `403 Resource not accessible by integration`），本机也无 git 凭据，所以需要 PAT：

1. GitHub → Settings → Developer settings → Personal access tokens → **Tokens (classic) → Generate new token**，勾 `repo`；用 fine-grained token 则授予 `ai-ecommerce` 的 **Contents: read/write**。
2. 在 `D:/创意美工` 下执行（脚本在仓库外层，不在站点目录内）：
   ```bash
   set GITHUB_TOKEN=<token>
   python push_to_github.py           # 预演：列出新增 / 修改的文件
   python push_to_github.py --apply   # 单次 commit 推送
   ```
   脚本走 Git Data API，一次 commit 只提交真正变化的文件（本地算 blob sha 与远端比对）；token 只发往 `api.github.com`，不写进站点目录、ZIP 或任何前端文件。
   替代方案：网页端 **Add file → Upload files** 把解压后的 28 个文件拖进 `creative-dashboard/` 覆盖，注意带上 `.gitignore`、`.nojekyll`、`supabase/`、`vercel.json`。

### 第 2 步：Vercel 新建项目

仓库 `homepage` 已指向 `ai-ecommerce-red.vercel.app`，说明账号下已有 Vercel 项目；**建议另建一个**，避免改变原部署。

<https://vercel.com/new> → Import Git Repository 选 `Just-younth-life/ai-ecommerce`：

| 设置项 | 值 |
| --- | --- |
| Project Name | `creative-dashboard` |
| **Root Directory** | `creative-dashboard` ← 关键：让域名根路径直接是看板 |
| Framework Preset | **Other** |
| Build Command | 留空（`vercel.json` 已设 `buildCommand: null`） |
| Output Directory | `.` 或留空 |
| Install Command | 留空（无依赖） |

点 Deploy 得到 `https://creative-dashboard-xxx.vercel.app`，之后每次 push 自动部署。

**不连 Git 也能先上线**（不需要 GitHub 写权限）：
```bash
set VERCEL_TOKEN=<token>     # https://vercel.com/account/settings/tokens
python deploy_vercel.py check
python deploy_vercel.py deploy
```
脚本用 `POST /v13/deployments` 直接上传本地 28 个文件；`domain` 添加域名，`status` 查验证状态。

#### 用 Vercel CLI 部署（<https://vercel.com/docs/cli/deploying-from-cli>）

CLI 本机可用（`npx --yes vercel@latest`，69.10.0，npm 源 npmmirror）。两条实测结论：

- 文档里的免登录 `vercel deploy --temporary` 在本机被服务端拒绝：`login_required` / "Temporary deployments aren't available for this attempt"，**匿名路径走不通**。
- `vercel login` 在 Windows 中文用户名下会崩（`btoa("惠之源044")` → ByteString error）；用 `NODE_OPTIONS=--require .gh_work/vercel_ascii_fix.cjs` 可绕过，但 device flow 随后 `fetch failed`（本地代理对 `api.vercel.com` 间歇 502）。所以最稳的是**带 token 非交互部署**：

```bash
cd creative-dashboard
set VERCEL_TOKEN=<token>        # https://vercel.com/account/settings/tokens
npx --yes vercel@latest deploy --prod --yes
```

首次部署自动成为 production（文档说明首次无需 `--prod`）；`--yes` 跳过交互。若项目还不存在，补 `--project creative-dashboard --create-if-missing`。后续更新只需 `npx vercel deploy --prod --yes`。域名与校验：

```bash
npx --yes vercel@latest domains add umvqmqk.cn creative-dashboard
npx --yes vercel@latest domains verify umvqmqk.cn
```

CI/CD 场景按文档用 `vercel pull --yes --environment=production` → `vercel build --prod` → `vercel deploy --prebuilt --prod`，并配 `VERCEL_ORG_ID` / `VERCEL_PROJECT_ID`（来自 `vercel link` 生成的 `.vercel/project.json`）。

### 第 3 步：绑定域名 + DNS

1. 项目 → **Settings → Domains** → Add `umvqmqk.cn`（建议同时加 `www.umvqmqk.cn` 并设跳转）。
2. 到域名注册商 DNS 控制台，按 Vercel 给出的确切值配置，通常是：

   | 类型 | 主机记录 | 记录值 |
   | --- | --- | --- |
   | A | `@` | `76.76.21.21` |
   | CNAME | `www` | `cname.vercel-dns.com` |

   以 <https://vercel.com/creative-dashboard/~/domains> 显示为准；`python deploy_vercel.py domain` 会直接调 API 添加并打印 DNS 指引。
3. 生效后 Vercel 自动签发 HTTPS 证书，`https://umvqmqk.cn/` 即可访问。

> `.cn` 域名需已完成实名认证；Vercel 在国内没有备案节点，境内访问速度与稳定性取决于本地网络。若要求国内备案 / CDN 接入，改用下方备选托管。

### 第 4 步：数据库（Supabase，已就绪）

- 项目 `https://ybwwdogsduxizahjggtr.supabase.co`，三表 `ck_tasks` / `ck_batches` / `ck_state` 已建好、RLS 生效（`python supabase_admin.py verify` 可复查）。前端配置在 `assets/js/supabase-config.js`（`url` / `key` / 三张表名）。
- 前端直连 PostgREST，**域名与数据库互不依赖**：换域名不改数据库、不用配 CORS、不用改环境变量；在 Vercel 里**不需要**设置 `NEXT_PUBLIC_SUPABASE_*` 环境变量（那两个值已编译进静态配置）。
- 上线后导入表格 → `ck_tasks` 立即出现数据；本机 `python supabase_admin.py verify` 核对行数。
- 换 Supabase 项目：改 `supabase-config.js` 的 `url` 与 `key`，在新项目 SQL Editor 执行 `supabase/schema.sql`，再到「系统设置 → 把本地数据推送到云端」补传历史数据。
- 安全：当前 RLS 对 `anon` 开了全读写，任何拿到页面地址的人都能改这三张表。正式挂公司域名前**务必收紧**（只留 `select` / `insert`，或加 Supabase Auth），并 rotate 对话里出现过的密钥；`sb_secret_...` 绝不写进前端文件。

### 备选托管

| 方式 | 操作 |
| --- | --- |
| GitHub Pages 自定义域名 | 仓库 Settings → Pages → Custom domain 填 `umvqmqk.cn`，DNS 加 4 条 A 记录 `185.199.108.153` / `.109` / `.110` / `.111`，勾 Enforce HTTPS。Pages 发布整个仓库，地址会是 `https://umvqmqk.cn/creative-dashboard/index.html` |
| Cloudflare Pages | 连 Git 仓库，Root Directory = `creative-dashboard`，Build 留空，绑定域名 |
| 自有 Nginx | 目录拷到 `/var/www/creative-dashboard`，`server_name umvqmqk.cn; root /var/www/creative-dashboard; try_files $uri $uri/ /index.html;` + 公司证书 |

若「公司数据库」指自建 Postgres / MySQL / 内网库：静态站**不能直连**（会暴露连接串且被浏览器同源策略挡住），需加一层后端或 Supabase Edge Function，由服务端用 service_role 读写；或自托管 Supabase 并把 `url` 指向自建地址。

---

## 四、数据怎么更新

站点代码是本仓库，数据则在 Supabase 云端，不需要重新发布就能更新看板内容：直接在网页版「原始明细 / 导入」导入新表格即可，其他设备刷新页面就能看到。

如需重建 840 条内置快照（`assets/data/tasks.js`，当前页面未引用），回到工作台目录（`creative-workbench`）执行：

```bash
python build_site.py
```

脚本会重新读取数据库、派生渠道 / 品类 / 克数 / 包装 / 对接人等维度，写入 `assets/data/tasks.js` 与 `assets/data/dict.js`，复制到 `../creative-dashboard/`，并打包 `创意看板_GitPages动态版_YYYYMMDD.zip`。把更新后的文件推送到 GitHub，Pages 会自动重新发布。

---

## 五、说明与边界

- 这是静态站点：没有账号登录、没有自建后端；**任务与批次数据存 Supabase**，通过 publishable key + RLS 直连读写（见「二点五」）。
- 导入数据、明细修正、任务状态修改、**交付时效阈值**都会同时写云端与本机 localStorage，跨设备共享（阈值在 `ck_state.settings`）；日期区间、视图选择等纯展示偏好仍是**当前浏览器**的个人设置（localStorage），不跨设备同步。
- 顶部黄色条与「系统设置 → 清空全部数据」只清本地副本，**不会删除云端表数据**；要清云端请到 Supabase 控制台操作。
- 本地查看：双击 `index.html` 即可（脚本为普通脚本，无跨域请求，实测 `file://` 下导入与导出均可用）；或 `python -m http.server` 后访问 `http://localhost:8000/`。
- 与本地 Streamlit 版的差异：没有管理员密码 / 登录、不能调用大模型归类、不能加载样例数据（可用导出的明细 Excel 当模板）。云端数据表口径与工作台一致，但**不会写回本地 SQLite**；需要写回本机数据库时用 `http://localhost:8501/`。
- 浏览器要求：xlsx 解压用到 `DecompressionStream('deflate-raw')`，需要较新的 Chrome / Edge / Safari；旧版浏览器可把表格另存为 `.csv` 导入。
