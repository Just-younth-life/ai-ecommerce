/* ============================================================
   创意看板 · 数据总览
   指标卡（两段式选中）/ 完成趋势 / 人员排行 / 占比分布 / 对接人产出
   ============================================================ */
window.CK = window.CK || {};
(function (CK) {
  "use strict";
  const S = CK.S, C = CK.charts, $ = CK.$, esc = CK.esc, lab = CK.lab, day = CK.day;

  function renderCaliber() {
    if (S.page === "report") return;
    const rows = CK.scoped();
    const deptTxt = S.depts.length ? S.depts.join(" / ") : "全部部门";
    const ownerTxt = S.owners.length ? S.owners.join(" / ") : "全部人员";
    $("#caliber").innerHTML = "<b>" + esc(S.start) + " ~ " + esc(S.end) + "</b>　·　部门：" + esc(deptTxt) +
      "　·　人员：" + esc(ownerTxt) + "　·　命中 <b>" + rows.length + "</b> 条任务　·　口径：创建日期或完成日期落在区间内。" +
      "执行人 = 工作表名；对接人 = 「对接部门／负责人」列；空白维度标为「未标注XX」并计入占比。" +
      (CK.overrideCount() ? "　·　含本地状态修改 <b>" + CK.overrideCount() + "</b> 条" : "");
  }

  function renderKpis() {
    const rows = CK.scoped();
    const done = rows.filter(r => r.status === "已完成");
    const lead = done.filter(r => r.lead_days != null);
    const avg = lead.length ? Math.round(lead.reduce((a, b) => a + b.lead_days, 0) / lead.length) : null;
    const rate = rows.length ? Math.round(done.length / rows.length * 100) : 0;
    const vals = {
      "任务总量": [rows.length, "区间内全部任务", "#0891b2"],
      "已完成": [done.length, "完成率 " + rate + "%", "#16a34a"],
      "进行中": [rows.filter(r => r.status === "进行中").length, "待跟进", "#2563eb"],
      "阻塞": [rows.filter(r => r.status === "阻塞待定").length, "需介入", "#dc2626"],
      "新品": [rows.filter(r => r.new_old === "新品").length, "新品任务", "#d97706"],
      "老品": [rows.filter(r => r.new_old === "老品").length, "老品任务", "#7c3aed"],
      "完成率": [rate + "%", "已完成 / 任务总量", "#0891b2"],
      "平均时长": [(avg == null ? "—" : avg), "已完成任务均值", "#2563eb"]
    };
    const cur = CK.GROUPS[S.group] || CK.GROUPS["任务情况"];
    $("#kpis").innerHTML = cur.map(k => {
      const v = vals[k];
      const on = S.sel && S.sel.label === "指标 · " + k ? " sel" : "";
      return '<div class="kpi' + on + '" data-kpi="' + esc(k) + '">' +
        '<div class="lb">' + esc(k) + "</div>" +
        '<div class="vl" style="color:' + v[2] + '">' + esc(v[0]) + "</div>" +
        '<div class="sb">' + esc(v[1]) + "</div></div>";
    }).join("");
    CK.$$("[data-kpi]", $("#kpis")).forEach(el => {
      el.onclick = () => {
        const k = el.dataset.kpi;
        let rows2 = rows;
        if (k === "已完成" || k === "完成率" || k === "平均时长") rows2 = done;
        if (k === "进行中") rows2 = rows.filter(r => r.status === "进行中");
        if (k === "阻塞") rows2 = rows.filter(r => r.status === "阻塞待定");
        if (k === "新品") rows2 = rows.filter(r => r.new_old === "新品");
        if (k === "老品") rows2 = rows.filter(r => r.new_old === "老品");
        if (k === "平均时长") rows2 = done.filter(r => r.lead_days != null)
          .sort((a, b) => b.lead_days - a.lead_days);
        CK.selectOnly("kpi", "指标 · " + k, rows2);
        renderKpis();
      };
    });
  }

  function renderTrend() {
    const rows = CK.scoped().filter(r => r.status === "已完成");
    const s = CK.parseD(S.start), e = CK.parseD(S.end);
    const periods = CK.periodList(s, e, S.gran);
    const counts = periods.map(p => rows.filter(r => CK.periodOf(CK.parseD(r.done_date), S.gran) === p).length);
    const labels = periods.map(p => CK.shortLabel(p, S.gran));
    $("#trend-r").textContent = S.gran + "粒度 · " + periods.length + " 个周期";
    if (!periods.length) { $("#trend").innerHTML = '<div class="empty">该区间内无可统计周期</div>'; return; }
    C.svgLine($("#trend"), labels, counts, 205);
    CK.$$("#trend [data-i]").forEach(c => {
      c.onclick = () => {
        const i = +c.dataset.i;
        CK.selectOnly("trend", "完成趋势 · " + periods[i] + "（" + S.gran + "）",
          rows.filter(r => CK.periodOf(CK.parseD(r.done_date), S.gran) === periods[i]));
      };
    });
  }

  function renderRank() {
    const rows = CK.scoped();
    const map = {};
    rows.forEach(r => {
      const o = r.owner || "未分配";
      map[o] = map[o] || { k: o, total: 0, done: 0, doing: 0, block: 0 };
      map[o].total++;
      if (r.status === "已完成") map[o].done++;
      else if (r.status === "阻塞待定") map[o].block++;
      else map[o].doing++;
    });
    const list = Object.values(map).map(r => { r.rate = Math.round(r.done / Math.max(r.total, 1) * 100); return r; })
      .sort((a, b) => b.total - a.total).slice(0, 6);
    if (!list.length) { $("#rank").innerHTML = '<div class="empty">无数据</div>'; return; }
    C.svgRank($("#rank"), list);
  }

  function renderShare() {
    const rows = CK.scoped();
    const key = { "渠道": "channel_label", "品类": "brand_label", "对接人": "contact_label", "任务类型": "task_type_label", "规格": "spec_label", "包装形式": "pack" }[S.share];
    const base = { "渠道": "channel", "品类": "brand", "对接人": "contact", "任务类型": "task_type", "规格": "spec", "包装形式": "pack" }[S.share];
    const map = {};
    rows.forEach(r => {
      const k = lab(r[key] || r[base], base);
      (map[k] = map[k] || []).push(r);
    });
    let arr = Object.entries(map).map(([k, rs]) => ({ k: k, v: rs.length, rows: rs }))
      .sort((a, b) => b.v - a.v);
    const total = rows.length || 1;
    const blank = CK.blankLabel(base);
    const nb = (map[blank] || []).length;
    $("#share-r").textContent = nb ? "未标注 " + nb + " · " + Math.round(nb / total * 100) + "% 已计入" : arr.length + " 个" + S.share;
    arr = arr.slice(0, 10);
    arr = arr.map((r, i) => Object.assign({}, r, { c: r.k === blank ? CK.GRAY : CK.COLORS[i % CK.COLORS.length] }));
    if (!arr.length) { $("#share").innerHTML = '<div class="empty">无数据</div>'; return; }
    C.svgShareRows($("#share"), arr, total, r => CK.selectOnly("share", S.share + " · " + r.k, r.rows));
  }

  function renderContact() {
    const rows = CK.scoped();
    const map = {};
    rows.forEach(r => {
      const k = lab(r.contact_person || r.contact, "contact");
      map[k] = map[k] || { k: k, v: 0, rows: [] };
      map[k].v++; map[k].rows.push(r);
    });
    const arr = Object.values(map).sort((a, b) => b.v - a.v).slice(0, 8);
    if (!arr.length) { $("#contact").innerHTML = '<div class="empty">无数据</div>'; return; }
    C.svgHBars($("#contact"), arr, r => r.k === CK.BLANK.contact ? CK.GRAY : "#2563eb");
    CK.$$("#contact [data-k]").forEach(el => {
      el.onclick = () => {
        const hit = arr.find(a => a.k === el.dataset.k);
        CK.selectOnly("contact", "对接人 · " + el.dataset.k, hit ? hit.rows : []);
      };
    });
  }

  CK.renderCockpit = function () {
    renderKpis();
    renderTrend();
    renderRank();
    renderShare();
    renderContact();
  };
  CK.renderCaliber = renderCaliber;
  CK.cockpit = {
    render: CK.renderCockpit,
    renderCaliber: renderCaliber, renderKpis: renderKpis, renderTrend: renderTrend,
    renderRank: renderRank, renderShare: renderShare, renderContact: renderContact
  };
})(window.CK);
