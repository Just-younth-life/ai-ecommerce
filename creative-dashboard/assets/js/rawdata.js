/* ============================================================
   创意看板 · 原始明细 / 导入
   三个 Tab：导入 Excel（含识别结果/选项/预览/确认）、数据明细（可编辑修正+导出）、导入批次
   与 Streamlit views/rawdata.py 口径一致：一张 sheet = 一个执行人，
   「对接部门／负责人」列 = 对接人；列名按别名匹配，合并单元格日期向下填充。
   ============================================================ */
(function (CK) {
  "use strict";
  const $ = CK.$, $$ = CK.$$, esc = CK.esc, clean = CK.clean, lab = CK.lab;
  const R = CK.rawdata = {};

  let tab = "import";
  let book = null, plan = null;
  const opts = { useSheet: true, dept: "自动识别（推荐）", year: "2026", mode: "append" };
  let draft = {}, detailQ = "", detailPage = 1, lastResult = "";
  const PAGE_SIZE = 20;

  /* ---------------- 表头识别 ---------------- */
  function findHeader(rows) {
    const n = Math.min(12, rows.length);
    for (let i = 0; i < n; i++) {
      const j = (rows[i] || []).join(" ");
      if (j.indexOf("日期") >= 0 && (j.indexOf("项目") >= 0 || j.indexOf("需求") >= 0)) return i;
    }
    return 0;
  }
  function dedupe(cols) {
    const seen = {};
    return cols.map(h => {
      let s = String(h == null ? "" : h).trim();
      if (s in seen) { seen[s]++; s = s + "_" + seen[s]; } else seen[s] = 0;
      return s;
    });
  }
  function parseSheet(rows, sheetName, filename) {
    const raw = rows || [];
    if (!raw.length) return null;
    const hdr = findHeader(raw);
    const title = raw.slice(0, hdr).map(r => r.join(" ")).join(" ");
    const dept = CK.parseDept(title + " " + sheetName + " " + filename);
    const cols = dedupe(raw[hdr] || []);
    const body = raw.slice(hdr + 1).filter(r => r.some(v => String(v == null ? "" : v).trim() !== ""));
    if (!body.length) return null;
    const dateCol = CK.matchColumn(cols, "created_date");
    const di = dateCol != null ? cols.indexOf(dateCol) : -1;
    if (di >= 0) {
      let last = "";
      body.forEach(r => {
        const v = clean(r[di]);
        if (v) last = v; else if (last) r[di] = last;
      });
    }
    return { name: sheetName, cols, body, dept, owner: CK.parsePerson(sheetName), title };
  }
  function buildPlan(bk) {
    const sheets = [];
    const isCsv = /\.csv$/i.test(bk.filename || "");
    (bk.sheets || []).forEach(s => {
      const p = parseSheet(s.rows, s.name, bk.filename);
      // CSV 是单表，没有「工作表名 = 负责人」这层语义，退回用对接人列当执行人
      if (p && isCsv) p.owner = "";
      if (p) sheets.push(p);
    });
    return sheets;
  }

  /* ---------------- 归一成任务行（对齐 engine.normalize_dataframe） ---------------- */
  function newOld(remark, fallback) {
    const s = (remark || "") + " " + (fallback || "");
    if (s.indexOf("新品") >= 0) return "新品";
    if (["老品", "改版", "换版", "优化", "标新改袋"].some(w => s.indexOf(w) >= 0)) return "老品";
    return "";
  }
  function normalize(sheet, useDept, useYear) {
    const cols = sheet.cols;
    const map = {};
    ["created_date", "project", "owner", "progress", "done_info", "remark",
     "signoff", "planned_date", "hours", "difficulty"].forEach(k => {
      map[k] = CK.matchColumn(cols, k);
    });
    const cell = (r, k) => {
      const c = map[k];
      if (c == null) return "";
      const i = cols.indexOf(c);
      return clean(i >= 0 ? r[i] : "");
    };
    const owner = opts.useSheet ? (sheet.owner || "") : "";
    const out = [];
    sheet.body.forEach(r => {
      const project = cell(r, "project");
      if (!project || project === "项目类型") return;
      let contact = cell(r, "owner");
      const exec = owner || contact;
      const progress = cell(r, "progress"), doneInfo = cell(r, "done_info");
      const remark = cell(r, "remark"), signoff = cell(r, "signoff");
      const created = CK.parseDate(cell(r, "created_date"), useYear) || CK.parseDate(r[0], useYear);
      const doneDate = CK.parseDate(doneInfo, useYear);
      const st = CK.parseStatus(doneInfo, progress);
      const status = st.status;
      const dDate = status === "已完成" ? doneDate : null;
      const hours = parseFloat(cell(r, "hours")) || 1;
      const difficulty = parseFloat(cell(r, "difficulty")) || 1;
      const lead = (created && dDate) ? CK.daysBetween(created, dDate) : null;
      const pv = CK.parseProduct(project);
      const cp = CK.parseContactPerson(contact);
      const sourceDept = contact.split("/")[0].trim();
      const dept = useDept || sheet.dept || CK.parseDept(sourceDept) || pv.category || "包装";
      out.push({
        product: project, owner: exec, dept: dept, contact: contact,
        contact_person: cp, contact_label: cp || CK.blank("contact"),
        brand: pv.brand, brand_label: pv.brand_label,
        channel: pv.channel, channel_label: pv.channel_label,
        task_type: pv.task_type, category: pv.category,
        spec: pv.spec, spec_label: pv.spec_label, pack: pv.pack, kind: pv.kind, sku: pv.sku,
        new_old: newOld(remark, project), status: status, progress: progress,
        created_date: created, done_date: dDate, planned_date: CK.parseDate(cell(r, "planned_date"), useYear),
        lead_days: lead, hours: hours, difficulty: difficulty,
        workload: Math.round(hours * difficulty * 100) / 100,
        remark: remark, signoff: signoff, source_dept: sourceDept,
        _source: sheet.name
      });
    });
    return out;
  }

  /* ---------------- Tab 1：导入 ---------------- */
  function importHtml() {
    const ds = CK.dataSource();
    return `
      <div class="rd-note">
        <b>维度口径</b>：一张 sheet = 一个人的任务，工作表名（赖如雪、张新竹…）作为<b>执行人</b>；
        表里的「对接部门／负责人」列作为<b>对接人</b>。列名无需完全一致，按别名自动匹配
        （日期 / 项目需求 / 对接部门负责人 / 进展 / 是否完成完成日期 / 备注），合并单元格的日期会自动向下填充。
      </div>
      <div class="rd-note">「进展」列用于任务卡片上的当前步骤与阻塞原因；表格标题或文件名带「包装 / 美工 / 摄影」会自动识别部门。</div>
      <div class="rd-file">
        <input type="file" id="rd-file" accept=".xlsx,.csv">
        <span class="rd-filehint">支持 .xlsx / .csv（.xls 请先另存为 .xlsx）</span>
      </div>
      <div id="rd-plan"></div>
      <div class="rd-divider"></div>
      <div class="rd-note"><b>样例数据</b>：网页版不内置自动生成样例，可先导出当前明细 Excel 作为模板，
        修改后从上方导入；也可在「系统设置」一键恢复内置快照。</div>
      <div class="rd-src">当前数据源：内置快照 ${ds.builtin} 条 · 本地导入 ${ds.imported} 条 ·
        生效 ${ds.active} 条（${ds.mode === "append" ? "追加模式" : "替换模式"}）</div>`;
  }
  function planHtml() {
    if (!plan) return '<div class="empty">选择文件后会在这里显示识别结果与预览</div>';
    if (!plan.length) return '<div class="rd-warn">没有解析到有效数据行，请检查表头是否含「日期 / 项目需求」。</div>';
    const total = plan.reduce((a, s) => a + s.body.length, 0);
    const manual = opts.dept.indexOf("自动") === 0 ? "" : opts.dept;
    const found = plan.map(s => s.dept).filter(Boolean);
    const auto = found.length ? found.sort((a, b) =>
      found.filter(x => x === b).length - found.filter(x => x === a).length)[0] : "";
    return `
      <div class="panel-title"><i></i>识别结果<span class="csub">共 ${plan.length} 张工作表 / ${total} 行</span></div>
      <div class="tblbox"><table><thead><tr><th>工作表</th><th>识别负责人</th><th>识别部门</th><th class="num">有效行数</th><th>表头</th></tr></thead>
        <tbody>${plan.map(s => `<tr><td><b>${esc(s.name)}</b></td><td>${esc(s.owner || "（不按 sheet 名）")}</td>
          <td>${esc(s.dept || "未识别")}</td><td class="num">${s.body.length}</td>
          <td class="tcell">${esc(s.cols.join(" / "))}</td></tr>`).join("")}</tbody></table></div>
      <div class="rd-opts">
        <label><input type="checkbox" id="rd-usesheet" ${opts.useSheet ? "checked" : ""}> 以工作表名作为负责人（推荐）</label>
        <label>本批任务所属部门 <select id="rd-dept">
          ${["自动识别（推荐）"].concat(CK.DICT.depts || ["包装", "美工", "摄影"])
            .map(d => `<option ${d === opts.dept ? "selected" : ""}>${esc(d)}</option>`).join("")}</select></label>
        <label>无年份日期的默认年份 <input id="rd-year" value="${esc(opts.year)}" style="width:70px"></label>
        <label>导入方式 <select id="rd-mode">
          <option value="append" ${opts.mode === "append" ? "selected" : ""}>追加到内置快照</option>
          <option value="replace" ${opts.mode === "replace" ? "selected" : ""}>替换内置快照</option></select></label>
      </div>
      <div class="rd-note">共 ${plan.length} 张工作表 / ${total} 行 · 部门：<b>${esc(manual || auto || "未识别（请手动选择）")}</b>
        ${manual ? "" : "（按各表标题分别识别）"} · 负责人：<b>${opts.useSheet ? "按工作表名" : "按对接人列"}</b></div>
      <details class="rd-fold"><summary>预览第一张工作表（前 8 行）</summary>
        <div class="tblbox"><table><thead><tr>${plan[0].cols.map(c => `<th>${esc(c)}</th>`).join("")}</tr></thead>
          <tbody>${plan[0].body.slice(0, 8).map(r => `<tr>${plan[0].cols.map((_c, i) =>
            `<td class="tcell">${esc(r[i] || "")}</td>`).join("")}</tr>`).join("")}</tbody></table></div></details>
      <div class="rd-actions"><button class="btn primary" id="rd-confirm">确认导入</button>
        <span class="rd-note" id="rd-result">${esc(lastResult)}</span></div>`;
  }
  function bindImport(root) {
    const fi = $("#rd-file", root);
    if (fi) fi.onchange = async () => {
      const f = fi.files && fi.files[0];
      if (!f) return;
      $("#rd-plan", root).innerHTML = '<div class="rd-note">正在解析 ' + esc(f.name) + ' …</div>';
      try {
        book = await CK.importer.readFile(f);
        plan = buildPlan(book);
        $("#rd-plan", root).innerHTML = planHtml();
        bindPlan(root);
      } catch (e) {
        plan = null;
        $("#rd-plan", root).innerHTML = '<div class="rd-warn">解析失败：' + esc(e.message || e) + '</div>';
      }
    };
    $("#rd-plan", root).innerHTML = planHtml();
    bindPlan(root);
  }
  function bindPlan(root) {
    const us = $("#rd-usesheet", root), dp = $("#rd-dept", root),
          yr = $("#rd-year", root), md = $("#rd-mode", root), ok = $("#rd-confirm", root);
    if (us) us.onchange = () => { opts.useSheet = us.checked; $("#rd-plan", root).innerHTML = planHtml(); bindPlan(root); };
    if (dp) dp.onchange = () => { opts.dept = dp.value; $("#rd-plan", root).innerHTML = planHtml(); bindPlan(root); };
    if (yr) yr.onchange = () => { opts.year = yr.value.trim() || "2026"; };
    if (md) md.onchange = () => { opts.mode = md.value; $("#rd-plan", root).innerHTML = planHtml(); bindPlan(root); };
    if (ok) ok.onclick = () => {
      if (!plan || !plan.length) return;
      const manual = opts.dept.indexOf("自动") === 0 ? "" : opts.dept;
      const found = plan.map(s => s.dept).filter(Boolean);
      const auto = found.length ? found.sort((a, b) =>
        found.filter(x => x === b).length - found.filter(x => x === a).length)[0] : "";
      const rows = [];
      plan.forEach(s => normalize(s, manual || auto || s.dept || "", opts.year).forEach(r => rows.push(r)));
      if (!rows.length) { $("#rd-result", root).textContent = "没有可导入的任务行"; return; }
      CK.setDataMode(opts.mode);
      const res = CK.importRows(rows, {
        filename: book ? book.filename : "本地导入", sheets: plan.length,
        note: "部门:" + (manual || "自动") + "·执行人:" + (opts.useSheet ? "工作表" : "对接人列")
      });
      lastResult = "已导入 " + res.added + " 条" +
        (res.skipped ? "（跳过重复 " + res.skipped + " 条）" : "") + " · 批次 " + res.batch;
      const out = $("#rd-result", root);
      if (out) out.textContent = lastResult;
      CK.toast("已导入 " + res.added + " 条任务，全站数据已更新");
      CK.renderAll();
    };
  }

  /* ---------------- Tab 2：数据明细 ---------------- */
  const EDIT_FIELDS = [
    ["created_date", "创建日期"], ["product", "任务/产品"], ["owner", "执行人"],
    ["contact", "对接人"], ["status", "完成情况"], ["done_date", "完成日期"],
    ["progress", "进展"], ["dept", "部门"], ["brand", "品类"],
    ["channel", "渠道"], ["task_type", "任务类型"], ["new_old", "新老品"], ["remark", "备注"]
  ];
  const DETAIL_COLS = [
    ["id", "ID"], ["product", "任务/产品"], ["owner", "执行人"], ["contact", "对接人"],
    ["status", "完成情况"], ["done_date", "完成日期"], ["lead_days", "任务时长(天)"],
    ["progress", "进展"], ["dept", "部门"], ["brand_label", "品类"], ["channel_label", "渠道"],
    ["task_type", "任务类型"], ["new_old", "新老品"], ["spec_label", "规格"], ["pack", "包装形式"],
    ["kind", "具体种类"], ["created_date", "创建日期"], ["remark", "备注"]
  ];
  function detailRows() {
    let rows = CK.DATA || [];
    if (detailQ) {
      const q = detailQ.toLowerCase();
      rows = rows.filter(r => [r.product, r.owner, r.contact, r.brand_label, r.channel_label,
        r.task_type, r.progress, r.remark].some(v => String(v || "").toLowerCase().indexOf(q) >= 0));
    }
    return rows;
  }
  function detailHtml() {
    const all = detailRows(), pages = Math.max(1, Math.ceil(all.length / PAGE_SIZE));
    detailPage = Math.min(detailPage, pages);
    const rows = all.slice((detailPage - 1) * PAGE_SIZE, detailPage * PAGE_SIZE);
    return `
      <div class="rd-note">「执行人」= 工作表名的负责人；「对接人」= 原表「对接部门／负责人」列；
        「进展」用于卡片步骤与阻塞原因。可直接在表格中修正字段，改完点「保存修正」。</div>
      <div class="rd-toolbar">
        <input class="rd-search" id="rd-q" placeholder="搜索任务 / 人员 / 品类 / 进展…" value="${esc(detailQ)}">
        <span class="rd-note">共 ${all.length} 条 · 第 ${detailPage}/${pages} 页</span>
        <button class="btn" id="rd-prev" ${detailPage <= 1 ? "disabled" : ""}>上一页</button>
        <button class="btn" id="rd-next" ${detailPage >= pages ? "disabled" : ""}>下一页</button>
        <button class="btn primary" id="rd-save">保存修正</button>
      </div>
      <div class="tblbox"><table><thead><tr>
        ${EDIT_FIELDS.map(([k, n]) => `<th>${esc(n)}</th>`).join("")}</tr></thead><tbody>
        ${rows.map(r => `<tr>${EDIT_FIELDS.map(([k]) => {
          const v = r[k] == null ? "" : r[k];
          if (k === "status") {
            return `<td><select class="rd-edit" data-id="${esc(r.id)}" data-f="${k}">`
              + CK.STATUS.map(s => `<option ${s === v ? "selected" : ""}>${esc(s)}</option>`).join("")
              + "</select></td>";
          }
          return `<td><input class="rd-edit" data-id="${esc(r.id)}" data-f="${k}" value="${esc(v)}"></td>`;
        }).join("")}</tr>`).join("")}
      </tbody></table></div>
      <div class="panel-title"><i></i>导出<span class="csub">与 Streamlit「原始明细」页一致</span></div>
      <div class="rd-actions">
        <button class="btn" id="rd-x-detail">下载明细 Excel</button>
        <button class="btn" id="rd-x-full">下载全量工作簿（按人员分 sheet）</button>
        <button class="btn" id="rd-x-csv">下载明细 CSV</button>
      </div>`;
  }
  function exportRows(rows, cols) {
    return [cols.map(c => c[1])].concat(rows.map(r => cols.map(c => {
      const v = r[c[0]];
      return v == null ? "" : (typeof v === "number" ? v : String(v));
    })));
  }
  function bindDetail(root) {
    const q = $("#rd-q", root);
    if (q) q.oninput = () => { detailQ = q.value; detailPage = 1; $("#rd-body").innerHTML = detailHtml(); bindDetail(root); };
    const prev = $("#rd-prev", root), next = $("#rd-next", root);
    if (prev) prev.onclick = () => { detailPage--; $("#rd-body").innerHTML = detailHtml(); bindDetail(root); };
    if (next) next.onclick = () => { detailPage++; $("#rd-body").innerHTML = detailHtml(); bindDetail(root); };
    $$(".rd-edit", root).forEach(el => {
      el.onchange = () => {
        const id = el.dataset.id, f = el.dataset.f;
        if (!draft[id]) draft[id] = {};
        draft[id][f] = el.value;
      };
    });
    const sv = $("#rd-save", root);
    if (sv) sv.onclick = () => {
      const keys = Object.keys(draft);
      if (!keys.length) { CK.toast("没有待保存的修正"); return; }
      let n = 0;
      keys.forEach(id => {
        Object.keys(draft[id]).forEach(f => { CK.setEdit(id, f, draft[id][f]); n++; });
      });
      draft = {};
      CK.toast("已保存 " + n + " 处修正");
      CK.renderAll();
    };
    const d1 = $("#rd-x-detail", root);
    if (d1) d1.onclick = () => {
      CK.export.xlsx("创意产出明细.xlsx", [{ name: "任务明细", rows: exportRows(CK.DATA, DETAIL_COLS) }]);
      CK.toast("明细 Excel 已下载");
    };
    const d2 = $("#rd-x-full", root);
    if (d2) d2.onclick = () => {
      const rows = CK.DATA || [];
      const sheets = [{ name: "概况", rows: [["报表", "全量数据"], ["任务数", rows.length],
        ["已完成", rows.filter(r => r.status === "已完成").length],
        ["进行中", rows.filter(r => r.status === "进行中").length],
        ["阻塞待定", rows.filter(r => r.status === "阻塞待定").length]] }];
      sheets.push({ name: "任务明细", rows: exportRows(rows, DETAIL_COLS) });
      CK.uniq(rows.map(r => r.owner).filter(Boolean)).forEach(o => {
        sheets.push({ name: o, rows: exportRows(rows.filter(r => r.owner === o), DETAIL_COLS) });
      });
      CK.export.xlsx("创意产出_全量数据.xlsx", sheets);
      CK.toast("全量工作簿已下载（按人员分 sheet）");
    };
    const d3 = $("#rd-x-csv", root);
    if (d3) d3.onclick = () => {
      const rs = exportRows(CK.DATA, DETAIL_COLS);
      CK.export.csv("创意产出明细.csv", rs[0], rs.slice(1));
      CK.toast("明细 CSV 已下载");
    };
  }

  /* ---------------- Tab 3：导入批次 ---------------- */
  function batchHtml() {
    const ds = CK.dataSource();
    return `
      <div class="rd-note">导入批次只保存在当前浏览器；删除批次会同时移除该批次导入的任务行。</div>
      ${ds.batches.length ? `<div class="tblbox"><table><thead><tr>
        <th>批次号</th><th>来源文件</th><th class="num">工作表</th><th class="num">导入条数</th>
        <th>时间</th><th>备注</th><th>操作</th></tr></thead><tbody>
        ${ds.batches.map(b => `<tr><td>${esc(b.id)}</td><td>${esc(b.filename)}</td>
          <td class="num">${b.sheets}</td><td class="num">${b.rows}</td>
          <td>${esc(b.time)}</td><td class="tcell">${esc(b.note || "")}</td>
          <td><button class="btn" data-del="${esc(b.id)}">删除该批次</button></td></tr>`).join("")}
        </tbody></table></div>`
        : '<div class="empty">暂无导入批次</div>'}
      <div class="rd-divider"></div>
      <div class="rd-actions">
        <button class="btn" id="rd-reset">恢复内置快照（清空本地导入与所有修正）</button>
      </div>
      <div class="rd-src">内置快照 ${ds.builtin} 条 · 本地导入 ${ds.imported} 条 ·
        明细修正 ${ds.edits} 条 · 状态修改 ${ds.localChanges} 条 · 当前生效 ${ds.active} 条</div>`;
  }
  function bindBatch(root) {
    $$("[data-del]", root).forEach(b => {
      b.onclick = () => { CK.deleteBatch(b.dataset.del); CK.toast("已删除该批次"); CK.renderAll(); };
    });
    const rs = $("#rd-reset", root);
    if (rs) rs.onclick = () => {
      CK.resetDataset(); CK.toast("已恢复内置快照"); CK.renderAll();
    };
  }

  /* ---------------- 渲染 ---------------- */
  R.render = function () {
    const box = $("#rd-body");
    if (!box) return;
    $$("#rd-tabs .rd-tab").forEach(t => t.classList.toggle("on", t.dataset.t === tab));
    if (tab === "import") { box.innerHTML = importHtml(); bindImport(box); }
    else if (tab === "detail") { box.innerHTML = detailHtml(); bindDetail(box); }
    else { box.innerHTML = batchHtml(); bindBatch(box); }
  };
  R.init = function () {
    $$("#rd-tabs .rd-tab").forEach(t => {
      t.onclick = () => { tab = t.dataset.t; R.render(); };
    });
  };
  // 每次从面板进入该页回到第一个 Tab（与 Streamlit 的 st.tabs 行为一致）
  R.resetTab = function () { tab = "import"; lastResult = ""; };
})(window.CK);
