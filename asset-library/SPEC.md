# 川珍 · 运营上架资料库 · 规格 v11（2026-12-25 16:30）

> 单文件前端 `asset-library/index.html`，线上 `https://www.whzmfqm.cn/`，后端 Supabase `ybwwdogsduxizahjggtr`。
> 本文件是需求 + 验收 + 实施记录的唯一口径；每次改动先写规格（RED），再写测试，再实现（GREEN）。

---

## 0. 当前基线（2026-12-25 16:30）

| 项 | 值 |
|---|---|
| 线上域名 | `https://www.whzmfqm.cn/`（根域 308 → www） |
| 部署方式 | GitHub `Just-younth-life/ai-ecommerce` 的 `asset-library/index.html` → Vercel 自动部署 |
| 本地文件 | `D:/创意美工/asset-library/index.html`（405,012 字节，含 R1–R10） |
| 后端 | Supabase 项目 `ybwwdogsduxizahjggtr`；表 `asset_products` / `asset_files` / `ck_state`；桶 `asset-library`（public，50MB/文件） |
| 产品数据 | 9 个真实产品（白芷 255g、干辣椒 105g、黑胡椒酱 250g、大红袍红花椒 105g、红花椒 180g、青红花椒粉 100g、艳椒 150g、孜然粒 50g、香叶 10g）；艳椒 150g 已补 UPC 6922547694679 + 标签图 1 张 + 字段更正 |
| 账号（云端 `ck_state.asset_auth`） | `admin`(超级管理员) / `xiaochuan`、`wanggong`、`lisheji`(编辑者) / `chenyun`(只读)；初始密码均为 `cz123456` |
| 测试脚本 | `.gh_work/test_asset_search.cjs`(56) / `test_upload_zip.cjs`(12) / `test_preview_modal.cjs`(10) / `test_tag_autopush.cjs`(5) / `test_r5.cjs`(7) |
| 线上核验 | `python .gh_work/check_live.py`（检查 9 项新功能是否已上线）；另查 `guessAssetForFile/batchMainPid` 确认 R10 已上线 |

---

## 1. 需求与实施记录（按时间，R1 → R10）

### R1 · 去掉顶部「标签自动识别未开通」黄色提示（15:20 反馈）
- **问题**：截图顶部出现「🔎 标签自动识别未开通 · 上传后人工补全」横幅。
- **规格**：线上未部署 OCR 时隐藏提示条（`#asset-ocr-cloud` `hidden=true` + 不再写文案），批量入库页 `#ocrStateNote` 同步隐藏；**OCR 识别链路代码保留**（以后部署云端 OCR 无需改前端）。
- **实现**：`probeOcr()` 未连接时 `el.hidden = true`；`ocrStateNote` 未连接时隐藏；顶栏占位默认 `hidden`。
- **验收**：线上无该文案。

### R2 · 批量上传：整个文件夹（含两层目录）+ ZIP 压缩包（15:16 反馈）
- **问题**：前端只能一张张选图，不能批量。
- **规格**：两个上传区（标签批量入库 / 素材批量入库）都支持：
  - 选**整个文件夹**（`webkitdirectory`，两层及更深子目录全带入）；
  - 选 **`.zip`**（纯前端解压，不依赖第三方库；只取 jpg/png，跳 `__MACOSX`、隐藏文件）；
  - 拖拽：文件夹（`collectDroppedFiles` 递归）与 `.zip`（`imagesFromDroppedFiles`）；
  - 上限：素材 120 / 标签 60，超限改「带入前 N 张，其余请分批」；
  - 反馈：toast 区分「ZIP 已解压并带入 / 文件夹已带入 / 已添加」。
- **实现**：`unzipImages(arrayBuffer, cb)`（EOCD → 中央目录 → `DecompressionStream('deflate-raw')`，含本地头顺序兜底）、`imagesFromDroppedFiles(files, cb)`、按钮 `assetFolderBtn / assetZipBtn / tagFolderBtn / tagZipBtn`、`fileInput accept` 加 `.zip`。
- **修复**：`assetIntakeHtml` 中 `key` 在声明前使用导致 `renderScan` ReferenceError 白屏 → 调整声明顺序 + `renderScan` 包 try/catch 把错误显示在页面上。
- **测试**：`test_upload_zip.cjs` 12/12；CDP 实测两层 ZIP 3 图进入两个上传区。

### R3 · 上传后的文件预览改为弹窗网格（15:29 反馈）
- **问题**：上传 23 张后「文件包解析预览」纵向一条条铺开，页面非常长。
- **规格**：主页不再渲染长列表，上传后**自动弹出** `#assetPreviewModal`（遮罩 + 网格，`min(1100px,94vw)`，最大 88vh 滚动）；网格每张卡片：缩略图 + 文件名 + 匹配结果（红字标注命名不规范/UPC 未入库）+ 替换/删除；顶部全选/取消全选/已选 N/M/打包下载；ESC/遮罩/✕ 关闭；主页只留「查看已上传图片（N 张）」按钮。标签批量入库同样改弹窗（保留删除 + 查看）。
- **实现**：`openAssetPreviewModal(mode)` / `renderAssetPreviewModal()` / `closeAssetPreviewModal()` / `deleteUploadFile(idx)` / `APV_MODE`；上传成功（多选/文件夹/ZIP/拖拽）后自动弹窗；`bindAssetPreviewModal()` 绑全局事件。
- **验收**：1440×900 下页面高度 before=after=900；勾选/删除后弹窗计数即时变化。
- **测试**：`test_preview_modal.cjs` 10/10。

### R4 · 标签入库直接入库，不用手点（15:32 反馈）
- **问题**：截图结果页 3 条都是「已跳过/未入库 · UPC 待补全」，要点「保存并入库」才入库。
- **规格**：`finishBatch()` 中能入库就入库：
  1. 识别到 UPC 且库里没有 → 自动入库（资产卡 + 标签 JPG 归档 + 云端同步）；
  2. 没识别到 UPC → 不再停在人工校对：`guessNameFromFile()` 按文件名猜商品名（去日期 2026.12.16、转曲/拷贝/副本、末尾序号）与规格（105g/150g/50g）后**也直接入库**（UPC 待补），结果行写明「未识别到 UPC · 已按文件名自动入库（UPC 待补）」；
  3. `state.batchEditing = -1`，人工校对表单不再自动弹出（只能手动进）；
  4. `startBatch / applyAssetBatch / finishBatch` 自动关闭预览弹窗，避免盖住结果页。
- **测试**：`test_tag_autopush.cjs` 5/5；CDP 实测 2 张无 UPC 标签 → step=3、editing=-1、auto=2。

### R5 · 标签单独上传要对上产品 + 账号设置入口（15:35 反馈）
- **A 标签挂产品**：新增
  - `normProdName()` / `findProductForLabel(file)`：文件名含 13 位 UPC → 精确匹配；否则按产品名（去品牌前缀/日期/转曲/规格/序号）包含匹配；
  - `appendLabelToProduct(p, src, filename)`：把标签追加到该产品「标签 JPG」分组（`imgs.label` push + `assets.label` 计数 + 上传 Storage + `syncProductCloud`）。
  - `finishBatch` 的 review / UPC 已存在 / 无 UPC 样本分支都**先匹配已有产品**，命中则 `linked:true`（「已关联到已有产品「…」· 标签 JPG 已追加（当前 N 张）」）不新建；`unifiedGroups` 复用同一匹配。
  - 新建产品 id 从 `CZ-2600+N` 改 `CZ-T<时间戳尾6位>`，避免与云端旧 id CZ-2605/2606/2607 冲突覆盖。
  - 实测：`聚山味大红袍红花椒105g标签.jpg` → 挂到 `CZ-JSW-DHP105`（label 1→2）；完全对不上的文件名 → 新建。
- **B 账号设置入口**：顶栏新增 `#accountBtn`（团队旁）；`@media (max-width:1024px)` 不再隐藏 `.side-foot-links`。
- **测试**：`test_r5.cjs` 7/7。

### R5-B 追加（16:10）· 顶栏显示当前账号
- 反馈「点开还是没有账号」。线上当时是旧版；同时把入口做得更明显：
  - 顶栏 `#accountBtn` = 绿点 + 当前登录账号名 + 「· 账号设置」（由 `setCurrentUser()` 写 `#accountChip`，如 `admin · 账号设置`）；
  - 「个人设置」页统一改名 **账号设置**（标题、面包屑、侧栏文案同步），页面顶部显示「登录账号：admin · 角色：超级管理员」。
- 实测：登录后顶栏 chip 显示 `admin · 账号设置`，点进账号设置页。

### R6 / R7 · 账号密码登录页（16:20～16:25 反馈）
- 用户明确「主要是账号密码登录」。曾短暂加过「查看可用账号」列表（5 个账号 + 角色），随后按用户意思**去掉**（不在前端暴露账号清单/初始密码提示），改为一句「还没有账号？请找管理员在「团队与权限」里新增成员并分配账号和密码」。
- 云端 `ck_state.asset_auth` 现状：5 个账号密码均为 `cz123456`（updated 2026-12-25 13:53）。

### R8 · 深色企业登录页（按截图，16:35 反馈）
- 按用户截图落地：
  - 整屏深蓝背景 + 光晕，卡片深蓝渐变圆角 18px、细边框、阴影；
  - 品牌行：红方块「川珍」+ 运营上架资料库；大标题「**欢迎登录**」；副标题「**请使用企业账号登录系统**」；
  - 输入框：圆角、左图标（用户 / 锁）、占位「用户名 / 账号」「密码」；密码框右侧**眼睛按钮**（`#loginEye` 切换 `type=text/password`）；
  - 左下「**记住我**」（`#loginRemember`，只记账号名存 `ck_asset_remember_v1`，不存密码；下次打开自动回填）；右下蓝色「**忘记密码？**」（`#loginForgot`，提示找管理员在「团队与权限」重置）；
  - 蓝色渐变「**登录**」按钮；回车/点击都能登；底部管理员分配说明。
- 实测：全新访客可见深色登录卡；点眼睛 `type=text`；`admin/cz123456` 登录成功、退出后回填账号。
- 测试：全量回归 7/56/12/10/5 全过。

---

## 2. 非目标
- 不部署云端 OCR（只隐藏提示，不改识别链路）；
- 不做服务端解压（ZIP 在前端解）；
- 不改数据模型、不改云端表结构、不动 RLS。

## 3. 已知限制
- 文件夹多选不支持（浏览器限制，一次一个）；文件夹/ZIP 超 120/60 张时只带入前 N 张并提示；
- ZIP 一次只取一个；`DecompressionStream` 需 Chrome/Edge 80+ 或 Safari 16.4+/Firefox 113+；
- 登录页不提供自助找回密码（找管理员重置）。

