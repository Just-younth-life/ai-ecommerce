# 川珍香辛料 · AI 电商物料工作台 V2 · Spec 规格与目录约定 v1

> 整理日期：2026-12-25 ｜ 适用目录：`E:\川珍-管培\CZ美工工具\美工工具creative\`
> 说明：本目录此前散落了 40+ 文件（备份、补丁脚本、浏览器缓存、Key），已做一轮归档整理；本文件把「产品规格」与「目录约定」固化成书面依据，后续迭代以本文件为准。

---

## 一、目录结构（整理后）

```text
美工工具creative/
├─ 川珍香辛料AI电商物料工作台_V2.html   ← 唯一主文件（单文件前端，~590KB / 5910 行）
├─ 启动代理.cmd                          ← 双击启动本机代理（调用 ark_proxy.ps1）
├─ ark_proxy.ps1                         ← 本机代理（PowerShell 版，当前在用）
├─ ark_proxy.mjs                         ← 本机代理（Node 版，旧路线，保留备用）
├─ ark_key.txt                           ← 方舟 Key（主）
├─ ark_key_flash.txt                     ← 方舟 Flash 独立 Key（可选，缺省回退 ark_key）
├─ mm_key.txt                            ← MiniMax Key
├─ 豆包API key.txt                       ← 早期遗留 Key，代理不读取（建议确认后删）
├─ proxy_log.txt                         ← 代理运行日志（可随时清空）
├─ skills/
│  └─ ecom-bulk-layer/SKILL.md          ← 技能包：批量换产品图 + 分层微调
├─ spec/                                 ← 【本目录】规格文档，新增迭代说明都放这里
│  └─ 川珍AI电商物料工作台_Spec规格与目录约定_v1.md
└─ _archive/                             ← 归档区（确认不再用可整包删除）
   ├─ backups/   ← 12 个历史备份 HTML（含 .bak、各 UI 风格改版前快照）
   ├─ patches/   ← 15 个历史补丁脚本与补丁页（含 4 个误命名 `node *.mjs`）
   ├─ drafts/    ← 草稿（当前为空）
   ├─ screenshots/ ← UI 走查截图（原 .screenshots/）
   └─ edgeprof-cache/ ← 原 .edgeprof（Edge 浏览器临时配置缓存，非项目文件）
