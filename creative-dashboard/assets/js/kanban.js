/* ============================================================
   创意看板 · 任务进度
   状态头 / 紧凑清单（状态下拉可改）/ 拖拽分流（真实改状态）/ 卡片视图
   状态修改写入 localStorage（仅本机浏览器），并实时影响全部页面的口径
   ============================================================ */
window.CK = window.CK || {};
(function (CK) {
  "use strict";
  const S = CK.S, $ = CK.$, $$ = CK.$$, esc = CK.esc, lab = CK.lab, day = CK.day;
  const stTag = CK.stTag;
  const STATUS_ORDER = ["进行中", "阻塞待定", "已完成"];

  function statusSelect(r) {
    return '<select class="stsel ' + esc(r.status) + '" data-id="' + esc(r.id) + '" title="修改状态（仅保存到本机浏览器）">' +
      STATUS_ORDER.map(s => '<option value="' + s + '"' + (s === r.status ? " selected" : "") + ">" + s + "</option>").join("") +
      "</select>" + (r._edited ? '<span class="edited-dot" title="本地已修改"></span>' : "");
  }

  function render() {
    const rows = CK.scoped();
    const counts = { "进行中": 0, "阻塞待定": 0, "已完成": 0 };
    rows.forEach(r => { if (counts[r.status] != null) counts[r.status]++; });
    $("#statusheads").innerHTML = CK.STATUS.map(s =>
      '<div class="sh ' + (s === "已完成" ? "done" : (s === "阻塞待定" ? "block" : "")) + '">' +
      '<div class="t"><i style="width:10px;height:10px;border-radius:50%;background:' + CK.ST_COLOR[s] + '"></i>' + s + "</div>" +
      '<div class="n" style="color:' + CK.ST_COLOR[s] + '">' + counts[s] + '<span style="font-size:12px;color:#64748b;font-weight:400"> 条</span></div></div>').join("");

    const hintEl = $("#kanban-hint");
    if (hintEl) {
      hintEl.innerHTML = "改状态有三种方式：紧凑清单里直接改「状态」下拉 · 拖拽分流里把卡片拖到另一列 · 卡片视图下拉。" +
        "修改即时生效并同步到总览 / 人员 / 报表口径；<b>只保存在本机浏览器</b>，可点页面顶部黄色条的「恢复原始数据」一键还原。";
    }

    const body = $("#kanban-body");
    if (S.kbview === "紧凑清单") {
      let list = rows.filter(r => r.status !== "已完成");
      if (S.kbfilter === "进行中") list = list.filter(r => r.status === "进行中");
      if (S.kbfilter === "阻塞") list = list.filter(r => r.status === "阻塞待定");
      body.innerHTML = '<div class="hint">' + list.length + ' 条待跟进 · 一行一条，任务多时扫视用；切到「拖拽分流」可直接拖卡片改状态。</div>' +
        '<div class="tblbox"><table style="table-layout:auto"><thead><tr>' +
        '<th>任务/产品</th><th>执行人</th><th>对接人</th><th>品类</th><th>规格</th>' +
        '<th>渠道</th><th>开始</th><th class="num">已历时</th><th style="min-width:150px">进展 / 阻塞原因</th><th>状态</th></tr></thead>' +
        "<tbody>" + list.map(r => {
          const prog = (r.progress && String(r.progress).trim() && String(r.progress).toLowerCase() !== "nan")
            ? String(r.progress) : "未填写";
          const cls = r.status === "阻塞待定" ? "red" : "blue";
          const pre = r.status === "阻塞待定" ? "⛔ " : "▸ ";
          const el = r.created_date ? CK.daysBetween(r.created_date, CK.todayStr()) : null;
          return '<tr><td class="prod" title="' + esc(r.product) + '">' + esc(r.product) + '</td><td class="nb">' + esc(r.owner) + "</td>" +
            '<td class="nb ell">' + esc(lab(r.contact_person || r.contact, "contact")) + "</td>" +
            '<td class="nb">' + esc(lab(r.brand_label, "brand")) + '</td><td class="nb">' + esc(lab(r.spec_label, "spec")) + "</td>" +
            '<td class="nb ell">' + esc(lab(r.channel_label, "channel")) + "</td>" +
            '<td class="nb">' + esc(day(r.created_date) || "—") + '</td><td class="num nb">' + (el == null ? "—" : el) + "</td>" +
            '<td class="tcell" title="' + esc(prog) + '"><span class="pg ' + cls + '">' + pre + esc(prog.length > 24 ? prog.slice(0, 24) + "…" : prog) + "</span></td>" +
            '<td class="nb">' + statusSelect(r) + "</td></tr>";
        }).join("") + "</tbody></table></div>";
    } else if (S.kbview === "拖拽分流") {
      const todo = rows.filter(r => r.status !== "已完成").slice(0, 24);
      body.innerHTML = '<div class="hint">拖动卡片到另一列即修改状态（演示最多 24 条）。标记「已完成」会写入今天为完成日期，并从看板移除。</div>' +
        '<div class="drag">' + STATUS_ORDER.map(s => {
          const list = todo.filter(r => r.status === s);
          return '<div class="dcol" data-st="' + s + '">' +
            '<div class="dch" style="color:' + CK.ST_COLOR[s] + '">● ' + s +
            '<span style="font-weight:400;font-size:11px;color:#64748b">' + list.length + " 条</span></div>" +
            (list.length ? list.map(r => {
              const prog = (r.progress && String(r.progress).trim() && String(r.progress).toLowerCase() !== "nan")
                ? String(r.progress) : "未填写进展 / 原因";
              const cls = s === "阻塞待定" ? "red" : (s === "已完成" ? "green" : "blue");
              const pre = s === "阻塞待定" ? "⛔ 阻塞原因：" : (s === "已完成" ? "✓ " : "▸ 进行到：");
              return '<div class="dcard" draggable="true" data-id="' + esc(r.id) + '">' +
                '<div class="t">' + esc(r.product) + "</div>" +
                '<div class="m">执行人 ' + esc(r.owner) + " · 开始 " + esc(day(r.created_date) || "—") + "</div>" +
                '<div class="m">' + esc(lab(r.brand_label, "brand")) + " · " + esc(lab(r.spec_label, "spec")) + "</div>" +
                '<div class="pg ' + cls + '">' + pre + esc(prog) + (r._edited ? '<span class="edited-dot"></span>' : "") + "</div></div>";
            }).join("") : '<div class="empty">' + (s === "已完成" ? "把卡片拖到这里完成" : "拖到这里") + "</div>") +
            "</div>";
        }).join("") + "</div>";
      bindDrag();
    } else {
      const todo = rows.filter(r => r.status !== "已完成");
      const cols = [["进行中", todo.filter(r => r.status === "进行中")], ["阻塞待定", todo.filter(r => r.status === "阻塞待定")]];
      body.innerHTML = '<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">' +
        cols.map(([s, list]) => "<div>" +
          '<div class="sh ' + (s === "阻塞待定" ? "block" : "") + '" style="margin-bottom:8px">' +
          '<div class="t"><i style="width:10px;height:10px;border-radius:50%;background:' + CK.ST_COLOR[s] + '"></i>' + s + "</div>" +
          '<div class="n" style="color:' + CK.ST_COLOR[s] + '">' + list.length + '<span style="font-size:12px;color:#64748b;font-weight:400"> 条</span></div></div>' +
          (list.slice(0, 40).map(r => {
            const prog = (r.progress && String(r.progress).trim() && String(r.progress).toLowerCase() !== "nan")
              ? String(r.progress) : "未填写进展（可在导入表的进展列补充）";
            const cls = s === "阻塞待定" ? "red" : "blue";
            const pre = s === "阻塞待定" ? "⛔ 阻塞原因：" : "▸ 进行到：";
            const el = r.created_date ? CK.daysBetween(r.created_date, CK.todayStr()) : null;
            return '<div class="dcard" style="cursor:default">' +
              '<div class="t">' + esc(r.product) + "</div>" +
              '<div class="m">执行人 ' + esc(r.owner) + " · 对接 " + esc(lab(r.contact_person || r.contact, "contact")) + "</div>" +
              '<div class="m">开始 ' + esc(day(r.created_date) || "—") + " · 已历时 " + (el == null ? "—" : el) + " 天</div>" +
              '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px">' +
              '<div class="pg ' + cls + '">' + pre + esc(prog) + (r._edited ? '<span class="edited-dot"></span>' : "") + "</div>" +
              statusSelect(r) + "</div></div>";
          }).join("") || '<div class="empty">无</div>') +
          "</div>").join("") + "</div>";
    }
  }

  function bindDrag() {
    let dragged = null;
    $$(".dcard[draggable=true]").forEach(c => {
      c.addEventListener("dragstart", e => {
        dragged = c; c.classList.add("dragging");
        try { e.dataTransfer.setData("text/plain", c.dataset.id); e.dataTransfer.effectAllowed = "move"; } catch (err) { /* ignore */ }
      });
      c.addEventListener("dragend", () => { c.classList.remove("dragging"); dragged = null; });
    });
    $$(".dcol").forEach(col => {
      col.addEventListener("dragover", e => { e.preventDefault(); col.classList.add("over"); });
      col.addEventListener("dragleave", () => col.classList.remove("over"));
      col.addEventListener("drop", e => {
        e.preventDefault(); col.classList.remove("over");
        if (!dragged) return;
        const st = col.dataset.st;
        const id = dragged.dataset.id;
        const name = (dragged.querySelector(".t") || {}).textContent || "";
        if (dragged.closest(".dcol") && dragged.closest(".dcol").dataset.st === st) return;
        CK.setStatus(id, st);
        if (st === "已完成") CK.toast("「" + name.slice(0, 14) + "」已标记完成（完成日期 = 今天，仅本机保存）");
        else CK.toast("「" + name.slice(0, 14) + "」已改为 " + st + "（仅本机保存）");
        CK.renderAll();
      });
    });
  }

  /* 状态下拉：事件委托（只绑定一次） */
  function init() {
    const body = $("#kanban-body");
    if (!body) return;
    body.addEventListener("change", e => {
      const sel = e.target.closest("select.stsel");
      if (!sel) return;
      const st = sel.value;
      CK.setStatus(sel.dataset.id, st);
      CK.toast("状态已改为 " + st + "（仅本机保存，可随时恢复原始数据）");
      CK.renderAll();
    });
  }

  CK.kanban = { render: render, init: init };
})(window.CK);