## 4. 变更记录（本文件）
- v2 15:20 初版（R1/R2 需求 + 计划）；v3 15:35 R3 弹窗；v4 15:35 R4 标签自动入库；v5 15:50 R5 标签匹配 + 账号设置；R5-B 16:10 账号 chip；R6/R7 16:20 登录页文案与去清单；R8 16:35 深色登录页（按截图）。
- v9 16:10 合并去重为单一文档（本版）。

## 5. 尚未完成 / 待办
- ~~上传最新 `asset-library/index.html` 到 GitHub~~ **已全部上线（16:33）**：`asset-library/index.html` 405,012 字节（R1–R10，含 `guessAssetForFile` / `batchMainPid` / `webkitRelativePath`）与 `SPEC.md` v11 已提交 main，Vercel 自动部署完成；`check_live.py` 12/12 通过。
- 上线后建议修改 `admin` 初始密码（`cz123456`）。
- 数据看板「近 7 天趋势」仍是静态演示数组；历史与导出能联动。
- 云端 OCR 未部署（`/api/ocr` 404）；如需自动识别 UPC 再部署。

---

# 规格 v10（2026-12-25 16:20）· R9 标签上传后联动到各板块

## 用户反馈（16:13，截图「本次批量文件 0 张」）
> 我上传了标签，但这里标签没有和其他板块联动在一起，标签页历史记录也没有，产品资料里也没有，不知道上传在哪里。

根因（逐项查实）：
1. 线上跑的仍是旧版 index.html（341,855B），**没有** R3 弹窗 / R5 标签匹配 / R8 深色登录页；这次提交的 401KB 新版未上线。
2. 旧版里三条让「不知道去哪了」的链路：
   - 侧边栏点「批量入库」执行 `resetScan()` → **清空已上传的标签**（`state.uploads=[]`），页面回到「本次批量文件 0 张」；
   - 串联入库后 `appendUnifiedAssets()` 把 `state.uploads` 清空但仍以 `scanMode='label'` 渲染 → 又是「0 张」，而结果（assetResult）只在素材模式显示；
   - 之前串联按钮 `tagSeriesGo` 只在 `assetUploads` 有内容时出现，单独上传标签时只有一个同名按钮但文案没指向「挂到已有产品」。

## 需求 R9
- 标签批量入库上传后，主页「本次批量文件」栏位显示：已带入 N 张 + 两个按钮：
  - 「查看已上传标签（N 张）」→ 弹窗网格；
  - 「**直接挂到已有产品（串联）**」→ `appendUnifiedAssets()`，按 UPC / 产品名把标签挂到已有产品的「标签 JPG」分组，**测试**不 OCR 也能挂。
- 串联完成后切到素材结果页（「解析与入库结果」）显示每张去向 + 「查看资产」按钮；不再回到「0 张」。
- 点侧边栏「批量入库」再次进入时不丢弃已上传文件（仅回第 1 步）。
- 串联/入库都会写 `pushHistory`（历史入库记录可见：标签入库 / 素材入库 两类）；产品资产库对应产品的标签张数 +1、详情页「标签 JPG」分组 +1。

## 验收
1. 标签模式上传 `聚山味大红袍红花椒105g标签.jpg` → 点「直接挂到已有产品（串联）」→ 结果页显示「聚山味 大红袍红花椒 105g · 已串联 1 张素材」+「查看资产」按钮；该产品 `assets.label` 1→2；历史入库记录新增一条。
2. 侧边栏点「批量入库」不再清空上传列表。
3. 全量回归 7/56/12/10/5 全过。

---

# 规格 v11（2026-12-25 16:25）· R10 素材上传：非规范文件名也能按产品名自动归属 · 艳椒标签/字段已入库

## 用户反馈（16:18）
> 1. 前端无法上传主图详情（截图：素材批量入库「文件包解析预览 0 张 / 还没有上传素材」）
> 2. 先把 `聚山味艳椒150g主图详情` 上传 + 给了标签图 `聚山味川珍艳椒150g2026.5.9转曲-01.jpg`

## 已直接完成的数据（Supabase 云端）
- 艳椒 150g（`CZ-JSW-YJ150`）：
  - UPC 补全 `6922547694679`（EAN-13 校验通过）
  - 标签图上传 `products/CZ-JSW-YJ150/label/01-yanjiao_label.jpg`（assets.label 0 → 1）
  - 字段按标签更正：执行标准 `GB/T 15691`、保质期 `12个月`、贮存 `置于阴凉干燥处，勿压`、配料 `艳椒（产品类型：食用农产品）`、产地 `四川省广元市青川县`、生产商 `四川省青川县川珍实业有限公司`
  - 主图 7 张 / 详情图 6 张保持不变（之前已上传）

## 需求 R10（前端：素材模式传「艳椒主图.jpg」这类没有 UPC 的文件也能进产品）
- 根因：素材模式 `parseAssetName` 硬要求 `UPC_类型_序号.jpg`，用户实际文件叫「艳椒主图.jpg」「1_01.jpg」→ 被判定「命名不符合规范」跳过。
- 规格：
  - 文件名没有 UPC 时，**按产品名自动匹配**（`guessAssetForFile`）：`艳椒主图.jpg` → 聚山味 艳椒 150g · 主图；
  - 类型判定：路径/文件名含「详情 / images / 详情页」→ 详情图；含「标签 / 包装」→ 标签；否则主图；
  - 同批兜底：这批里只有一个产品被匹配到时，`1_01.jpg` 这类无产品名文件也归到该产品，且形如 `1_01 / 画板N` 视为详情图；
  - 文件夹上传记录 `webkitRelativePath`（rel），识别 `images/` 子目录为详情图；
  - 弹窗网格卡片显示「产品名 · 类型（按产品名自动匹配）」；归档结果「主图已归档（主图 7 → 8 张）」；
  - 文案更新：说明支持产品名匹配。

## 验收（实测 CDP）
1. 素材模式选 `艳椒主图.jpg` + `images/1_01.jpg` → 弹窗 2 张：一张 main、一张 detail，均归 `聚山味 艳椒 150g`；
2. 点「解析文件名并入库」→ 主图 7→8、详情图 6→7；
3. 回归测试 56/12/10/5/7 全过。

---

---

# 规格 v12（2026-12-25 16:45）· R11 登录页 UI 与进入页统一 + 产品资料库表格适配屏幕 + 入库联动

## 用户反馈（16:38）
> 1. 注意登录页的画面 UI 和进入页的一致；
> 2. 批量图库后，注意和产品资料库信息联动，尤其是这里（截图：产品资产库表格）；
> 3. 这里需要调整下布局，可以一眼看完这个表格，适应屏幕。

## 问题（逐项查实）
1. **登录页风格割裂**：登录页是深蓝企业风（`.login-view` 背景 #0b1626、蓝色渐变按钮、圆角 18px），进入页是黑白粗边 + 黄色高亮 + 粉色点缀的「报纸/漫画」风（`.brand` 川珍黑字、`.hero` 纯黑底 + `.hero-title mark` 黄色高亮、`.btn` 2px 黑边、`.tag` 黑底白字）。两者像两个产品。
2. **产品资产库表格撑破屏幕**：`P_COLS` 固定列宽合计 → `min-width:1190px`；1440 视口下 `.content` 内宽 1208，表格容器 clientWidth 1124 → 出现横向滚动，最右「操作」列被截断看不到。
3. **入库与产品资料库联动**：`applyAssetBatch` 后只更新 `p.assets` 并 `renderScan()`，**没有**把结果页/产品资料库数字即时刷新；且从结果页点「去产品资产库查看」走 `go()` 会 `refreshCloud(true)`，云端旧数据可能把刚归档的 `assets` 覆盖（25s 防回滚窗口内本地脏标记存在才安全）。

## 需求 R11
### A. 登录页 UI 与进入页一致（同一套视觉语言）
- 去掉深蓝渐变企业风 → 改为进入页的黑白粗边系统：
  - 全屏白底 + 2px 黑边「窗框」卡片；卡片顶部黑底品牌栏（`川珍` 黑字块 + `运营上架资料库 · 登录`）；
  - 大标题「欢迎登录」用 `.hero-title` 同款 900 字重 + `<mark>` 黄色高亮（`欢迎<mark>登录</mark>`）；
  - 输入框 2px 黑边、白底、黑字、focus 反色（黑底白字，同 `.search:focus-within`）；
  - 主按钮「登录」黑底白字（同 `.btn.primary`），hover 反白；
  - 记住我 / 忘记密码 / 眼睛按钮沿用黑白点线风格；
  - 保留全部交互：`#loginUser` `#loginPwd` `#loginEye` `#loginRemember` `#loginForgot` `#loginErr` `#loginBtn` 与 `initLoginGate` 逻辑不动。

### B. 产品资产库表格适配屏幕（一眼看完，不横向滚动）
- `P_COLS` 改为流式列宽：主图 52、UPC 132、商品名称 minmax(160px,1fr)、规格 56、已标注渠道 minmax(96px,140px)、创意素材 minmax(150px,190px)、更新时间 84、操作 44；
- `min-width` 由 1190 降到 ≤ 1080（1440 屏下容器 1124 可完整呈现，无滚动）；
- 表格卡片 `overflow-x:auto` 保留（窄屏兜底），但 1280 宽度起即完整可见；
- 行高 72 → 64，字号 13 → 12.5，列间距 16 → 12，让 6 行在 900 高度内尽量一屏看完。

### C. 批量入库 → 产品资料库联动
- `applyAssetBatch` 成功后：若当前 `state.view==='products'` 或用户点「去产品资产库查看」，渲染前先把 `PRODUCTS` 的最新 `assets` 反映出来（`renderProducts()` 读的是同一对象，天然最新）；`go()` 的 `refreshCloud(true)` 不得用云端旧值覆盖本地刚归档的数据（依赖 `markLocalDirty` 25s 窗口 —— 已存在，需验证）；
- 结果页保存 `state.assetResult` 并带每张素材的 `pid`，点「去产品资产库」时高亮/定位到对应产品行（可选）；
- `refreshCloud` 在产品页渲染前检查 `localDirty`，若本地有未同步项则保留本地值。

## 验收
1. 登录页截图：白底黑边卡片、黄色高亮标题、黑底白字登录按钮，与进入页风格一致；`admin/cz123456` 可登录。
2. 产品资产库 1440×900：`table-card.scrollWidth <= clientWidth`，9 列表头全部可见，无横向滚动条。
3. 素材批量入库 1 张后立刻切到产品资产库：对应产品「创意素材」数字增加；刷新/等 15s 轮询后不被云端旧值回滚。
4. 回归测试 56/12/10/5/7 全过。

