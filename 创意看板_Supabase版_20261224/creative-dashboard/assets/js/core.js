/* ============================================================
   创意看板 · 核心层
   工具函数 / 状态 / 本地存储（设置与任务状态覆盖）/ 筛选 / 选中与明细弹窗
   ============================================================ */
window.CK = window.CK || {};
(function (CK) {
  "use strict";

  CK.VERSION = "2026-12-16";
  CK.COLORS = ["#0891b2", "#2563eb", "#16a34a", "#d97706", "#7c3aed", "#dc2626", "#0d9488", "#db2777"];
  CK.GRAY = "#cbd5e1";
  CK.BLANK = {
    channel: "未标注渠道", brand: "未标注品类", contact: "未标注对接人",
    task_type: "未标注任务类型", spec: "未标注规格", pack: "未标注包装", kind: "未标注种类"
  };
  CK.STATUS = ["进行中", "阻塞待定", "已完成"];
  CK.ST_COLOR = { "进行中": "#2563eb", "阻塞待定": "#dc2626", "已完成": "#16a34a" };
  CK.GROUPS = {
    "任务情况": ["任务总量", "已完成", "进行中", "阻塞"],
    "品类": ["新品", "老品"],
    "效率": ["完成率", "平均时长"]
  };

  /* ---------------- 工具 ---------------- */
  const $ = (s, root) => (root || document).querySelector(s);
  const $$ = (s, root) => Array.prototype.slice.call((root || document).querySelectorAll(s));
  const esc = s => String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  const day = s => (s ? String(s).slice(0, 10) : "");
  const parseD = s => {
    if (!s) return null;
    const t = String(s).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) return null;
    const p = t.split("-");
    const d = new Date(+p[0], +p[1] - 1, +p[2]);
    return isNaN(d.getTime()) ? null : d;
  };
  const fmtD = d => {
    if (!d) return "";
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + dd;
  };
  const todayStr = () => fmtD(new Date());
  const daysBetween = (a, b) => {
    const da = parseD(a), db = parseD(b);
    if (!da || !db) return null;
    return Math.round((db - da) / 86400000);
  };
  const lab = (v, k) => (v == null || String(v).trim() === "" || String(v).trim() === "nan")
    ? (CK.BLANK[k] || "未标注") : String(v).trim();
  const uniq = a => Array.from(new Set(a));
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const blankLabel = k => CK.BLANK[k] || "未标注";
  const csvCell = v => '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"';
  const progOf = r => (r.progress && String(r.progress).trim() && String(r.progress).toLowerCase() !== "nan")
    ? String(r.progress) : "—";
  const stTag = s => {
    const cls = s === "已完成" ? "t-done" : (s === "阻塞待定" ? "t-block" : "t-doing");
    return '<span class="tag ' + cls + '">' + esc(s) + '</span>';
  };

  Object.assign(CK, {
    $, $$, esc, day, parseD, fmtD, todayStr, daysBetween, lab, uniq, clamp,
    blankLabel, csvCell, progOf, stTag
  });

  /* ---------------- 状态 ---------------- */
  const S = {
    page: "cockpit",
    start: null, end: null, depts: [], owners: [],
    group: "任务情况", gran: "周", share: "渠道", mdim: "品类",
    kbview: "紧凑清单", kbfilter: "全部",
    report: {
      quick: "近30天", start: null, end: null, threshold: 7,
      views: { person: "图表", cat: "热力图", type: "图表", wip: "图表" },
      detailQ: "", detailPage: 1, detailSize: 50
    },
    sel: null
  };
  CK.S = S;

  /* ---------------- 本地存储 ---------------- */
  const SET_KEY = "ck_site_settings_v1";
  const OV_KEY = "ck_site_overrides_v1";

  function loadSettings() {
    try {
      const raw = localStorage.getItem(SET_KEY);
      if (!raw) return;
      const o = JSON.parse(raw) || {};
      ["group", "gran", "share", "mdim", "kbview", "kbfilter"].forEach(k => {
        if (typeof o[k] === "string") S[k] = o[k];
      });
      if (o.report && typeof o.report === "object") {
        const r = o.report;
        if (typeof r.quick === "string") S.report.quick = r.quick;
        if (typeof r.start === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.start)) S.report.start = r.start;
        if (typeof r.end === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.end)) S.report.end = r.end;
        if (typeof r.threshold === "number") S.report.threshold = clamp(Math.round(r.threshold), 1, 90);
        if (r.views && typeof r.views === "object") {
          Object.keys(S.report.views).forEach(k => {
            if (typeof r.views[k] === "string") S.report.views[k] = r.views[k];
          });
        }
      }
    } catch (e) { /* 隐私模式或禁用存储时静默降级 */ }
  }
  function saveSettings() {
    try {
      localStorage.setItem(SET_KEY, JSON.stringify({
        group: S.group, gran: S.gran, share: S.share, mdim: S.mdim,
        kbview: S.kbview, kbfilter: S.kbfilter,
        report: {
          quick: S.report.quick, start: S.report.start, end: S.report.end,
          threshold: S.report.threshold, views: S.report.views
        }
      }));
    } catch (e) { /* ignore */ }
  }
  CK.loadSettings = loadSettings;
  CK.saveSettings = saveSettings;

  /* ---------------- 共享设置（交付时效阈值等，存 Supabase ck_state.settings） ----------------
     需跨设备共享 / 影响全站口径的少量设置放云端；其余视图偏好仍只存本机。
     CK.SB.scheduleState("settings", ...) 会节流写 ck_state，boot() 时回填。 */
  function sharedSettings() {
    return {
      threshold: clamp(Math.round(S.report.threshold || 7), 1, 90),
      updated_at: new Date().toISOString()
    };
  }
  /** 回填云端设置；返回是否应用了云端值 */
  function applySharedSettings(remote) {
    if (!remote || typeof remote !== "object") return false;
    let applied = false;
    if (typeof remote.threshold === "number" && isFinite(remote.threshold)) {
      const v = clamp(Math.round(remote.threshold), 1, 90);
      if (v !== S.report.threshold) { S.report.threshold = v; applied = true; }
    }
    if (applied) saveSettings();
    return applied;
  }
  /** 修改阈值：本地立即生效并保存，云端异步节流同步 */
  function setThreshold(v) {
    const val = clamp(Math.round(Number(v) || 7), 1, 90);
    S.report.threshold = val;
    saveSettings();
    if (CK.SB && CK.SB.enabled && CK.SB.scheduleState) {
      CK.SB.scheduleState("settings", sharedSettings());
    }
    return val;
  }
  CK.sharedSettings = sharedSettings;
  CK.applySharedSettings = applySharedSettings;
  CK.setThreshold = setThreshold;
  CK.threshold = () => S.report.threshold;

  /* ---------------- 数据层：内置快照 + 本地导入 + 明细修正 + 状态覆盖 ----------------
     层级顺序：内置快照 / 导入数据集 → 明细修正(edits) → 任务状态覆盖(overrides)
     三层都只写 localStorage，不写回仓库，刷新后仍在；可一键恢复内置快照。
  --------------------------------------------------------------------------------- */
  const DS_KEY = "ck_site_import_v1";
  const EDIT_KEY = "ck_site_edits_v1";
  const LEARN_KEY = "ck_site_learn_v1";
  let dataset = { mode: "replace", rows: [], batches: [] };
  let edits = {};
  let overrides = {};
  let learn = [];

  function loadOverrides() {
    try { overrides = JSON.parse(localStorage.getItem(OV_KEY) || "{}") || {}; }
    catch (e) { overrides = {}; }
    try { edits = JSON.parse(localStorage.getItem(EDIT_KEY) || "{}") || {}; }
    catch (e) { edits = {}; }
    try { learn = JSON.parse(localStorage.getItem(LEARN_KEY) || "[]") || []; }
    catch (e) { learn = []; }
    try {
      const d = JSON.parse(localStorage.getItem(DS_KEY) || "null");
      if (d && Array.isArray(d.rows)) {
        dataset = { mode: d.mode === "append" ? "append" : "replace",
                    rows: d.rows, batches: Array.isArray(d.batches) ? d.batches : [] };
      }
    } catch (e) { /* ignore */ }
  }
  function saveOverrides() {
    try { localStorage.setItem(OV_KEY, JSON.stringify(overrides)); } catch (e) { /* ignore */ }
  }
  function saveDataset() {
    let raw;
    try { raw = JSON.stringify(dataset); }
    catch (e) { throw new Error("序列化导入数据失败：" + (e.message || e)); }
    try {
      localStorage.setItem(DS_KEY, raw);
      const back = JSON.parse(localStorage.getItem(DS_KEY) || "null");
      if (!back || !Array.isArray(back.rows) || back.rows.length !== dataset.rows.length) {
        throw new Error("写入回读校验失败（期望 " + dataset.rows.length + " 条，实际 " +
          (back && Array.isArray(back.rows) ? back.rows.length : 0) + " 条）");
      }
    } catch (e) {
      const msg = e && e.name === "QuotaExceededError"
        ? "浏览器本地存储空间不足（超出配额），请先导出备份或清理部分导入批次"
        : (e && e.message ? e.message : String(e));
      throw new Error("写入本地存储失败：" + msg);
    }
  }
  function saveEdits() {
    try { localStorage.setItem(EDIT_KEY, JSON.stringify(edits)); } catch (e) { /* ignore */ }
  }
  function saveLearn() {
    try { localStorage.setItem(LEARN_KEY, JSON.stringify(learn)); } catch (e) { /* ignore */ }
  }

  const BUILTIN_DATA = [];
  function applyOverrides() {
    const builtin = BUILTIN_DATA;
    const imported = dataset.rows || [];
    const base = dataset.mode === "append"
      ? builtin.concat(imported)
      : (imported.length ? imported : builtin);
    CK.BASE = base;
    CK.DATA = base.map(r => {
      let x = r;
      const e = edits[r.id];
      if (e) x = Object.assign({}, x, e, { _corrected: true });
      const o = overrides[r.id];
      if (!o) return x;
      const st = o.status || x.status;
      let done_date = x.done_date, lead_days = x.lead_days;
      if (st === "已完成") {
        if (o.done_date) done_date = o.done_date;
        else if (!done_date) done_date = todayStr();
        lead_days = (done_date && x.created_date) ? daysBetween(x.created_date, done_date) : null;
      } else {
        done_date = null;
        lead_days = null;
      }
      return Object.assign({}, x, { status: st, done_date: done_date, lead_days: lead_days, _edited: true });
    });
  }
  CK.applyOverrides = applyOverrides;
  CK.applyData = applyOverrides;

  function setStatus(id, st) {
    const base = (CK.BASE || []).find(r => String(r.id) === String(id));
    if (!base || CK.STATUS.indexOf(st) < 0) return false;
    if (st === base.status) {
      delete overrides[id];
    } else {
      const o = { status: st };
      if (st === "已完成") o.done_date = todayStr();
      overrides[id] = o;
    }
    saveOverrides();
    applyOverrides();
    pushLocalState();
    return true;
  }
  const overrideCount = () => Object.keys(overrides).length;
  function resetOverrides() {
    overrides = {};
    saveOverrides();
    applyOverrides();
    pushLocalState();
  }
  CK.setStatus = setStatus;
  CK.overrideCount = overrideCount;
  CK.resetOverrides = resetOverrides;

  /* -------- 导入数据集 / 明细修正 / 学习词典 -------- */
  function dataSource() {
    return {
      mode: dataset.mode,
      builtin: BUILTIN_DATA.length,
      imported: dataset.rows.length,
      batches: dataset.batches.slice(),
      edits: Object.keys(edits).length,
      localChanges: overrideCount(),
      active: (CK.DATA || []).length
    };
  }
  const rowKey = r => [r.owner, r.product, r.created_date, r.contact].join("|");
  function planImportRows(rows, dedupe) {
    const seen = {};
    (CK.BASE || []).forEach(r => { seen[rowKey(r)] = true; });
    const kept = [], dups = [];
    (rows || []).forEach(r => {
      const key = rowKey(r);
      if (dedupe && seen[key]) { dups.push(r); return; }
      seen[key] = true;
      kept.push(r);
    });
    return { kept: kept, dups: dups };
  }
  function setDataMode(m) {
    const prev = dataset.mode;
    dataset.mode = (m === "append") ? "append" : "replace";
    try { saveDataset(); } catch (e) { dataset.mode = prev; toast("切换失败：" + e.message); return false; }
    applyOverrides();
    return true;
  }
  function importRows(rows, meta) {
    meta = meta || {};
    const dedupe = meta.dedupe !== false;
    const stamp = new Date();
    const p2 = n => String(n).padStart(2, "0");
    const p3 = n => String(n).padStart(3, "0");
    let batch = "" + stamp.getFullYear() + p2(stamp.getMonth() + 1) + p2(stamp.getDate()) +
      p2(stamp.getHours()) + p2(stamp.getMinutes()) + p2(stamp.getSeconds()) + p3(stamp.getMilliseconds());
    if ((dataset.batches || []).some(b => b.id === batch)) batch += String(Math.floor(Math.random() * 90 + 10));
    const plan = planImportRows(rows, dedupe);
    const kept = plan.kept.map((r, i) => {
      const row = Object.assign({}, r);
      delete row._file; delete row._sheet; delete row._row;
      return Object.assign(row, {
        id: "imp-" + batch + "-" + (i + 1),
        task_id: "T" + batch.slice(-9, -3) + "-" + String(i + 1).padStart(4, "0"),
        import_batch: batch,
        source_file: r._file || meta.filename || "本地导入",
        created_at: stamp.toISOString().slice(0, 19)
      });
    });
    const dupDetail = plan.dups.map(r => ({
      file: r._file || meta.filename || "本地导入", sheet: r._source || r._sheet || "",
      row: r._row || "", owner: r.owner, product: r.product, created_date: r.created_date
    }));
    const anomalies = meta.anomalies || [];
    const report = {
      id: batch,
      filename: meta.filename || (meta.files && meta.files.join(" / ")) || "本地导入",
      files: meta.files || [meta.filename || "本地导入"],
      sheets: meta.sheets || 1,
      rows: kept.length,
      total: meta.total != null ? meta.total : (rows || []).length,
      duplicates: dupDetail.length,
      anomalies: anomalies.length,
      dedupe: dedupe,
      time: fmtD(stamp) + " " + p2(stamp.getHours()) + ":" + p2(stamp.getMinutes()) + ":" + p2(stamp.getSeconds()),
      note: meta.note || ""
    };
    if (!kept.length) {
      return { ok: true, added: 0, skipped: dupDetail.length, duplicates: dupDetail,
        anomalies: anomalies, batch: batch, report: report, verified: true, noChange: true };
    }
    const prevRows = dataset.rows, prevBatches = dataset.batches;
    dataset.rows = prevRows.concat(kept);
    dataset.batches = [report].concat(prevBatches);
    try {
      saveDataset();
      applyOverrides();
    } catch (e) {
      dataset.rows = prevRows; dataset.batches = prevBatches;
      return { ok: false, error: e.message || String(e), added: 0, skipped: dupDetail.length,
        duplicates: dupDetail, anomalies: anomalies, batch: batch, report: report };
    }
    if (window.CK_API_BASE !== undefined && typeof fetch === "function") {
      try {
        const base = String(window.CK_API_BASE || "").replace(/\/$/, "");
        fetch(base + "/api/import", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ rows: kept, meta: Object.assign({}, meta, { batch: batch, anomalies: anomalies }), dedupe: false })
        }).catch(function () {});
      } catch (e) { /* 后端不可用不影响本地导入 */ }
    }
    // Supabase 云端同步：导入成功即把本批明细与批次记录写入云端表；失败不影响本地导入。
    if (CK.SB && CK.SB.enabled) {
      CK.SB.pushImport(kept, report);
    }
    return { ok: true, added: kept.length, skipped: dupDetail.length, duplicates: dupDetail,
      anomalies: anomalies, batch: batch, report: report, verified: true };
  }
  function deleteBatch(id) {
    const prevRows = dataset.rows, prevBatches = dataset.batches;
    dataset.rows = dataset.rows.filter(r => r.import_batch !== id);
    dataset.batches = dataset.batches.filter(b => b.id !== id);
    try { saveDataset(); } catch (e) {
      dataset.rows = prevRows; dataset.batches = prevBatches;
      toast("删除批次失败：" + e.message); return false;
    }
    applyOverrides();
    if (CK.SB && CK.SB.enabled) CK.SB.deleteBatch(id);
    return true;
  }
  function setEdit(id, field, value) {
    if (!edits[id]) edits[id] = {};
    edits[id][field] = value;
    saveEdits(); applyOverrides(); pushLocalState();
  }
  function resetEdits() { edits = {}; saveEdits(); applyOverrides(); pushLocalState(); }
  const editCount = () => Object.keys(edits).length;
  const learnRules = () => learn.slice();
  function addLearn(kw, dim, val) {
    kw = String(kw || "").trim(); val = String(val || "").trim();
    if (!kw || !val) return false;
    learn = learn.filter(x => !(x.keyword === kw && x.dim === dim));
    learn.push({ keyword: kw, dim: dim, value: val });
    saveLearn(); pushLocalState(); return true;
  }
  function deleteLearn(kw, dim) {
    learn = learn.filter(x => !(x.keyword === kw && (!dim || x.dim === dim)));
    saveLearn(); pushLocalState();
  }
  function resetDataset() {
    const prev = { dataset: dataset, edits: edits, overrides: overrides };
    dataset = { mode: "replace", rows: [], batches: [] };
    edits = {}; overrides = {};
    try { saveDataset(); } catch (e) {
      dataset = prev.dataset; edits = prev.edits; overrides = prev.overrides;
      toast("恢复失败：" + e.message); return false;
    }
    saveEdits(); saveOverrides(); applyOverrides();
    pushLocalState();
    return true;
  }

  /* ---------------- 云端数据合并（由 CK.SB.boot 调用） ----------------
     云端 ck_tasks / ck_batches 是主数据源；本地尚未同步成功的行会保留，
     避免建表前的导入或网络失败时丢数据。共享状态（状态修改/明细修正/学习词典）
     覆盖本地值，使不同设备看到的口径一致。
  --------------------------------------------------------------------- */
  function applyRemote(remoteRows, remoteBatches, remoteState) {
    if (Array.isArray(remoteRows) && remoteRows.length) {
      const m = {};
      remoteRows.forEach(r => { if (r && r.id != null) m[String(r.id)] = r; });
      dataset.rows.forEach(r => { const k = String(r.id); if (!m[k]) m[k] = r; });
      dataset.rows = Object.keys(m).map(k => m[k]);
    }
    if (Array.isArray(remoteBatches) && remoteBatches.length) {
      const mb = {};
      remoteBatches.forEach(b => { if (b && b.id) mb[String(b.id)] = b; });
      dataset.batches.forEach(b => { if (!mb[String(b.id)]) mb[String(b.id)] = b; });
      dataset.batches = Object.keys(mb).map(k => mb[k])
        .sort((a, b) => String(b.time || "").localeCompare(String(a.time || "")));
    }
    if (remoteState) {
      if (remoteState.overrides && typeof remoteState.overrides === "object") overrides = remoteState.overrides;
      if (remoteState.edits && typeof remoteState.edits === "object") edits = remoteState.edits;
      if (Array.isArray(remoteState.learn)) learn = remoteState.learn;
      // 云端共享设置（交付时效阈值）：以云端为准，回填后刷新本地缓存
      if (remoteState.settings) applySharedSettings(remoteState.settings);
    }
    try { saveDataset(); } catch (e) { /* 配额不足时至少保留内存态 */ }
    saveEdits(); saveOverrides(); saveLearn();
    applyOverrides();
  }
  function datasetForSync() {
    return { rows: dataset.rows.slice(), batches: dataset.batches.slice() };
  }
  function pushLocalState() {
    if (!CK.SB || !CK.SB.enabled) return;
    CK.SB.scheduleState("overrides", overrides);
    CK.SB.scheduleState("edits", edits);
    CK.SB.scheduleState("learn", learn);
    CK.SB.scheduleState("settings", sharedSettings());
  }
  function snapshot() {
    return {
      app: "creative-dashboard", version: CK.VERSION,
      exportedAt: new Date().toISOString(),
      dataset: { mode: dataset.mode, rows: dataset.rows, batches: dataset.batches },
      edits: edits, overrides: overrides, learn: learn
    };
  }
  function restoreSnapshot(obj) {
    if (!obj || typeof obj !== "object" || !obj.dataset || !Array.isArray(obj.dataset.rows)) {
      throw new Error("快照格式不正确（缺少 dataset.rows）");
    }
    const prev = { dataset: dataset, edits: edits, overrides: overrides, learn: learn };
    dataset = {
      mode: obj.dataset.mode === "append" ? "append" : "replace",
      rows: obj.dataset.rows,
      batches: Array.isArray(obj.dataset.batches) ? obj.dataset.batches : []
    };
    edits = obj.edits && typeof obj.edits === "object" ? obj.edits : {};
    overrides = obj.overrides && typeof obj.overrides === "object" ? obj.overrides : {};
    learn = Array.isArray(obj.learn) ? obj.learn : [];
    try { saveDataset(); } catch (e) {
      dataset = prev.dataset; edits = prev.edits; overrides = prev.overrides; learn = prev.learn;
      throw e;
    }
    saveEdits(); saveOverrides(); saveLearn(); applyOverrides(); pushLocalState();
    return true;
  }
  Object.assign(CK, {
    dataSource, setDataMode, importRows, planImportRows, deleteBatch, setEdit, resetEdits, editCount,
    learnRules, addLearn, deleteLearn, resetDataset, snapshot, restoreSnapshot,
    applyRemote, datasetForSync, pushLocalState
  });

  /* ---------------- 与 engine.py 同源的解析规则（供导入 / 归类复用） ---------------- */
  const D = CK.DICT = window.CK_DICT || {};
  const Rx = (p, flags) => { try { return new RegExp(p, flags || ""); } catch (e) { return null; } };
  const blank = k => (D.blankLabel && D.blankLabel[k]) || CK.BLANK[k] || "未标注";
  const clean = v => (v == null || String(v).trim() === "" || String(v).trim().toLowerCase() === "nan") ? "" : String(v).trim();

  function parseDate(val, defaultYear) {
    const s = clean(val); if (!s) return null;
    const y = defaultYear || "2026";
    let m = s.match(/(20\d{2})[.\-/年](\d{1,2})[.\-/月](\d{1,2})/);
    if (m) return ymd(+m[1], +m[2], +m[3]);
    m = s.match(/(\d{1,2})月(\d{1,2})日/);
    if (m) return ymd(+y, +m[1], +m[2]);
    m = s.match(/^(\d{1,2})[.\-/](\d{1,2})$/);
    if (m) return ymd(+y, +m[1], +m[2]);
    // 长文本兜底：完成信息常写成「已完成 12.5」「已定版 12/8」，把月日抽出来补默认年
    m = s.match(/(\d{1,2})月(\d{1,2})日?/) || s.match(/(?:^|[^\d])(\d{1,2})[.\-/](\d{1,2})(?!\d)/);
    if (m) return ymd(+y, +m[1], +m[2]);
    return null;
  }
  function ymd(y, m, d) {
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    const dt = new Date(y, m - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
    return fmtD(dt);
  }
  function parseStatus(doneInfo, progress) {
    const done = clean(doneInfo), prog = clean(progress);
    const text = done + " " + prog;
    const isDone = (D.doneWords || []).some(w => text.indexOf(w) >= 0);
    if (isDone || prog.indexOf("已完成") >= 0) return { status: D.status ? D.status.done : "已完成", done: true };
    if ((D.blockWords || []).some(w => prog.indexOf(w) >= 0) ||
        ["暂", "待定"].some(w => done.indexOf(w) >= 0)) return { status: D.status ? D.status.block : "阻塞待定", done: false };
    return { status: D.status ? D.status.doing : "进行中", done: false };
  }
  function parseContactPerson(text) {
    const s = clean(text); if (!s) return blank("contact");
    const names = [];
    s.split(/[/／、,，;；&+＋]/).forEach(raw => {
      let q = raw.trim();
      (D.contactPrefix || []).forEach(pre => {
        if (q.indexOf(pre) === 0 && q.length > pre.length) q = q.slice(pre.length).trim();
      });
      if (q.length < 2) return;
      if (/(组|部|科|中心|团队|小组)$/.test(q)) return;   // 「美工组 / 摄影组」这类部门名不是人名
      if ((D.channels && Object.values(D.channels).indexOf(q) >= 0) ||
          (D.contactPrefix || []).indexOf(q) >= 0) return;
      if (names.indexOf(q) < 0) names.push(q);
    });
    return names.length ? names.join(" / ") : blank("contact");
  }
  function parseProduct(text, hintBrand) {
    const s = String(text || "");
    const brands = D.brands || [], chKeys = D.channelKeys || [], chans = D.channels || {};
    let brand = "";
    for (let i = 0; i < brands.length; i++) if (s.indexOf(brands[i]) >= 0) { brand = brands[i]; break; }
    if (!brand) {
      let t = s; chKeys.forEach(k => { t = t.split(k).join(" "); });
      for (let i = 0; i < brands.length; i++) if (t.indexOf(brands[i]) >= 0) { brand = brands[i]; break; }
    }
    if (!brand) brand = hintBrand || "其他";
    let t = s, hits = [];
    chKeys.forEach(k => {
      if (t.indexOf(k) >= 0) { hits.push(chans[k]); t = t.split(k).join(" "); }
    });
    hits = uniq(hits);
    const channel = hits.join("/");
    let task_type = "其他";
    (D.taskTypeRules || []).forEach(([p, n]) => {
      if (task_type === "其他" && Rx(p) && Rx(p).test(s)) task_type = n;
    });
    let category = "包装";
    (D.categoryRules || []).forEach(([p, n]) => {
      if (category === "包装" && Rx(p) && Rx(p).test(s + " " + (hintBrand || ""))) category = n;
    });
    const sm = s.match(/(\d+(?:\.\d+)?)\s*(g|kg|ml|L|克|毫升|升|袋|盒|瓶)/i);
    const spec = sm ? sm[0].trim() : "";
    let pack = blank("pack");
    (D.packRules || []).forEach(([p, n]) => {
      if (pack === blank("pack") && Rx(p) && Rx(p).test(s)) pack = n;
    });
    let ks = s;
    brands.forEach(b => { ks = ks.split(b).join(" "); });
    chKeys.forEach(k => { ks = ks.split(k).join(" "); });
    ks = ks.replace(/\d+(?:\.\d+)?\s*(?:g|kg|ml|L|克|毫升|升)/gi, " ")
           .replace(/[（(][^)）]*[)）]/g, " ");
    (D.kindStop || []).forEach(w => { ks = ks.split(w).join(" "); });
    ks = ks.replace(/[^\u4e00-\u9fa5A-Za-z]/g, " ");
    const parts = ks.split(/\s+/).filter(p => p.length >= 2);
    const kind = parts.length ? parts.reduce((a, b) => b.length > a.length ? b : a, "").slice(0, 12) : blank("kind");
    const brand_label = brand === "其他" ? blank("brand") : brand;
    const channel_label = channel || blank("channel");
    const spec_label = spec || blank("spec");
    return { brand, brand_label, channel, channel_label, task_type, category,
             spec, spec_label, pack, kind, sku: brand_label + "·" + kind + "·" + spec_label };
  }
  function matchColumn(columns, key) {
    const aliases = (D.columnAliases || {})[key] || [];
    for (const a of aliases) for (const c of columns) if (clean(c) === a) return c;
    for (const a of aliases) for (const c of columns) if (clean(c).indexOf(a) >= 0) return c;
    return null;
  }
  function parsePerson(text) {
    let s = clean(text); if (!s) return "";
    // sheet 名常带部门标注：「李拍摄（摄影）」「美工-王小明」→ 先剥掉再判人名
    s = s.replace(/[（(][^)）]*[)）]/g, "").trim()
         .replace(/^(包装|美工|摄影|拍摄|摄像|设计|平面)[-—_·\s]*/, "").trim();
    if (!s) return "";
    const low = s.toLowerCase();
    if ((D.sheetNotPerson || []).some(w => low.indexOf(w) >= 0)) return "";
    if (["表", "清单", "记录", "汇总", "统计", "明细", "模板", "说明", "年", "月"].some(w => s.indexOf(w) >= 0)) return "";
    if (/^[\u4e00-\u9fa5·]{2,4}$/.test(s)) return s;
    if (/^[A-Z]{2,6}$/.test(s)) return "";            // CSV / DATA 这类全大写不是人名
    if (/^[A-Za-z][A-Za-z ._]{1,14}$/.test(s)) return s;
    return "";
  }
  function parseDept(text) {
    const s = String(text || "");
    if (["摄影", "拍摄", "摄像"].some(w => s.indexOf(w) >= 0)) return "摄影";
    if (["美工", "平面设计", "详情页", "电商设计"].some(w => s.indexOf(w) >= 0)) return "美工";
    if (s.indexOf("包装") >= 0) return "包装";
    return "";
  }
  Object.assign(CK, { parseDate, parseStatus, parseContactPerson, parseProduct,
                      matchColumn, parsePerson, parseDept, clean, blank });

  /* ---------------- 全局筛选（总览 / 人员 / 任务进度） ---------------- */
  function scoped() {
    const s = parseD(S.start), e = parseD(S.end);
    return (CK.DATA || []).filter(r => {
      if (S.depts.length && S.depts.indexOf(r.dept) < 0) return false;
      if (S.owners.length && S.owners.indexOf(r.owner) < 0) return false;
      const c = parseD(r.created_date), d = parseD(r.done_date);
      const inC = c && s && e && c >= s && c <= e;
      const inD = d && s && e && d >= s && d <= e;
      return inC || inD;
    });
  }
  CK.scoped = scoped;

  let lastBounds = null;
  function initFilters() {
    const dates = [];
    (CK.DATA || []).forEach(r => {
      const c = day(r.created_date), d = day(r.done_date);
      if (c) dates.push(c);
      if (d) dates.push(d);
    });
    dates.sort();
    const dmin = dates[0] || todayStr();
    const dmax = dates[dates.length - 1] || todayStr();
    if (lastBounds) {
      if (S.start === lastBounds.min) S.start = dmin;
      if (S.end === lastBounds.max) S.end = dmax;
    }
    S.start = S.start || dmin;
    S.end = S.end || dmax;
    if (S.start < dmin) S.start = dmin;
    if (S.end > dmax) S.end = dmax;
    lastBounds = { min: dmin, max: dmax };
    const fs = $("#f-start"), fe = $("#f-end");
    fs.value = S.start; fe.value = S.end;
    fs.min = dmin; fs.max = dmax; fe.min = dmin; fe.max = dmax;

    const depts = uniq((CK.DATA || []).map(r => r.dept).filter(Boolean));
    $("#f-dept").innerHTML = depts.map(d =>
      '<span class="chip" data-dept="' + esc(d) + '">' + esc(d) + '</span>').join("");
    $$("#f-dept .chip").forEach(el => {
      el.onclick = () => {
        el.classList.toggle("on");
        S.depts = $$("#f-dept .chip.on").map(e => e.dataset.dept);
        syncOwnerChips();
        CK.renderAll();
      };
    });
    syncOwnerChips();
    fs.onchange = e => { S.start = e.target.value || dmin; CK.renderAll(); };
    fe.onchange = e => { S.end = e.target.value || dmax; CK.renderAll(); };
  }
  function syncOwnerChips() {
    const pools = (CK.DATA || []).filter(r => !S.depts.length || S.depts.indexOf(r.dept) >= 0);
    const owners = uniq(pools.map(r => r.owner).filter(Boolean)).sort();
    S.owners = S.owners.filter(o => owners.indexOf(o) >= 0);
    $("#f-owner").innerHTML = owners.map(o => {
      const on = S.owners.indexOf(o) >= 0 ? " on" : "";
      return '<span class="chip' + on + '" data-owner="' + esc(o) + '">' + esc(o) + '</span>';
    }).join("");
    $$("#f-owner .chip").forEach(el => {
      el.onclick = () => {
        const o = el.dataset.owner;
        const i = S.owners.indexOf(o);
        if (i >= 0) S.owners.splice(i, 1); else S.owners.push(o);
        el.classList.toggle("on");
        CK.renderAll();
      };
    });
  }
  CK.initFilters = initFilters;

  /* ---------------- 分段控件 ---------------- */
  function seg(el, opts, cur, cb) {
    if (!el) return;
    el.innerHTML = opts.map(o =>
      '<span class="' + (o === cur ? "on" : "") + '" data-v="' + esc(o) + '">' + esc(o) + '</span>').join("");
    $$("span", el).forEach(sp => {
      sp.onclick = () => cb(sp.dataset.v);
    });
  }
  CK.seg = seg;

  /* ---------------- 周期 ---------------- */
  function periodOf(d, gran) {
    if (!d) return null;
    const y = d.getFullYear(), m = d.getMonth() + 1;
    if (gran === "日") return fmtD(d);
    if (gran === "周") {
      const t = new Date(d);
      const wd = (t.getDay() + 6) % 7;
      const a = new Date(t); a.setDate(t.getDate() - wd);
      const b = new Date(a); b.setDate(a.getDate() + 6);
      return fmtD(a).slice(2).replace(/-/g, "") + "-" + fmtD(b).slice(2).replace(/-/g, "");
    }
    if (gran === "月") return y + "-" + String(m).padStart(2, "0");
    if (gran === "季") return y + "-Q" + (Math.floor((m - 1) / 3) + 1);
    return String(y);
  }
  function periodList(start, end, gran) {
    const out = [];
    if (!start || !end) return out;
    let d = new Date(start);
    if (gran === "日") {
      while (d <= end) { out.push(fmtD(d)); d.setDate(d.getDate() + 1); }
      return out;
    }
    if (gran === "周") {
      const wd = (d.getDay() + 6) % 7;
      d.setDate(d.getDate() - wd);
      while (d <= end) { out.push(periodOf(d, "周")); d.setDate(d.getDate() + 7); }
      return out;
    }
    if (gran === "月") {
      let y = start.getFullYear(), m = start.getMonth() + 1;
      while (y < end.getFullYear() || (y === end.getFullYear() && m <= end.getMonth() + 1)) {
        out.push(y + "-" + String(m).padStart(2, "0"));
        m++; if (m > 12) { m = 1; y++; }
      }
      return out;
    }
    if (gran === "季") {
      let y = start.getFullYear(), q = Math.floor(start.getMonth() / 3) + 1;
      const ey = end.getFullYear(), eq = Math.floor(end.getMonth() / 3) + 1;
      while (y < ey || (y === ey && q <= eq)) {
        out.push(y + "-Q" + q);
        q++; if (q > 4) { q = 1; y++; }
      }
      return out;
    }
    for (let y = start.getFullYear(); y <= end.getFullYear(); y++) out.push(String(y));
    return out;
  }
  function shortLabel(p, gran) {
    try {
      if (gran === "日") return p.slice(5).replace("-", "/");
      if (gran === "周") { const a = p.split("-")[0]; return a.slice(2, 4) + "/" + a.slice(4, 6); }
      if (gran === "月") return p.slice(2, 4) + "/" + p.slice(5, 7);
      if (gran === "季") return p.slice(2, 4) + p.slice(-2);
    } catch (e) { /* ignore */ }
    return p;
  }
  Object.assign(CK, { periodOf, periodList, shortLabel });

  /* ---------------- 选中（两段式）与明细弹窗 ---------------- */
  function selectOnly(kind, label, rows) {
    S.sel = { kind: kind, label: label, rows: rows };
    const bar = $("#selbar");
    if (!bar) return;
    $("#selbar-text").innerHTML = "已选中 <b>" + esc(label) + "</b> · " + rows.length + " 条任务。点「查看明细」才展开表格。";
    bar.classList.add("show");
  }
  function clearSel() {
    S.sel = null;
    const bar = $("#selbar");
    if (bar) bar.classList.remove("show");
  }
  Object.assign(CK, { selectOnly, clearSel });

  function openDetail(title, rows) {
    const dn = rows.filter(r => r.status === "已完成").length;
    $("#m-title").textContent = title + " · 共 " + rows.length + " 条";
    const groups = {};
    rows.forEach(r => { const k = lab(r.brand_label || r.brand, "brand"); groups[k] = (groups[k] || 0) + 1; });
    const g1 = Object.entries(groups).sort((a, b) => b[1] - a[1])
      .map(([k, v]) => "<tr><td>" + esc(k) + '</td><td class="num">' + v + "</td></tr>").join("");
    const types = {};
    rows.forEach(r => { const k = lab(r.task_type, "task_type"); types[k] = (types[k] || 0) + 1; });
    const g2 = Object.entries(types).sort((a, b) => b[1] - a[1])
      .map(([k, v]) => "<tr><td>" + esc(k) + '</td><td class="num">' + v + "</td></tr>").join("");
    const maxRows = 400;
    const shown = rows.slice(0, maxRows);
    $("#m-body").innerHTML = `
      <div class="st"><span>任务 <b>${rows.length}</b></span><span>已完成 <b>${dn}</b></span>
        <span>进行中 <b>${rows.filter(r => r.status === "进行中").length}</b></span>
        <span>阻塞 <b>${rows.filter(r => r.status === "阻塞待定").length}</b></span></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-bottom:12px">
        <div><div style="font-size:11px;color:#64748b;margin-bottom:4px">① 品类分布</div>
          <table><thead><tr><th>品类</th><th class="num">条数</th></tr></thead><tbody>${g1}</tbody></table></div>
        <div><div style="font-size:11px;color:#64748b;margin-bottom:4px">② 任务类型</div>
          <table><thead><tr><th>类型</th><th class="num">条数</th></tr></thead><tbody>${g2}</tbody></table></div>
      </div>
      <div style="font-size:11px;color:#64748b;margin-bottom:4px">③ 任务明细${rows.length > maxRows ? "（仅展示前 " + maxRows + " 条）" : ""}</div>
      <table><thead><tr><th>任务/产品</th><th>执行人</th><th>对接人</th><th>品类</th>
        <th>规格</th><th>包装</th><th>渠道</th><th>状态</th><th>完成日期</th></tr></thead>
        <tbody>${shown.map(r => `<tr>
          <td>${esc(r.product)}</td><td>${esc(r.owner)}</td>
          <td>${esc(r.contact_person || r.contact || "")}</td>
          <td>${esc(lab(r.brand_label || r.brand, "brand"))}</td>
          <td>${esc(lab(r.spec_label || r.spec, "spec"))}</td>
          <td>${esc(lab(r.pack, "pack"))}</td>
          <td>${esc(lab(r.channel_label || r.channel, "channel"))}</td>
          <td>${stTag(r.status)}</td>
          <td>${esc(day(r.done_date) || "—")}</td></tr>`).join("")}</tbody></table>`;
    $("#modal").classList.add("show");
  }
  CK.openDetail = openDetail;

  /* ---------------- 下载 / 轻提示 ---------------- */
  function download(filename, content, mime) {
    const blob = (content instanceof Blob) ? content : new Blob([content], { type: mime || "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = String(filename).replace(/[\\/:*?"<>| ]/g, "_");
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 800);
  }
  CK.download = download;

  let toastTimer = null;
  function toast(msg, ms) {
    const el = $("#toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), ms || 2600);
  }
  CK.toast = toast;

  /* ---------------- 启动基础 ---------------- */
  CK.bootCore = function () {
    loadSettings();
    loadOverrides();
    applyOverrides();
    initFilters();
  };
})(window.CK);
