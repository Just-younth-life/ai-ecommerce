/* ============================================================
   创意看板 · 人员×品牌渠道
   人员对比表 / 对接关系表 / 维度×人员矩阵
   侧边抽屉：品牌概览（品牌 → 品类 → 规格·包装） / 阻塞风险明细 / 全量明细清单
   ============================================================ */
window.CK = window.CK || {};
(function (CK) {
  "use strict";
  const S = CK.S, $ = CK.$, $$ = CK.$$, esc = CK.esc, lab = CK.lab, day = CK.day;
  const stTag = CK.stTag, progOf = CK.progOf;

  const DR = { open: false, rows: [], label: "", tab: "brand", path: { brand: null, kind: null }, onlyBlock: true, q: "", showAll: false, cur: null, lvl: 0 };

  function riskOf(x) { return (x.total >= 3 && x.rate < 60) ? "red" : (x.block > 0 ? "orange" : ""); }

  /* ---------------- 主表 ---------------- */
  function render() {
    const rows = CK.scoped();
    const owners = CK.uniq(rows.map(r => r.owner).filter(Boolean));
    $("#people-hint").innerHTML = "当前 " + owners.length + " 人 · " + CK.uniq(rows.map(r => lab(r.brand_label, "brand"))).length + " 个品牌 · " +
      CK.uniq(rows.map(r => lab(r.contact_person, "contact"))).length + " 位对接人 · " + rows.length + " 条任务" +
      "　·　点执行人打开右侧抽屉（品牌 → 品类 → 规格 / 包装 分层下钻）";

    const ppl = owners.map(o => {
      const one = rows.filter(r => r.owner === o);
      const done = one.filter(r => r.status === "已完成").length;
      const brands = CK.uniq(one.map(r => lab(r.brand_label || r.brand, "brand")));
      const cs = CK.uniq(one.map(r => lab(r.contact_person || r.contact, "contact")));
      return {
        o: o, dept: (one[0] && one[0].dept) || "—", total: one.length, done: done,
        doing: one.filter(r => r.status === "进行中").length,
        block: one.filter(r => r.status === "阻塞待定").length,
        rate: Math.round(done / Math.max(one.length, 1) * 100),
        brands: brands, cs: cs, one: one
      };
    }).sort((a, b) => b.total - a.total);

    $("#people-table").innerHTML = '<table><thead><tr>' +
      '<th>执行人</th><th class="num">任务</th><th class="num">已完成</th><th class="num">进行中</th>' +
      '<th class="num">阻塞</th><th>完成率</th><th class="num">品牌数</th><th class="num">对接人数</th></tr></thead>' +
      "<tbody>" + ppl.map((p, i) => '<tr data-i="' + i + '" title="点击打开分层下钻抽屉" style="cursor:pointer">' +
        '<td class="nb"><b style="color:var(--primary-dark)">' + esc(p.o) + " ›</b></td>" +
        '<td class="num">' + p.total + '</td><td class="num">' + p.done + "</td>" +
        '<td class="num">' + p.doing + "</td>" +
        '<td class="num" style="' + (p.block ? "color:#c2410c;font-weight:700" : "") + '">' + p.block + "</td>" +
        '<td><span class="prog"><i style="width:' + p.rate + '%"></i></span> ' +
        '<span style="font-size:10.5px;color:#64748b">' + p.rate + "%</span></td>" +
        '<td class="num">' + p.brands.length + '</td><td class="num">' + p.cs.length + "</td></tr>").join("") +
      "</tbody></table>";
    $$("#people-table tbody tr").forEach(tr => {
      tr.onclick = () => {
        $$("#people-table tbody tr").forEach(x => x.classList.remove("sel"));
        tr.classList.add("sel");
        const p = ppl[+tr.dataset.i];
        openDrawer(p.one, p.o, "执行人：" + p.o + " · 部门：" + p.dept + " · 共 " + p.total + " 条任务");
      };
    });

    // 对接关系
    const pmap = {};
    rows.forEach(r => {
      const o = r.owner || "未分配";
      const c = lab(r.contact_person || r.contact, "contact");
      const k = o + "||" + c;
      pmap[k] = pmap[k] || { o: o, c: c, list: [] };
      pmap[k].list.push(r);
    });
    const pairs = Object.values(pmap).map(p => Object.assign({}, p, {
      total: p.list.length,
      done: p.list.filter(r => r.status === "已完成").length,
      brands: CK.uniq(p.list.map(r => lab(r.brand_label || r.brand, "brand")))
    })).sort((a, b) => b.total - a.total);
    $("#pair-table").innerHTML = '<table><thead><tr><th>执行人</th><th>对接人</th>' +
      '<th class="num">品类数</th><th class="num">任务</th><th class="num">已完成</th><th>完成率</th>' +
      "</tr></thead><tbody>" + pairs.map((p, i) => {
        const rate = Math.round(p.done / Math.max(p.total, 1) * 100);
        return '<tr data-i="' + i + '" title="点击打开该组合的抽屉" style="cursor:pointer">' +
          '<td><b style="color:var(--primary-dark)">' + esc(p.o) + "</b></td><td>" + esc(p.c) + "</td>" +
          '<td class="num">' + p.brands.length + '</td><td class="num">' + p.total + "</td>" +
          '<td class="num">' + p.done + "</td>" +
          '<td><span class="prog"><i style="width:' + rate + '%"></i></span> ' +
          '<span style="font-size:10.5px;color:#64748b">' + rate + "%</span></td></tr>";
      }).join("") + "</tbody></table>";
    $$("#pair-table tbody tr").forEach(tr => {
      tr.onclick = () => {
        $$("#pair-table tbody tr").forEach(x => x.classList.remove("sel"));
        tr.classList.add("sel");
        const p = pairs[+tr.dataset.i];
        openDrawer(p.list, p.o + " → " + p.c, "执行人：" + p.o + " · 对接人：" + p.c + " · 共 " + p.total + " 条任务");
      };
    });

    renderMatrix(rows);
  }

  /* ---------------- 抽屉 ---------------- */
  function openDrawer(rows, label, sub) {
    DR.open = true; DR.rows = rows; DR.label = label;
    DR.tab = "brand"; DR.path = { brand: null, kind: null };
    DR.onlyBlock = true; DR.q = ""; DR.showAll = false; DR.cur = null; DR.lvl = 0;
    $("#dr-title").textContent = label;
    $("#dr-sub").textContent = sub;
    const n = rows.length;
    const done = rows.filter(r => r.status === "已完成").length;
    const doing = rows.filter(r => r.status === "进行中").length;
    const blk = rows.filter(r => r.status === "阻塞待定").length;
    const rate = Math.round(done / Math.max(n, 1) * 100);
    $("#dr-chips").innerHTML =
      '<span class="dr-chip">任务<b>' + n + "</b></span>" +
      '<span class="dr-chip">已完成<b>' + done + "</b></span>" +
      '<span class="dr-chip">进行中<b>' + doing + "</b></span>" +
      '<span class="dr-chip blk">阻塞<b>' + blk + "</b></span>" +
      '<span class="dr-chip rate">完成率<b>' + rate + "%</b></span>";
    $("#drawer-mask").classList.add("show");
    renderDrawer();
  }
  function closeDrawer() { DR.open = false; $("#drawer-mask").classList.remove("show"); }

  function aggBy(rows, fn, blankName) {
    const map = {};
    rows.forEach(r => {
      const k = fn(r);
      if (!map[k]) map[k] = { name: k, total: 0, done: 0, block: 0, rows: [] };
      const o = map[k]; o.total++; o.rows.push(r);
      if (r.status === "已完成") o.done++;
      if (r.status === "阻塞待定") o.block++;
    });
    const arr = Object.values(map).map(o => {
      o.rate = Math.round(o.done / Math.max(o.total, 1) * 100);
      o.blank = (o.name === blankName);
      return o;
    });
    arr.sort((a, b) => (a.blank ? 1 : 0) - (b.blank ? 1 : 0) || b.total - a.total || a.name.localeCompare(b.name, "zh"));
    return arr;
  }

  function drawerRowHtml(x, i, act, hide) {
    const risk = riskOf(x);
    const cls = (x.blank ? "grey" : risk) + (hide ? " hide" : "");
    const nameCell = act
      ? '<button class="dr-name" data-act="' + act + '" data-i="' + i + '" title="' + esc(x.name) + '">' + esc(x.name) + " ›</button>"
      : '<span class="dr-name-t">' + esc(x.name) + "</span>";
    return '<div class="dr-row ' + cls + '" data-name="' + esc(x.name) + '" data-i="' + i + '">' +
      '<div class="dr-c1">' + nameCell + "</div>" +
      '<div class="dr-num">' + x.total + "</div>" +
      '<div class="dr-num ' + (x.block ? "blk" : "") + '">' + x.block + "</div>" +
      '<div class="dr-rate"><span class="dr-bar"><i class="' + (risk === "red" ? "low" : "") + '" style="width:' + Math.min(x.rate, 100) + '%"></i></span>' +
      '<b class="' + (risk === "red" ? "low" : "") + '">' + x.rate + "%</b></div>" +
      '<div><button class="dr-det" data-act="detail" data-i="' + i + '">详情</button></div></div>';
  }

  function drawerShell(crumbHtml, toolHtml, headName, rowsHtml) {
    return '<div class="dr-crumb">' + crumbHtml + "</div>" +
      '<div class="dr-tool">' + toolHtml + "</div>" +
      '<div class="dr-thead"><div>' + headName + "</div>" +
      '<div style="text-align:right">任务总量</div>' +
      '<div style="text-align:right">阻塞数量</div>' +
      '<div style="text-align:right">完成率</div>' +
      '<div style="text-align:center">详情</div></div>' +
      '<div id="dr-list">' + rowsHtml + "</div>";
  }

  function renderDrawer() {
    $$(".dr-tab").forEach(t => t.classList.toggle("on", t.dataset.t === DR.tab));
    const body = $("#dr-body");
    if (DR.tab === "brand") renderDrawerBrand(body);
    else if (DR.tab === "block") renderDrawerBlock(body);
    else renderDrawerAll(body);
  }

  function applyDrFilter() {
    $$("#dr-list .dr-row").forEach(el => {
      const i = +el.dataset.i;
      const name = (el.dataset.name || "").toLowerCase();
      const match = !DR.q || name.indexOf(DR.q) >= 0;
      const over = (!DR.q && i >= 30 && !DR.showAll);
      el.classList.toggle("hide", !match || over);
    });
  }

  function renderDrawerBrand(body) {
    const brand = DR.path.brand, kind = DR.path.kind;
    if (brand === null) {
      DR.lvl = 0;
      const arr = aggBy(DR.rows, r => lab(r.brand_label || r.brand, "brand"), "未标注品类");
      DR.cur = arr;
      body.innerHTML = drawerShell(
        "<span>第 1 层 · 品牌汇总（" + arr.length + " 个品牌）</span>",
        '<div class="dr-note">点品牌名称下钻到品类；规格 / 渠道 / 包装收在【详情】浮层</div>' +
        '<button class="dr-btn pri" data-act="export">导出当前明细</button>',
        "品牌", arr.map((x, i) => drawerRowHtml(x, i, "brand", false)).join(""));
    } else if (kind === null) {
      DR.lvl = 1;
      const bf = DR.rows.filter(r => lab(r.brand_label || r.brand, "brand") === brand);
      const arr = aggBy(bf, r => lab(r.kind, "kind"), "未标注种类");
      DR.cur = arr;
      body.innerHTML = drawerShell(
        '<button class="dr-btn" data-act="back-brand">← 返回品牌汇总</button>' +
        "<span><b>" + esc(brand) + "</b> · 品类列表（" + arr.length + " 个）</span>",
        '<input class="dr-search" id="dr-search" placeholder="搜索品类（如：桂皮、辣椒），留空按任务量排序" value="' + esc(DR.q) + '">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">' +
        '<label style="font-size:11.5px;color:var(--text-3);cursor:pointer">' +
        '<input type="checkbox" id="dr-showall" ' + (DR.showAll ? "checked" : "") + ">" +
        "显示全部 " + arr.length + " 个品类（默认仅展示任务量前 30 个，其余收起）</label>" +
        '<button class="dr-btn pri" data-act="export">导出当前明细</button></div>',
        "品类", arr.map((x, i) => drawerRowHtml(x, i, "kind", i >= 30 && !DR.showAll && !DR.q)).join(""));
      const si = $("#dr-search");
      if (si) si.oninput = () => { DR.q = si.value.trim().toLowerCase(); applyDrFilter(); };
      const sa = $("#dr-showall");
      if (sa) sa.onchange = () => { DR.showAll = sa.checked; applyDrFilter(); };
    } else {
      DR.lvl = 2;
      const kf = DR.rows.filter(r => lab(r.brand_label || r.brand, "brand") === brand && lab(r.kind, "kind") === kind);
      const arr = aggBy(kf, r => lab(r.spec_label || r.spec, "spec") + " · " + lab(r.pack, "pack"), "未标注规格 · 未标注包装");
      DR.cur = arr;
      const nSpec = CK.uniq(kf.map(r => lab(r.spec_label || r.spec, "spec"))).length;
      const nPack = CK.uniq(kf.map(r => lab(r.pack, "pack"))).length;
      const nChan = CK.uniq(kf.map(r => lab(r.channel_label || r.channel, "channel"))).length;
      body.innerHTML = drawerShell(
        '<button class="dr-btn" data-act="back-brand">← 品牌汇总</button>' +
        '<button class="dr-btn" data-act="back-kind">← ' + esc(brand) + "</button>" +
        "<span>" + esc(brand) + " / <b>" + esc(kind) + "</b> · 规格与包装（" + arr.length + " 组）</span>" +
        '<span class="dr-chips2"><span class="dr-chip">规格<b>' + nSpec + "</b></span>" +
        '<span class="dr-chip">包装形式<b>' + nPack + "</b></span>" +
        '<span class="dr-chip">渠道<b>' + nChan + "</b></span></span>",
        '<div class="dr-note">规格 × 包装形式组合；点【详情】看渠道 / 对接人分布</div>' +
        '<button class="dr-btn pri" data-act="export">导出当前明细</button>',
        "规格 · 包装形式", arr.map((x, i) => drawerRowHtml(x, i, null, false)).join(""));
    }
    body.insertAdjacentHTML("beforeend",
      '<div class="dr-note" style="margin-top:10px">标色规则：' +
      '<b style="color:#c2410c">橙底 = 阻塞数量 &gt; 0</b>　·　' +
      '<b style="color:#dc2626">红底 = 完成率 &lt; 60% 且任务量 ≥ 3</b>　·　' +
      "灰底 = 未标注（固定排最后一行，建议补录）</div>");
  }

  function renderDrawerBlock(body) {
    const blk = DR.rows.filter(r => r.status === "阻塞待定");
    const n = DR.rows.length;
    let show;
    if (DR.onlyBlock) show = blk;
    else {
      show = DR.rows.slice().sort((a, b) => {
        const oa = a.status === "阻塞待定" ? 0 : 1, ob = b.status === "阻塞待定" ? 0 : 1;
        if (oa !== ob) return oa - ob;
        return String(b.created_date || "").localeCompare(String(a.created_date || ""));
      });
    }
    const bmap = {};
    blk.forEach(r => { const k = lab(r.brand_label || r.brand, "brand"); bmap[k] = (bmap[k] || 0) + 1; });
    const top = Object.entries(bmap).sort((a, b) => b[1] - a[1]).slice(0, 3)
      .map(([k, v]) => esc(k) + " " + v).join("、");
    const note = blk.length
      ? '共 <b style="color:#c2410c">' + blk.length + "</b> 条阻塞，占 " + Math.round(blk.length / Math.max(n, 1) * 100) + "%；主要卡在：" + top + "。阻塞原因见「进展 / 原因」列。"
      : '<span style="color:#15803d">当前范围内没有阻塞任务。</span>';
    const tbl = show.length ? '<div style="overflow:auto"><table><thead><tr>' +
      "<th>任务/产品</th><th>状态</th><th>进展 / 原因</th><th>品牌</th><th>品类</th>" +
      "<th>规格</th><th>包装形式</th><th>渠道</th><th>对接人</th><th>创建日期</th></tr></thead><tbody>" +
      show.map(r => '<tr><td class="prod">' + esc(r.product) + "</td><td>" + stTag(r.status) + "</td>" +
        '<td class="tcell">' + esc(progOf(r)) + "</td>" +
        "<td>" + esc(lab(r.brand_label || r.brand, "brand")) + "</td>" +
        "<td>" + esc(lab(r.kind, "kind")) + "</td>" +
        "<td>" + esc(lab(r.spec_label || r.spec, "spec")) + "</td>" +
        "<td>" + esc(lab(r.pack, "pack")) + "</td>" +
        "<td>" + esc(lab(r.channel_label || r.channel, "channel")) + "</td>" +
        "<td>" + esc(lab(r.contact_person || r.contact, "contact")) + "</td>" +
        "<td>" + esc(day(r.created_date) || "—") + "</td></tr>").join("") + "</tbody></table></div>"
      : '<div class="empty">无数据</div>';
    body.innerHTML = '<div class="dr-tool">' +
      '<label style="font-size:11.5px;color:var(--text-2);cursor:pointer;display:flex;align-items:center;gap:6px">' +
      '<input type="checkbox" id="dr-onlyblk" ' + (DR.onlyBlock ? "checked" : "") + ">" +
      "只看阻塞任务（默认开启；取消后显示全部任务，阻塞优先排序）</label>" +
      '<button class="dr-btn pri" data-act="export">导出当前明细</button></div>' +
      '<div class="dr-note" style="margin-bottom:8px">' + note + "</div>" + tbl;
    const cb = $("#dr-onlyblk");
    if (cb) cb.onchange = () => { DR.onlyBlock = cb.checked; renderDrawer(); };
  }

  function renderDrawerAll(body) {
    const rows = DR.rows;
    const tbl = rows.length ? '<div style="overflow:auto"><table><thead><tr>' +
      "<th>任务/产品</th><th>执行人</th><th>对接人</th><th>品牌</th><th>品类</th>" +
      "<th>规格</th><th>包装形式</th><th>渠道</th><th>任务类型</th><th>状态</th>" +
      "<th>进展 / 原因</th><th>创建日期</th><th>完成日期</th></tr></thead><tbody>" +
      rows.map(r => '<tr><td class="prod">' + esc(r.product) + "</td><td>" + esc(r.owner) + "</td>" +
        "<td>" + esc(lab(r.contact_person || r.contact, "contact")) + "</td>" +
        "<td>" + esc(lab(r.brand_label || r.brand, "brand")) + "</td>" +
        "<td>" + esc(lab(r.kind, "kind")) + "</td>" +
        "<td>" + esc(lab(r.spec_label || r.spec, "spec")) + "</td>" +
        "<td>" + esc(lab(r.pack, "pack")) + "</td>" +
        "<td>" + esc(lab(r.channel_label || r.channel, "channel")) + "</td>" +
        "<td>" + esc(lab(r.task_type_label || r.task_type, "task_type")) + "</td>" +
        "<td>" + stTag(r.status) + '</td><td class="tcell">' + esc(progOf(r)) + "</td>" +
        "<td>" + esc(day(r.created_date) || "—") + "</td>" +
        "<td>" + esc(day(r.done_date) || "—") + "</td></tr>").join("") + "</tbody></table></div>"
      : '<div class="empty">无数据</div>';
    body.innerHTML = '<div class="dr-tool">' +
      '<div class="dr-note">共 ' + rows.length + " 条任务；全量明细按需导出，含规格 / 包装 / 渠道 / 状态等字段</div>" +
      '<button class="dr-btn pri" data-act="export">导出当前明细</button></div>' + tbl;
  }

  function tagCounts(rows, fn, limit) {
    const m = {};
    rows.forEach(r => { const k = fn(r); m[k] = (m[k] || 0) + 1; });
    const es = Object.entries(m).sort((a, b) => b[1] - a[1]);
    let h = es.slice(0, limit).map(([k, v]) => '<span class="ctag">' + esc(k) + " <b>" + v + "</b></span>").join("");
    if (es.length > limit) h += '<span class="ctag" style="color:#94a3b8">+' + (es.length - limit) + " 项</span>";
    return h || '<span class="ctag" style="color:#94a3b8">无数据</span>';
  }

  function showRowDetail(i) {
    const x = DR.cur && DR.cur[i];
    if (!x) return;
    const rows = x.rows;
    const dist = (label, fn) => '<div class="dl"><span class="dlk">' + label + "</span>" + tagCounts(rows, fn, 8) + "</div>";
    $("#dm-title").textContent = x.name + " · 详情";
    $("#dm-body").innerHTML =
      '<div class="st"><span>任务 <b>' + x.total + "</b></span><span>已完成 <b>" + x.done + "</b></span>" +
      "<span>阻塞 <b>" + x.block + "</b></span><span>完成率 <b>" + x.rate + "%</b></span></div>" +
      dist("规格", r => lab(r.spec_label || r.spec, "spec")) +
      dist("包装形式", r => lab(r.pack, "pack")) +
      dist("渠道", r => lab(r.channel_label || r.channel, "channel")) +
      dist("对接人", r => lab(r.contact_person || r.contact, "contact")) +
      dist("任务类型", r => lab(r.task_type_label || r.task_type, "task_type"));
    $("#dmodal").classList.add("show");
  }

  function exportDrawer() {
    let rows, fname;
    if (DR.tab === "block") {
      rows = DR.onlyBlock ? DR.rows.filter(r => r.status === "阻塞待定") : DR.rows;
      fname = DR.label + "_阻塞风险.csv";
    } else if (DR.tab === "all") {
      rows = DR.rows;
      fname = DR.label + "_全量明细.csv";
    } else {
      let scope = DR.rows;
      const b = DR.path.brand, k = DR.path.kind;
      if (b !== null) scope = scope.filter(r => lab(r.brand_label || r.brand, "brand") === b);
      if (k !== null) scope = scope.filter(r => lab(r.kind, "kind") === k);
      rows = scope;
      fname = b === null ? "品牌汇总_" + rows.length + "条.csv"
        : (k === null ? b + "_品类列表.csv" : b + "_" + k + "_规格包装.csv");
    }
    const head = ["任务/产品", "执行人", "品牌", "品类", "规格", "包装形式", "渠道", "任务类型",
      "新老品", "状态", "进展/原因", "对接人", "创建日期", "完成日期"];
    const body = rows.map(r => [
      r.product, r.owner, lab(r.brand_label || r.brand, "brand"), lab(r.kind, "kind"),
      lab(r.spec_label || r.spec, "spec"), lab(r.pack, "pack"),
      lab(r.channel_label || r.channel, "channel"),
      lab(r.task_type_label || r.task_type, "task_type"), r.new_old || "", r.status || "",
      progOf(r), lab(r.contact_person || r.contact, "contact"),
      day(r.created_date), day(r.done_date)
    ]);
    CK.export.csv(fname, head, body);
    CK.toast("已导出 " + rows.length + " 条明细（CSV）");
  }

  /* ---------------- 维度 × 人员矩阵 ---------------- */
  function renderMatrix(rows) {
    const keyMap = { "品类": "brand_label", "种类": "kind", "规格": "spec_label", "包装形式": "pack", "渠道": "channel_label", "对接人": "contact_label", "任务类型": "task_type_label" };
    const baseMap = { "品类": "brand", "种类": "kind", "规格": "spec", "包装形式": "pack", "渠道": "channel", "对接人": "contact", "任务类型": "task_type" };
    const dim = keyMap[S.mdim], base = baseMap[S.mdim];
    const owners = CK.uniq(rows.map(r => r.owner).filter(Boolean)).sort();
    const cells = {}, totals = {};
    rows.forEach(r => {
      const d = lab(r[dim] || r[base], base);
      const o = r.owner || "未分配";
      cells[d] = cells[d] || {};
      cells[d][o] = cells[d][o] || { t: 0, d: 0 };
      cells[d][o].t++;
      if (r.status === "已完成") cells[d][o].d++;
      totals[d] = totals[d] || { t: 0, d: 0 };
      totals[d].t++; if (r.status === "已完成") totals[d].d++;
    });
    const dims = Object.keys(cells).sort((a, b) => totals[b].t - totals[a].t);
    $("#matrix").innerHTML = '<table><thead><tr><th>' + esc(S.mdim) + "</th><th>合计</th>" +
      owners.map(o => "<th>" + esc(o) + "</th>").join("") + "</tr></thead><tbody>" +
      dims.map(d => "<tr><td><b>" + esc(d) + "</b></td><td>" + totals[d].d + "/" + totals[d].t + "</td>" +
        owners.map(o => { const c = cells[d][o]; return "<td>" + (c ? c.d + "/" + c.t : "—") + "</td>"; }).join("") + "</tr>").join("") +
      "</tbody></table>";
  }

  /* ---------------- 事件绑定（启动一次） ---------------- */
  function init() {
    $("#dr-body").addEventListener("click", e => {
      const btn = e.target.closest("[data-act]");
      if (!btn) return;
      const act = btn.dataset.act, i = +btn.dataset.i;
      if (act === "brand") {
        DR.path.brand = DR.cur[i].name; DR.path.kind = null;
        DR.q = ""; DR.showAll = false; renderDrawer();
      } else if (act === "kind") {
        DR.path.kind = DR.cur[i].name; DR.q = ""; DR.showAll = false; renderDrawer();
      } else if (act === "back-brand") {
        DR.path = { brand: null, kind: null }; DR.q = ""; DR.showAll = false; renderDrawer();
      } else if (act === "back-kind") {
        DR.path.kind = null; DR.q = ""; DR.showAll = false; renderDrawer();
      } else if (act === "detail") {
        showRowDetail(i);
      } else if (act === "export") {
        exportDrawer();
      }
    });
    $$(".dr-tab").forEach(t => { t.onclick = () => { DR.tab = t.dataset.t; renderDrawer(); }; });
    $("#dr-close").onclick = closeDrawer;
    $("#drawer-mask").onclick = e => { if (e.target.id === "drawer-mask") closeDrawer(); };
    $("#dm-close").onclick = () => $("#dmodal").classList.remove("show");
    $("#dmodal").onclick = e => { if (e.target.id === "dmodal") $("#dmodal").classList.remove("show"); };
    document.addEventListener("keydown", e => {
      if (e.key !== "Escape") return;
      if ($("#dmodal").classList.contains("show")) $("#dmodal").classList.remove("show");
      else if (DR.open) closeDrawer();
    });
  }

  CK.people = { render: render, renderMatrix: renderMatrix, init: init };
})(window.CK);