## 实施结果（16:50，已实测）
1. **登录页**：整卡改白底黑框 + 顶部黑底品牌栏「川珍 · 运营上架资料库 · 登录」+ `欢迎<mark>登录</mark>` 黄色高亮 + 2px 黑边输入框（focus 黑底白字反色）+ 黑底白字「登录」按钮；与进入页 Hero/导航同一套字体字重与配色。`login-head` 结构新增 `.login-body` 包裹，`#loginUser/#loginPwd/#loginEye/#loginRemember/#loginForgot/#loginBtn/#loginErr` 全部保留，`initLoginGate` 逻辑未动。实测 `admin/cz123456` 登录成功、顶栏 `admin · 账号设置`。
2. **产品资产库表格**：`P_COLS` 改 minmax 流式列宽 + `min-width` 计算改为取 minmax 的下界（`colMin`）；行高 72→58、列间距 16→12、字号 13→12.5。1440×900 实测 `table-card.scrollWidth === clientWidth === 1124`，8 列表头（主图 / UPC 码 / 商品名称 / 规格 / 已标注渠道 / 创意素材 / 更新时间 / 操作）全部可见，无横向滚动；1280 及更宽均一屏看完。
3. **入库联动**：
   - 素材批量入库后 `p.assets` 立即更新（同一 PRODUCTS 对象），结果页文案「主图 14 → 15 张；详情图 12 → 13 张」；
   - 新增 `assetResultPids()` / `locateProductInList(pids)`：点「去产品资产库查看」自动清筛选 + 跳到刚归档产品所在分页（`PAGE_SIZE=6`，艳椒在 9 个产品的第 2 页），并给该行加 `.focus-row` 黄色高亮（`@keyframes focusRowPulse`），2.6s 后自动清掉；
   - 实测：`艳椒主图.jpg + 1_01.jpg` 归档后点「去产品资产库查看」→ `state.page=2`、`.trow.body.focus-row` 1 行、行文本 `主图 15 详情 12 标签 2`（数字已联动）。
4. 回归：`56 / 12 / 10 / 5 / 7` 全过；页面无 JS 异常（仅 /api/ocr 404 探测，属预期）。
5. **修复**：登录页「记住我」复选框类名 `.ck` 与全局自查项 `.ck{display:flex;padding:12px 0}`（第 449 行）冲突 → 高度被撑到 28px；改用专用类 `.ckmark`，实测 18×18。
6. 线上已部署：`check_live.py` 15/15 通过；`www.whzmfqm.cn` 与本地字节一致（400,240 字节）。

---

# 规格 v13（2026-12-25 17:05）· R12 登录页每次打开都要登录 + 渠道上架/产品资产库数据修复

## 用户反馈（16:53）
> 1. 目前渠道上架有这些但是产品资产库不对（截图：渠道上架包 9 行）
> 2. 现在进去无登录页了

## 查实的根因
1. **云端数据被之前调试污染**：`CZ-BZ255`（川珍 白芷圆片 255g）的 `ch` 被写成空对象 `{}`、`updated` 写成「刚刚」。
   页面启动时 `ensureDefaultChannels()` 会把空 `ch` 自动补成拼多多（并用 `p.name + ' ' + p.spec + ' 家用装'` 生成标题 → 白芷标题变成「川珍 白芷圆片 255g 255g 家用装」，规格重复）。
   另外 `CZ-XY10`（香叶）的标题也带重复规格「川珍 香叶（月桂叶）10g 10g」。
2. **登录态存 localStorage **：`ck_asset_login_v1` 永久留着 → 老用户 / 刷新后 `loggedInUser()` 直接为真 → 跳过登录页直接进主页（用户看到「进去无登录页」）。

## 需求 R12
### A. 登录页：每次打开 / 刷新都要登录
- 登录态改为**内存变量** `MEM_LOGIN_ID`（不写 localStorage / sessionStorage）；`doLogin` 成功后仅当次页面生命周期有效；
- `loggedInUser()` 顺手清掉旧版遗留的 `ck_asset_login_v1`（localStorage & sessionStorage），老用户升级后第一次也会回到登录页；
- 同一次会话内切换视图（`go()`）仍保持登录，`logout` 立即清空并显示登录页。
### B. 渠道上架 / 产品资产库数据修复
- 云端 `CZ-BZ255.ch` 补回标准结构 `{pdd:{lic:false,sku:'',live:false,price:'',title:'川珍 白芷圆片 255g',report:false,inbound:false}}`，`updated` 改 `12-25`；
- 新增 `nameWithSpec(p)`：商品名里已含规格（`10g` / `255g`）时不再重复拼接；`blankChannel` / `chTitleOf` 改用它；
- 云端 `CZ-XY10.ch.pdd.title` 修正为「川珍 香叶（月桂叶）10g」；
- 9 个产品 `assets` 与 `imgs` 各自张数逐一核对，全部一致。

## 验收（实测）
1. 新开页面 → 登录页显示；`admin/cz123456` 登录 → 主页；切视图仍登录；刷新 → 回到登录页；退出 → 登录页。
2. 渠道上架包 9 个 SKU 与产品资产库 9 个 SKU 一一对应（名称 / 主图 / 详情 / 标签一致）；白芷已标注拼多多。
3. 回归 56/12/10/5/7 全过。

---

# 规格 v14（2026-12-25 17:02）· R13 成员改名：小川 → 许沐澄、王工 → 王丹

## 用户反馈（17:01）
> 小川和王工改下名字改为许沐澄和王丹（截图：团队与权限的成员列表）

## 改动
- 前端 `USERS`：`U-001` name `小川 → 许沐澄`、`U-002` name `王工 → 王丹`（登录账号 `xiaochuan` / `wanggong` 不变）；
- 演示数据里引用到名字的地方一并替换：历史入库记录 `operator`、删除日志 `by`、回收站 `by`、默认 `account.name`、注释文字（共 11 处）；
- 云端 `ck_state.asset_auth.value.users` 的 name 同步改为「许沐澄」「王丹」（否则页面启动 `applyAuthFromCloud` 会用云端旧值覆盖前端）。
- 头像沿用 `u.name.slice(-1)` → 「澄」「丹」。

## 验收
- 团队与权限页：许沐澄（电商运营部 · CZ-OPS-001）、王丹（创意部 · CZ-DES-002），头像分别为「澄」「丹」；
- 登录账号仍是 `xiaochuan` / `wanggong`，密码不变；
- 回归 56/12/10/5/7 全过。

---

# 规格 v15（2026-12-25 17:06）· R14 产品资产库不分页：艳椒等第 2 页产品在第 1 页看不到

## 用户反馈（17:05）
> 目前艳椒没有在产品资产库下面的列表显示，其他搜索框都可以搜到 UPC 和对应的产品资料（截图：产品资产库第 1 页 6 行）

## 根因
- `PAGE_SIZE = 6`：9 个产品被切成 2 页，第 1 页只有 6 行（白芷 / 干辣椒 / 黑胡椒酱 / 大红袍 / 红花椒 / 青红花椒粉）；
- **艳椒 150g、孜然粒 50g、香叶 10g 在第 2 页**，第 1 页列表看不到，但顶部搜索框、产品详情、渠道上架包都能搜到 → 用户以为「艳椒没进产品资产库」。

## 需求 R14
- 产品资产库**不分页**：`PAGE_SIZE` 改为 200（9 个 SKU 一页全部显示）；
- 只有 1 页时隐藏分页按钮（上一页 / 页码 / 下一页），底部只保留「共 N 个 SKU」；
- `locateProductInList()` 继续可用（page 恒为 1，仍可高亮定位）。

## 验收（实测）
1. 产品资产库第 1 页显示 9 行，含 `6922547694679 聚山味 艳椒 150g 150g 拼多多 主图 14 详情 12 标签 2`；
2. 分页按钮数为 0，显示「共 9 个 SKU」；
3. `locateProductInList(['CZ-JSW-YJ150'])` → page=1、目标行存在、高亮 1 行；
4. 回归 56/12/10/5/7 全过。

---

# 规格 v16（2026-12-25 17:20）· R15 产品详情页上传标签图自动识别（OCR）+ 线上启用 OCR.space

## 用户反馈（17:13）
> 为撒我在产品库单独上传标签没有识别??（截图：详情页「标签信息」区标签图上仍是「UPC 待识别」）

## 查实根因
1. 详情页「管理素材」里给「标签 JPG」分组**添加 / 替换 / 拖拽**图片时，只把图片放进草稿，**完全没有调用 OCR**，也不会回填 `p.upc / p.std / p.sc` 等字段；
2. 线上 OCR 服务未部署：`/api/ocr` 404，`OCR_SPACE_KEY = ''`，所以 `ocrImage()` 无可用引擎。

## 需求 R15
### A. 详情页标签图上传 → 自动识别
- 新增 `runLabelOcrForProduct(p, srcUrl, fileName)`：对上传/替换/拖入的标签图跑 `ocrImage()` → `ocrParseFields()`；
- 识别结果暂存 `state.assetOcr`，素材编辑区顶部显示提示条 `#assetOcrHint`（成功绿：识别到 N 项；失败黄：OCR 未接入，请手动补全）；
- `saveAssetDraft()` 保存素材时把识别字段**只填空值**写回产品（不覆盖已有值），toast 提示「已回填标签识别 N 项」；
- 三处入口接入：`data-as-add`（添加标签 JPG）、`data-as-replace`（替换标签图）、`data-as-drop`（拖拽到标签 JPG 分组）。

### B. 线上启用 OCR.space 免费 key 作为识别兜底
- `OCR_SPACE_KEY = 'helloworld'`（OCR.space 官方演示 key，测试可用；有正式 key 替换即可）；
- `ocrSpace()` 过滤 demo key 返回的 `[Note: ...]` 提示行；
- `ocrImage()` 在 `/api/ocr` 不可用时自动落到 `ocrSpace()`，`probeOcr()` 识别为 `ocr.space` 在线。

## 验收（实测）
1. 真实标签图（红花椒 180g）走 `ocrImage → ocrParseFields`：`{upc:"6922547694143", std:"GB/T 15691", shelfLife:"18个月", storage:"…", maker:"四川省青川县川珍实业有限公司", origin:"四川省广元市青川县", name:"红花椒"}`，engine=ocr.space；
2. 详情页素材编辑 → 上传标签图 → 提示条显示「✓ 标签识别成功（N 项）…」→ 保存素材 → `upc/std/sc` 写回产品（mock 场景验证 9 项全部回填）；
3. 回归 56/12/10/5/7 全过，JS 语法 OK。

---

# 规格 v17（2026-12-25 17:25）· R16 详情页标签 OCR 不落库修复 + 青红花椒粉 UPC 补录

