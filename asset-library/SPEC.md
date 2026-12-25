# 川珍食品电商上架资产库 · 规格 v1（2026-12-25）

## 背景

- 原型文件：`E:\川珍-管培\CZ美工工具\美工工具历史\素材库\川珍食品电商上架资产库_原型.html`（240KB / 3888 行），已复制为 `asset-library/index.html`。
- 用户需求（2026-12-25）：
  1. 产品要换成**真实产品**（当前 `PRODUCTS` 是 8 条演示数据）。
  2. 图片容量：一台电脑约 20G，长期约 100G，目前先跑通少量。
  3. **独立新站**，域名 `whzmfqm.cn`。
  4. 放现有 `Just-younth-life/ai-ecommerce` 仓库的**新子目录** `asset-library/`。
  5. DNS 记录等 Vercel 项目建好后再定；最终用户在阿里云加 `A @` / `CNAME www`。
  6. 用户是单人使用，现阶段「基本跑通」优先于完备。

## 容量与后端结论（先定结论，再做）

| 方案 | 免费容量 | 100G 预估成本 | 结论 |
|---|---|---|---|
| **Cloudflare R2** | 10 GB 存储 + 出站流量免费 | 约 **$1.6/月**（90GB 超出 × $0.015） | ✅ **推荐**：容量与成本都对得上 |
| Supabase Storage | 免费 1 GB；Pro $25/月含 100 GB | Pro 约 ¥180/月 | 仅当不介意付费才可用，免费不够 |
| 直接进 Git 仓库 | — | — | ❌ 仓库会膨胀到不可用 |

- 跑通阶段（少图、验证链路）：**先用 Supabase Storage 免费 1 GB** 即可（与看板同项目/同密钥，零成本最快落地）。
- 上量阶段（>1GB）：**切 Cloudflare R2**，代码里只换一个存储适配器（adapter），页面不改。
- 图片访问必须走**公开读**（bucket public / public URL），否则页面每张图都要鉴权。
- 图片上传需要「写权限」凭据：**不能把 service_role / secret 放前端**。跑通阶段用 Supabase publishable key + RLS/Storage policy；R2 用预签名或 Worker 代理（后话）。

## 核心架构

```
asset-library/
├── index.html          # 单页应用（由原型改造）
├── SPEC.md             # 本规格
└── assets/             # （可选）拆出的 js/css，先保持单文件
```

改造目标：

1. **数据层**：`PRODUCTS` 演示数据 → 从 Supabase 读（新表 `asset_products` + `asset_files` 元数据），没有数据时保留演示 Seed 或空态。
2. **图片层**：`assetSrc()` / `ensureImgs()` / `saveAssetDraft()` 改走 Storage 公开 URL；上传走 Storage API；不再用 `blob:` 或 `artSvg` 占位（无图时显示空态）。
3. **持久化**：当前原型无 localStorage/后端，刷新即丢 → 改为 Supabase 持久化。
4. **真实产品**：等用户提供真实产品清单（CSV/Excel 或口述字段），入 `asset_products`。

## 数据库（Supabase 新建表，与看板 ck_* 表同项目）

```sql
-- 产品主数据
create table if not exists public.asset_products (
  id text primary key,               -- 如 CZ-2601
  upc text, name text, short text, cat text, spec text,
  hue integer default 14,
  sellpoint text, cost text, size text, weight text, carton text,
  skus jsonb default '[]',           -- [[规格名, 价格, 库存, true], ...]
  ingredients text, allergen text, shelf_life text, storage text, std text,
  sc text, maker text, origin text,
  assets jsonb default '{"main":0,"detail":0,"label":0}',
  imgs jsonb default '{"main":[],"detail":[],"label":[]}',   -- 存 Storage 对象路径
  ch jsonb default '{}',             -- 渠道状态
  updated text,
  created_at timestamptz default now()
);

-- 图片元数据（可选：方便统计/回收站）
create table if not exists public.asset_files (
  path text primary key,             -- Storage 对象路径 e.g. products/CZ-2601/main/01.jpg
  product_id text, kind text,        -- main/detail/label
  size bigint, mime text,
  created_at timestamptz default now()
);
```

- RLS：匿名只读 `select`；写（insert/update/delete）先对 anon 开放（单人用，与看板同样先跑通，后面收紧）。
- Storage bucket：`asset-library`（public）。

## 前端改造清单（按文件/函数）

| 位置 | 现状 | 目标 |
|---|---|---|
| `PRODUCTS`（L925） | 硬编码 8 条演示 | 启动时 `GET /rest/v1/asset_products`，为空则显示空态并保留演示 |
| `assetSrc(p, kind, i)`（L2536） | 返回内存 `p.imgs` 或 `artSvg` | 返回 Storage 公开 URL（`p.imgs[kind][i]` 已存路径时拼 base） |
| `ensureImgs(p)` | 内存补位 | 不变或改为读 `p.imgs` |
| `saveAssetDraft(p)`（L2565） | 写 `p.imgs` 为 blob URL | 上传到 Storage，存**对象路径**，再 upsert `asset_products.imgs` |
| `addAssetFiles` / `addUploadFiles`（L2151/2160） | 只 push 内存 | 上传 Storage 后写库 |
| 启动入口 | 无初始化 | `bootAsset()`：读 products → 渲染 |

## 里程碑（先跑通，后上量）

**M1（跑通，本次）**
- 建表 `asset_products` + bucket `asset-library`（public）；
- 前端接 Supabase 读产品 + 上传/替换/删除图片到 Storage；
- 部署：`asset-library/` 推 GitHub → Vercel 新项目（Root=asset-library）→ 绑 `whzmfqm.cn` → 用户加 DNS；
- 验收：打开 `https://whzmfqm.cn/` 能看到产品列表；上传 1 张图刷新后还在；`asset_products.imgs` 有路径记录。

**M2（真实产品）**
- 用户给真实产品清单 → 导入 `asset_products`；演示数据清掉或归档。

**M3（上量）**
- 超过 1GB 时切 Cloudflare R2（存储适配器替换）；缩略图生成；批量上传队列/进度。

## 未决/需确认

- 真实产品清单还没给（等 CSV/Excel 或字段）。
- 跑通阶段确定用 Supabase Storage 免费 1GB（等用户确认；不介意 $25/月也可直接上 Pro）。
- Vercel 新项目名：建议 `asset-library`（与目录同名）。
