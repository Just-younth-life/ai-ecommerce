/* ============================================================
   创意看板 · 报表导出
   对齐 localhost:8501/reports 的动态能力：
   · 快捷区间 + 自定义起止日期（独立于全局筛选）
   · 核心产出卡片（完成量 / 新老品结构）+ 折叠辅助指标 + 可调交付阈值 + 风险色标卡
   · 一、按人员汇总（图表 / 明细 / 两者都要）：新品老品堆叠条 + 时长散点 + 阈值虚线
   · 二、品类 × 渠道（热力图 / 分组柱状图 / 桑基图 / 明细 / 两者都要）
   · 三、任务类型分布（图表 / 明细 / 两者都要）
   · 四、在办 / 阻塞（图表 / 明细 / 两者都要）
   · 五、完成明细（搜索 / 每页条数 / 分页 / 导出 CSV）
   · 导出：打印或另存 PDF、独立网页版 HTML、多 Sheet Excel、完成明细 CSV
   ============================================================ */
window.CK = window.CK || {};
(function (CK) {
  "use strict";
  const S = CK.S, R = S.report, C = CK.charts, $ = CK.$, $$ = CK.$$, esc = CK.esc, lab = CK.lab, day = CK.day;
  const QUICK = ["自定义", "近7天", "近30天", "本月", "上月", "本季", "本年"];
  let TODAY = CK.todayStr();
  let current = null;
  let openedForPrint = [];

  /* ---------------- 日期区间 ---------------- */
  function quickRange(q) {
    const now = CK.parseD(TODAY);
    const iso = d => CK.fmtD(d);
    if (q === "近7天") { const s = new Date(now); s.setDate(now.getDate() - 6); return [iso(s), TODAY]; }
    if (q === "近30天") { const s = new Date(now); s.setDate(now.getDate() - 29); return [iso(s), TODAY]; }
    if (q === "本月") return [iso(new Date(now.getFullYear(), now.getMonth(), 1)), TODAY];
    if (q === "上月") {
      const e = new Date(now.getFullYear(), now.getMonth(), 0);
      return [iso(new Date(e.getFullYear(), e.getMonth(), 1)), iso(e)];
    }
    if (q === "本季") {
      const qm = Math.floor(now.getMonth() / 3) * 3;
      return [iso(new Date(now.getFullYear(), qm, 1)), TODAY];
    }
    if (q === "本年") return [iso(new Date(now.getFullYear(), 0, 1)), TODAY];
    return null;
  }
  function ensureRange() {
    if (!R.start || !R.end) {
      const q = (R.quick && R.quick !== "自定义") ? R.quick : "近30天";
      const rg = quickRange(q) || quickRange("近30天");
      R.quick = q; R.start = rg[0]; R.end = rg[1];
    }
    if (R.start > R.end) { const t = R.start; R.start = R.end; R.end = t; }
  }
  function applyQuick(q) {
    R.quick = q;
    if (q !== "自定义") {
      const rg = quickRange(q);
      if (rg) { R.start = rg[0]; R.end = rg[1]; }
    }
    CK.saveSettings();
    render();
  }

  /* ---------------- 数据计算 ---------------- */
  function compute() {
    const s = R.start, e = R.end;
    const done = CK.DATA.filter(r => r.status === "已完成" && r.done_date && day(r.done_date) >= s && day(r.done_date) <= e);
    const wip = CK.DATA.filter(r => r.status !== "已完成" && r.created_date && day(r.created_date) >= s && day(r.created_date) <= e);
    return { done: done, wip: wip };
  }

  function kpi(done) {
    let newN = 0, oldN = 0, leadSum = 0, miss = 0, workload = 0;
    done.forEach(r => {
      if (r.new_old === "新品") newN++;
      if (r.new_old === "老品") oldN++;
      const ld = (r.lead_days != null && isFinite(r.lead_days)) ? +r.lead_days : null;
      if (ld == null) miss++; else leadSum += ld;
      workload += (r.workload != null && isFinite(r.workload)) ? +r.workload : 0;
    });
    return {
      total: done.length, newN: newN, oldN: oldN, miss: miss,
      avgLead: done.length ? +(leadSum / done.length).toFixed(1) : null,
      owners: CK.uniq(done.map(r => r.owner).filter(Boolean)).length,
      brands: CK.uniq(done.map(r => lab(r.brand_label || r.brand, "brand"))).length,
      workload: Math.round(workload * 10) / 10
    };
  }

  function personRows(done) {
    const map = {};
    done.forEach(r => {
      const o = r.owner || "未分配";
      const m = map[o] = map[o] || { name: o, total: 0, newN: 0, oldN: 0, newLead: 0, oldLead: 0, lead: 0, miss: 0, workload: 0 };
      m.total++;
      const ld = (r.lead_days != null && isFinite(r.lead_days)) ? +r.lead_days : null;
      if (ld == null) m.miss++; else m.lead += ld;
      if (r.new_old === "新品") { m.newN++; if (ld != null) m.newLead += ld; }
      if (r.new_old === "老品") { m.oldN++; if (ld != null) m.oldLead += ld; }
      m.workload += (r.workload != null && isFinite(r.workload)) ? +r.workload : 0;
    });
    return Object.values(map).map(m => {
      m.rate = 100;
      m.avg = m.total ? +(m.lead / m.total).toFixed(1) : null;
      m.newAvg = m.newN ? +(m.newLead / m.newN).toFixed(1) : null;
      m.oldAvg = m.oldN ? +(m.oldLead / m.oldN).toFixed(1) : null;
      return m;
    }).sort((a, b) => b.total - a.total);
  }

  function catMatrix(done) {
    const m = {}, catTot = {}, chanTot = {};
    done.forEach(r => {
      const c = lab(r.brand_label || r.brand, "brand");
      const ch = lab(r.channel_label || r.channel, "channel");
      (m[c] = m[c] || {});
      m[c][ch] = (m[c][ch] || 0) + 1;
      catTot[c] = (catTot[c] || 0) + 1;
      chanTot[ch] = (chanTot[ch] || 0) + 1;
    });
    const cats = Object.keys(m).sort((a, b) => catTot[b] - catTot[a]);
    const chans = Object.keys(chanTot).sort((a, b) => chanTot[b] - chanTot[a]);
    return { cats: cats, chans: chans, m: m };
  }

  function typeRows(done) {
    const map = {};
    done.forEach(r => {
      const k = (r.task_type && String(r.task_type).trim()) ? String(r.task_type).trim() : "其他";
      map[k] = (map[k] || 0) + 1;
    });
    return Object.entries(map).map(([k, v]) => ({ k: k, v: v, pct: +(v / Math.max(done.length, 1) * 100).toFixed(1) }))
      .sort((a, b) => b.v - a.v);
  }

  function aggregate(rows, limit, otherName) {
    if (rows.length <= limit) return rows.slice();
    const head = rows.slice(0, limit).map(r => ({ k: r.k, v: r.v }));
    const rest = rows.slice(limit).reduce((a, r) => a + r.v, 0);
    head.push({ k: otherName || "其他", v: rest });
    return head;
  }

  function wipRows(wip) {
    const out = wip.map(r => ({
      product: r.product || "", owner: r.owner || "", contact: lab(r.contact_person || r.contact, "contact"),
      brand: lab(r.brand_label || r.brand, "brand"), status: r.status,
      progress: CK.progOf(r) === "—" ? "" : CK.progOf(r),
      created: day(r.created_date), elapsed: r.created_date ? CK.daysBetween(r.created_date, TODAY) : null
    }));
    const order = { "阻塞待定": 0, "进行中": 1 };
    out.sort((a, b) => (order[a.status] == null ? 2 : order[a.status]) - (order[b.status] == null ? 2 : order[b.status]) ||
      String(a.product).localeCompare(String(b.product), "zh"));
    return out;
  }

  function detailRows(done) {
    return done.map(r => ({
      product: r.product || "", owner: r.owner || "",
      contact: lab(r.contact_person || r.contact, "contact"),
      brand: lab(r.brand_label || r.brand, "brand"),
      channel: lab(r.channel_label || r.channel, "channel"),
      type: (r.task_type && String(r.task_type).trim()) ? String(r.task_type).trim() : "其他",
      status: r.status, created: day(r.created_date), done: day(r.done_date),
      lead: (r.lead_days != null && isFinite(r.lead_days)) ? +r.lead_days : null
    })).sort((a, b) => String(b.done).localeCompare(String(a.done)) || String(a.product).localeCompare(String(b.product), "zh"));
  }

  /* ---------------- 片段模板 ---------------- */
  function segHtml(segKey, options, cur) {
    return '<span class="seg" data-seg="' + segKey + '">' + options.map(o =>
      '<span class="' + (o === cur ? "on" : "") + '" data-v="' + esc(o) + '">' + esc(o) + "</span>").join("") + "</span>";
  }
  function secHtml(id, title, sub, segKey, options, cur, body, extraCtl) {
    const ctl = segKey || extraCtl
      ? '<div class="rp-ctl no-export">' + (segKey ? segHtml(segKey, options, cur) : "") + (extraCtl || "") + "</div>"
      : "";
    return '<div class="rp-sec" data-sec="' + id + '">' +
      '<div class="panel-title"><i></i>' + title + (sub ? '<span class="csub">' + esc(sub) + "</span>" : "") + "</div>" +
      ctl + body + "</div>";
  }
  function fmtLead(v) { return v == null ? "—" : String(v); }
  function leadColor(v, T) {
    if (v == null) return "#94a3b8";
    return v <= T ? "#15803d" : (v <= T * 1.5 ? "#b45309" : "#b91c1c");
  }

  function personTableHtml(ps, T) {
    return '<div class="rp-table"><table><thead><tr>' +
      "<th>执行人</th><th class=\"num\">任务数</th><th class=\"num\">已完成</th><th class=\"num\">完成率%</th>" +
      "<th class=\"num\">新品</th><th class=\"num\">老品</th><th class=\"num\">新品时长</th><th class=\"num\">老品时长</th>" +
      "<th class=\"num\">平均时长(天)</th><th class=\"num\">时长缺失</th><th class=\"num\">工作量</th></tr></thead><tbody>" +
      ps.map(p => "<tr><td><b>" + esc(p.name) + "</b></td>" +
        '<td class="num">' + p.total + '</td><td class="num">' + p.total + '</td><td class="num">' + p.rate + "</td>" +
        '<td class="num">' + p.newN + '</td><td class="num">' + p.oldN + "</td>" +
        '<td class="num">' + fmtLead(p.newAvg) + '</td><td class="num">' + fmtLead(p.oldAvg) + "</td>" +
        '<td class="num" style="color:' + leadColor(p.avg, T) + ';font-weight:700" title="总耗时 ÷ 已完成任务数；时长缺失 ' + p.miss + ' 条">' + fmtLead(p.avg) + "</td>" +
        '<td class="num">' + p.miss + '</td><td class="num">' + Math.round(p.workload * 10) / 10 + "</td></tr>").join("") +
      "</tbody></table></div>" +
      '<div class="rp-caption">平均时长 = 已完成任务总耗时 ÷ 已完成任务数（缺失时长的任务计入分母）；超过阈值 ' + T + " 天标黄、超过 1.5 倍标红。</div>";
  }

  function catTableHtml(cm) {
    const head = "<tr><th>品类 \\ 渠道</th>" + cm.chans.map(ch => "<th>" + esc(ch) + "</th>").join("") + '<th class="num">合计</th></tr>';
    const body = cm.cats.map(c => {
      let tot = 0;
      const tds = cm.chans.map(ch => {
        const v = cm.m[c][ch] || 0; tot += v;
        return '<td class="num"' + (v ? "" : ' style="color:#cbd5e1"') + ">" + (v || "·") + "</td>";
      }).join("");
      return "<tr><td><b>" + esc(c) + "</b></td>" + tds + '<td class="num"><b>' + tot + "</b></td></tr>";
    }).join("");
    return '<div class="rp-table"><table><thead>' + head + "</thead><tbody>" + body + "</tbody></table></div>";
  }

  function typeTableHtml(rows) {
    return '<div class="rp-table"><table><thead><tr><th>任务类型</th><th class="num">任务数</th><th class="num">占比</th></tr></thead><tbody>' +
      rows.map(r => "<tr><td><b>" + esc(r.k) + '</b></td><td class="num">' + r.v + '</td><td class="num">' + r.pct + "%</td></tr>").join("") +
      "</tbody></table></div>";
  }

  function wipTableHtml(wr) {
    if (!wr.length) return '<div class="rp-caption">该区间内新增的任务都已完成，没有在办 / 阻塞项。</div>';
    return '<div class="rp-table"><table><thead><tr>' +
      '<th>任务/产品</th><th>执行人</th><th>对接人</th><th>品类</th><th>状态</th><th>进展 / 阻塞原因</th><th>创建日期</th><th class="num">已历时(天)</th></tr></thead><tbody>' +
      wr.map(r => '<tr><td class="prod" title="' + esc(r.product) + '">' + esc(r.product) + "</td><td>" + esc(r.owner) + "</td>" +
        "<td>" + esc(r.contact) + "</td><td>" + esc(r.brand) + "</td><td>" + CK.stTag(r.status) + "</td>" +
        '<td class="tcell">' + (esc(r.progress) || '<span style="color:#94a3b8">未填写</span>') + "</td>" +
        "<td>" + esc(r.created) + '</td><td class="num">' + (r.elapsed == null ? "—" : r.elapsed) + "</td></tr>").join("") +
      "</tbody></table></div>";
  }

  /* ---------------- 五、完成明细（搜索 / 分页） ---------------- */
  let detailCache = [];
  function detailFiltered() {
    const q = (R.detailQ || "").trim().toLowerCase();
    if (!q) return detailCache;
    const cols = ["product", "owner", "contact", "brand", "channel", "type", "status", "created", "done"];
    return detailCache.filter(r => cols.some(c => String(r[c] || "").toLowerCase().indexOf(q) >= 0));
  }
  function detailWrapHtml() {
    const rows = detailFiltered();
    const size = R.detailSize || 50;
    const pages = Math.max(1, Math.ceil(rows.length / size));
    if (R.detailPage > pages) R.detailPage = pages;
    if (R.detailPage < 1) R.detailPage = 1;
    const start = (R.detailPage - 1) * size;
    const slice = rows.slice(start, start + size);
    const head = "<tr><th>任务/产品</th><th>执行人</th><th>对接人</th><th>品类/品牌</th><th>渠道</th><th>任务类型</th>" +
      '<th>完成情况</th><th>创建日期</th><th>完成日期</th><th class="num">时长(天)</th></tr>';
    const body = slice.map(r => '<tr><td class="prod" title="' + esc(r.product) + '">' + esc(r.product) + "</td>" +
      "<td>" + esc(r.owner) + "</td><td>" + esc(r.contact) + "</td><td>" + esc(r.brand) + "</td>" +
      "<td>" + esc(r.channel) + "</td><td>" + esc(r.type) + "</td><td>" + CK.stTag(r.status) + "</td>" +
      "<td>" + esc(r.created || "—") + "</td><td>" + esc(r.done || "—") + "</td>" +
      '<td class="num">' + (r.lead == null ? "—" : r.lead) + "</td></tr>").join("");
    return '<div class="rp-table" style="max-height:460px"><table><thead>' + head + "</thead><tbody>" +
      (body || '<tr><td colspan="10" style="text-align:center;color:#94a3b8;padding:20px">没有匹配的明细</td></tr>') +
      "</tbody></table></div>" +
      '<div class="rp-pager no-export">' +
      '<span>命中 <b>' + rows.length + "</b> / " + detailCache.length + " 条</span>" +
      '<button data-pg="prev"' + (R.detailPage <= 1 ? " disabled" : "") + ">上一页</button>" +
      '<span class="pgno">第 ' + R.detailPage + " / " + pages + " 页</span>" +
      '<button data-pg="next"' + (R.detailPage >= pages ? " disabled" : "") + ">下一页</button>" +
      '<span>每页 ' + size + " 条（可在上方切换）</span></div>";
  }
  function refreshDetailWrap() {
    const el = $("#rp-detail-wrap");
    if (el) el.innerHTML = detailWrapHtml();
    const cnt = $("#rp-detail-count");
    if (cnt) cnt.textContent = "筛选后 " + detailFiltered().length + " 条";
  }

  /* ---------------- 渲染 ---------------- */
  function syncTop() {
    CK.seg($("#seg-quick"), QUICK, R.quick, applyQuick);
    $("#rp-start").value = R.start;
    $("#rp-end").value = R.end;
  }

  function render() {
    TODAY = CK.todayStr();
    ensureRange();
    syncTop();
    const data = compute();
    const days = (CK.daysBetween(R.start, R.end) || 0) + 1;
    $("#rp-range-hint").innerHTML = "统计区间 <b>" + esc(R.start) + " ~ " + esc(R.end) + "</b>（" + days + " 天）　·　区间内完成 <b>" +
      data.done.length + "</b> 条　·　在办 / 阻塞 <b>" + data.wip.length + "</b> 条" +
      "　·　口径：完成日期落在区间内的已完成任务（独立于页面顶部筛选）" +
      (CK.overrideCount() ? "　·　含本地状态修改 <b>" + CK.overrideCount() + "</b> 条" : "");

    const pv = $("#report-preview");
    const fnEl = $("#rp-fname");
    const base = "创意产出报表_" + R.start.replace(/-/g, "") + "-" + R.end.replace(/-/g, "") + "_" + TODAY;
    R._base = base;
    detailCache = detailRows(data.done);
    current = { done: data.done, wip: data.wip };

    if (!data.done.length) {
      pv.innerHTML = '<div class="rp-warn"><b>该区间没有已完成的任务。</b>可以放宽日期范围（点上方快捷区间或改起止日期），' +
        "或到「任务进度」把任务标记完成（完成日期 = 今天，仅本机保存）。</div>";
      if (fnEl) fnEl.textContent = "当前区间无数据，暂不能导出";
      return;
    }
    if (fnEl) fnEl.textContent = "命名：" + base + "（.pdf / .html / .xlsx / .csv）";

    const K = kpi(data.done);
    const T = R.threshold;
    const ps = personRows(data.done);
    const cm = catMatrix(data.done);
    const tr = typeRows(data.done);
    const wr = wipRows(data.wip);

    /* ---- 预览头部：标题 + 口径 ---- */
    let html = '<div class="panel-title" style="margin-top:4px"><i></i>创意部产出报表（区间）' +
      '<span class="csub">统计区间：' + esc(R.start) + " ~ " + esc(R.end) + "　·　生成日期：" + TODAY +
      "　·　共 " + data.done.length + " 条 / " + K.owners + " 人</span></div>";

    /* ---- 核心产出 ---- */
    const denom = Math.max(K.newN + K.oldN, 1);
    html += '<div class="rp-cards">' +
      '<div class="rp-core"><div class="rp-core-lb">完成量</div>' +
      '<div class="rp-core-vl">' + K.total + '</div><div class="rp-core-sb">区间内已完成任务</div></div>' +
      '<div class="rp-core mix"><div class="rp-core-lb">新老品结构</div>' +
      '<div class="rp-core-vl"><span style="color:#0891b2">' + K.newN + '</span><span style="color:#94a3b8;font-size:20px"> / </span><span style="color:#d97706">' + K.oldN + "</span></div>" +
      '<div class="rp-core-sb">新品 ' + Math.round(K.newN / denom * 100) + "% · 老品 " + Math.round(K.oldN / denom * 100) + "%" +
      (K.newN + K.oldN < K.total ? " · 未标注 " + (K.total - K.newN - K.oldN) + " 条" : "") + "</div></div></div>";

    /* ---- 折叠辅助指标 + 阈值设置 ---- */
    html += '<div class="rp-folds">' +
      '<details class="rp-fold" id="rp-fold-aux"><summary>人力 · 品类 · 工作量（辅助指标，展开查看）</summary>' +
      '<div class="rp-metrics">' +
      '<div class="rp-metric"><div class="lb">参与人数</div><div class="vl">' + K.owners + "</div></div>" +
      '<div class="rp-metric"><div class="lb">品类数</div><div class="vl">' + K.brands + "</div></div>" +
      '<div class="rp-metric"><div class="lb">工作量</div><div class="vl">' + K.workload + "</div></div>" +
      '<div class="rp-metric"><div class="lb">时长缺失</div><div class="vl">' + K.miss + "</div></div>" +
      "</div></details>" +
      '<details class="rp-fold no-export" id="rp-fold-th" ' + (R._threshOpen ? "open" : "") + ">" +
      '<summary>交付时效阈值设置（当前 ' + T + " 天）</summary>" +
      '<div class="rp-thresh-row"><label>交付标准（天）</label>' +
      '<input class="rp-num" type="number" id="rp-threshold" min="1" max="90" step="1" value="' + T + '">' +
      '<span class="rp-caption" style="margin:0">超过阈值标黄，超过 1.5 倍（' + Math.round(T * 1.5) + " 天）标红；散点图与人员明细同步使用这条阈值。</span></div></details>" +
      "</div>";

    /* ---- 交付时效风险卡 ---- */
    let lv, word;
    if (K.avgLead == null) { lv = "warn"; word = "数据不足（已完成但缺时长记录），暂不预警"; }
    else {
      lv = K.avgLead <= T ? "ok" : (K.avgLead <= T * 1.5 ? "warn" : "bad");
      word = lv === "ok" ? "在交付标准内" : (lv === "warn" ? "超出交付标准，需关注" : "严重超期，需立即介入");
    }
    html += '<div class="rp-alert ' + lv + '">平均交付时长 <b>' + (K.avgLead == null ? "—" : K.avgLead) + "</b> 天　·　阈值 " + T + " 天　·　" + word +
      '<span class="tagline">口径：已完成任务总耗时 ÷ 已完成任务数</span></div>';

    /* ---- 一、按人员汇总 ---- */
    const v1 = R.views.person;
    let b1 = "";
    if (v1 === "图表" || v1 === "两者都要") {
      b1 += '<div id="rp-person-chart"></div>' +
        '<div class="rp-caption">横条 = 任务总量（一段新品、一段老品）；散点 = 该人已完成任务的平均时长（圆点 = 新品，菱形 = 老品，总耗时 ÷ 已完成数）；红色虚线 = 交付阈值 ' + T + " 天。人员是类别变量，不再跨人连线。</div>";
    }
    if (v1 === "明细" || v1 === "两者都要") b1 += personTableHtml(ps, T);
    html += secHtml("person", "一、按人员汇总", "新品/老品堆叠横条 + 时长散点（含阈值线）/ 明细表格，双视图",
      "person", ["图表", "明细", "两者都要"], v1, b1);

    /* ---- 二、品类 × 渠道 ---- */
    const v2 = R.views.cat;
    let b2 = "";
    if (v2 === "热力图" || v2 === "两者都要") b2 += '<div id="rp-heat"></div><div class="rp-caption" id="rp-heat-cap"></div>';
    if (v2 === "分组柱状图") b2 += '<div id="rp-grouped"></div><div class="rp-caption">按任务量取前 10 个品类、前 7 个渠道展示，其余合并为「其他」；悬停柱条可看具体条数。</div>';
    if (v2 === "桑基图") b2 += '<div id="rp-sankey"></div><div class="rp-caption">桑基图看「品类流向渠道」的流转关系，线宽 = 任务条数。</div>';
    if (v2 === "明细" || v2 === "两者都要") b2 += catTableHtml(cm);
    html += secHtml("cat", "二、品类 × 渠道 产出", "热力图 / 分组柱状图 / 桑基图 + 明细矩阵",
      "cat", ["热力图", "分组柱状图", "桑基图", "明细", "两者都要"], v2, b2);

    /* ---- 三、任务类型分布 ---- */
    const v3 = R.views.type;
    let b3 = "";
    if (v3 === "图表" || v3 === "两者都要") b3 += '<div class="rp-two"><div id="rp-type-donut"></div><div id="rp-type-bars"></div></div>';
    if (v3 === "明细" || v3 === "两者都要") b3 += typeTableHtml(tr);
    html += secHtml("type", "三、任务类型分布", "饼图 + 横向条形 / 明细表格",
      "type", ["图表", "明细", "两者都要"], v3, b3);

    /* ---- 四、在办 / 阻塞 ---- */
    const v4 = R.views.wip;
    let b4 = "";
    if (v4 === "图表" || v4 === "两者都要") {
      b4 += data.wip.length
        ? '<div class="rp-two"><div id="rp-wip-donut"></div><div id="rp-wip-bars"></div></div>' +
          '<div class="rp-caption">统计区间内「创建」且尚未完成的任务：左侧为状态构成，右侧按执行人拆分；阻塞优先。</div>'
        : '<div class="empty">该区间内新增的任务都已完成，没有在办 / 阻塞项</div>';
    }
    if (v4 === "明细" || v4 === "两者都要") b4 += wipTableHtml(wr);
    html += secHtml("wip", "四、区间内在办 / 阻塞", "状态构成图 + 按执行人堆叠 / 明细清单（阻塞在前，带原因）",
      "wip", ["图表", "明细", "两者都要"], v4, b4);

    /* ---- 五、完成明细 ---- */
    let b5 = '<div class="rp-toolbar no-export">' +
      '<input class="rp-search" id="rp-detail-q" placeholder="搜索产品 / 执行人 / 对接人 / 品牌 / 渠道" value="' + esc(R.detailQ || "") + '">' +
      '<select class="rp-select" id="rp-detail-size">' +
      [20, 50, 100, 200].map(n => '<option value="' + n + '"' + (n === (R.detailSize || 50) ? " selected" : "") + ">每页 " + n + " 条</option>").join("") +
      "</select>" +
      '<button class="btn" data-act="export-detail-csv">导出当前明细 CSV</button>' +
      "</div>" +
      '<div id="rp-detail-wrap"></div>';
    html += secHtml("detail", "五、完成明细", data.done.length + " 条 · 可搜索与分页", null, null, null, b5,
      null);

    pv.innerHTML = html;
    $("#rp-detail-wrap").innerHTML = detailWrapHtml();
    R._threshOpen = !!($("#rp-fold-th") && $("#rp-fold-th").open);

    /* ---- 图表挂载 ---- */
    if ($("#rp-person-chart")) C.comboPerson($("#rp-person-chart"), ps, T);
    if ($("#rp-heat")) {
      C.heatTable($("#rp-heat"), cm.cats, cm.chans, cm.m);
      const unset = CK.blankLabel("channel");
      const cap = $("#rp-heat-cap");
      if (cap) {
        let unsetTotal = 0, allTotal = 0;
        cm.cats.forEach(c => cm.chans.forEach(ch => { const v = cm.m[c][ch] || 0; allTotal += v; if (ch === unset) unsetTotal += v; }));
        cap.innerHTML = cm.chans.indexOf(unset) >= 0
          ? "热力图把「" + esc(unset) + "」这一列 " + unsetTotal + " 条（" + Math.round(unsetTotal / Math.max(allTotal, 1) * 100) + "%）直接高亮出来了——这是当前数据最集中的一列。"
          : "色块深浅 = 任务数；悬停可看具体条数。";
      }
    }
    if ($("#rp-grouped")) {
      const cats = cm.cats.length > 10 ? cm.cats.slice(0, 10).concat(["其他品类"]) : cm.cats.slice();
      const chans = cm.chans.length > 7 ? cm.chans.slice(0, 7).concat(["其他渠道"]) : cm.chans.slice();
      const mat = [];
      cats.forEach(() => mat.push(chans.map(() => 0)));
      cm.cats.forEach(c => {
        let ci = cats.indexOf(c); if (ci < 0) ci = cats.length - 1;
        cm.chans.forEach(ch => {
          let chi = chans.indexOf(ch); if (chi < 0) chi = chans.length - 1;
          mat[ci][chi] += (cm.m[c][ch] || 0);
        });
      });
      const series = chans.map((ch, chi) => ({
        name: ch, color: CK.COLORS[chi % CK.COLORS.length], values: cats.map((c, ci) => mat[ci][chi])
      }));
      C.groupedBars($("#rp-grouped"), cats, series);
    }
    if ($("#rp-sankey")) {
      const left = cm.cats.map(c => ({ name: c, total: cm.chans.reduce((a, ch) => a + (cm.m[c][ch] || 0), 0) }));
      const right = cm.chans.map(ch => ({ name: ch, total: cm.cats.reduce((a, c) => a + (cm.m[c][ch] || 0), 0) }));
      const links = [];
      cm.cats.forEach((c, i) => cm.chans.forEach((ch, j) => {
        const v = cm.m[c][ch] || 0;
        if (v) links.push({ s: i, t: j, v: v });
      }));
      C.sankey($("#rp-sankey"), left, right, links);
    }
    if ($("#rp-type-donut")) {
      const agg = aggregate(tr, 7, "其他类型");
      C.svgDonut($("#rp-type-donut"), agg.map((r, i) => ({ k: r.k, v: r.v, c: CK.COLORS[i % CK.COLORS.length] })),
        220, { centerVal: data.done.length, centerLabel: "已完成" });
      C.svgHBars($("#rp-type-bars"), agg.slice().sort((a, b) => b.v - a.v), () => "#0891b2");
      CK.$$("#rp-type-bars [data-k]").forEach(el => {
        el.onclick = () => {
          const k = el.dataset.k;
          const rows = k === "其他类型"
            ? data.done.filter(r => {
              const t = (r.task_type && String(r.task_type).trim()) ? String(r.task_type).trim() : "其他";
              return agg.slice(0, 7).every(x => x.k !== t);
            })
            : data.done.filter(r => ((r.task_type && String(r.task_type).trim()) ? String(r.task_type).trim() : "其他") === k);
          CK.openDetail("任务类型 · " + k, rows);
        };
      });
    }
    if ($("#rp-wip-donut")) {
      const blockN = data.wip.filter(r => r.status === "阻塞待定").length;
      const doingN = data.wip.filter(r => r.status === "进行中").length;
      C.svgDonut($("#rp-wip-donut"), [
        { k: "阻塞待定", v: blockN, c: "#dc2626" },
        { k: "进行中", v: doingN, c: "#2563eb" }
      ].filter(x => x.v > 0), 210, { centerVal: data.wip.length, centerLabel: "在办/阻塞" });

      const om = {};
      data.wip.forEach(r => {
        const o = r.owner || "未分配";
        om[o] = om[o] || { k: o, block: 0, doing: 0 };
        if (r.status === "阻塞待定") om[o].block++; else om[o].doing++;
      });
      const orows = Object.values(om).sort((a, b) => (b.block + b.doing) - (a.block + a.doing));
      C.stackedHBars($("#rp-wip-bars"), orows, [
        { key: "block", name: "阻塞待定", color: "#dc2626" },
        { key: "doing", name: "进行中", color: "#2563eb" }
      ]);
    }
  }

  /* ---------------- 导出 ---------------- */
  function exportDetailCsv(onlyFiltered) {
    if (!current) return;
    const rows = onlyFiltered ? detailFiltered() : detailCache;
    const head = ["任务/产品", "执行人", "对接人", "品类/品牌", "渠道", "任务类型", "完成情况", "创建日期", "完成日期", "时长(天)"];
    const body = rows.map(r => [r.product, r.owner, r.contact, r.brand, r.channel, r.type, r.status, r.created, r.done, r.lead == null ? "" : r.lead]);
    CK.export.csv((R._base || "完成明细") + (onlyFiltered && R.detailQ ? "_筛选" : "") + ".csv", head, body);
    CK.toast("已导出 " + rows.length + " 条完成明细（CSV）");
  }

  function workbookSheets() {
    const done = current.done, wip = current.wip;
    const K = kpi(done), T = R.threshold;
    const ps = personRows(done);
    const cm = catMatrix(done);
    const tr = typeRows(done);
    const wr = wipRows(wip);
    const det = detailCache;
    const sheets = [];
    sheets.push({
      name: "概况", rows: [
        ["指标", "数值"],
        ["统计区间", R.start + " ~ " + R.end],
        ["生成日期", TODAY],
        ["完成量（区间内已完成）", done.length],
        ["新品", K.newN],
        ["老品", K.oldN],
        ["平均交付时长(天)", K.avgLead == null ? "—" : K.avgLead],
        ["交付阈值(天)", T],
        ["时长缺失任务数", K.miss],
        ["参与人数", K.owners],
        ["品类数", K.brands],
        ["工作量", K.workload],
        ["在办/阻塞（区间内创建）", wip.length],
        ["口径", "完成日期落在统计区间内的已完成任务；平均时长 = 已完成总耗时 ÷ 已完成任务数"]
      ]
    });
    sheets.push({
      name: "人员汇总", rows: [["执行人", "任务数", "已完成", "完成率%", "新品", "老品", "新品平均时长(天)", "老品平均时长(天)", "平均时长(天)", "时长缺失", "工作量"]]
        .concat(ps.map(p => [p.name, p.total, p.total, p.rate, p.newN, p.oldN,
          p.newAvg == null ? "" : p.newAvg, p.oldAvg == null ? "" : p.oldAvg,
          p.avg == null ? "" : p.avg, p.miss, Math.round(p.workload * 10) / 10]))
    });
    const catRows = [["品类 \\ 渠道"].concat(cm.chans, ["合计"])].concat(cm.cats.map(c => {
      let tot = 0;
      const vals = cm.chans.map(ch => { const v = cm.m[c][ch] || 0; tot += v; return v; });
      return [c].concat(vals, [tot]);
    }));
    sheets.push({ name: "品类×渠道", rows: catRows });
    sheets.push({ name: "任务类型", rows: [["任务类型", "任务数", "占比%"]].concat(tr.map(r => [r.k, r.v, r.pct])) });
    sheets.push({
      name: "在办阻塞", rows: [["任务/产品", "执行人", "对接人", "品类", "状态", "进展/阻塞原因", "创建日期", "已历时(天)"]]
        .concat(wr.map(r => [r.product, r.owner, r.contact, r.brand, r.status, r.progress, r.created, r.elapsed == null ? "" : r.elapsed]))
    });
    sheets.push({
      name: "完成明细", rows: [["任务/产品", "执行人", "对接人", "品类/品牌", "渠道", "任务类型", "完成情况", "创建日期", "完成日期", "时长(天)"]]
        .concat(det.map(r => [r.product, r.owner, r.contact, r.brand, r.channel, r.type, r.status, r.created, r.done, r.lead == null ? "" : r.lead]))
    });
    return sheets;
  }

  function printReport() {
    if (!current || !current.done.length) { CK.toast("当前区间没有可打印的报表内容"); return; }
    window.print();
  }

  /* ---------------- 事件（启动一次） ---------------- */
  function init() {
    // 顶部日期
    const ds = (CK.DATA || []).map(r => day(r.created_date)).filter(Boolean)
      .concat((CK.DATA || []).map(r => day(r.done_date)).filter(Boolean)).sort();
    const dmin = ds[0], dmax = ds[ds.length - 1];
    const si = $("#rp-start"), ei = $("#rp-end");
    if (si && ei) {
      si.min = dmin; si.max = dmax; ei.min = dmin; ei.max = dmax;
      si.onchange = () => { if (!si.value) return; R.quick = "自定义"; R.start = si.value; CK.saveSettings(); render(); };
      ei.onchange = () => { if (!ei.value) return; R.quick = "自定义"; R.end = ei.value; CK.saveSettings(); render(); };
    }
    $("#rp-btn-print").onclick = printReport;
    $("#rp-btn-html").onclick = () => {
      if (!current || !current.done.length) { CK.toast("当前区间没有可导出的内容"); return; }
      const base = R._base || "创意产出报表";
      CK.export.htmlReport(base + ".html", $("#report-preview"), "创意产出报表 · " + R.start + " ~ " + R.end);
      CK.toast("已导出网页版报表（" + base + ".html）");
    };
    $("#rp-btn-xlsx").onclick = () => {
      if (!current || !current.done.length) { CK.toast("当前区间没有可导出的内容"); return; }
      const base = R._base || "创意产出报表";
      CK.export.xlsx(base + ".xlsx", workbookSheets());
      CK.toast("已导出 Excel 多表工作簿（" + base + ".xlsx）");
    };
    $("#rp-btn-csv").onclick = () => exportDetailCsv(false);

    // 预览内事件委托
    const pv = $("#report-preview");
    pv.addEventListener("click", e => {
      const segItem = e.target.closest("[data-seg] span");
      if (segItem) {
        const key = segItem.closest("[data-seg]").dataset.seg;
        if (R.views[key] !== segItem.dataset.v) {
          R.views[key] = segItem.dataset.v;
          CK.saveSettings();
          render();
        }
        return;
      }
      const pg = e.target.closest("[data-pg]");
      if (pg) {
        const dir = pg.dataset.pg;
        R.detailPage += (dir === "next" ? 1 : -1);
        refreshDetailWrap();
        return;
      }
      const act = e.target.closest("[data-act]");
      if (act && act.dataset.act === "export-detail-csv") exportDetailCsv(true);
    });
    pv.addEventListener("change", e => {
      const t = e.target;
      if (t.id === "rp-threshold") {
        let v = parseInt(t.value, 10);
        if (isNaN(v)) v = 7;
        v = Math.max(1, Math.min(90, v));
        R.threshold = v;
        R._threshOpen = true;
        // 走共享设置入口：本地保存 + 云端 ck_state.settings 节流同步，其他设备刷新后同口径
        if (CK.setThreshold) CK.setThreshold(v); else CK.saveSettings();
        render();
        const sb = CK.SB && CK.SB.enabled;
        CK.toast("交付阈值已设为 " + v + " 天" + (sb ? "（已同步云端）" : "（已记住）"));
        return;
      }
      if (t.id === "rp-detail-size") {
        R.detailSize = parseInt(t.value, 10) || 50;
        R.detailPage = 1;
        refreshDetailWrap();
        return;
      }
      if (t.tagName === "DETAILS") {
        // 折叠状态无需持久化，忽略
      }
    });
    pv.addEventListener("input", e => {
      const t = e.target;
      if (t.id === "rp-detail-q") {
        R.detailQ = t.value;
        R.detailPage = 1;
        refreshDetailWrap();
      }
    });
    pv.addEventListener("toggle", e => {
      const t = e.target;
      if (t.id === "rp-fold-th") R._threshOpen = t.open;
    }, true);

    // 打印前后自动展开全部折叠组，打印后恢复
    window.addEventListener("beforeprint", () => {
      openedForPrint = [];
      $$("#report-preview details").forEach(d => { if (!d.open) { d.open = true; openedForPrint.push(d); } });
    });
    window.addEventListener("afterprint", () => {
      openedForPrint.forEach(d => { d.open = false; });
      openedForPrint = [];
    });
  }

  CK.report = { render: render, init: init };
})(window.CK);