## 用户反馈（17:20）
> 目前没有识别标签上的 UPC 哇，并在对应的产品信息的 UPC 处修改（截图：青红花椒粉详情页 UPC 处显示「无 UPC · 标签无条码，待补录」，右上角 OCR 已连接 ocr.space）

## 查实
1. OCR 引擎本身可用：用用户上传的同一张标签图走 `ocrImage → ocrParseFields` 得到
   `{upc:"6922547693344"(EAN-13 校验通过), std:"GB/T 30391", sc:"SC10251082200016", ingredients:"红花椒", shelfLife:"18个月", storage:"…", spec:"100克", maker:"…", origin:"…", name:"红花椒粉"}`；
2. **根因：`saveAssets` 点击处理把 `state.assetOcr` 同步清空**，而 `saveAssetDraft` 的 `apply()` 在
   「有 blob 图片待上传云端」时是 **Promise.then 里异步执行** → 写回时 `state.assetOcr` 已是 null → UPC 等字段写不进产品；
3. 该产品云端 `upc` 本来就是空（`""`），`std` 是旧值 GB/T 15691（标签图上是 GB/T 30391）。

## 修复
- `apply()` 内写回 OCR 字段后**立刻** `state.assetOcr = null`（写回完成即清，避免二次写回）；
- `saveAssets` 点击处理不再同步清 `state.assetOcr`，只读取 `ocrKeys` 用于 toast；
- 云端 `CZ-JSW-QHFP100`（青红花椒粉 100g）补录 `upc = 6922547693344`（EAN-13 校验通过）、`std = GB/T 30391`、`updated = 12-25 17:20`。

## 验收（实测）
1. 详情页「管理素材」→ 添加标签 JPG → 选真实标签图 → `state.assetOcr.fields.upc = 6922547693344`，提示条「✓ 标签识别成功（10 项）· UPC：6922547693344…」；
2. 保存素材（含异步上传路径，mock uploadImage）→ 产品 `upc = 6922547693344`，`state.assetOcr` 清空；
3. 云端：`CZ-JSW-QHFP100` 的 upc 已补录，详情页 UPC 处显示 `6922547693344`；
4. 回归 56/12/10/5/7 全过。

---

# 规格 v18（2026-12-26 09:55）· R17 一轮大改：搜索/返回/总览精简/详情页精简/箱规/资质口径/权限隔离

## 用户反馈（09:50，附 8 张截图 + UPC 主键说明）
1. 搜索框聚焦黑底看不清，要浅色底 + 右侧整体删除 ×，光标明显加宽；
2. 登录后任何界面都要有「返回上一级」，避免刷新重新登录；
3. 删去 02 数据看板；总览删去三框，增加「提醒栏」（渠道 SKU 总量 / 无 UPC 总量，点击看明细、一条条复制）；历史入库记录放到产品资产库右上角；
4. 产品库删素材命名规范说明；详情页删「渠道上架信息」板块；标签信息每条可一键复制；
5. 打包下载改“直接文件下载”不要 zip；右侧加「箱规信息」（供应链以表格提供）；删「渠道上架进度」「SKU 与独立库存」「定价测算」；
6. 需要能自动绑定供应商资质 / 第三方质检报告（PDF 或图片）；
7. 权限隔离：普通成员只能看到自己、不能切换；管理员可切换任意成员、管理团队。

## 实施
- **搜索框**：`.search:focus-within` / `.field:focus-within` 改浅底 `#f3f7ff` + 粉色内描边；`caret-color:#e60012`；顶栏 + 产品库搜索框加 `.search-clear`（有内容才显示，点击清空并聚焦）。
- **返回上一级**：header 加 `#backBtn` + `NAV_STACK` 历史栈（最近 20 条），`goBack()` 回上一个视图（不刷新 → 不掉登录态）；除资产总览外任何界面均显示。
- **删 02 数据看板**：`NAV_ITEMS` 去掉 `dash`，导航重编号 01 资产总览 / 02 批量入库 / 03 产品资产库 / 04 渠道上架包；面包屑去掉 dash 分支。
- **总览重做**：只保留 Hero UPC 搜索 + 提醒栏（`alert-grid` 5 块：已标注渠道 SKU 总量 / 无 UPC 总量 / 缺标签 JPG / 主图不足 5 张 / 缺执行标准）；点击弹 `openAlertDetail` 明细，支持逐条 `data-copy-alert` 复制、查看产品/渠道。
- **历史入库记录**：产品资产库标题右侧加 `#histOpenBtn` → 复用 `openHistoryModal()`。
- **产品详情页精简**：删除「创意部交付素材」下的素材命名规范说明；删除左栏「渠道上架信息」板块；删除右栏「渠道上架进度」「SKU 与独立库存」「定价测算 · 到手价」。
- **标签信息一键复制**：新增 `kvRowsHtml(p)`，每条 `.kv-copy` 按钮（`data-kvcopy`）点击 `copyText` + toast。
- **下载**：`downloadAssetPackage` 改为逐张 `downloadBlob`（间隔 180ms），按钮文案「下载全部素材」，不再打包 ZIP。
- **箱规信息**：新增 `boxSpecHtml(p)` 卡片（右侧），支持 `.xlsx / .csv` 导入 — 新增 `readXlsxRows`（纯前端解 zip + sharedStrings + sheet1）、`readCsvRows`、`boxSpecFromRows`；箱规数据存 `p.boxSpec`，云端序列化进 `carton` 字段（前缀 `BOXSPEC:`），`rowToProduct` 还原。
- **资质/质检报告**：新增 `certsCardHtml(p)` 卡片，3 类上传口（供应商资质 / 第三方质检报告 / SC 许可或营业执照），支持 PDF / JPG / PNG（≤20MB），文件上传 Storage 后写 `ck_state.asset_certs`（`CERTS_DB` 按产品 id 归档），支持查看/下载/移除；进入详情页异步 `pullCertsDb()`。
- **权限隔离**：`renderTeam()` 仅 `owner` 可见全部成员；普通成员只显示自己 1 行，隐藏切换/重置密码/新增成员按钮，角色下拉 disabled；`data-switch-user` 点击加 owner 校验；文案改为「我的账号 / 你只能看到自己的账号」。

## 验收（本地 CDP 实测）
1. 导航 4 项（无数据看板）；总览只有 Hero + 提醒栏 5 块，无 #histCard / 待交付；
2. 点击「无 UPC 总量」弹 2 行、可复制；顶栏清除 × 有内容显示、点击清空；
3. 产品库右上角「历史入库记录」按钮存在；返回按钮在非总览可见，点击回上一视图；
4. 详情页卡片 = 创意部交付素材 / 标签信息 / 供应商资质·第三方质检报告 / UPC码·渠道标注 / 箱规信息 / 创意部对接；`.kv-copy` 12 个；无 skuCard / calcOut / prog-row / 渠道上架信息；
5. 普通成员 `xiaochuan` 登录团队页 1 行、切换按钮 0、无新增按钮、角色下拉 disabled；`admin` 5 行、5 个切换按钮、有新增按钮；
6. 回归 56/12/10/5/7 全过，JS 语法 OK。

---

# 规格 v19（2026-12-26 10:45）· R18 细节打磨 + 渠道并入首页 + 运营从 UPC 建档

## 用户反馈（10:31，附 17 张截图 + UPC 主键说明）
1. 筛选下拉改成清晰下拉（不要黑底）；
2. 提醒栏弹窗显示不全；
3. Hero 搜索框无法快捷键复制 / 输入；
4. 导航切换 UI 没对齐；
5. 箱规信息支持图片导入；
6. 产品库复制按钮去掉文字改图标；卡片布局调整（往下翻太长）；
7. 渠道卡片只显示「该渠道多少个品总量」（去掉已上架/待上架/完整度）；
8. 渠道卡片搬到首页做小卡片；产品库入口放下方中间；「共 N 个 SKU」放表格右上角；删「主图红色说明」「规则依据」「待上架状态列」「团队登录账号」「团队云端说明」；
9. 运营从 UPC 新建商品档案流程（数据表关键字段：商品主表 / 资质附件 / 物料工单 / 素材文件 / 渠道上架）。

## 实施
- **筛选下拉**：`.field:hover` 改浅底不反黑（`#f3f7ff`），`focus-within` 保留粉边；`select` 统一白底。
- **提醒栏弹窗**：新增 `.modal-body.alert-modal`（宽 92vw max 900，高 88vh，flex 列 + `.alert-list{flex:1;min-height:0;overflow:auto}`），`openAlertDetail` 加类、`closePreview` 移除类；`.alert-row` 按钮 nowrap。
- **Hero 搜索框**：`type=search` → `type=text` + `caret-color:#e60012` + 清除按钮（输入后显示）；值同步 `state.heroQuery` 防重绘丢失；`refreshCloud` 在 `heroSearch` 聚焦且有内容时跳过 `renderOverview()`（原每 15s 重绘导致丢焦点/截断输入）。
- **导航切换条**：`.comic-glider` 去掉 `translateY` 固定百分比与 `#nav-dash` 残留；`renderNav()` 里按当前 label 的 `offsetTop/offsetHeight` 精确设置 `top/height`。
- **箱规图片导入**：`#boxSpecImport` accept 加 image；图片 → `FileReader` → `ocrImage` → `boxSpecRowsFromOcrText`（多列行直接切；逐格单行时找表头列数；以 13 位 UPC 为行锚点，前取名称、后取规格型号）；→ `boxSpecFromRows`。
- **产品库**：新增 `.compact-view`（padding/gap/行高/缩略图都压缩）；Copy 按钮改纯图标 `.kv-copy`（24×24，无文字）；表头上方 `#prodTotal`（共 N 个产品）+ 分页按钮；产品库不再有底部 pager。
- **渠道卡片**：`.ch-card` 精简为 `渠道名 + N 个品总量`；首页 `.ch-mini` 小卡片 4 个（点击进渠道）；首页底部「产品资产库 · 全部 N 个产品」居中按钮。
- **渠道上架表**：删除「状态」列、删除「主图红色」说明、「规则依据」说明；渠道勾选去「已上架/待上架」改「已标注/未标注」。
- **团队页**：删 `team-login` 列与「登录账号…（写云端 ck_state…）」说明。
- **新建 UPC 商品**：产品库右上 `#newUpcBtn` → `openNewUPCModal()`：
  - 必填 UPC（13 位 + EAN-13 校验 + 唯一拦截）、商品名称、规格、箱规；品牌/供应商可选；
  - 生成 id `CZ-U<UPC后6位>`；写入 `META_DB[pid]`（`ck_state.asset_meta`：brand/supplier/flowStatus/createdBy/createdAt）；`syncProductCloud`；
  - 详情页头部显示「整体流程状态 / 供应商 / 创建人」。

