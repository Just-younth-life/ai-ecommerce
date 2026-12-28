# 云端代理（Supabase Edge Function）· Spec 问题与待办 v1

> 2026-12-25 15:00 检查结论，建议放到仓库 `Creative-design/spec/`（本地：`云端代理_Spec_问题与待办_v1.md`）

## 一、目标与现状

- 目标：`https://www.智脑.tech` 打开后**任何人**都能生图/改字，无需本机 8879 代理。
- 现状：前端已切换到 `https://ybwwdogsduxizahjggtr.supabase.co/functions/v1/proxy` 并自动带 apikey；
  Edge Function `proxy` 已部署，但**返回 500 WORKER_ERROR**；Vercel 端 `/api/proxy` 只支持单段路径（多段 404）。

## 二、问题清单

| # | 级别 | 问题 | 状态 |
|---|---|---|---|
| 1 | P0 | Supabase Edge Function `proxy` 返回 `500 {"code":"WORKER_ERROR"}`（带 apikey 能进函数，说明是函数内部报错：旧版用 `Deno.serve` + TS 类型注解可能解析失败 / 粘贴截断） | 待修：**用新版 `Supabase_EdgeFunction_proxy_index.ts` 重新粘贴并 Deploy** |
| 2 | P0 | Vercel 的 `Creative-design/api/proxy/[[...path]].js` 只匹配**单段**子路径；`/api/proxy/v1/test`、`/api/proxy/v1/flash/images/generations` 等多段返回 Vercel `NOT_FOUND` | 修法：改用 `api/[...all].js`（catch-all）或用 vercel.json rewrite；本次已备 `云端代理_修复_上传Git_20261225.zip`，但 GitHub 写不进去（连接器 403） |
| 3 | P1 | **GitHub 上的 `Creative-design/index.html` 还是旧版（/api/proxy）**：只要用户在 GitHub 提交任何文件（例如 asset-library），Vercel 会自动用 GitHub 版重新部署，把线上已部署的 Supabase 版覆盖回去（本次已发生 2 次：commit 412a2be 覆盖） | 待修：把本地 `D:/创意美工/_cloudproxy/index.html` 上传覆盖 GitHub |
| 4 | P1 | `PROXY_BASE` 曾是 `const` 定义在脚本中部，`let CFG=loadCfg()` 执行时处于 TDZ，`catch` 吞掉 → `svcBase()`/各通道 endpoint 永远停在 `/api/proxy`（已修：`var` 提到 `<script>` 顶部） | 已修（本地部署版） |
| 5 | P1 | 旧 `localStorage`（`cz_wb_v2`）里的 `/api/proxy/...` 不会自动换成 Supabase 地址（已修：`loadCfg()` 无条件 `_fixCfgMsgs` 把 `/api/proxy` 前缀替换为 `PROXY_BASE`） | 已修（本地部署版） |
| 6 | P1 | Edge Function 默认 verify_jwt → 前端请求带 `apikey`（publishable key）才能进函数（已修：`__sbFetchWrap` 自动加 `apikey` + `Authorization: Bearer`） | 已修（本地部署版） |
| 7 | P2 | 公开链接 + 共享 Key：任何拿到链接的人都能烧额度；未加访问口令 | 待定（用户选择了先不加） |
| 8 | P2 | 线上部署方式为 Vercel sourceless（`POST /v13/deployments`）——**它是完整快照**：漏传 index.html 会把首页变 404（本次发生后已恢复）；且任何 GitHub 提交都会覆盖它 | 记录在案：以 GitHub 为准，先把 index.html 传上去 |

## 三、已验证（CDP 打开 https://www.智脑.tech）

- `PROXY_BASE` = `https://ybwwdogsduxizahjggtr.supabase.co/functions/v1/proxy`
- `svcBase()` 与三个图片通道 endpoint 均已指向该地址（Flash/Pro/MiniMax）
- 请求带 apikey 后进入 Supabase 函数（返回 500 WORKER_ERROR 而非 401）
- 页面加载 0 JS 异常；`/api/proxy/health`（Vercel 版）仍 200 可作备份

## 四、待办（下一步）

1. **Supabase**：Edge Functions → `proxy` → 全选替换为 `Supabase_EdgeFunction_proxy_index.ts` → Deploy；
   验证 `GET /functions/v1/proxy/health`（带 apikey）→ 200。