```

**命名规范**：新文档一律进 `spec/`，命名 `主题_类型_版本_vN.md`（如 `川珍AI电商物料工作台_Spec规格与目录约定_v1.md`）；备份统一进 `_archive/backups/`，不要堆在根目录。

---

## 二、产品定位

面向川珍（食品调味品）创意部/美工的 **AI 电商物料工作台**：一个可离线打开的单文件网页，把「换产品图、批量改字、技能提示词复用、图片翻译、主图/详情图生成」收进同一个工作台。

- 运行方式：本地双击 HTML 打开（无构建、无依赖安装），需配一个本机代理来保管 API Key。
- 使用者：美工 / 运营（非开发），所以所有交互按「上传 → 框选 → 生成 → 导出」的傻瓜链路设计。

---

## 三、信息架构

左侧主导航（一级）4 项：

| 导航 | 模块 | 说明 |
| --- | --- | --- |
| 表格改字 | `main` | 表格驱动批量改字（标题/时间/价格/规格等），适合大批量 SKU |
| 批量处理 · 换产品图 | `bulk` | 阶段一换产品图 → 阶段二批量改 时间/名称/卖点/规格/价格 → 原尺寸导出 `编号.png`；**默认落地页** |
| 技能卡片库 | `skill` | 提示词/技能包沉淀：分层 Skill 包、版本历史、拖拽分组、导入导出 |
| 图片翻译 | `tz` | 中文电商图 → AI 原位翻译英文，保持版式与商品，框外像素不动 |

快捷入口（顶部 tab）：`gen` 主图生成、`batch` 批量生成图、`detail` 详情图生成、`ref` 参考竞品设计。

保留但不在主导航的 pane（共用引用，勿删）：`split` 主图拆分、`replace` 批量替换图片位、`text` 普通改字。
共 11 个 pane：`main / gen / detail / split / batch / ref / replace / bulk / skill / text / tz`。

---

## 四、功能规格（按模块）

### 4.1 批量处理 · 换产品图（bulk，主力模块）

链路：**上传模板主图 → 框选图片位与文字框 → 上传 SKU 表格 + 产品图 → 阶段一换品 → 确认 → 阶段二改字 → 导出**。

- 本地 canvas 合成，**不依赖模型**（批量换品零成本）；文字改法默认 `local`（AI 原位改写需二次确认）。
- 产品图位 1/2/3 + 产品名称文字框；框外像素一律不动；框选支持 8px 吸附、Esc 取消、Ctrl+Z 撤销。
- 填充方式 `contain`（完整） / `cover`（铺满裁切）；输出尺寸 `origin / 800 / 1000 / 1200`。
- 并发 1–30，默认 2；支持导入/导出工程（`bulkLImport/bulkLExport`）。
- 高级项折叠：分层 / 中台回传 / 导出问题 CSV。

### 4.2 表格改字（main）与普通改字（text）

- `main`：CSV/XLSX 解析（XLSX 走 CDN `xlsx@0.18.5`），表格驱动批量改字；兼容 GBK/UTF-8 解码、字段校验、预览（`csvPreview`）。
- `text`：已有模板图上框选文字区 → 批量改字 → 批量导出。

### 4.3 主图生成 / 详情图生成 / 批量生成图 / 参考竞品设计 / 主图拆分 / 批量替换图片位

- `gen` 主图生成：上传产品图 → 选技能卡 / 平台规格 / 套图类型（白底/场景/卖点/细节/尺寸/全套5图）→ 事实锁定 `FACT_LOCK` → AI 出图 → 自动质检 `qcImage`。
- `detail` 详情图：每条卖点直接交给 AI 出图，支持技能卡与平台规格。
- `batch` 批量生成图：直接上传图片/文件 → AI 逐张生成多张变体，无母版。
- `ref` 参考竞品：竞品参考图 + 我方产品图 → AI 重制我方主图（不复制竞品品牌与文案）。
- `split`：详情页长图按块拆分 → 扩成 800×800 主图。
- `replace`：底图拖框替换位 + 固定产品 PNG + 固定文字 → 替换并 AI 补全背景。

**平台规格（`PLATFORMS`）**

| key | 名称 | 尺寸 |
| --- | --- | --- |
| auto | 自动（不限制） | — |
| taobao / jd / pdd / cat / hc | 淘宝天猫 / 京东 / 拼多多 / 猫超 / 慧采 主图 1:1 | 1200×1200 |
| douyin | 抖音竖版 9:16 | 1080×1920 |
| detail | 详情图 3:4 | 1200×1600 |

**套图类型（`SHOTS`）**：auto 跟随技能 / white 白底 / scene 场景 / sell 卖点 / detail 细节 / size 尺寸 / suite5 全套 5 图。

### 4.4 图片翻译（tz）

- 上传中文电商图 → AI 识别 → 原位替换英文；框内像素锁定、框外不动；支持批量导出。
- 字体 `CZ_TZ_FONT`、引擎 `CZ_TZ_ENGINE`（默认 `auto`）存 localStorage。
- **工程实现不在主 HTML 内**（平移自独立 `图片翻译_独立包`），主 HTML 只挂入口与结果回传（`cz-translate-done` postMessage 协议，`window.__czTranslateSeed` 注入种子）。

### 4.5 技能卡片库（skill）

- 分层 Skill 包（卡片）：`SK_STORE='cz_skills_v2'`，备份 `cz_skills_bak`（`BAK_STORE`），历史最多 `HISTORY_MAX=20`。
- 支持：分组（`grpOrder`）、拖拽换组、版本历史 `edits/ver`、回收站 `trash`、隐藏 `hidden`、导入导出。
- 内置曲线 Skill 示例见 `skills/ecom-bulk-layer/SKILL.md`。

---

## 五、数据与存储约定

`localStorage` 键（同一浏览器、同一文件路径共享）：

| 键 | 内容 |
| --- | --- |
| `cz_wb_v2` | 全局配置 `CFG`（供应商、模型、队列、工具服务地址） |
| `cz_skills_v2` | 技能卡片库 |
| `cz_skills_bak` | 技能库自动备份 |
| `cz_bulk_role` | 批量页角色（图片/文字视图） |
| `cz_acct` | 个人设置（昵称/手机/邮箱） |
| `CZ_TZ_FONT` / `CZ_TZ_ENGINE` | 图片翻译字体 / 引擎 |
| `cz_seeded_v1` | 内置技能是否已首次播种 |

**迁移逻辑**：`loadCfg()` 内按 `cfgVer` 升级（v2→v3 把 MiniMax 从直连改为走本机代理），改配置默认值时记得同步 `DEF` 与 `cfgVer`。

---

## 六、本机代理（Key 与接口）

- 启动：双击 `启动代理.cmd` → 运行 `ark_proxy.ps1`（PowerShell，无需 Node），监听 `http://127.0.0.1:8879`。
- Key 只从同目录读取，前端永不出现：`ARK_KEY`/`MM_KEY` 环境变量优先，否则读 `ark_key.txt` / `ark_key_flash.txt` / `mm_key.txt`。
- 上游：方舟 `https://ark.cn-beijing.volces.com/api/v3`；MiniMax `https://api.minimaxi.com/v1/images/generations`（`MM_GROUP` / `mm_group.txt` 可选）。
- 模型：默认 Pro `doubao-seedream-5-0-pro-260628`；局部改字 `/ai_edit` 单独用 Flash `doubao-seedream-5-0-flash-260915`（Pro 会「创意化」重绘，改字更差）。