## 验收（本地 CDP 实测）
1. 导航 3 项；glider top/height 与当前 label 完全一致（162/43 = 162/43）；
2. 首页：Hero + 提醒栏 + 渠道 SKU 概况（4 个小卡片）+ 产品库入口；提醒栏弹窗 `modal-body alert-modal` 2 行可滚动；
3. Hero 输入→`state.heroQuery` 同步、清除按钮出现/可清空；
4. 产品库：`compact-view`、`#prodTotal`「共 9 个产品」、`#newUpcBtn`、`#histOpenBtn`；
5. 详情页 6 张卡片、`.kv-copy` 12 个图标按钮、渠道勾选已标注/未标注；
6. 渠道页卡片「拼多多 9 个品总量」，表格 6 列（无状态列）；
7. 新建 UPC：UPC 校验错误提示、正确 UPC 创建成功并跳到详情，`meta` 含 brand/supplier/flowStatus/createdBy；
8. 箱规 OCR：真实箱规截图（钉钉 v2-0bb3…png）识别出 5 行（名称/UPC/规格型号）；
9. 回归 56/12/10/5/7 全过；JS 语法 OK。

---

# 规格 v20（2026-12-26 11:00）· R19 成员 / 提醒栏只显示缺项 / 加粗光标 / 导航顺序 / 新建 UPC 移到首页 + 运营上架流程重构

## 用户反馈（11:00，附 4 张截图 + UPC 主键说明）
1. 新增成员：王文、黄朝霞（密码同 cz123456）；
2. 提醒栏只显示「缺少的提醒」，不缺的不显示，一排看完；
3. 搜索框光标加粗更明显；工作台顺序 02 与 03 对调；新建 UPC 档案移回首页；
4. 工作台贴合运营「上架新品 + 用 UPC 搜老品」：新建 UPC 后右侧直接点渠道、填箱规（表格 / 截图）、上传质检报告（PDF / 图片）；运营不能修改设计上传的素材，只能查看预览。

## 实施
- **成员**：`USERS` 新增 `U-006 王文 (wangwen)`、`U-007 黄朝霞 (huangzhaoxia)`，`role=editor`、`dept=电商运营部`、密码 `cz123456`；云端 `ck_state.asset_auth` / `asset_perms` 已同步；`applyAuthFromCloud` 兼容云端新增成员自动补齐；`applyPermsFromCloud` 同步部门。
- **提醒栏**：`alertDefs = [noup, nolabel, lowmain, nostd].filter(n>0)` 只渲染缺项；`.alert-grid{display:flex;flex-wrap:nowrap}` 单行不换行（窄屏缩字号）；全不缺时 `.alert-clear`「全部齐全」；删除「已标注渠道 SKU 总量」块（渠道总量保留在下方渠道卡片标题）。
- **光标**：`.hero-input` / `.search` 增加 `i.caret-bar`（5px × 32px 红色 `#e60012`，闪烁），`bindThickCaret()` 用隐藏镜像 span 测宽定位到真实字符位置；原生 `caret-color:transparent` 隐藏细光标。
- **导航顺序**：`NAV_ITEMS = [overview, products, scan]`，`navActiveIndex()` 同步；页面角标改为 `02 / Asset Library`、`02 / Asset Card`；`renderNav` glider 定位后 rAF + `document.fonts.ready` 再对齐。
- **新建 UPC 移到首页**：Hero 搜索框右侧 `.hero-newupc`「新建 UPC 档案」；弹窗 `.modal-body.wide-box` 撑满 860px（修复两列被 760 截断）；关闭按当前 view 重绘。
- **详情页流程重构**（UPC 主键文档）：
  - 左列：`#flowCard` 上架进度（5 大关键项：UPC 条码 / 箱规信息 / 质检报告 / 包装标签 / 主图+详情；✅/🔴、缺项标红、提示岗位）+ 设计交付素材（只读：`.asset-ro`，卡片 `仅预览 · 设计上传`，去掉管理素材 / 替换 / 删除 / 添加入口；`assetGroupHtml` editing 恒 false、`enterAssetEdit` 只 toast）+ 标签信息 + 供应商资质；
  - 右列：UPC 码 · 渠道标注 → 箱规信息（表格 / 图片）→ 第三方质检报告 `#reportSlot`（PDF/图片）→ 创意部对接（发起物料任务 / 规范 / 目录）；
  - 渠道标注门禁：`flowGateForChannel()` 5 项资料齐全才允许勾选/标注渠道，缺项拦截并提示缺什么；
  - `issueMaterialTask()` 写 `ck_state.asset_meta[p.id].job`（UPC / 商品名 / 规格 / 需求 / 指派设计 / 时间 / 状态）并写历史记录；
  - 右列报告 `#certsCard` 用 `Array.from(card.querySelectorAll('[data-cert-del]')).indexOf(btn)` 定位删除。
- **登录页**：品牌区加黄色下划线；输入框聚焦改浅底 + 粉色内描边（原黑底白字看不清）。

## 验收（本地 CDP `verify_r19.py` 28/28；回归 56/12/10/5/7 全过）

## R20 补充（2026-12-26 11:22）
- 登录页恢复原样：去掉品牌区黄色下划线；输入框聚焦为浅底 `#f3f7ff` + 粉色内描边（不再黑底白字）。
- 资料不全也可以标注渠道：去掉 `flowGateForChannel` 拦截；流程卡底部改为「发起物料任务给设计」+「标注渠道（缺 N 项，仍可标注）」。
- 素材批量上传：拖拽区只留一句「把素材拖到这里，或点击选择」，删去命名规则块（`name-rule`）与「按文件名解析…」说明。
- 产品资料库搜索框：右侧一键删除 × 常驻显示（无内容置灰），点击清空。
- 新建 UPC：新增「一键粘贴建多档」——粘贴 Excel/表格整行（Tab / 逗号 / 分号 / 空格分隔，一行一个商品），自动拆 UPC / 商品名称 / 规格 / 箱规 / 品牌 / 供应商，可批量创建；失败行留在预览并列出原因，成功行照常建档。
- 验收：`verify_r20.py` 18/18；`verify_r19.py` 28/28；回归 56/12/10/5/7 全过。

## R21（2026-12-26 12:14）
- 产品资料库：去掉“操作”列（行内 × 删除按钮），表头改 7 列。
- 用 UPC 搜索：先进入「UPC 版本」页（`renderSearchVersions`）——每行显示 版本时间（素材建立/更新时间）+ 对应渠道 + 素材数 + 完整度；点某一行才进入完整产品资料（并选中该渠道）。view=versions 挂在 02 产品资产库 导航下，面包屑「UPC 版本 · <upc>」。
- 登录态持久化：`ck_asset_login_v1` 写 localStorage，刷新/重开不再要求登录；点「退出登录」才清。另存 `ck_asset_view_v1` 记住上次所在页面（刷新后停在原页面）。
- 返回 = 返回上一级：`BACK_STACK` 内存栈记录进入当前页之前的页面，`goBack()` 弹栈回到上一级；栈空兜底总览；总览隐藏返回，其余页面始终显示。
- 质检报告去重：左列卡片改名为「供应商资质 · SC 许可」，只列 supplier / lic；「第三方质检报告」只在右列 `#reportSlot` 一处（report 类型）；`data-cert-del` 按卡片内显示子集映射回原数组下标。
- 下载全部素材：改为打包成一个 ZIP（`<商品名>_<UPC>_素材.zip`），解压后顶层文件夹含「主图 / 详情图 / 标签JPG」三个子目录（R19 的逐张下载会被浏览器多文件拦截，用户反馈落不了盘）；非 JPG 统一转 PNG 入库。
- 验收：`verify_r21.py` 24/24；`verify_r19.py` 28/28；`verify_r20.py` 18/18；回归 56/12/10/5/7 全过。

## R22（2026-12-26 13:44）
- 删除入口恢复：产品资产库恢复「操作」列 + 行内 × 删除按钮（二次确认 → 移入回收站，右上角可恢复）；详情页标题按钮组新增「删除商品」。`P_COLS` 回到 8 列。
- 箱规导入联动：`boxSpecFromRows` 支持「商品多条码 / 装箱数」列名、型号里带 `999g*6` 的写法算箱规；新增 `applyBoxSpecToProducts(bs, source)`——按 UPC 匹配已有产品则合并 `p.boxSpec` 并同步云端；UPC 不在产品库 → 自动新建「待补资料」档案（名称/规格从表格取，规格由型号克重提取如 999g）并写入箱规 + `META_DB`；无 UPC 行按商品名兜底匹配；写一条历史入库记录。详情页箱规导入改调该函数并 toast 结果。
- 新增成员放开限制：登录账号允许中文/英文/数字/符号（2-20 位、不能含空格、不能与已有 username 或 name 重复）；初始密码默认 `cz123456`，最少 4 位；角色下拉改白底深字 + 自定义箭头（原来聚焦黑底白字看不清，弹窗没撑宽 → 加 `wide-box`）。
- 管理员可改成员登录账号 + 密码：新增 `openMemberEditModal(u, mode)`（「改账号密码」/「重置」按钮都走它），密码最少 4 位随意设；团队成员行显示 `账号 xxx`。
- 验收：`verify_r22.py` 22/22（删除入口 / 箱规联动建档+合并 / 中文账号胡君2 + 密码 1234 / 管理员改账号密码）；R21 24/24、R20 18/18、R19 28/28、回归全过。

## R23（2026-12-26 14:12）
- 供应商资质删去：`CERT_KINDS2` 只保留 `report`；详情页左列不再渲染资质卡，右列「第三方质检报告」保留（唯一上传入口）；上传/移除逻辑仍按 report 过滤。
- 箱规（按用户截图对齐）：这张供应链表列是「商品名称 / 商品多条码 / 账面库存 / 型号（最右，如 105g*30、150g*24）」，最右的型号就是箱规。`boxSpecFromRows` 返回 `spec` 只取「规格」列（没有就留空），「型号」列原样进 `model`；箱规卡片表格列缩成 商品名称 / 商品多条码 / 规格（箱规）/ 型号，规格显示 `it.spec || it.model`；新档案 spec 从型号提取克重（888g*5 → 888g）。
- 导入入口：抽出全局 `pickBoxSpecFile()`（xlsx/csv/截图 OCR → `applyBoxSpecToProducts`），详情页标题加「导入箱规表」、箱规卡片「导入箱规（表格 / 图片）」、产品资产库标题加「导入箱规表」三处共用。
- OCR 兜底：整行识别成一条文本（名称+UPC+0+型号）时，在 `boxSpecRowsFromOcrText` 开头先用正则拆出 UPC 与 规格*数字，避免被「多列直切」当单列行吞掉。
- 验收：`verify_r23.py` 19/19（供应商资质已删 / 5 行截图解析+新 UPC 建档+已有 5 个 UPC 写箱规 / 三处导入入口 / 整行 OCR 兜底）；R22 22/22、R21 24/24、R20 18/18、R19 28/28、回归全过。

