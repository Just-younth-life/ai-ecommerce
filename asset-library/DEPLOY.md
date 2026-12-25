# 部署到 whzmfqm.cn（Vercel + Supabase）

## 0. Supabase 建表（一次性）

打开 https://supabase.com/dashboard/project/ybwwdogsduxizahjggtr/sql/new

把 **`schema.sql`** 全部内容粘贴进去 → Run。它做四件事：

1. 建 `asset_products`（产品主数据）
2. 建 `asset_files`（图片元数据）
3. 给两张表加 RLS 策略（anon 可读写，单人跑通阶段）
4. 给 `storage.objects` 加 `asset-library` 桶的读写策略（不跑这步前端传图会 403）

> 桶 `asset-library` 已经建好（public，单文件上限 50MB）。schema.sql 里也会再 ensure 一次。

## 1. 把文件推到 GitHub

本目录（`asset-library/`）要整体放到仓库 `Just-younth-life/ai-ecommerce` 的 `asset-library/` 子目录。

```bash
cd D:/创意美工
set GITHUB_TOKEN=<PAT>
python push_to_github.py --prefix asset-library   # 预演（先看会推什么）
```

> 注意 `push_to_github.py` 默认推的是 `creative-dashboard/`，这里要用 `--prefix asset-library`。
> 也可以网页端 Upload files：解压本目录，把 `asset-library` 文件夹拖到仓库根。

## 2. Vercel 新建项目

<https://vercel.com/new> → Import `Just-younth-life/ai-ecommerce`

| 项 | 值 |
|---|---|
| Project Name | `asset-library` |
| **Root Directory** | `asset-library` |
| Framework Preset | Other |
| Build / Output / Install | 留空 |

部署完成后会拿到 `asset-library-xxx.vercel.app`。

## 3. 绑定 whzmfqm.cn + DNS

Vercel 项目 → Settings → Domains → 添加 `whzmfqm.cn` 和 `www.whzmfqm.cn`。

到**阿里云 → 云解析 DNS → whzmfqm.cn** 加：

| 类型 | 主机记录 | 记录值 |
|---|---|---|
| A | `@` | `216.198.79.1` |
| A | `@` | `64.29.17.1` |
| CNAME | `www` | Vercel 页面给出的 CNAME 值（通常是 `<hash>.vercel-dns-017.com`） |

等 DNS 生效（10 分钟内），Vercel 自动签 HTTPS。打开 `https://www.whzmfqm.cn/` 即可看到「☁ 云端已连接」。

## 4. 数据流说明

- **产品**：启动时 `GET /rest/v1/asset_products`；表里为空 → 页面继续显示 8 个演示产品并提示「云端暂无产品数据」。
- **图片**：在「素材管理」里替换/添加的图片，点「保存素材」时上传到 Storage `asset-library` 桶，路径 `products/<产品id>/<main|detail|label>/<时间戳>-<文件名>`，再把路径写回 `asset_products.imgs`。刷新页面后从 `imgs` 拼公开 URL 显示。
- **容量**：Supabase Storage 免费 1GB。当前跑通够用；超过 1GB 时换 Cloudflare R2（免费 10GB，100G 约 $1.6/月）——只需替换 `uploadImage` / `publicUrl` 两个函数。
- **入口**：`index.html` 里 `window.ASSET_SB` 配置（url/key/table/bucket）；改项目或换表名只改这里。

## 5. 待办（M2）

- 真实产品清单（CSV/Excel）→ 导入 `asset_products`
- 超过 1GB 时切 R2
- 正式上线前收紧 RLS（目前 anon 可读写），并 rotate 对话里出现过的密钥