**路由表（`ark_proxy.ps1`）**

| 方法与路径 | 用途 |
| --- | --- |
| `GET /` `/health` `/models` | 探活 / 模型列表（工作台页头代理徽标用 `/health`，超时 2.2s） |
| `GET /debug/ark` `/debug/mm` `/debug/echo` | 调试（仅本机） |
| `GET /img?url=` | 图片转存（绕 CORS） |
| `POST /v1/flash/images/generations` | 方舟 Flash 生图/改图（按命名空间锁模型） |
| `POST /v1/pro/images/generations` | 方舟 Pro 生图/改图 |
| `POST /v1/(pro|flash)/images/edits` | 方舟 edits |
| `POST /v1/mm/images/generations` | MiniMax 文生图 |
| `POST /ai_edit` | 局部改字（Flash），批量改字/图片翻译 AI 引擎共用 |

- 日志：`proxy_log.txt`（格式 `MM-dd HH:mm:ss [标签] 内容`），可随时清空。
- `ark_proxy.mjs` 是 Node 版旧实现（端口同为 8879），当前不启动，保留兜底。
- 工作台配置：`DEF.tool.svcBase = 'http://127.0.0.1:8879'`；`DEF.image` 默认 3 个走代理的供应商 + `tt2`（未接入）。

---

## 七、UI 与设计约定

- **单文件、零构建**：HTML 内联 CSS/JS；外部仅 2 个 CDN（jsDelivr 的 `xlsx`、飞书字体）+ 本地代理。
- **主题是覆盖层叠加**：`<style>` 中按顺序追加 v3 暖绿纸感 → v4 新拟物 → v5 液态玻璃 → v6 GitHub → 企业简洁风 → 毛玻璃 → 扁平设计风 → Stripe 风格 → 批量面板紧凑化。**最后加载的覆盖层生效（当前为 Stripe 风格）**，作者可用注释锚点（`/* ===== UI 精修 vX … ===== */`）定位。
- 硬性 UI 质量线（来自 2026-12-23 体检与改版）：正文对比度 ≥ 4.5:1、字号 ≥ 12px、焦点环 2px、`aria-label` 必填、点击目标 ≥ 32px、`prefers-reduced-motion` 降级。
- 风格变更走「备份 → 改 → 截图回归」三步；备份进 `_archive/backups/`。

---

## 八、开发与迭代流程约定

1. 改主 HTML 前先备份到 `_archive/backups/`，命名 `工作台_V2_备份_<改动点>前_YYYYMMDD.html`。
2. 改动较大时用**临时补丁脚本**（参考 `_archive/patches/` 的 `rep(old,new,label)` 单次匹配模式：匹配数必须为 1，否则报错中止）；补丁用完即归档到 `_archive/patches/`，不留在根目录。
3. 改完做回归：对比度 / 字号 / 溢出 / 功能冒烟（批量 3/3、分层、Ctrl+Z 等）。
4. 测试脚本、临时 profile、截图统一进 `_archive/`；`.edgeprof` 这类浏览器缓存不属于项目，直接删。
5. 新建文档（规格/说明/记录）进 `spec/`。
6. 注意：本机 bash 对含中文路径的 `node -e` 有时会重复执行，产生重复片段 → 改完 grep 去重，小改动优先用编辑器直接改。

---

## 九、当前状态与未完成项（2026-12-25）

- **主文件**：`川珍香辛料AI电商物料工作台_V2.html`，5910 行 / 590,830 字节（12-25 08:48 最后修改）。
- **待确认**：`_patch_stage2.js`（两阶段 UI：阶段一确认后才进入文字画布）**尚未应用到主文件**（主文件内无 `stage2` / `applyBulkStages` 字段）。该补丁在 `_archive/patches/`，需要的话可再应用。
- **待确认**：根目录 `豆包API key.txt` 为早期遗留，代理不读取；确认无用后可删除。
- **待确认**：`_archive/` 整包确认不再需要后可直接删除（当前约 15MB：12 备份 + 15 补丁 + 22 张截图 + 浏览器缓存）。
- **UI 走查截图**：`_archive/screenshots/`（ui-v3/v4/v5/v6 共 22 张）。
- **历史文档**：`..\美工工具历史\工具文档\` 有旧的 Spec v2、UI 精修记录 v3–v6、体检与回归报告；建议后续把仍有用的内容逐步并入本 `spec/`。