2. **GitHub**：上传 `Creative-design/index.html`（新版）覆盖旧版；顺带上传 `Creative-design/api/[...all].js`、`vercel.json`。
3. **Vercel**：确认 `ai-ecommerce` root = `Creative-design`；域名 `智脑.tech`/`www.智脑.tech` 已绑定。
4. （可选）加访问口令；清理 GitHub 里旧的 `api/proxy/[[...path]].js`。

## 五、变更记录

| 时间 | 变更 |
|---|---|
| 2026-12-25 14:50 | 写 Supabase Edge Function 版（Deno）；前端改指 Supabase + apikey 包装 |
| 2026-12-25 15:00 | 线上验证：Supabase 函数 500 WORKER_ERROR；Vercel 多段 404；GitHub index.html 仍旧版；修 PROXY_BASE TDZ、loadCfg 前缀替换；sourceless 部署恢复线上（先后 3 次：误丢 index.html 后补回） |


---

## 15:46 更新（GitHub 已推送 + 函数 200）

- **GitHub 推送完成**：commit `ad75ec1ddd`（main）：更新了 `Creative-design/index.html`（Supabase 地址 + apikey 包装 + PROXY_BASE 提前定义）、`vercel.json`、新增 `creative-design/api/[...all].js`、更新 `Creative-design/api/proxy/[[...path]].js`、新增 `Creative-design/spec/云端代理_Spec_问题与待办_v1.md`。Vercel 自动部署 `ai-ecommerce-d7bd3uqns` READY（GitHub 版固定住了，不再怕覆盖）。
- **Supabase 函数 200**（path 解析修复生效）：`/functions/v1/proxy/health` → `{"ok":true,"ai":false,...,"minimax":false,"engine":"supabase-edge"}`。
- ⚠️ **ai:false、minimax:false**：Edge Function 还没配置 Secrets（ARK_KEY / ARK_KEY_FLASH / MM_KEY）。需在 Supabase Dashboard → Edge Functions → `proxy` → Secrets 添加（或用 CLI `supabase secrets set`）。
  本地 key 位置：`E://川珍-管培//CZ美工工具//美工工具creative//ark_key.txt`（ARK_KEY）、`ark_key_flash.txt`（ARK_KEY_FLASH）、`mm_key.txt`（MM_KEY）。


---

## 15:50 修复：测试连接走错地址（/api/proxy → PROXY_BASE）

- 截图报「Key 无效或无权限（401）…改成 /api/proxy/...」的原因：`testImageProvider` 里 fetch 地址是**硬编码 `/api/proxy/v1/test`**（早先把 8879 替换为 `/api/proxy` 时留下的），没走 `PROXY_BASE` → 打到 Vercel 多段 404，被误判成 401 文案。
- 已修：
  - `testImageProvider` 的判定加 `supabase.co/functions`；fetch 改为 `PROXY_BASE+'/v1/test'`
  - `imgProxy`、`cands.push` 同样改走 `PROXY_BASE`
  - `testResultText` 加分支：`未配置 ARK_KEY/MM_KEY` → 「云端代理还没配 Key：到 Supabase → Edge Functions → proxy → Secrets 填入…」
- 提交 `bcf4689288`（GitHub main），Vercel 自动部署 `ai-ecommerce-6x9klqsdt` READY。
- CDP 线上验证：`testImageProvider(CFG.image[0])` → `{status:0,body:"未配置 ARK_KEY"}`，文案为「云端代理还没配 Key…」，0 异常。
- **当前唯一待办**：Supabase → Edge Functions → `proxy` → Secrets 填入 `ARK_KEY` / `ARK_KEY_FLASH` / `MM_KEY`（值在 `E://川珍-管培//CZ美工工具//美工工具creative//` 的 3 个 txt 里）。填完 `health` 会返回 `ai:true,minimax:true`。


---

## 15:55 Supabase Secrets 已配置（通过 PAT 自动完成）

- 用户提供 Supabase PAT（`sbp_...`）。用 Management API 写入 Edge Function Secrets：
  `ARK_KEY`、`ARK_KEY_FLASH`、`MM_KEY`（值来自本机 3 个 key 文件）。
- 等函数冷启动后 `health` → `{"ok":true,"ai":true,"minimax":true,"engine":"supabase-edge"}`。
- `/v1/test` 三通道验证（不产生费用）：
  - flash → `ok:true`（上游 400 InvalidParameter，size 1x1 探测，符合预期）
  - pro → `ok:true`（同上）
  - minimax → `ok:true`（上游返回 200）
- 线上工作台 CDP 验证：`testImageProvider(CFG.image[0])` → 状态 400 → 文案「连通（HTTP 400）：空 prompt 被拒属正常，模型可用」（绿色）。
- 至此云端代理全链路可用：`www.智脑.tech` → Supabase Edge Function `proxy`（带 apikey）→ 方舟/MiniMax。


