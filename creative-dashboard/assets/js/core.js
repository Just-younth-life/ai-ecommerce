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

  /* ---------------- 任务状态覆盖（本地修改） ---------------- */
  let overrides = {};
  function loadOverrides() {
    try { overrides = JSON.parse(localStorage.getItem(OV_KEY) || "{}") || {}; }
    catch (e) { overrides = {}; }
  }
  function saveOverrides() {
    try { localStorage.setItem(OV_KEY, JSON.stringify(overrides)); } catch (e) { /* ignore */ }
  }
  function applyOverrides() {
    const base = window.CK_DATA || [];
    CK.BASE = base;
    CK.DATA = base.map(r => {
      const o = overrides[r.id];
      if (!o) return r;
      const st = o.status || r.status;
      let done_date = r.done_date, lead_days = r.lead_days;
      if (st === "已完成") {
        if (o.done_date) done_date = o.done_date;
        else if (!done_date) done_date = todayStr();
        lead_days = (done_date && r.created_date) ? daysBetween(r.created_date, done_date) : null;
      } else {
        done_date = null;
        lead_days = null;
      }
      return Object.assign({}, r, { status: st, done_date: done_date, lead_days: lead_days, _edited: true });
    });
  }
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
    return true;
  }
  const overrideCount = () => Object.keys(overrides).length;
  function resetOverrides() {
    overrides = {};
    saveOverrides();
    applyOverrides();
  }
  CK.applyOverrides = applyOverrides;
  CK.setStatus = setStatus;
  CK.overrideCount = overrideCount;
  CK.resetOverrides = resetOverrides;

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
    S.start = S.start || dmin;
    S.end = S.end || dmax;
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