## R24（2026-12-26 14:49）
- 问题：新成员「徐贵英」登录页提示登录了却进不去 / 其他设备登录账号不存在。根因：本地 `USERS` 只有演示 7 人；云端 `ck_state.asset_auth` 与 `asset_perms` 由多台电脑各自 `persistAuth()/persistPerms()` 整体覆盖，后写的一方把别人新增的成员覆盖掉；且 `applyAuthFromCloud` 只更新已有 id，没能把云端新增成员（含 id 对不上/中文登录名/空密码）补全。
- 修复：
  1. `applyAuthFromCloud` 改为按 id 或 username 匹配；云端有本地没有的成员自动补进 `USERS`（带密码）；`applyPermsFromCloud` 补 角色/部门/账号/电话/加入日期，并为 perms 独有成员建档；
  2. `persistAuth()/persistPerms()` 改为「先读云端 → 合并本地缺的成员 → 再写」，payload 在合并后重新生成（防止旧页面覆盖新成员）；
  3. `bootAuth` 同时拉 `asset_auth` + `asset_perms`；登录后按云端权限再同步一次；
  4. 登录更友好：账号可填 登录账号 / 姓名 / 账号工号（大小写不敏感）；账号不存在 / 密码错误 / 负责人未设密码分别给明确提示；刚打开页面就点登录时先等云端账号同步（最多 3 秒）；
  5. 新增成员 id 改时间戳尾号 `U-<时间戳后6位>`，避免多机撞号；登录成功后保留上次所在页面（`state.view`）。
- 数据修复：线上 `asset_auth` 恢复为标准成员并去重——7 个初始账号（许沐澄 xiaochuan / 王丹 wanggong / 李设计 lisheji / 陈运营 chenyun / 管理员 admin / 王文 wangwen / 黄朝霞 huangzhaoxia）+ 真成员 胡君/李思琪/徐贵英/喻家琪（中文登录名，密码均为 `cz123456`）；删除重复的王丹（中文）与测试残留账号；`asset_perms` 同步去重。
- 验收：`verify_r24.py` 10/10（云端成员自动补齐→徐贵英可登录；大小写账号/工号可登录；空密码明确提示；persistAuth 合并后再写不覆盖）；R23 19/19、R22 22/22、R21 24/24、R20 18/18、R19 28/28、回归全过。

## R24 补充：线上核验（15:00-15:40）
- 线上 `live_r24.py` 通过：全新浏览器 `徐贵英 / cz123456`、`cz-徐贵英 / cz123456`、`xiaochuan / cz123456` 均登录成功；刷新后保持登录；云端 `asset_auth` 11 人（7 初始 + 胡君/李思琪/徐贵英/喻家琪，密码 cz123456）。
- 关键坑：Supabase PostgREST 过滤参数写 `&_t=123` 会 400（`failed to parse filter`）→ 不要给查询串加任意参数；账号拉不到时先看 req 是否 400。
- 线上文件 500,033 字节（md5 3d9bfce581f4 前缀）。


## R25（2026-12-26 17:15）核心定位对齐：批量上传不混乱 / 箱规一条可复制 / 渠道物料包隔离 / 单张可改
依据用户《## 一、核心定位先对齐.txt》：UPC 是唯一主键（基础档案一份），渠道只是物料标签；一套物料只归属一个渠道，一个产品可绑 N 个渠道物料包。

- **R25-1 批量上传（不混乱）**
  - 归类：`assetKindByPath / assetClassifyUpload`——路径含 `images/` 或名称含「详情/详情页」→ 详情图；含「标签/包装」→ 标签 JPG；名称含「主图」或其余 → 主图。
  - 顺序：`natCompare` 自然排序（2.jpg 在 10.jpg 前），详情按 images 文件夹原顺序、不改设计交付顺序；ZIP 解压排序改为「目录+文件名」自然排序并保留 `path`（`file._rel`）。
  - 白底首图：`isMainHeroName` 识别「白底 / 加包装 / 主图自然风」，`assetReorderUploads()` 把白底排主图第 1 张，其余按文件名自然序；详情页每张主图可「设首图」。
  - 兜底：`batchOnlyProduct()` 一张产品文件夹里只有 `白底.jpg / 01-1.jpg / 02.jpg + images/` 这类通用命名时，整批归到唯一匹配到的产品。
  - 上传页新增「这份物料属于哪个渠道？」（`state.assetCh`）：选渠道 → 写入该渠道独立物料包 `p.chImgs[ch]`；不选 → 写通用素材 `p.imgs`。入库按钮与 toast 会回显归属渠道与白底首图。
- **R25-2 产品资产库 · 单张可改**
  - 详情页素材区（`assetGroupHtml`）改为可编辑：每张主图/详情/标签都能「替换 / 删除 / 设首图」，每组可「添加」。仅对**渠道物料包**生效（`p.chImgs[ch]`），通用素材仍只读并提示先「建立渠道物料包」（`#pkgCreateBtn`：带入通用素材副本为起点）。
  - 新增 `pkgEnsure / pkgHas / pkgCounts / curImgs / channelPkgBarHtml / pkgCreate`；修掉 `calcPricing()` 在定价节点不存在时的空指针，避免 `renderDetail` 后半段事件绑定整段中断。
- **R25-3 箱规 → 一条可复制**
  - `boxSpecText(p)` 取值：型号列（最右列=箱规）→ 规格 → 装箱数 → 产品档案 carton；卡片只显示 `<code id="boxSpecVal">105g*30</code>` + 「复制」按钮（`#boxSpecCopy`，`copyText` 只复制箱规本身），不再渲染整张宽表格；导入箱规表时同步写回 `p.carton`。
- **R25-4 渠道物料包（核心定位）**
  - 新数据字段 `p.chImgs = {jd:{main:[],detail:[],label:[]}, tm:{...}}`：一个产品 N 个渠道各一套，互不混用；产品库每行新增渠道物料包小标签（`chPkgTagsHtml`：渠道 + 主/详张数）。
  - 详情页新增「渠道物料包」切换条（随产品右侧渠道标注出现，点渠道即切到该渠道自己的物料）；无物料包的渠道显示通用素材只读 + 建立按钮。
  - 「下载全部素材」按当前渠道打包（zip 名带 `_渠道名`）；`assetGroupHtml` 徽标「XX 渠道物料包 · 可单张修改」。
- **保留未动**：右侧「渠道标注」的勾选与「待上架/已上架」开关本次未改（属用户操作习惯，改动前先确认）；核心定位里「不做渠道状态」可作为下一轮整改项。
- **验收**：`verify_r25.py` 20/20、`verify_r25_flow.py` 17/17（入库写渠道包 / 白底首图 / images 顺序 / 单张删除不影响其它渠道与通用 / 箱规复制文本=180g*24）；回归 R24 10/10、R23 19/19、R22 22/22、R21 24/24、R20 18/18、R19 28/28 全过。

## R25 收尾补充（2026-12-28 09:35）
- **登录态回归修复（重要）**：R24 之后的改动把 `loggedInUser()` 的定义覆盖丢了 → 刷新后门禁误判未登录 / 当前用户回落成 USERS[0]。已补回：
  - `loggedInUser()` 重新定义：读 `ck_asset_login_v1`（localStorage/sessionStorage），USERS 里找不到时返回占位 `{id}`（登录键在 = 已登录，不能被用户列表未同步完踢回登录页）。
  - `currentUserId()` 优先 `AUTH_LS_KEY`；`currentUser()` 无登录态不再回落成第一个人（返回只读访客）。
  - `bindShell()` 启动恢复当前用户时按「已登录用户 → 当前用户键 → 默认」顺序，不再让旧键残留把已登录的徐贵英改成 U-001（许沐澄）。
  - `initLoginGate()` 只要登录键在就 hideLogin（不被云端同步期间的 showLogin 覆盖）；`bootAuth.finishAuth()` 只有确实没有登录键时才显示登录页；同步完成后补一次 renderNav/renderCrumb。
  - 实测：登录 → 刷新后 `lv.hidden=true` 且 `currentUser()=徐贵英`；live_r24 after_reload_logged_in=true。
- **测试不再污染线上云端**（根因：本地回归脚本关了 `ASSET_SB.enabled=false` 但 `pushMetaDb/pushCertsDb/syncTrashCloud/pushPermsKey/pushPerms/pushTrash` 没看开关，且 `req()` 无入口拦截；R22 测试用随机中文账号并把真实成员许沐澄账号改成 hujun185/abc123）：
  - `req()` 入口：`S.enabled === false` 直接抛错不请求（读写全隔离）；
  - `pushMetaDb/pushCertsDb/syncTrashCloud/pushPermsKey/pushPerms/pushTrash` 均加 `enabled === false` 短路；
  - `persistAuth/persistPerms` 的 payload 过滤「测」开头测试成员；`applyAuthFromCloud` 不把云端残留测试账号补进本地；
  - 云端已恢复：`asset_auth` 11 人密码 cz123456（许沐澄 xiaochuan）、`asset_perms` 11 人、`asset_meta` 清空、`asset_products` 删掉测试品 CZ-U567892（12-26 遗留），现 10 个真实产品。
  - `reg_verify_r22.py` 改用固定测试账号「测R22临时成员」且不再改真实成员的账号密码。
- **线上状态**：https://www.whzmfqm.cn/ 537,167 字节 · md5 4dd8c84eae（与本地一致）。验证：live_r24 全过（含刷新保持登录）；live_r25 20/20；live_r25_flow 17/17；本地 verify_r25 20/20、verify_r25_flow 17/17、R19 28/28、R20 18/18、R21 24/24、R22 22/22、R23 19/19、R24 10/10。
- **体验细节**：云端同步完成、本地已登录时不再弹登录页；每次打开未登录仍显示登录页（R12 约定不变）。

## R26（2026-12-28）上传归类规则对齐：主图 800×800 + 详情在 images 按详情名 + 标签图 OCR 取 UPC
- **用户给出的上传规则**（12-28）：
  1. 详情图在 `images/` 文件夹中，按「详情命名」（如 `xxx详情_01.jpg`）即可 —— 按详情名归入详情图；
  2. 主图是 **800×800** 尺寸（详情不是 800×800）；
  3. UPC 码需要在对应图片标签中 OCR 扫描后采集，用于给上传图片命名 / 标注（关键：能按 UPC 检索到）。
