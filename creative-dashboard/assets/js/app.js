/* ============================================================
   创意看板 · 启动与路由
   hash 路由（#/cockpit #/people #/kanban #/report）→ GitHub Pages 可直接分享
   分段控件绑定 / 全局选中条 / 本地修改提示条 / 重置
   ============================================================ */
(function (CK) {
  "use strict";
  const S = CK.S, $ = CK.$, $$ = CK.$$;
  const PAGES = ["cockpit", "people", "kanban", "report"];

  function pageFromHash() {
    const h = String(location.hash || "").replace(/^#\/?/, "");
    const p = h.split("/")[0];
    return PAGES.indexOf(p) >= 0 ? p : "cockpit";
  }

  function renderLocalBar() {
    const bar = $("#localbar");
    if (!bar) return;
    const n = CK.overrideCount();
    if (n > 0) {
      $("#localbar-text").innerHTML = "本地已修改 <b>" + n + "</b> 条任务状态（只保存在当前浏览器，不写回原始数据，刷新后仍保留）";
      bar.classList.add("show");
    } else {
      bar.classList.remove("show");
    }
  }

  function renderAll() {
    CK.cockpit.renderCaliber();
    renderLocalBar();
    if (S.page === "cockpit") CK.cockpit.render();
    else if (S.page === "people") CK.people.render();
    else if (S.page === "kanban") CK.kanban.render();
    else if (S.page === "report") CK.report.render();
  }
  CK.renderAll = renderAll;

  function go(page) {
    S.page = page;
    $$(".top .tab").forEach(t => t.classList.toggle("on", t.dataset.page === page));
    PAGES.forEach(p => {
      const el = document.getElementById("page-" + p);
      if (el) el.hidden = (p !== page);
    });
    const g = $("#gfilter");
    if (g) g.style.display = (page === "report") ? "none" : "";
    const sel = $("#selbar");
    if (sel) sel.classList.remove("show");
    S.sel = null;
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
    syncSegs();

    // 顶部快照信息
    const meta = window.CK_META || {};
    const note = $("#snapshot-note");
    if (note) {
      note.textContent = "数据快照 " + (meta.generated || "—") + " · " + ((CK.DATA || []).length) + " 条" + (meta.range ? "（" + meta.range[0] + " ~ " + meta.range[1] + "）" : "");
    }

    // 明细弹窗 & 选中条
    $("#btn-clear").onclick = () => CK.clearSel();
    $("#btn-detail").onclick = () => { if (S.sel) CK.openDetail(S.sel.label, S.sel.rows); };
    $("#m-close").onclick = () => $("#modal").classList.remove("show");
    $("#modal").onclick = e => { if (e.target.id === "modal") $("#modal").classList.remove("show"); };
    document.addEventListener("keydown", e => {
      if (e.key === "Escape" && $("#modal").classList.contains("show")) $("#modal").classList.remove("show");
    });

    // 重置本地修改
    $("#btn-reset-local").onclick = () => {
      if (!CK.overrideCount()) return;
      CK.resetOverrides();
      CK.toast("已恢复原始数据（本地状态修改已清空）");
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
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})(window.CK);
