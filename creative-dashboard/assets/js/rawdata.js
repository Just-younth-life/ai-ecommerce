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
  let queue = [], seq = 0;
  const opts = { useSheet: true, dept: "自动识别（推荐）", year: "2026", mode: "append", dedupe: true };
  let draft = {}, detailQ = "", detailPage = 1;
  let lastReport = null;
  const PAGE_SIZE = 20;
  const fmtSize = n => n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : (n >= 1024 ? (n / 1024).toFixed(1) + " KB" : n + " B");

  /* ---------------- Supabase 云端状态（可选，未连接不影响本地导入） ---------------- */
  function refreshCloudStatus(root, silent) {
    const el = $("#rd-api-text", root || document);
    if (!el) return;
    const SB = CK.SB;
    if (!SB || !SB.enabled) {
      el.innerHTML = '云端同步：<b>未配置</b>（当前为纯前端本地存储）';
      return;
    }
    el.textContent = "云端同步：检测中…";
    SB.probe().then(r => {
      if (r.ok) {
        el.innerHTML = '云端同步：<b style="color:#15803d">已连接</b> · ' + esc(SB.cfg.tasksTable) +
          ' 共 ' + r.count + ' 条 · 导入明细与批次会写入 Supabase';
        if (!silent) CK.toast("云端连接正常 · " + r.count + " 条");
      } else {
        el.innerHTML = '云端同步：<b style="color:#b91c1c">' +
          (r.code === "missing_table" ? "数据表未创建" : "连接失败") + '</b> · ' + esc(r.error || "") +
          '（不影响本地导入；可点顶部提示条复制建表 SQL）';
        if (!silent) CK.toast("云端连接失败：" + (r.error || r.code));
      }
    });
  }
  R.refreshCloudStatus = refreshCloudStatus;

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
    const body = [], rowNos = [];
    raw.slice(hdr + 1).forEach((r, i) => {
      if (r.some(v => String(v == null ? "" : v).trim() !== "")) {
        body.push(r);
        rowNos.push(hdr + 2 + i);
      }
    });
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
    return { name: sheetName, cols, body, rowNos, dept, owner: CK.parsePerson(sheetName), title,
      headerRow: hdr, file: filename || "" };
  }
  function buildPlan(bk, errors) {
    const sheets = [];
    const isCsv = /\.csv$/i.test(bk.filename || "");
    (bk.sheets || []).forEach(s => {
      try {
        const p = parseSheet(s.rows, s.name, bk.filename);
        // CSV 是单表，没有「工作表名 = 负责人」这层语义，退回用对接人列当执行人
        if (p && isCsv) p.owner = "";
        if (p) { p.file = bk.filename || p.file; sheets.push(p); }
        else if (errors) errors.push({ file: bk.filename || "", sheet: s.name || "", reason: "没有解析到有效数据行（需含表头「日期 / 项目需求」）" });
      } catch (e) {
        if (errors) errors.push({ file: bk.filename || "", sheet: s.name || "", reason: "解析工作表异常：" + (e && e.message ? e.message : e) });
      }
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
    const out = [], anomalies = [];
    const fileLabel = sheet.file || "";
    sheet.body.forEach((r, bi) => {
      const rowNo = (sheet.rowNos && sheet.rowNos[bi]) || (sheet.headerRow != null ? sheet.headerRow + 2 + bi : bi + 2);
      const pushAnom = (field, value, reason, action) => anomalies.push({
        file: fileLabel, sheet: sheet.name, row: rowNo, field: field,
        value: String(value == null ? "" : value), reason: reason, action: action
      });
      const project = cell(r, "project");
      if (!project || project === "项目类型") {
        if (project !== "项目类型") pushAnom("项目需求", project || "（空）", "缺少项目需求，无法生成任务", "跳过");
        return;
      }
      let contact = cell(r, "owner");
      // sheet 名不是人名时（CSV / 汇总型工作表），从「对接部门/负责人」列解析人名兜底
      const cp0 = CK.parseContactPerson(contact);
      const contactPerson = cp0 && cp0 !== CK.blank("contact") ? cp0 : "";
      const exec = owner || contactPerson || contact;
      if (!exec) pushAnom("执行人", "（空）", "未识别到执行人（sheet 名不是人名且对接人列为空）", "仍导入");
      const rawDate = cell(r, "created_date") || clean(r[0]);
      const created = CK.parseDate(cell(r, "created_date"), useYear) || CK.parseDate(r[0], useYear);
      if (!created) {
        pushAnom("创建日期", rawDate || "（空）",
          rawDate ? "创建日期无法识别，已留空导入" : "缺少创建日期，已留空导入", "仍导入");
      }
      const progress = cell(r, "progress"), doneInfo = cell(r, "done_info");
      const remark = cell(r, "remark"), signoff = cell(r, "signoff");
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
        _source: sheet.name, _file: fileLabel, _sheet: sheet.name, _row: rowNo
      });
    });
    return { rows: out, anomalies: anomalies };
  }

  /* ---------------- Tab 1：导入 ---------------- */
  function importHtml() {
    const ds = CK.dataSource();
    return `
      <div class="rd-note">
        <b>维度口径</b>：一张 sheet = 一个人的任务，工作表名（赖如雪、张新竹…）作为<b>执行人</b>；
        表里的「对接部门／负责人」列作为<b>对接人</b>。列名按别名自动匹配
        （日期 / 项目需求 / 对接部门负责人 / 进展 / 是否完成完成日期 / 备注），合并单元格的值会自动填充。
      </div>
      <div class="rd-note">「进展」列用于任务卡片上的当前步骤与阻塞原因；表格标题或文件名带「包装 / 美工 / 摄影」会自动识别部门。</div>
      <div class="rd-drop" id="rd-drop">
        <input type="file" id="rd-file" accept=".xlsx,.csv" multiple>
        <div class="rd-drop-main">＋ 拖拽 Excel / CSV 到此处，或点击选择文件（支持多选）</div>
        <div class="rd-filehint">支持 .xlsx / .csv（.xls 请先另存为 .xlsx）· 单文件 ≤ 20MB · 多文件并行解析</div>
      </div>
      ${queueHtml()}
      <div id="rd-plan">${planHtml()}</div>
      <div id="rd-report">${reportHtml()}</div>
      <div class="rd-actions"><button class="btn" id="rd-selftest">存储写入自检（写入 1 条唯一测试任务并回读校验）</button></div>
      <div class="rd-divider"></div>
      <div class="rd-note"><b>样例数据</b>：可先导出当前明细 Excel 作为模板，修改后从上方导入；也可在「系统设置」一键清空全部数据。</div>
      <div class="rd-src">当前数据源：内置快照 ${ds.builtin} 条 · 本地导入 ${ds.imported} 条 ·
        生效 ${ds.active} 条（${ds.mode === "append" ? "追加模式" : "替换模式"}）</div>`;
  }
  function queueHtml() {
    if (!queue.length) return "";
    return `<div class="rd-queue">${queue.map(it => {
      const badge = it.status === "parsing" ? '<span class="rd-badge parsing">解析中…</span>'
        : it.status === "ok" ? '<span class="rd-badge ok">已识别 ' + it.sheets.length + ' 表 / ' + it.rows + ' 行</span>'
        : it.status === "error" ? '<span class="rd-badge err">解析失败</span>'
        : '<span class="rd-badge">等待解析</span>';
      const errs = (it.errors && it.errors.length) ? it.errors
        : (it.status === "error" && it.error ? [{ file: it.name, sheet: "-", reason: it.error }] : []);
      return `<div class="rd-qitem">
        <div class="rd-qmain"><b>${esc(it.name)}</b><span class="rd-qsize">${fmtSize(it.size)}</span>${badge}</div>
        ${errs.map(e => `<div class="rd-qerr">${esc((e.sheet && e.sheet !== "-" ? e.sheet + "：" : "") + e.reason)}</div>`).join("")}
        <button class="btn rd-qdel" data-qdel="${it.id}">移除</button>
      </div>`;
    }).join("")}
    <div class="rd-actions"><button class="btn" id="rd-clear-q">清空队列</button></div></div>`;
  }
  function collectBatch() {
    const okItems = queue.filter(it => it.status === "ok" && it.sheets);
    const sheets = [], fileErrors = [];
    queue.forEach(it => {
      if (it.errors) it.errors.forEach(e => fileErrors.push(e));
      if (it.status === "error" && it.error && !(it.errors && it.errors.length)) {
        fileErrors.push({ file: it.name, sheet: "-", reason: it.error });
      }
      if (it.status === "ok" && it.sheets) it.sheets.forEach(s => sheets.push(s));
    });
    const manual = opts.dept.indexOf("自动") === 0 ? "" : opts.dept;
    // 各表分别识别部门；不再用整批「众数部门」覆盖每张表，否则美工/摄影表会被标成包装
    const auto = CK.uniq(sheets.map(s => s.dept).filter(Boolean)).join(" / ");
    const rows = [], anomalies = [];
    sheets.forEach(s => {
      const r = normalize(s, manual || s.dept || "", opts.year);
      r.rows.forEach(x => rows.push(x));
      r.anomalies.forEach(x => anomalies.push(x));
    });
    const planned = CK.planImportRows(rows, opts.dedupe);
    return {
      okItems: okItems, sheets: sheets, fileErrors: fileErrors,
      rows: rows, anomalies: anomalies, duplicates: planned.dups, added: planned.kept.length,
      totalSheets: sheets.length, totalParsed: sheets.reduce((a, s) => a + s.body.length, 0),
      manual: manual, auto: auto
    };
  }
  function planHtml() {
    if (!queue.length) return '<div class="empty">拖入或选择文件后，这里会显示多文件识别结果、去重统计与异常明细</div>';
    const parsing = queue.some(it => it.status === "parsing");
    let st;
    try { st = collectBatch(); }
    catch (e) {
      return '<div class="rd-warn">生成导入预览失败：' + esc(e && e.message ? e.message : e) + '</div>';
    }
    let html = "";
    if (st.fileErrors.length) {
      html += `<div class="rd-warn"><b>文件 / 工作表解析异常（${st.fileErrors.length}）</b>
        <div class="tblbox" style="margin-top:6px"><table><thead><tr><th>文件</th><th>工作表</th><th>异常原因</th></tr></thead>
        <tbody>${st.fileErrors.map(e => `<tr><td>${esc(e.file || "-")}</td><td>${esc(e.sheet || "-")}</td>
          <td class="tcell">${esc(e.reason || "")}</td></tr>`).join("")}</tbody></table></div></div>`;
    }
    if (!st.sheets.length) {
      if (parsing) return html + '<div class="rd-note">正在并行解析 ' +
        queue.filter(it => it.status === "parsing").length + ' 个文件 …</div>';
      return html + '<div class="rd-warn">没有解析到有效数据行，请检查表头是否含「日期 / 项目需求」。</div>';
    }
    const manual = st.manual, auto = st.auto;
    const skipped = st.anomalies.filter(a => a.action === "跳过").length;
    const anomRows = st.anomalies.slice(0, 200), dupRows = st.duplicates.slice(0, 200);
    html += `
      <div class="panel-title"><i></i>识别结果<span class="csub">共 ${st.okItems.length} 个文件 / ${st.totalSheets} 张工作表 / ${st.totalParsed} 行</span></div>
      <div class="tblbox"><table><thead><tr><th>文件</th><th>工作表</th><th>识别负责人</th><th>识别部门</th><th class="num">有效行数</th><th>表头</th></tr></thead>
        <tbody>${st.sheets.map(s => `<tr><td>${esc(s.file || "")}</td><td><b>${esc(s.name)}</b></td>
          <td>${esc(s.owner || "（不按 sheet 名）")}</td><td>${esc(s.dept || "未识别")}</td>
          <td class="num">${s.body.length}</td><td class="tcell">${esc(s.cols.join(" / "))}</td></tr>`).join("")}</tbody></table></div>
      <div class="rd-stats">
        <div class="rd-stat"><span class="lb">识别文件</span><span class="vl">${st.okItems.length}</span></div>
        <div class="rd-stat"><span class="lb">工作表 / 有效行</span><span class="vl">${st.totalSheets} / ${st.totalParsed}</span></div>
        <div class="rd-stat ok"><span class="lb">本次可新增</span><span class="vl">${st.added}</span></div>
        <div class="rd-stat dup"><span class="lb">重复${opts.dedupe ? "（将跳过）" : "（去重已关）"}</span><span class="vl">${st.duplicates.length}</span></div>
        <div class="rd-stat warn"><span class="lb">格式异常</span><span class="vl">${st.anomalies.length}</span></div>
      </div>
      <div class="rd-opts">
        <label><input type="checkbox" id="rd-usesheet" ${opts.useSheet ? "checked" : ""}> 以工作表名作为负责人（推荐）</label>
        <label><input type="checkbox" id="rd-dedupe" ${opts.dedupe ? "checked" : ""}> 去重（跳过已存在 / 重复任务）</label>
        <label>本批任务所属部门 <select id="rd-dept">
          ${["自动识别（推荐）"].concat(CK.uniq(
              (CK.DICT.depts || ["包装", "美工", "摄影"])
                .concat((CK.DATA || []).map(r => r.dept).filter(Boolean))
                .concat(st.sheets.map(s => s.dept).filter(Boolean))))
            .map(d => `<option ${d === opts.dept ? "selected" : ""}>${esc(d)}</option>`).join("")}</select></label>
        <label>无年份日期的默认年份 <input id="rd-year" value="${esc(opts.year)}" style="width:70px"></label>
        <label>导入方式 <select id="rd-mode">
          <option value="append" ${opts.mode === "append" ? "selected" : ""}>追加到现有数据</option>
          <option value="replace" ${opts.mode === "replace" ? "selected" : ""}>替换现有数据</option></select></label>
      </div>
      <div class="rd-note">部门：<b>${esc(manual || auto || "未识别（请手动选择）")}</b>${manual ? "" : "（按各表标题分别识别）"}
        · 负责人：<b>${opts.useSheet ? "按工作表名" : "按对接人列"}</b> · 去重：<b>${opts.dedupe ? "开启" : "关闭"}</b></div>
      <details class="rd-fold"><summary>格式异常明细（${st.anomalies.length} 条：跳过 ${skipped} · 仍导入 ${st.anomalies.length - skipped}）</summary>
        ${anomRows.length ? `<div class="tblbox"><table><thead><tr><th>文件</th><th>工作表</th><th class="num">行号</th><th>字段</th><th>原值</th><th>原因</th><th>处理</th></tr></thead>
        <tbody>${anomRows.map(a => `<tr><td>${esc(a.file)}</td><td>${esc(a.sheet)}</td><td class="num">${a.row}</td>
          <td>${esc(a.field)}</td><td class="tcell">${esc(a.value)}</td><td class="tcell">${esc(a.reason)}</td><td>${esc(a.action)}</td></tr>`).join("")}</tbody></table></div>
        ${st.anomalies.length > 200 ? `<div class="rd-note">仅展示前 200 条，共 ${st.anomalies.length} 条</div>` : ""}` : '<div class="rd-note">无格式异常</div>'}</details>
      <details class="rd-fold"><summary>重复明细（${st.duplicates.length} 条${opts.dedupe ? "，将跳过" : "，去重已关不会跳过"}）</summary>
        ${dupRows.length ? `<div class="tblbox"><table><thead><tr><th>文件</th><th>工作表</th><th class="num">行号</th><th>执行人</th><th>任务/产品</th><th>创建日期</th></tr></thead>
        <tbody>${dupRows.map(r => `<tr><td>${esc(r._file || "")}</td><td>${esc(r._sheet || r._source || "")}</td>
          <td class="num">${r._row || ""}</td><td>${esc(r.owner)}</td><td class="tcell">${esc(r.product)}</td>
          <td>${esc(r.created_date || "")}</td></tr>`).join("")}</tbody></table></div>
        ${st.duplicates.length > 200 ? `<div class="rd-note">仅展示前 200 条，共 ${st.duplicates.length} 条</div>` : ""}` : '<div class="rd-note">无重复任务</div>'}</details>
      <details class="rd-fold"><summary>预览第一张工作表（前 8 行）</summary>
        <div class="tblbox"><table><thead><tr>${st.sheets[0].cols.map(c => `<th>${esc(c)}</th>`).join("")}</tr></thead>
          <tbody>${st.sheets[0].body.slice(0, 8).map(r => `<tr>${st.sheets[0].cols.map((_c, i) =>
            `<td class="tcell">${esc(r[i] || "")}</td>`).join("")}</tr>`).join("")}</tbody></table></div></details>
      <div class="rd-actions">
        <button class="btn primary" id="rd-confirm" ${st.rows.length > 0 ? "" : "disabled"}>确认导入${st.rows.length > 0 ?
          (st.added > 0 ? "（新增 " + st.added + " 条）" : (opts.dedupe ? "（0 条新增，重复 " + st.duplicates.length + " 条将跳过）" : "")) : ""}</button>
        ${st.rows.length === 0
          ? `<span class="rd-note">没有可导入的任务行（重复 ${st.duplicates.length} 条，格式异常跳过 ${skipped} 条）</span>`
          : (st.added === 0 ? `<span class="rd-note">解析出的 ${st.rows.length} 条均为重复任务：可关闭上方「去重」后重新确认，或直接确认跳过重复。</span>` : "")}
      </div>`;
    return html;
  }
  function addFiles(fileList) {
    const files = Array.prototype.slice.call(fileList || []);
    if (!files.length) return;
    lastReport = null;
    const items = files.map(f => {
      const chk = CK.importer.validateFile(f);
      return {
        id: ++seq, file: f, name: f.name, size: f.size || 0,
        status: chk.ok ? "parsing" : "error",
        error: chk.ok ? "" : chk.error,
        errors: chk.ok ? [] : [{ file: f.name, sheet: "-", reason: chk.error }],
        book: null, sheets: [], rows: 0
      };
    });
    queue = queue.concat(items);
    R.render();
    const todo = items.filter(it => it.status === "parsing");
    if (!todo.length) return;
    Promise.all(todo.map(parseItem)).then(() => { R.render(); });
  }
  async function parseItem(it) {
    try {
      const bk = await CK.importer.readFile(it.file);
      bk.filename = it.name;
      const errs = [];
      const sheets = buildPlan(bk, errs);
      it.book = bk;
      it.sheets = sheets;
      it.errors = errs;
      it.rows = sheets.reduce((a, s) => a + s.body.length, 0);
      if (!sheets.length) {
        it.status = "error";
        it.error = (errs[0] && errs[0].reason) || "没有解析到有效数据行";
      } else {
        it.status = "ok";
      }
    } catch (e) {
      it.status = "error";
      it.error = e && e.message ? e.message : String(e);
      it.errors = [{ file: it.name, sheet: "-", reason: it.error }];
    }
  }
  function bindImport(root) {
    const drop = $("#rd-drop", root), fi = $("#rd-file", root);
    if (fi) fi.onchange = () => { const fs = fi.files; addFiles(fs); fi.value = ""; };
    if (drop) {
      ["dragenter", "dragover"].forEach(ev => drop.addEventListener(ev, e => {
        e.preventDefault(); e.stopPropagation(); drop.classList.add("over");
      }));
      ["dragleave", "drop"].forEach(ev => drop.addEventListener(ev, e => {
        e.preventDefault(); e.stopPropagation(); drop.classList.remove("over");
      }));
      drop.addEventListener("drop", e => {
        const fs = e.dataTransfer && e.dataTransfer.files;
        if (fs && fs.length) addFiles(fs);
      });
      drop.onclick = e => { if (fi && e.target !== fi) fi.click(); };
    }
    $$("[data-qdel]", root).forEach(b => {
      b.onclick = () => { queue = queue.filter(x => String(x.id) !== b.dataset.qdel); lastReport = null; R.render(); };
    });
    const cq = $("#rd-clear-q", root);
    if (cq) cq.onclick = () => { queue = []; lastReport = null; R.render(); };
    const stb = $("#rd-selftest", root);
    if (stb) stb.onclick = selfTest;
    bindPlan(root);
  }
  function bindPlan(root) {
    const us = $("#rd-usesheet", root), dp = $("#rd-dept", root),
          yr = $("#rd-year", root), md = $("#rd-mode", root),
          dd = $("#rd-dedupe", root), ok = $("#rd-confirm", root);
    if (us) us.onchange = () => { opts.useSheet = us.checked; R.render(); };
    if (dd) dd.onchange = () => { opts.dedupe = dd.checked; R.render(); };
    if (dp) dp.onchange = () => { opts.dept = dp.value; R.render(); };
    if (yr) yr.onchange = () => { opts.year = yr.value.trim() || "2026"; R.render(); };
    if (md) md.onchange = () => { opts.mode = md.value; R.render(); };
    if (ok) ok.onclick = () => {
      try {
        const st = collectBatch();
        if (!st.sheets.length || !st.rows.length) { CK.toast("没有可导入的任务行"); return; }
        if (!CK.setDataMode(opts.mode)) {
          lastReport = { ok: false, error: "切换导入方式失败（本地存储不可写）", added: 0, duplicates: [],
            duplicateCount: 0, anomalies: st.anomalies || [], fileErrors: st.fileErrors || [],
            batch: "", verified: false, total: st.totalParsed, files: [] };
          CK.toast("导入失败：切换导入方式失败");
          R.render();
          return;
        }
        let res;
        try {
          res = CK.importRows(st.rows, {
            filename: CK.uniq(st.sheets.map(s => s.file).filter(Boolean)).join(" / ") || "本地导入",
            files: CK.uniq(st.sheets.map(s => s.file).filter(Boolean)),
            sheets: st.sheets.length,
            dedupe: opts.dedupe,
            total: st.totalParsed,
            anomalies: st.anomalies,
            note: "部门:" + (st.manual || "自动") + "·执行人:" + (opts.useSheet ? "工作表" : "对接人列") +
              "·去重:" + (opts.dedupe ? "开" : "关")
          });
        } catch (e) {
          res = { ok: false, error: e && e.message ? e.message : String(e), added: 0, skipped: 0, duplicates: [], batch: "" };
        }
        lastReport = {
          ok: !!res.ok, error: res.error || "",
          added: res.added || 0, duplicates: res.duplicates || [], duplicateCount: res.skipped || 0,
          anomalies: st.anomalies || [], fileErrors: st.fileErrors || [],
          batch: res.batch || "", verified: !!res.verified, total: st.totalParsed,
          files: CK.uniq(st.sheets.map(s => s.file).filter(Boolean))
        };
        if (!res.ok) {
          CK.toast("导入失败：" + (res.error || "未知错误"));
          R.render();
          return;
        }
        if (res.added > 0) {
          queue = [];
          CK.initFilters();
          CK.toast("已导入 " + res.added + " 条任务" +
            (CK.SB && CK.SB.enabled ? "，正在同步到 Supabase" : "，全站数据已更新"));
          CK.renderAll();
        } else {
          CK.toast("未新增任务（重复 " + (res.skipped || 0) + " 条），可关闭去重后重试");
          R.render();
        }
        const rp = $("#rd-report");
        if (rp && rp.scrollIntoView) rp.scrollIntoView({ behavior: "smooth", block: "nearest" });
      } catch (e) {
        const msg = e && e.message ? e.message : String(e);
        lastReport = { ok: false, error: "确认导入异常：" + msg, added: 0, duplicates: [],
          duplicateCount: 0, anomalies: [], fileErrors: [], batch: "", verified: false, total: 0, files: [] };
        CK.toast("导入失败：" + msg);
        R.render();
      }
    };
  }
  function selfTest() {
    const stamp = Date.now();
    const row = {
      product: "写入自检-唯一测试任务-" + stamp, owner: "写入自检", dept: "包装",
      contact: "测试/写入自检", contact_person: "写入自检", contact_label: "写入自检",
      brand: "其他", brand_label: "未标注品类", channel: "", channel_label: "未标注渠道",
      task_type: "其他", category: "包装", spec: "", spec_label: "未标注规格",
      pack: "未标注包装", kind: "未标注种类", sku: "自检",
      new_old: "新品", status: "进行中", progress: "自检", created_date: CK.todayStr(),
      done_date: null, planned_date: null, lead_days: null, hours: 1, difficulty: 1,
      workload: 1, remark: "存储写入链路自检", signoff: "", source_dept: "测试",
      _source: "自检", _file: "写入自检", _sheet: "自检", _row: 2
    };
    const res = CK.importRows([row], {
      filename: "写入自检（自动生成）", files: ["写入自检（自动生成）"], sheets: 1,
      dedupe: true, total: 1, anomalies: [], note: "存储写入链路自检"
    });
    let ok = false, readBack = 0, inData = false;
    if (res.ok && res.added === 1) {
      try {
        const d = JSON.parse(localStorage.getItem("ck_site_import_v1") || "null");
        readBack = d && Array.isArray(d.rows) ? d.rows.filter(r => r.import_batch === res.batch).length : 0;
      } catch (e) { readBack = -1; }
      inData = (CK.DATA || []).some(r => r.import_batch === res.batch);
      ok = readBack === 1 && inData;
      CK.deleteBatch(res.batch);
    }
    lastReport = {
      selfTest: true, ok: ok, batch: res.batch || "",
      error: res.ok ? (ok ? "" : "回读校验失败：本地存储 " + readBack + " 条，看板数据" + (inData ? "已" : "未") + "追加") : (res.error || "写入失败")
    };
    CK.toast(ok ? "存储写入链路自检通过" : "存储写入自检失败");
    CK.renderAll();
  }
  function reportHtml() {
    if (!lastReport) return "";
    const r = lastReport;
    if (r.selfTest) {
      return `<div class="${r.ok ? "rd-ok" : "rd-warn"}"><b>存储写入链路自检：</b>${r.ok
        ? "通过 ✅ 已写入 localStorage 并回读校验 1 条，看板数据确认已追加（自检批次 " + esc(r.batch) + " 已自动清除）"
        : "失败 ❌ " + esc(r.error || "") + "（批次 " + esc(r.batch || "-") + "）"}</div>`;
    }
    if (!r.ok) {
      return `<div class="rd-warn"><b>导入失败：</b>${esc(r.error || "未知错误")}
        <div class="rd-note">本次写入已回滚，不会破坏原有数据${r.batch ? " · 批次 " + esc(r.batch) : ""}</div></div>`;
    }
    let html = `<div class="rd-ok"><b>导入完成</b>${r.verified ? " · 本地存储写入并回读校验通过 ✅" : ""}
      ${r.batch ? " · 批次 " + esc(r.batch) : ""}</div>
      <div class="rd-stats">
        <div class="rd-stat ok"><span class="lb">本次新增</span><span class="vl">${r.added}</span></div>
        <div class="rd-stat dup"><span class="lb">重复跳过</span><span class="vl">${r.duplicateCount || 0}</span></div>
        <div class="rd-stat warn"><span class="lb">格式异常</span><span class="vl">${(r.anomalies || []).length}</span></div>
        <div class="rd-stat"><span class="lb">解析文件</span><span class="vl">${(r.files || []).length}</span></div>
        <div class="rd-stat"><span class="lb">解析总行</span><span class="vl">${r.total != null ? r.total : "—"}</span></div>
      </div>`;
    if (r.fileErrors && r.fileErrors.length) {
      html += `<details class="rd-fold"><summary>解析错误明细（${r.fileErrors.length}）</summary>
        <div class="tblbox"><table><thead><tr><th>文件</th><th>工作表</th><th>原因</th></tr></thead><tbody>
        ${r.fileErrors.map(e => `<tr><td>${esc(e.file || "-")}</td><td>${esc(e.sheet || "-")}</td><td class="tcell">${esc(e.reason || "")}</td></tr>`).join("")}
        </tbody></table></div></details>`;
    }
    if (r.anomalies && r.anomalies.length) {
      html += `<details class="rd-fold"><summary>格式异常明细（${r.anomalies.length}）</summary>
        <div class="tblbox"><table><thead><tr><th>文件</th><th>工作表</th><th class="num">行号</th><th>字段</th><th>原值</th><th>原因</th><th>处理</th></tr></thead><tbody>
        ${r.anomalies.slice(0, 200).map(a => `<tr><td>${esc(a.file)}</td><td>${esc(a.sheet)}</td><td class="num">${a.row}</td>
          <td>${esc(a.field)}</td><td class="tcell">${esc(a.value)}</td><td class="tcell">${esc(a.reason)}</td><td>${esc(a.action)}</td></tr>`).join("")}
        </tbody></table></div></details>`;
    }
    if (r.duplicates && r.duplicates.length) {
      html += `<details class="rd-fold"><summary>重复明细（已跳过 ${r.duplicates.length} 条）</summary>
        <div class="tblbox"><table><thead><tr><th>文件</th><th>工作表</th><th class="num">行号</th><th>执行人</th><th>任务/产品</th><th>创建日期</th></tr></thead><tbody>
        ${r.duplicates.slice(0, 200).map(x => `<tr><td>${esc(x.file || "")}</td><td>${esc(x.sheet || "")}</td><td class="num">${x.row || ""}</td>
          <td>${esc(x.owner)}</td><td class="tcell">${esc(x.product)}</td><td>${esc(x.created_date || "")}</td></tr>`).join("")}
        </tbody></table></div></details>`;
    }
    return html;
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
      <div class="rd-note">导入批次同步保存在 Supabase（<code>ck_batches</code>）与当前浏览器；记录每一批导入的时间、文件清单与结果。删除批次会同时移除云端与本地该批次的任务行。</div>
      <div class="rd-api" id="rd-api">
        <span id="rd-api-text">云端同步：检测中…</span>
        <button class="btn" id="rd-api-test">测试云端连接</button>
        <button class="btn" id="rd-api-sql">复制建表 SQL</button>
        <span class="rd-api-hint">未连接云端时看板仍可使用浏览器本地存储</span>
      </div>
      ${ds.batches.length ? `<div class="tblbox"><table><thead><tr>
      <th>批次号</th><th>时间</th><th>文件清单</th><th class="num">工作表</th><th class="num">解析行</th>
        <th class="num">新增</th><th class="num">重复</th><th class="num">异常</th><th>结果 / 备注</th><th>操作</th></tr></thead><tbody>
        ${ds.batches.map(b => {
          const files = Array.isArray(b.files) && b.files.length ? b.files.join(" / ") : (b.filename || "");
          const added = b.added != null ? b.added : b.rows;
          const total = b.total != null ? b.total : "—";
          const dup = b.duplicates != null ? b.duplicates : "—";
          const ano = b.anomalies != null ? b.anomalies : "—";
          const result = added > 0 ? "追加 " + added + " 条" : (dup > 0 ? "全部重复，未新增" : "未新增");
          return `<tr><td>${esc(b.id)}</td><td>${esc(b.time || "")}</td><td class="tcell">${esc(files)}</td>
            <td class="num">${b.sheets || 0}</td><td class="num">${total}</td><td class="num">${added}</td>
            <td class="num">${dup}</td><td class="num">${ano}</td>
            <td class="tcell">${esc(result)}${b.note ? " · " + esc(b.note) : ""}</td>
            <td><button class="btn" data-del="${esc(b.id)}">删除</button></td></tr>`;
        }).join("")}
        </tbody></table></div>`
        : '<div class="empty">暂无导入批次</div>'}
      <div class="panel-title"><i></i>快照备份<span class="csub">导出当前本地数据（导入数据集 / 明细修正 / 状态修改 / 学习词典）</span></div>
      <div class="rd-actions">
        <button class="btn" id="rd-snap-json">导出快照 JSON</button>
        <button class="btn" id="rd-snap-xlsx">导出快照 Excel</button>
        <button class="btn" id="rd-snap-restore">从 JSON 恢复快照</button>
        <input type="file" id="rd-snap-file" accept=".json" style="display:none">
      </div>
      <div class="rd-divider"></div>
      <div class="rd-actions">
        <button class="btn" id="rd-reset">清空全部数据（本地导入与所有修正）</button>
      </div>
      <div class="rd-src">内置快照 ${ds.builtin} 条 · 本地导入 ${ds.imported} 条 ·
        明细修正 ${ds.edits} 条 · 状态修改 ${ds.localChanges} 条 · 当前生效 ${ds.active} 条 ·
        云端 ${(CK.SB && CK.SB.status.rows) || 0} 条</div>`;
  }
  function bindBatch(root) {
    Array.prototype.slice.call(root.querySelectorAll("[data-del]")).forEach(b => {
      b.onclick = () => {
        const id = b.dataset.del;
        if (!CK.deleteBatch(id)) return;
        CK.toast("已删除该批次");
        if (CK.SB && CK.SB.enabled) {
          CK.SB.deleteBatch(id).then(r =>
            CK.toast(r.ok ? "已同步删除云端批次" : "云端删除失败（本地已删除）"));
        }
        CK.initFilters(); CK.renderAll();
      };
    });
    const apiTest = $("#rd-api-test", root);
    if (apiTest) apiTest.onclick = () => refreshCloudStatus(root, false);
    const apiSql = $("#rd-api-sql", root);
    if (apiSql) apiSql.onclick = () => {
      const t = CK.SB ? CK.SB.SCHEMA_SQL : "";
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(t).then(() => CK.toast("建表 SQL 已复制，去 Supabase SQL Editor 执行"))
          .catch(() => CK.download("supabase_schema.sql", t, "text/plain;charset=utf-8"));
      } else CK.download("supabase_schema.sql", t, "text/plain;charset=utf-8");
    };
    refreshCloudStatus(root, true);
    const rs = $("#rd-reset", root);
    if (rs) rs.onclick = () => {
      if (!window.confirm("将清空本地导入数据、明细修正与状态修改，确定继续？")) return;
      if (CK.resetDataset()) { CK.toast("已清空全部数据"); CK.initFilters(); CK.renderAll(); }
    };
    const j = $("#rd-snap-json", root);
    if (j) j.onclick = () => {
      CK.download("创意看板快照_" + CK.todayStr() + ".json", JSON.stringify(CK.snapshot(), null, 2), "application/json");
      CK.toast("快照 JSON 已导出");
    };
    const x = $("#rd-snap-xlsx", root);
    if (x) x.onclick = () => {
      const snap = CK.snapshot();
      const rows = CK.DATA || [];
      const sheets = [
        { name: "概况", rows: [["导出时间", snap.exportedAt], ["数据模式", snap.dataset.mode],
          ["内置快照条数", CK.dataSource().builtin], ["本地导入条数", snap.dataset.rows.length],
          ["当前生效条数", rows.length], ["明细修正条数", Object.keys(snap.edits).length],
          ["状态修改条数", Object.keys(snap.overrides).length]] },
        { name: "任务明细", rows: exportRows(rows, DETAIL_COLS) },
        { name: "本地导入行", rows: exportRows(snap.dataset.rows, DETAIL_COLS) },
        { name: "导入批次", rows: [["批次号", "时间", "文件清单", "工作表", "解析行", "新增", "重复", "异常", "备注"]]
          .concat(snap.dataset.batches.map(b => [b.id, b.time || "",
            Array.isArray(b.files) ? b.files.join(" / ") : (b.filename || ""),
            b.sheets || 0, b.total != null ? b.total : "", b.added != null ? b.added : b.rows,
            b.duplicates != null ? b.duplicates : "", b.anomalies != null ? b.anomalies : "", b.note || ""])) }
      ];
      CK.export.xlsx("创意看板快照_" + CK.todayStr() + ".xlsx", sheets);
      CK.toast("快照 Excel 已导出");
    };
    const rf = $("#rd-snap-restore", root), ff = $("#rd-snap-file", root);
    if (rf && ff) {
      rf.onclick = () => ff.click();
      ff.onchange = () => {
        const f = ff.files && ff.files[0];
        if (!f) return;
        if (!window.confirm("恢复快照会覆盖当前浏览器中的导入数据、明细修正和状态修改，确定继续？")) {
          ff.value = "";
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          try {
            CK.restoreSnapshot(JSON.parse(String(reader.result || "")));
            CK.initFilters();
            CK.toast("快照已恢复");
            CK.renderAll();
          } catch (e) {
            CK.toast("恢复快照失败：" + (e && e.message ? e.message : e));
            ff.value = "";
          }
        };
        reader.onerror = () => { CK.toast("读取快照文件失败"); ff.value = ""; };
        reader.readAsText(f);
      };
    }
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
  R.resetTab = function () { tab = "import"; lastReport = null; };
})(window.CK);