- **实现（asset-library/index.html）**：
  - 新增尺寸探测：`probeImageSize(url)` / `probeUploadSizes(list)`（`Image.naturalWidth/Height`，结果缓存在 `IMG_SIZE_CACHE` 与 `u.size`），上传后异步探测并刷新归类；
  - 尺寸判定：`assetKindBySize` / `isMainSize`（方形 700–900，即 800×800 / 750×750 → 主图）/ `isDetailSize`（宽 750、高>宽或高≥1000 → 详情）；
  - 新归类优先级 `assetClassifyUpload26`：① 文件名含「标签图/标签」→ 标签 ② **尺寸**（800×800 主图 / 长图详情）③ `images/` 文件夹 → 详情 ④ 文件名 主图/详情/包装 ⑤ `assetKindOfFile` 兜底；`guessAssetForFile` 统一复用该函数，不再自己判类型；
  - 详情排序：`images/` 切片按自然序（_01→_02→_10），根目录长图（如 790×9251 详情长图）排最后；
  - `batchMainPid` / `batchOnlyProduct` 支持多层文件夹（含【PDD】/（拼多多）/京东/天猫/猫超/小象/抖音/快手 渠道前缀，和「包装更新/主图详情/资料」等后缀归一）—— 真实目录 `【PDD】聚山味草果60g-包装更新/1.jpg` 这类也能自动归到「聚山味 草果 60g」；
  - **标签图 OCR 取 UPC**：`ocrUploadsForUpc` 对「没 UPC、也没匹配到产品」的图（最多 6 张，优先 标签/包装 与竖图）调用现有 `ocrImage`，`upcFromOcrTexts` 从 OCR 文本提取 13 位条码（69 开头优先 + EAN-13 校验位校验）；命中库内产品后自动归属（`data.ocr=true`，预览显示「按标签图 OCR 的 UPC 匹配」并带 `ocrUpc/ocrPid`）；入库前 `await probeUploadSizes` + `await ocrUploadsForUpc` 兜底；
  - 预览/结果文案：上传预览显示尺寸（`800×800`）与类型；跳过文案改为「图片类型已按尺寸/文件名识别，但没匹配到产品」，不再误报「文件名不符合命名规范」；上传页规则说明同步改成「主图 800×800 / 详情在 images 按详情名」。
- **验收**：`verify_r26.py` 16/16（尺寸判定 / 草果文件夹 / 通用文件名 / OCR 取 UPC / 预览文案）；`verify_r26_real.py` 10/10（桌面真实素材：香叶10g、松茸生抽560g、草果60g 三套目录）；线上 `live_r26_real.py` 10/10；回归 R25 20/20、R25_flow 17/17、R24 10/10、R23 19/19、R22 22/22、R21 24/24、R20 18/18、R19 28/28。
- **线上**：index.html 546,290 字节 · md5 0a11889238；云端产品 10 个、账号 11 人、meta 空，未被测试污染。

## R27（2026-12-28 10:36）上传后「找标签页 → OCR 扫 UPC → 明确产品 → 可检索」
- **用户反馈（截图：上传 21 张 01.02.jpg / 01.03.jpg …，全部显示「跳过：文件名不符合命名规范…」）**：
  「无法上传文件，核心是文件上传后，找到对应的标签页，用OCR扫描，明确这个产品的UPC，保证可以检索到」
- **根因**：① 上传后只按文件名/文件夹猜产品，猜不到就报「命名不符合规范」；② OCR 只在标签批量入库那条链路里，素材上传（素材库批量上传）没接；③ 没有「用 OCR 读到的 UPC 给整批图片定归属」的机制。
- **实现（asset-library/index.html）**：
  - `ocrPickLabelCandidates()`：从本批「没匹配到产品」的图里挑候选（文件名含 标签/包装 > 竖图/长图 > 其它），最多 8 张；
  - `ocrUploadsForUpc()`（重写）：对候选图跑 `ocrImage`（线上 /api/ocr 404 时自动落到 ocr.space）→ `upcFromOcrTexts` 取 13 位 UPC → 写 `u.ocrUpc / u.ocrTexts / u.ocrPid`；命中库内产品即返回 `{p,u,upc}`；
  - `assetFileItems()`：本批只要有一张 OCR 出 UPC 并命中产品，**本批所有认不出产品的图都归它**（`data.by='标签 OCR · UPC xxxx'`、`data.ocr=true`）；单张自己的 OCR 结果优先；
  - `addAssetFiles()`：上传后自动串联 `probeUploadSizes → OCR → 刷新`，命中后 toast「已通过标签页 OCR 识别 UPC xxxx → 匹配到「产品名」」；
  - 上传预览弹窗新增按钮 **「识别 UPC 并匹配产品」**（`#apvOcrBtn` → `runOcrMatchFromPreview()`）；卡片显示 `UPC xxxx · 已匹配 / 库内无此 UPC / 识别中…`；
  - 旧文案「命名不符合规范（需 UPC_类型_序号.jpg）」全部替换为引导：「没匹配到产品：点上方「识别 UPC 并匹配产品」从标签图读 UPC，或在文件名里写上 UPC / 产品名」；
  - `assetUpcName()`：按 `UPC_主图_01 / UPC_详情_01 / UPC_标签_01` 给上传图生成规范名；结果页 msg 标注「按标签图 OCR 的 UPC 匹配 · 命名为 xxx」。
- **验收**：
  - `verify_r27.py` 9/9（模拟 OCR：只 1 张候选被扫 → 9 张全部归到 6922547693023，类型按尺寸 800×800 主图 / 750×1200 详情，规范命名，入库归到产品）；
  - 线上 `live_r27.py` 9/9（同用例线上跑通）；
  - 线上真实 OCR `live_r27_real.py`：上传真实标签图（.gh_work/qhfp_label_test.jpg）→ 3 轮轮询内 OCR 返回 37 行文本 → 读出 `6922547693344` → 自动匹配产品「聚山味 青红花椒粉 100g」（CZ-JSW-QHFP100）；
  - 回归：verify_r26 16/16、verify_r26_real 10/10、live_r26_real 10/10、live_r25_flow 17/17、R19–R25 全过；云端产品 10 个、账号 11 人未被污染。
- **线上**：index.html 551,836 字节 · md5 8d1687013d。

## R28（2026-12-28）UI 全面改为 Apple 风格
用户提供 Apple 风格规范（浅灰画布 #f5f5f7 / 白卡 24px / 系统蓝 #0071e3 / 500ms 缓动 / SF Pro Display / 无粗黑边框 / 无多种强调色）。
- **实现方式**：不重写 933 个类名，而是「令牌替换 + 主题覆盖层」：
  - `:root` 变量改为 Apple 令牌（`--apple-grey #f5f5f7`、`--card-white #ffffff`、`--system-blue #0071e3`、`--success-green #34c759`、`--alert-red #ff3b30`、`--text-1 #1d1d1f`、`--text-2 #86868b`、`--r-card 24px`、`--r-btn 999px`、`--r-input 12px`、`--ease-apple cubic-bezier(0.25,0.1,0.25,1)`、`--dur 500ms`、`--shadow-card / --shadow-card-hover / --shadow-btn`）；旧变量 `--pink/--mint/--yellow/--ink/--rule...` 全部映射到新色板，全站引用自动跟随；
  - 在 `</style>` 前注入主题覆盖层（约 400 行 CSS）：侧栏毛玻璃白 + 胶囊导航（选中=系统蓝）、48px Vibrancy 顶栏、白卡 24px 圆角、按钮全圆角（主按钮系统蓝 + 蓝光晕）、输入框 12px 圆角灰底 + 聚焦 2px 蓝环、标签胶囊、首页 Hero 改黑色舞台（56px 标题）、渠道卡/统计卡白底悬浮、详情页右侧 #channelCard 保留黑色舞台、弹窗白卡 24px、上传预览网格卡片化、登录页白卡 28px + 系统蓝胶囊按钮；
  - 二次清理残留粗黑边框（详情页 barcode/kv/label-figure、批量入库 scan-preview/batch-thumb/review-thumb、团队页/账号页输入框、.modal-body、.panel、.mp-card 等）。
- **动效**：hover 上浮 + 阴影扩散 500ms `cubic-bezier(0.25,0.1,0.25,1)`；`prefers-reduced-motion` 下全部关闭。
- **验证**：截图走查（登录/首页/产品库/详情/批量上传/上传预览弹窗/渠道/团队/账号/回收站）；`live_r28.py` 10/10（画布灰、字体栈、白卡 24px 圆角无粗黑边、登录胶囊蓝、主按钮系统蓝、侧栏毛玻璃、OCR 按钮仍在）；回归 verify_r27 9/9、r26 16/16、r26_real 10/10、r25 20/20、r25_flow 17/17、R19 28/28、R20 18/18、R21 24/24、R22 22/22、R23 19/19、R24 10/10。
- **测试断言更新**（原断言测的是旧漫画配色）：R19 光标 → 2px 系统蓝；R20 登录页聚焦 → 白底 + 2px 蓝环；R22 角色下拉 → 浅灰底黑字。
- **线上**：index.html 601,542 字节 · md5 ce7cb39861；云端 10 个产品 / 11 个账号未被污染。

## R29（2026-12-28）颜色加深 + 背景改白 + Apple 动效
用户反馈「颜色太浅了，整体颜色深一点，背景用白色，动效也用 apple 的」。
- **令牌加深**：画布 `--apple-grey` 改 `#ffffff`（白底）；`--text-2 / --muted` 由 `#86868b` → `#515154`；`--rule` → `#b8b8bd`；新增 `--surface-inset:#f2f2f4`（白底上的凹槽灰，用于输入框/缩略图/占位）与 `--line:rgba(0,0,0,.12)`（白底分隔线，比灰底时更深一档）。
- **白底层次**：卡片/面板/表格/弹窗等原本靠 `#f5f5f7` 灰底区分，改为 **1px 描边**（`--line`）+ 轻阴影；侧栏与顶栏白底半透明白（.88）+ 1px 描边；表格表头 `#f7f7f9`。
- **残留漫画风清理**（上轮未覆盖到的）：侧栏 `comic-nav` 黄色块 + 黑色粗边 → 透明底 + 选中项系统蓝胶囊（`input:checked + label`）+ 蓝光晕；三步骤条 `.steps-bar` 粗黑线 → 白底 1px 描边卡片 + 灰底方块编号 + 蓝色高亮；流程串联条 `.link-bar` 粗黑边 → 白卡 + 胶囊步骤；团队页 `.team-row.me` 淡黄背景 → 浅蓝高亮、角色徽章统一小胶囊、角色下拉改原生箭头；批量页 `.drag-del-tip` / `.trash-btn` 描边改细。
- **Apple 动效（500ms / cubic-bezier(0.25,0.1,0.25,1)）**：
  - 卡片 hover：上浮 4px + 阴影扩散 `0 20px 40px rgba(0,0,0,.08)` + 描边加深（仅 `@media (hover:hover) and (pointer:fine)`，触屏不误触）；产品图缩放 1.05；
  - 按钮：hover 上浮 2px + 蓝光晕，active `scale(.96)`（120ms 回弹），过渡 500ms；
  - 弹窗 / 上传预览：`appleRise` 从下方 24px 上浮 + 遮罩 `appleFade`；
  - 卡片入场：`appleIn` 淡入上浮，首屏 4 项 60ms 递进错峰；
  - 页面切换：`go()` 给 `#view` 加 `view-in` 类（`appleView` 500ms 淡入上浮）；
  - 表格行 hover：左侧 3px 系统蓝竖条（`::before` scaleY 过渡）+ 浅灰底；
  - 图标按钮 / 头像 / 返回 / 分页：按下 scale(.94)；搜索框聚焦图标变蓝放大 1.06；
  - 侧栏导航：hover 浅底、选中项蓝底 + 蓝光晕（glider 失效已用纯 CSS 兜底）；
  - toast：500ms 滑入；
  - `prefers-reduced-motion: reduce` 下全部动画/过渡关闭。
