-- 创意看板 · Supabase 建表脚本
-- 用法：Supabase 控制台 → 左侧 SQL Editor → New query → 全选粘贴 → Run（只需执行一次）
-- 执行成功后，刷新 https://just-younth-life.github.io/ai-ecommerce/creative-dashboard/index.html
-- 页面顶栏会显示「☁ 云端已连接」；之后导入的表格数据会写入 public.ck_tasks。
--
-- 说明：GitHub Pages 是纯静态站，前端用的是 publishable key（公开密钥），
-- 因此下面的 RLS 策略对 anon 开放读写。任何拿到页面地址的人都能写入，
-- 若需收紧，请把策略改为只允许 select/insert，或改用 Edge Function + service_role。

-- ---------- 1. 任务明细表（一行 = 一条任务，导入后写入这里） ----------
create table if not exists public.ck_tasks (
  id              text primary key,
  task_key        text,
  owner           text,
  product         text,
  created_date    text,
  done_date       text,
  contact         text,
  contact_person  text,
  contact_label   text,
  status          text,
  dept            text,
  progress        text,
  brand           text,
  brand_label     text,
  channel         text,
  channel_label   text,
  task_type       text,
  new_old         text,
  spec            text,
  spec_label      text,
  pack            text,
  kind            text,
  sku             text,
  lead_days       double precision,
  workload        double precision,
  import_batch    text,
  source_file     text,
  created_at      text,
  payload         jsonb not null default '{}'::jsonb,
  synced_at       timestamptz not null default now()
);
create index if not exists idx_ck_tasks_batch on public.ck_tasks (import_batch);
create index if not exists idx_ck_tasks_key   on public.ck_tasks (task_key);
create index if not exists idx_ck_tasks_owner on public.ck_tasks (owner);
create index if not exists idx_ck_tasks_done  on public.ck_tasks (done_date);

-- ---------- 2. 导入批次表 ----------
create table if not exists public.ck_batches (
  id          text primary key,
  time        text,
  files       jsonb,
  sheets      integer,
  total       integer,
  added       integer,
  duplicates  integer,
  anomalies   integer,
  dedupe      boolean,
  note        text,
  meta        jsonb,
  created_at  timestamptz not null default now()
);

-- ---------- 3. 共享状态表（任务状态修改 / 明细修正 / 学习词典 / 设置） ----------
create table if not exists public.ck_state (
  key         text primary key,
  value       jsonb not null,
  updated_at  timestamptz not null default now()
);

-- ---------- 4. 权限：让 publishable key（anon）可读写 ----------
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.ck_tasks, public.ck_batches, public.ck_state to anon, authenticated;

alter table public.ck_tasks   enable row level security;
alter table public.ck_batches enable row level security;
alter table public.ck_state   enable row level security;

drop policy if exists ck_tasks_anon_all   on public.ck_tasks;
drop policy if exists ck_batches_anon_all on public.ck_batches;
drop policy if exists ck_state_anon_all   on public.ck_state;

create policy ck_tasks_anon_all   on public.ck_tasks   for all to anon, authenticated using (true) with check (true);
create policy ck_batches_anon_all on public.ck_batches for all to anon, authenticated using (true) with check (true);
create policy ck_state_anon_all   on public.ck_state   for all to anon, authenticated using (true) with check (true);

-- ---------- 5. 自检（应返回三行 ready） ----------
select 'ck_tasks'   as table_name, count(*) as rows from public.ck_tasks
union all select 'ck_batches', count(*) from public.ck_batches
union all select 'ck_state',   count(*) from public.ck_state;
