/* ============================================================
   创意看板 · 启动与路由
   hash 路由 → GitHub Pages 可直接分享；顶栏三页签 + 右上「☰ 面板」下拉
   ============================================================ */
(function (CK) {
  "use strict";
  const S = CK.S, $ = CK.$, $$ = CK.$$;
  const MAIN = ["cockpit", "people", "kanban"];
  const PANEL = ["report", "rawdata", "classify", "settings"];
  const PAGES = MAIN.concat(PANEL);
  const NAMES = {
    cockpit: "数据总览", people: "人员×品牌渠道", kanban: "任务进度",
    report: "报表导出", rawdata: "原始明细 / 导入",
    classify: "AI 自动归类", settings: "系统设置"
  };

  function pageFromHash() {
    const h = String(location.hash || "").replace(/^#\/?/, "");
    const p = h.split("/")[0];
    return PAGES.indexOf(p) >= 0 ? p : "cockpit";
  }

  function renderLocalBar() {
    const bar = $("#localbar");
    if (!bar) return;
    const ds = CK.dataSource();
    const n = ds.localChanges + ds.edits + ds.imported;
    if (n > 0) {
      $("#localbar-text").innerHTML = "本地已修改 <b>" + ds.localChanges + "</b> 条任务状态 · " +
        "<b>" + ds.edits + "</b> 条明细修正 · 导入 <b>" + ds.imported + "</b> 条" +
        "（只保存在当前浏览器，不写回仓库，刷新后仍保留）";
      bar.classList.add("show");
    } else {
      bar.classList.remove("show");
    }
  }

  function renderCloudBar(st) {
    const bar = $("#cloudbar");
    if (!bar || !CK.SB) return;
    st = st || CK.SB.status;
    const lv = st.level;
    const cls = lv === "ok" ? "ok" : (lv === "missing_table" ? "warn" :
      (lv === "checking" || lv === "off" ? "off" : "error"));
    bar.className = "cloudbar show " + cls;
    let txt;
    if (lv === "checking") txt = "☁ 正在检测 Supabase 云端连接…";
    else if (lv === "ok") txt = "☁ Supabase 已连接 · " + CK.SB.cfg.tasksTable + " 共 " + st.rows +
      " 条 · 导入的表格数据会自动写入云端";
    else if (lv === "missing_table") txt = "☁ 云端表还没创建：请到 Supabase SQL Editor 执行建表脚本；在此之前导入只保存在本机";
    else if (lv === "off") txt = "☁ Supabase 未配置 · 当前为纯本地模式";
    else txt = "☁ 云端" + (lv === "denied" ? "权限被拒" : lv === "network" ? "网络不通" : "异常") + "：" + st.msg;
    $("#cloudbar-text").textContent = txt;
    const cp = $("#cloudbar-copy"), rt = $("#cloudbar-retry");
    if (cp) cp.style.display = lv === "missing_table" ? "" : "none";
    if (rt) rt.style.display = lv === "ok" ? "none" : "";
  }
  function copyText(t) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(t).then(() => CK.toast("建表 SQL 已复制，去 Supabase SQL Editor 粘贴执行"))
        .catch(() => CK.download("supabase_schema.sql", t, "text/plain;charset=utf-8"));
    } else {
      const ta = document.createElement("textarea");
      ta.value = t; document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); CK.toast("建表 SQL 已复制"); }
      catch (e) { CK.download("supabase_schema.sql", t, "text/plain;charset=utf-8"); }
      ta.remove();
    }
  }
  function renderSnapshotNote() {
    const note = $("#snapshot-note");
    if (!note) return;
    const ds = CK.dataSource(), meta = window.CK_META || {};
    if (ds.builtin > 0) {
      note.textContent = "数据快照 " + (meta.generated || "—") + " · " + ds.builtin + " 条" +
        (meta.range ? "（" + meta.range[0] + " ~ " + meta.range[1] + "）" : "");
    } else if (CK.SB && CK.SB.status.level === "ok") {
      note.textContent = "Supabase 云端数据 · 当前生效 " + ds.active + " 条";
    } else {
      note.textContent = "当前生效 " + ds.active + " 条（云端未连接）";
    }
  }

  function renderAll() {
    CK.cockpit.renderCaliber();
    renderLocalBar();
    renderPanelInfo();
    renderCloudBar();
    renderSnapshotNote();
    if (S.page === "cockpit") CK.cockpit.render();
    else if (S.page === "people") CK.people.render();
    else if (S.page === "kanban") CK.kanban.render();
    else if (S.page === "report") CK.report.render();
    else if (S.page === "rawdata") CK.rawdata.render();
    else if (S.page === "classify") CK.classify.render();
    else if (S.page === "settings") CK.settings.render();
  }
  CK.renderAll = renderAll;

  function renderPanelInfo() {
    const el = $("#pp-info");
    if (!el) return;
    const ds = CK.dataSource();
    const doing = (CK.DATA || []).filter(r => r.status === "进行中").length;
    const cloud = (CK.SB && CK.SB.status.level === "ok") ? " · 云端 " + CK.SB.status.rows + " 条" : "";
    el.innerHTML = "已入库任务 " + ds.active + " · 进行中 " + doing + cloud +
      " · 导入数据写入 Supabase";
    const cur = $("#panel-current");
    if (cur) cur.textContent = PANEL.indexOf(S.page) >= 0 ? "· " + NAMES[S.page] : "";
  }

  function go(page) {
    S.page = page;
    $$(".top .tab").forEach(t => t.classList.toggle("on", t.dataset.page === page));
    $$(".pp-link[data-page]").forEach(t => t.classList.toggle("on", t.dataset.page === page));
    PAGES.forEach(p => {
      const el = document.getElementById("page-" + p);
      if (el) el.hidden = (p !== page);
    });
    const g = $("#gfilter");
    if (g) g.style.display = PANEL.indexOf(page) >= 0 ? "none" : "";
    const sel = $("#selbar");
    if (sel) sel.classList.remove("show");
    const pop = $("#panel-pop");
    if (pop) pop.classList.remove("show");
    S.sel = null;
    if (page === "rawdata") CK.rawdata.resetTab();
    if (page === "classify") CK.classify.resetTab();
    renderAll();
    syncSegs();
    try { window.scrollTo({ top: 0, behavior: "instant" in window ? "instant" : "auto" }); } catch (e) { window.scrollTo(0, 0); }
  }

  function syncSegs() {
    CK.seg($("#seg-group"), Object.keys(CK.GROUPS), S.group, v => {
      S.group = v; CK.saveSettings(); CK.clearSel(); CK.cockpit.renderKpis(); syncSegs();
    });
    CK.seg($("#seg-gran"), ["日", "周", "月", "季", "年"], S.gran, v => {
      S.gran = v; CK.saveSettings(); CK.clearSel(); CK.cockpit.renderTrend(); syncSegs();
    });
    CK.seg($("#seg-share"), ["渠道", "品类", "对接人", "任务类型", "规格", "包装形式"], S.share, v => {
      S.share = v; CK.saveSettings(); CK.clearSel(); CK.cockpit.renderShare(); syncSegs();
    });
    CK.seg($("#seg-mdim"), ["品类", "种类", "规格", "包装形式", "渠道", "对接人", "任务类型"], S.mdim, v => {
      S.mdim = v; CK.saveSettings(); CK.people.renderMatrix(CK.scoped()); syncSegs();
    });
    CK.seg($("#seg-kb"), ["紧凑清单", "拖拽分流", "卡片"], S.kbview, v => {
      S.kbview = v; CK.saveSettings(); CK.kanban.render(); syncSegs();
    });
    CK.seg($("#seg-kbfilter"), ["全部", "进行中", "阻塞"], S.kbfilter, v => {
      S.kbfilter = v; CK.saveSettings(); CK.kanban.render(); syncSegs();
    });
  }

  function validateState() {
    if (!CK.GROUPS[S.group]) S.group = "任务情况";
    if (["日", "周", "月", "季", "年"].indexOf(S.gran) < 0) S.gran = "周";
    if (["渠道", "品类", "对接人", "任务类型", "规格", "包装形式"].indexOf(S.share) < 0) S.share = "渠道";
    if (["品类", "种类", "规格", "包装形式", "渠道", "对接人", "任务类型"].indexOf(S.mdim) < 0) S.mdim = "品类";
    if (["紧凑清单", "拖拽分流", "卡片"].indexOf(S.kbview) < 0) S.kbview = "紧凑清单";
    if (["全部", "进行中", "阻塞"].indexOf(S.kbfilter) < 0) S.kbfilter = "全部";
    const vp = { person: ["图表", "明细", "两者都要"], cat: ["热力图", "分组柱状图", "桑基图", "明细", "两者都要"], type: ["图表", "明细", "两者都要"], wip: ["图表", "明细", "两者都要"] };
    Object.keys(vp).forEach(k => {
      if (vp[k].indexOf(S.report.views[k]) < 0) S.report.views[k] = vp[k][0];
    });
    if (["自定义", "近7天", "近30天", "本月", "上月", "本季", "本年"].indexOf(S.report.quick) < 0) S.report.quick = "近30天";
  }

  function init() {
    CK.bootCore();
    validateState();
    CK.people.init();
    CK.kanban.init();
    CK.report.init();
    CK.rawdata.init();
    CK.classify.init();
    CK.settings.init();
    syncSegs();

    // 顶部快照信息（云端数据回来后由 renderAll 再刷新）
    renderSnapshotNote();

    // Supabase 云端同步：状态回调 + 建表 SQL 复制 + 重新检测
    if (CK.SB && CK.SB.enabled) {
      CK.SB.onStatus = renderCloudBar;
      CK.SB.onSync = function (r) {
        if (r.ok) CK.toast("已同步 " + r.added + " 条到 Supabase");
        else CK.toast("云端同步失败：" + (r.error || r.code) + "（数据已保存在本机）");
        renderCloudBar();
        if (CK.rawdata && CK.rawdata.refreshCloudStatus) CK.rawdata.refreshCloudStatus();
      };
      const cp = $("#cloudbar-copy"), rt = $("#cloudbar-retry");
      if (cp) cp.onclick = () => copyText(CK.SB.SCHEMA_SQL);
      if (rt) rt.onclick = () => CK.SB.boot();
    }

    // 明细弹窗 & 选中条
    $("#btn-clear").onclick = () => CK.clearSel();
    $("#btn-detail").onclick = () => { if (S.sel) CK.openDetail(S.sel.label, S.sel.rows); };
    $("#m-close").onclick = () => $("#modal").classList.remove("show");
    $("#modal").onclick = e => { if (e.target.id === "modal") $("#modal").classList.remove("show"); };
    document.addEventListener("keydown", e => {
      if (e.key === "Escape") {
        $("#modal").classList.remove("show");
        $("#panel-pop").classList.remove("show");
      }
    });

    // 右上「☰ 面板」下拉
    const pop = $("#panel-pop");
    $("#panel-btn").onclick = e => { e.stopPropagation(); pop.classList.toggle("show"); };
    $$(".pp-link[data-page]", pop).forEach(a => {
      a.onclick = () => pop.classList.remove("show");
    });
    $("#pp-reset").onclick = () => {
      pop.classList.remove("show");
      CK.resetDataset();
      CK.toast("已清空全部数据");
      CK.initFilters();
      renderAll();
    };
    document.addEventListener("click", e => {
      if (!e.target.closest(".top-right")) pop.classList.remove("show");
    });

    // 重置本地修改（不动导入数据集）
    $("#btn-reset-local").onclick = () => {
      const ds = CK.dataSource();
      if (!ds.localChanges && !ds.edits) return;
      CK.resetOverrides(); CK.resetEdits();
      CK.toast("已恢复原始数据（本地修改已清空）");
      renderAll();
    };

    window.addEventListener("hashchange", () => {
      const p = pageFromHash();
      if (p !== S.page) go(p);
    });

    const first = pageFromHash();
    if (!location.hash) {
      try { history.replaceState(null, "", "#/" + first); } catch (e) { /* ignore */ }
    }
    go(first);

    // 异步拉取云端数据（ck_tasks / ck_batches / ck_state），成功后再刷新全站
    if (CK.SB && CK.SB.enabled) {
      CK.SB.boot().then(r => {
        renderCloudBar();
        if (r && r.ok && r.rows) CK.toast("已从 Supabase 载入 " + r.rows + " 条云端任务"
          + (r.state && r.state.settings ? " · 已同步云端设置" : ""));
      });
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})(window.CK);
