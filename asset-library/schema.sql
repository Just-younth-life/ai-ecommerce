-- ============================================================
-- 川珍食品电商上架资产库 · 建表 + RLS + Storage 策略
-- 在 Supabase SQL Editor 执行一次：
--   https://supabase.com/dashboard/project/ybwwdogsduxizahjggtr/sql/new
-- 与创意看板共用同一个 Supabase 项目（tables: asset_products / asset_files）
-- ============================================================

-- 0) 存储桶（已通过 API 创建：asset-library，public=true；这里兜底再跑一次无害）
insert into storage.buckets (id, name, public, file_size_limit)
values ('asset-library', 'asset-library', true, 52428800)
on conflict (id) do update set public = true, file_size_limit = 52428800;

-- 1) 产品主数据
create table if not exists public.asset_products (
  id text primary key,                 -- 如 CZ-2601
  upc text,
  name text,
  short text,
  cat text,
  spec text,
  hue integer default 14,
  sellpoint text,
  cost text,
  size text,
  weight text,
  carton text,
  skus jsonb default '[]'::jsonb,      -- [[规格名, 价格, 库存, 是否启用], ...]
  ingredients text,
  allergen text,
  shelf_life text,
  storage text,
  std text,
  sc text,
  maker text,
  origin text,
  assets jsonb default '{"main":0,"detail":0,"label":0}'::jsonb,
  imgs jsonb default '{"main":[],"detail":[],"label":[]}'::jsonb,  -- Storage 对象路径数组
  ch jsonb default '{}'::jsonb,        -- 各渠道上架状态
  updated text,
  sort_no integer default 0,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- 2) 图片元数据（可选，便于统计与回收站）
create table if not exists public.asset_files (
  path text primary key,               -- Storage 对象路径，如 products/CZ-2601/main/01.jpg
  product_id text,
  kind text,                           -- main / detail / label
  size bigint,
  mime text,
  created_at timestamptz default now()
);

-- 3) 授权 & RLS（单人跑通阶段：匿名可读写，正式上线前请收紧）
grant usage on schema public to anon, authenticated;

alter table public.asset_products enable row level security;
alter table public.asset_files enable row level security;

drop policy if exists asset_products_anon_all on public.asset_products;
create policy asset_products_anon_all on public.asset_products
  for all to anon, authenticated using (true) with check (true);

drop policy if exists asset_files_anon_all on public.asset_files;
create policy asset_files_anon_all on public.asset_files
  for all to anon, authenticated using (true) with check (true);

-- 4) Storage 策略：公开读（public bucket 自动允许）+ 匿名可增删改对象
drop policy if exists asset_storage_anon_read on storage.objects;
create policy asset_storage_anon_read on storage.objects
  for select using (bucket_id = 'asset-library');

drop policy if exists asset_storage_anon_write on storage.objects;
create policy asset_storage_anon_write on storage.objects
  for insert to anon, authenticated with check (bucket_id = 'asset-library');

drop policy if exists asset_storage_anon_update on storage.objects;
create policy asset_storage_anon_update on storage.objects
  for update to anon, authenticated using (bucket_id = 'asset-library') with check (bucket_id = 'asset-library');

drop policy if exists asset_storage_anon_delete on storage.objects;
create policy asset_storage_anon_delete on storage.objects
  for delete to anon, authenticated using (bucket_id = 'asset-library');