---

## 16:05 图片翻译加载动画（orbit-dots）

- 需求：图片翻译慢，加加载 UI（用 uibits.cn/component/orbit-dots 组件代码）。
- 实现（`Creative-design/index.html`）：
  - 新增 `TZ_ORBIT` + `tzOrbitLayout/tzOrbitTick/tzLoadShow/tzLoadText/tzLoadHide`：rAF 驱动，5 粒子 + 3 拖尾 + 虚环 + 霓虹紫 core（浅色页面版配色）；结束 `cancelAnimationFrame` 防残留；`prefers-reduced-motion` 隐藏粒子。
  - 执行卡按钮下方加 `#tzLoad` 占位；`doTz()` 开始 `tzLoadShow('正在翻译 N 张图片…')`，每张/每轮 `tzLoadText('正在翻译第 i / N 张：文件名', 副文案)`，`finally` 里 `tzLoadHide()`。
  - `renderTzPanel` 重绘时若 `TZ.busy` 自动恢复加载器显示。
- 提交 `605e31b0be`；Vercel 自动部署 READY；线上 CDP 实测：`.tz-orbit` 渲染（dots 20 = 5 主粒子+15 拖尾）、transform 随帧变化（粒子在动）、hide 后 rAF=0，0 异常。


---

## 16:15 「一直翻译中、没有输出」修复（第 1 轮即出图 + 线上生产恢复）

- 实测（CDP 线上）：doTz 并非卡死，第 1 轮 `/ai_edit` ≈18s 成功，第 2 轮补漏 ≈45s；旧逻辑要等两轮全完才把成品 push 进 TZ.out → 用户看到「翻译中 1/1…」很久、成品区 0。
- 修复：
  1. 抽 `tzFinalize(t,cv,W,H,eng)`（不翻译框贴回 + 清晰度保护 + toBlob）与 `tzOutName(t,seen)`；
  2. **第 1 轮完成即落一张成品**（用 cv 副本 cv1 避免污染补漏输入），`TZ.out.push` + `renderTzOut()` 立刻显示；
  3. 补漏轮结束后**替换** TZ.out 同一条（revoke 旧 blob URL）；文案改为「第 1 轮已出图，补漏第 N 轮…」；
  4. 加载器文案同步。
- 另发现并修复：线上 16:09 出现一个 **ERROR 的 sourceless 部署**（root 不存在）抢成生产，导致 `www.智脑.tech` 一度返回「川珍 · 运营上架资料库」/脚本 undefined；已用 GitHub 最新成功部署 redeploy（`dpl_ByJj1aZ5yp9JgE4wuiNSmBQEd4jN` → READY）恢复，线上恢复为工作台。
- 提交 `065f4cf48c`；Vercel 自动部署 `ai-ecommerce-fov1g0onf` READY。
- CDP 复测：t+15s `out=1`（第 1 轮成品出现，按钮「补漏第 2 轮」）；t+65s `busy=false, out=1, load=no` 全部结束，0 异常。
- 教训：**不要再对 root=Creative-design 的项目发 sourceless 部署**（文件里没带 root 结构就会 ERROR 并把生产带乱）；一律以 GitHub 提交为准。


## 2026-12-28：分析模型 401 与 /v1/analysis 透传

- 现象：模型配置→分析模型→测试连接 返回 HTTP 401。原因：前端**不保存 Key**（`p.apiKey` 恒空，`authOf` 无 Authorization 头），直连 `api.deepseek.com` 必然 401。
- 已改：`api/proxy.js` 新增 `POST /v1/analysis`（透传 `/chat/completions`，Key 从 Vercel 环境变量 `DEEPSEEK_API_KEY` / `ANALYSIS_API_KEY` 读），前端「测试连接」在缺 Key / 401 / 402 时给出明确提示。
- 还需：在 Vercel 项目（prj_mofGjFdkGLY67J59puimXNtPG14Q）→ Settings → Environment Variables 加 `DEEPSEEK_API_KEY`；前端把分析模型 endpoint 改成 `/api/proxy/v1/analysis`（模型名 deepseek-chat）。
- 注意：Vercel 项目 rootDirectory = `Creative-design`，`/api/proxy/*` 由 `Creative-design/api/proxy/[[...path]].js` 处理；`/v1/*` 路径实测在线上返回 404（待排查：可能被 Function 的 catch-all 规则挡住）。
