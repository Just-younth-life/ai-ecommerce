/* ============================================================
   创意看板 · Supabase 云同步层（纯前端 PostgREST，零 CDN、零依赖）
   ------------------------------------------------------------
   表：ck_tasks（任务明细）/ ck_batches（导入批次）/ ck_state（共享状态）
   写入：导入表格 → CK.SB.pushImport(rows, report)
   读取：启动 → CK.SB.boot() → CK.applyRemote(rows, batches, state)
   ============================================================ */
(function (CK) {
  "use strict";
  const CFG = window.CK_SUPABASE || {};
  const BASE = String(CFG.url || "").replace(/\/+$/, "");
  const KEY = String(CFG.key || "");
  const T_TASKS = CFG.tasksTable || "ck_tasks";
  const T_BATCHES = CFG.batchesTable || "ck_batches";
  const T_STATE = CFG.stateTable || "ck_state";

  const SB = CK.SB = {
    enabled: !!(BASE && KEY),
    cfg: { url: BASE, key: KEY, tasksTable: T_TASKS, batchesTable: T_BATCHES, stateTable: T_STATE },
    status: { level: "checking", msg: "检测中…", rows: 0, at: null },
    onStatus: null,     // function (status)
    onSync: null         // function (result)
  };

  /* ---------------- 状态 ---------------- */
  function setStatus(level, msg, rows) {
    SB.status = {
      level: level, msg: msg,
      rows: rows == null ? SB.status.rows : rows,
      at: new Date()
    };
    if (typeof SB.onStatus === "function") {
      try { SB.onStatus(SB.status); } catch (e) { /* ignore */ }
    }
    return SB.status;
  }
  function notify(result) {
    if (typeof SB.onSync === "function") {
      try { SB.onSync(result); } catch (e) { /* ignore */ }
    }
    return result;
  }
  function err(code, message) {
    const e = new Error(message);
    e.code = code;
    return e;
  }

  /* ---------------- PostgREST 请求 ---------------- */
  function headers(extra) {
    return Object.assign({
      "apikey": KEY,
      "Authorization": "Bearer " + KEY,
      "Content-Type": "application/json",
      "Accept": "application/json"
    }, extra || {});
  }
  function baseUrl() { return String(SB.cfg.url || BASE || "").replace(/\/+$/, ""); }
  async function req(path, opt) {
    opt = opt || {};
    if (!SB.enabled) throw err("off", "Supabase 未配置（缺少 url / key）");
    let r;
    try {
      r = await fetch(baseUrl() + "/rest/v1/" + path, {
        method: opt.method || "GET",
        headers: headers(opt.headers),
        body: opt.body || undefined,
        cache: "no-store"
      });
    } catch (e) {
      throw err("network", "无法连接 Supabase（网络或代理拦截）：" + (e && e.message ? e.message : e));
    }
    const text = await r.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
    if (!r.ok) {
      const code = data && (data.code || data["sb-error-code"]);
      const raw = (data && (data.message || data.hint)) || (typeof data === "string" ? data : "") || ("HTTP " + r.status);
      if (r.status === 404 && code === "PGRST205") {
        throw err("missing_table", "云端数据表还没创建（" + T_TASKS + "）；请先在 Supabase SQL Editor 执行 supabase/schema.sql");
      }
      if (r.status === 404) throw err("missing_table", "表或接口不存在：" + raw);
      if (r.status === 401 || r.status === 403) throw err("denied", "权限被拒绝（密钥无效或 RLS 策略未开放）：" + raw);
      throw err("http", "HTTP " + r.status + "：" + raw);
    }
    return { data: data, headers: r.headers, status: r.status };
  }

  /* ---------------- 探测 / 计数 ---------------- */
  async function probe() {
    if (!SB.enabled) { setStatus("off", "未配置 Supabase", 0); return { ok: false, code: "off" }; }
    try {
      const r = await req(T_TASKS + "?select=id&limit=1", { headers: { "Prefer": "count=exact" } });
      const cr = r.headers.get("content-range") || "";
      const total = cr && cr.indexOf("/") >= 0 ? (parseInt(cr.split("/")[1], 10) || 0) : 0;
      setStatus("ok", "云端已连接", total);
      return { ok: true, count: total };
    } catch (e) {
      setStatus(e.code || "error", e.message, 0);
      return { ok: false, code: e.code, error: e.message };
    }
  }

  /* ---------------- 读取 ---------------- */
  async function pullTasks() {
    const out = [], size = 1000;
    for (let off = 0; ; off += size) {
      const r = await req(T_TASKS + "?select=payload&order=id.asc&limit=" + size + "&offset=" + off);
      const chunk = Array.isArray(r.data) ? r.data : [];
      chunk.forEach(x => {
        const p = x && x.payload;
        if (p && typeof p === "object" && p.id != null) out.push(p);
      });
      if (chunk.length < size) break;
    }
    return out;
  }
  async function pullBatches() {
    try {
      const r = await req(T_BATCHES + "?select=meta&order=created_at.desc&limit=1000");
      return (Array.isArray(r.data) ? r.data : []).map(x => x && x.meta).filter(Boolean);
    } catch (e) { return []; }
  }
  const STATE_KEYS = ["overrides", "edits", "learn", "settings"];
  async function pullState() {
    // 只取已知 key：pg 的 select=key,value 不带 where 会拉全表，ck_state 目前只有这 4 个键
    try {
      const inList = STATE_KEYS.map(k => '"' + k + '"').join(",");
      const r = await req(T_STATE + "?select=key,value&key=in.(" + encodeURIComponent(inList) + ")");
      const o = {};
      (Array.isArray(r.data) ? r.data : []).forEach(x => { if (x && x.key) o[x.key] = x.value; });
      STATE_KEYS.forEach(k => { if (!(k in o)) o[k] = null; });
      return o;
    } catch (e) { return {}; }
  }

  /* ---------------- 写入 ---------------- */
  const TASK_COLS = [
    "task_key", "owner", "product", "created_date", "done_date", "contact", "contact_person",
    "contact_label", "status", "dept", "progress", "brand", "brand_label", "channel",
    "channel_label", "task_type", "new_old", "spec", "spec_label", "pack", "kind", "sku",
    "lead_days", "workload", "import_batch", "source_file", "created_at"
  ];
  function norm(v, col) {
    if (v == null || v === "") return null;
    if (col === "lead_days" || col === "workload") {
      const n = Number(v);
      return isFinite(n) ? n : null;
    }
    if (typeof v === "object") return JSON.stringify(v);
    return v;
  }
  function toRecord(r) {
    const o = { id: String(r.id), payload: r, synced_at: new Date().toISOString() };
    TASK_COLS.forEach(c => {
      if (c === "task_key") o[c] = [r.owner, r.product, r.created_date, r.contact].join("|");
      else o[c] = norm(r[c], c);
    });
    return o;
  }
  async function pushTasks(rows) {
    const recs = (rows || []).map(toRecord);
    for (let i = 0; i < recs.length; i += 200) {
      await req(T_TASKS, {
        method: "POST",
        body: JSON.stringify(recs.slice(i, i + 200)),
        headers: { "Prefer": "resolution=merge-duplicates,return=minimal" }
      });
    }
    return recs.length;
  }
  async function pushBatch(report) {
    if (!report || !report.id) return;
    const m = {
      id: String(report.id), time: report.time || null,
      files: Array.isArray(report.files) ? report.files : [],
      sheets: report.sheets || 0,
      total: report.total != null ? report.total : null,
      added: report.rows != null ? report.rows : (report.added || 0),
      duplicates: report.duplicates != null ? report.duplicates : null,
      anomalies: report.anomalies != null ? report.anomalies : null,
      dedupe: report.dedupe !== false, note: report.note || "", meta: report
    };
    await req(T_BATCHES, {
      method: "POST", body: JSON.stringify(m),
      headers: { "Prefer": "resolution=merge-duplicates,return=minimal" }
    });
  }
  async function pushImport(rows, report) {
    if (!SB.enabled) return notify({ ok: false, code: "off", added: 0 });
    if (!rows || !rows.length) return notify({ ok: true, added: 0 });
    try {
      const n = await pushTasks(rows);
      try { await pushBatch(report); } catch (e) { /* 批次失败不影响明细 */ }
      const p = await probe();
      return notify({ ok: true, added: n, cloudCount: p.count });
    } catch (e) {
      setStatus(e.code || "error", "云端写入失败：" + e.message);
      return notify({ ok: false, code: e.code, error: e.message, added: 0 });
    }
  }
  async function pushLocal() {
    if (!SB.enabled) throw err("off", "Supabase 未配置");
    const ds = CK.datasetForSync ? CK.datasetForSync() : { rows: [], batches: [] };
    let n = 0;
    if (ds.rows.length) n = await pushTasks(ds.rows);
    for (const b of (ds.batches || [])) {
      try { await pushBatch(b); } catch (e) { /* ignore */ }
    }
    const p = await probe();
    return notify({ ok: true, added: n, cloudCount: p.count });
  }
  async function deleteBatch(id) {
    if (!SB.enabled) return { ok: false, code: "off" };
    try {
      await req(T_TASKS + "?import_batch=eq." + encodeURIComponent(id), { method: "DELETE" });
      await req(T_BATCHES + "?id=eq." + encodeURIComponent(id), { method: "DELETE" });
      await probe();
      return notify({ ok: true, deleted: id });
    } catch (e) { return notify({ ok: false, code: e.code, error: e.message, deleted: id }); }
  }

  /* ---------------- 共享状态（节流） ---------------- */
  let stateTimer = null;
  const pending = {};
  let stateChain = Promise.resolve();   // 串行化写入，避免并发 upsert 冲掉同一行

  async function writeState(key, value) {
    await req(T_STATE, {
      method: "POST", body: JSON.stringify({ key: key, value: value }),
      headers: { "Prefer": "resolution=merge-duplicates,return=minimal" }
    });
    SB.stateWrites = (SB.stateWrites || 0) + 1;
    SB.lastStateWrite = new Date();
    return { key: key };
  }
  function scheduleState(key, value) {
    if (!SB.enabled) return;
    pending[key] = value;
    clearTimeout(stateTimer);
    stateTimer = setTimeout(() => {
      const jobs = Object.keys(pending).map(k => [k, pending[k]]);
      Object.keys(pending).forEach(k => delete pending[k]);
      stateChain = stateChain.then(async () => {
        for (const [k, v] of jobs) {
          try { await writeState(k, v); }
          catch (e) { setStatus(e.code || "error", "云端设置写入失败：" + e.message); }
        }
      });
    }, 600);
  }
  /** 立即写入（不等节流），返回 Promise；供设置页「同步到云端」用 */
  function pushState(values) {
    const obj = Object.assign({}, values || {});
    stateChain = stateChain.then(async () => {
      for (const k of Object.keys(obj)) {
        try { await writeState(k, obj[k]); } catch (e) { /* 单个失败不影响其余 */ }
      }
      return true;
    });
    return stateChain;
  }

  /* ---------------- 启动 ---------------- */
  async function boot() {
    const p = await probe();
    if (!p.ok || CFG.autoPull === false) return p;
    try {
      const [rows, batches, state] = await Promise.all([pullTasks(), pullBatches(), pullState()]);
      if (CK.applyRemote) CK.applyRemote(rows, batches, state);
      if (CK.initFilters) CK.initFilters();
      if (CK.renderAll) CK.renderAll();
      setStatus("ok", "云端已连接 · " + rows.length + " 条", rows.length);
      return { ok: true, rows: rows.length, batches: batches.length, state: state };
    } catch (e) {
      setStatus(e.code || "error", "云端读取失败：" + e.message);
      return { ok: false, code: e.code, error: e.message };
    }
  }

  /* ---------------- 建表 SQL（供页面「复制」按钮使用） ---------------- */
  SB.SCHEMA_SQL = [
    "create table if not exists public.ck_tasks (",
    "  id text primary key, task_key text, owner text, product text,",
    "  created_date text, done_date text, contact text, contact_person text, contact_label text,",
    "  status text, dept text, progress text, brand text, brand_label text,",
    "  channel text, channel_label text, task_type text, new_old text,",
    "  spec text, spec_label text, pack text, kind text, sku text,",
    "  lead_days double precision, workload double precision,",
    "  import_batch text, source_file text, created_at text,",
    "  payload jsonb not null default '{}'::jsonb, synced_at timestamptz not null default now()",
    ");",
    "create index if not exists idx_ck_tasks_batch on public.ck_tasks(import_batch);",
    "create table if not exists public.ck_batches (",
    "  id text primary key, time text, files jsonb, sheets integer, total integer, added integer,",
    "  duplicates integer, anomalies integer, dedupe boolean, note text, meta jsonb,",
    "  created_at timestamptz not null default now()",
    ");",
    "create table if not exists public.ck_state (",
    "  key text primary key, value jsonb not null, updated_at timestamptz not null default now()",
    ");",
    "grant usage on schema public to anon, authenticated;",
    "grant select, insert, update, delete on public.ck_tasks, public.ck_batches, public.ck_state to anon, authenticated;",
    "alter table public.ck_tasks enable row level security;",
    "alter table public.ck_batches enable row level security;",
    "alter table public.ck_state enable row level security;",
    "drop policy if exists ck_tasks_anon_all on public.ck_tasks;",
    "drop policy if exists ck_batches_anon_all on public.ck_batches;",
    "drop policy if exists ck_state_anon_all on public.ck_state;",
    "create policy ck_tasks_anon_all on public.ck_tasks for all to anon, authenticated using (true) with check (true);",
    "create policy ck_batches_anon_all on public.ck_batches for all to anon, authenticated using (true) with check (true);",
    "create policy ck_state_anon_all on public.ck_state for all to anon, authenticated using (true) with check (true);"
  ].join("\n");

  Object.assign(SB, {
    setStatus, probe, pullTasks, pullBatches, pullState, pushTasks, pushBatch, pushImport,
    pushLocal, deleteBatch, scheduleState, pushState, writeState, boot, req, notify,
    stateKeys: STATE_KEYS
  });
})(window.CK);