- **验证**：`live_r29.py` 10/10（白底 #ffffff、登录页白底、卡片 1px 描边、灰色加深 #515154、主按钮蓝胶囊+光晕、侧栏蓝胶囊、卡片 hover transform+0.5s、按钮 cubic-bezier、表格行左侧蓝条）；截图走查 6 个界面（登录/首页/产品库/详情/批量入库/团队）；功能回归 R19–R27 全部通过；云端 10 个产品 / 11 个账号未被污染。
- **线上**：index.html 625,237 字节 · md5 8a7a7548bd。

## R30（2026-12-28 12:10）标签图 OCR 读出 UPC 但库内没有 → 自动建档，整批不再失败
用户反馈：上传「陕西梅花椒」标签图，图上条码 6922547693887（`6 922547 693887`）没被识别，导致图片无法批量上传。
- **定位**：ocr.space 实测能读出 `6 922547 693887`，`upcFromOcrTexts` 能正确拼成 `6922547693887`（校验位通过）。真正原因是 **资产库里没有这个 UPC 的产品档案**（10 个产品里无 6922547693887）→ 整批图都匹配不到产品 → 全部显示「跳过：UPC 尚未入库 / 没匹配到产品」。
- **实现（asset-library/index.html）**：
  - 新增 `upcProductNameFromTexts(texts)`：从标签 OCR 文本取产品名（「产品名称：…」行 → 含品牌行 → 首行，剥离配料/保质期等后缀）；
  - 新增 `ocrFindOrCreateProduct(upc, texts)`：库里已有该 UPC → 复用；没有 → `addProductFromData` 自动新建档案（名称取标签图产品名、`ocrNew=true` 标记），**UPC 为唯一主键，重复调用不重复建档**；
  - `ocrUploadsForUpc` 读到 UPC 后直接调用 `ocrFindOrCreateProduct` 写 `u.ocrPid`，并返回 `created` 标志；
  - `assetFileItems` 的本批 OCR 归位（`ocrHit` / 单张）兼容 `ocrPid`，新档案下的主图/详情/标签全部按尺寸归类；
  - 入库结果 msg 标「已按 UPC 新建档」；预览弹窗提示由「库内没有这个 UPC，请先建档」改为「已按 UPC 新建档，可直接入库」；按钮 toast 区分「新建档案 / 匹配到」。
- **验证（线上真实链路）**：`live_r30_real.py` —— 用用户截图（转 jpg 作为 File）走完整 `addAssetFiles` 链路：OCR 读出 `6922547693887` → 自动建档「陕西梅花椒」(ocrNew) → 文件归到该 UPC；`live_r30_flow.py` —— 标签 + 详情一批：入库后 `assets.detail 1 / label 2`，按 UPC 可检索 `searchable:true`，**无跳过**；`verify_r30.py` 10/10（含 800×800 主图 / 750×1200 详情分类、不重复建档）；回归 R19–R27 全过；云端未污染。
- **线上**：index.html 627,504 字节 · md5 a6cab1c162。

## R31（2026-12-28 14:20）条码识别改为本地 ZXing（不再依赖 OCR 服务，UPC 读不出问题根治）
用户反馈：上传 21 张「陕西梅花椒 25g」图，标签图条码 `6922547693887` 读不出，全部显示「未匹配到产品」，无法批量上传。
- **定位（逐层排查）**：
  1. 截图里那张标签图本身是清晰的（条码区可读，`6 922547 693887`）；
  2. 线上实测 `ocr.space` 直接返回 **HTTP 429**：`E581: Rate limit reached for the shared 'helloworld' demo key`（共享演示 key 被限流）→ OCR 无文字 → 无 UPC → 整批失败；
  3. 线上 `/api/ocr` 仍是 404（自建 OCR 未部署），所以只有失败的那条路可走。
- **实现（asset-library/index.html，离线可跑）**：
  - 内联 **ZXing**（`@zxing/library@0.21.3` UMD 源码直接嵌入，~336KB，不依赖任何外部域名/网络）；
  - 新增 `zxingReadUpc(src)`：多尺度（1 / 1.2 / 0.85 / 1.5 / 0.7 / 1.8 / 2.2）+ 反色 + `TRY_HARDER`，用 `MultiFormatReader` 读 **EAN-13 / EAN-8 / UPC-A / CODE_128**，13 位校验位必须通过，**多尺度投票**（≥2 票提前结束）避免个别缩放的误读（实测 1.6 倍会误读成 9922717693287，投票后被正确值覆盖）；
  - 新增 `zxingUploadsForUpc(list)`：对候选图上跑 ZXing，命中即写 `ocrUpc / ocrSource='zxing' / ocrLabelSelf=true`，并复用 `ocrFindOrCreateProduct` 自动建档；
  - `ocrUploadsForUpc` 改为**先 ZXing、后 OCR**：ZXing 读不到才走 OCR 服务（保留 R27/R30 的 OCR 兜底与自动建档逻辑）；
  - 「扫出条码的那张图」标记 `ocrLabelSelf`，归类时归为**标签 JPG**（此前会被 800×800 尺寸误判成主图）；
  - 预览标签与 toast 显示来源（·条码 / ·文字），未识别提示区分「条码/文字识别失败」。
- **验收**：
  - `verify_r31.py` 9/9（真实用户截图 → ZXing 读出 6922547693887、投票 2 票、OCR 429 时仍成功、自动建档、归位）；
  - `verify_r31_flow.py` 7/7（标签+主图+详情 3 张：ZXing 读码 → 建档 → 入库 `main 1 / detail 1 / label 2`）；
  - 线上 `live_r31.py` 连续 4 次 9/9（首版 base64 内联偶发解码失败导致 ZXing 为空 → 改为源码直接内联后稳定）；`live_r31_flow.py` 7/7；
  - 回归：R30 10/10、R27 9/9、R26 16/16、R26 真实素材 10/10、R25 20/20、R25_flow 17/17、R19–R24 全过；云端 10 个产品未被污染。
- **线上**：index.html 969,784 字节 · md5 18001e6101。
- **说明**：OCR.space 演示 key 仍会被限流；若要 OCR 文字兜底可用，需换成个人正式 key（`OCR_SPACE_KEY`）。ZXing 条码识别是离线本地跑，不受该限流影响。

## R32（2026-12-28 16:30）界面白底 + 上传读码彻底修好（21 张图场景）
用户四点反馈：① 登录 UI 不变 ② 首页放在一个板块、不要黑色看不清 ③ 提醒栏背景框变白 ④ 仍无法识别 UPC、无法上传。
- **② 首页 Hero 黑底 → 白底**：`.hero` 改 `#ffffff` + 1px 细描边 + 文字 `#1d1d1f / #636366`，`mark` 用浅蓝底系统蓝字；输入框改灰槽+蓝聚焦环；按钮系统蓝；chips 白底细边。详情页右侧 `#channelCard` 同步改白底（原黑色块看不清）。
- **③ 提醒栏 hover 不再变黑**：旧规则 `.alert-tile:hover{background:#000;color:#fff}` 会让鼠标悬停的卡片变成黑底白字（截图里中间那块）→ 覆盖为 **白底 + 悬停浅蓝 `rgba(0,113,227,.06)` + 深色字**，`.alert-tile.warn` 同改。
- **① 登录页未改**：本轮新增样式不涉及 `.login-*`（已核对）。
- **④ UPC 识别不出来的真因（R31 之后仍有）**：
  1. **页面加载时序**：内联 ZXing 库执行晚于用户点击上传（文件 ~975KB，解析慢，实测 `readyState=loading` 时 `window.ZXing` 为空）→ 上传后的自动识别链拿不到库，直接回落到 429 的 OCR。
  2. **候选排序把标签图排到最后**：旧排序把「标签名 > 竖图 > 其它」，21 张图里方形主图抢在前面，8 张上限内轮不到标签图（用户截图 21 张全红）。
  3. 单张读码尺度过慢（含 2.2 倍误读且耗时）。
- **修复**：
  - `ensureZXing(ms)`：等库就绪（轮询），`zxingReadUpc` / `ocrUploadsForUpc` 调用前先 `await ensureZXing`；
  - `addAssetFiles` 链路：`probeUploadSizes → ensureZXing(8000) → ocrUploadsForUpc`，未命中时 **延迟重试**（2.5s × 6 次，等库就绪再跑）；
  - **候选重排** `ocrPickLabelCandidates`：文件名含「标签/包装/条码/label」+100；含品牌或品名关键词（川珍/聚山味/梅花椒/花椒/辣椒…）+20；带规格 `250g` +6；竖图 +12；方形（主图）−8 → 21 张图里「陕西梅花椒25g.jpg」排第 1，1 秒内命中；
  - 上限 8 → 12；`zxingReadUpc` 尺度去掉 2.2（保留 1 / 0.85 / 1.2 / 1.5 / 1.8，命中即停）。
- **验证**：
  - 本地 `verify_r32.py` 8/8（Hero 白底、提醒栏白底、hover 不变黑、上传三张 → ZXing 读出 6922547693887 → 标签/主图/详情归类）；
  - **21 张图场景**（`_dbg_r46.py` / `live_r46.py`）：候选顺序首项=陕西梅花椒25g.jpg，1 秒命中，`files with data: 21 / 21`（本地与线上均通过）；
  - 线上 `live_r32.py` 8/8；回归 R31 9/9、R31_flow 7/7、R30 10/10、R27 9/9、R26 16/16、R26_real 10/10、R25 20/20、R25_flow 17/17、R19–R24 全过。
  - 截图：首页 Hero 白底、提醒栏三卡白底深字。
- **线上**：index.html 975,757 字节 · md5 6b59c1ab36。
