/* ============================================================
   创意看板 · 导出层
   CSV（明细） / XLSX（多 sheet，纯前端生成） / 独立网页版报表 / 打印
   ============================================================ */
window.CK = window.CK || {};
(function (CK) {
  "use strict";
  const esc = CK.esc;
  CK.export = CK.export || {};

  /* ---------------- CSV ---------------- */
  function csv(headers, rows) {
    const head = headers.map(CK.csvCell).join(",");
    const body = rows.map(r => r.map(CK.csvCell).join(","));
    return "\ufeff" + [head].concat(body).join("\r\n");
  }
  CK.export.csvText = csv;
  CK.export.csv = function (filename, headers, rows) {
    CK.download(filename, csv(headers, rows), "text/csv;charset=utf-8");
  };

  /* ---------------- XLSX（ZIP store + 最小 OOXML） ---------------- */
  const CRC_TABLE = (function () {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(u8) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  const enc = new TextEncoder();
  function zipStore(files) {
    const chunks = [], central = [];
    let offset = 0;
    const d = new Date();
    const dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
    const dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    files.forEach(f => {
      const nameBytes = enc.encode(f.name);
      const data = f.data;
      const crc = crc32(data);
      const lh = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true);            // UTF-8
      lv.setUint16(8, 0, true);                 // store
      lv.setUint16(10, dosTime, true);
      lv.setUint16(12, dosDate, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, data.length, true);
      lv.setUint32(22, data.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      lh.set(nameBytes, 30);
      chunks.push(lh, data);

      const ch = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, dosTime, true);
      cv.setUint16(14, dosDate, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      ch.set(nameBytes, 46);
      central.push(ch);
      offset += lh.length + data.length;
    });
    const cdSize = central.reduce((a, b) => a + b.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);
    return new Blob(chunks.concat(central, [eocd]), {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    });
  }
  function xml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
  function colName(n) {
    let s = "";
    n = n + 1;
    while (n > 0) {
      const m = (n - 1) % 26;
      s = String.fromCharCode(65 + m) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }
  function safeSheetName(name, used) {
    let s = String(name == null ? "Sheet" : name).replace(/[\\/*?:\[\]]/g, "-").trim() || "Sheet";
    s = s.slice(0, 28);
    let base = s, i = 2;
    while (used[s]) { s = base.slice(0, 25) + "-" + i; i++; }
    used[s] = true;
    return s;
  }
  function sheetXml(rows) {
    const cols = Math.max.apply(null, rows.map(r => r.length).concat([1]));
    const widths = [];
    for (let c = 0; c < cols; c++) {
      let w = 6;
      rows.forEach((r, ri) => {
        const v = r[c];
        if (v == null) return;
        const str = String(v);
        let units = 0;
        for (let i = 0; i < str.length; i++) units += /[\u4e00-\u9fa5\uff00-\uffef]/.test(str[i]) ? 2 : 1;
        w = Math.max(w, Math.min(46, units + 2 + (ri === 0 ? 1 : 0)));
      });
      widths.push(w);
    }
    const colsXml = "<cols>" + widths.map((w, i) =>
      '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>').join("") + "</cols>";
    const rowsXml = rows.map((r, ri) => {
      const cells = r.map((v, ci) => {
        const ref = colName(ci) + (ri + 1);
        const style = ri === 0 ? ' s="1"' : "";
        if (v == null || v === "") return '<c r="' + ref + '"' + style + "/>";
        if (typeof v === "number" && isFinite(v)) return '<c r="' + ref + '"' + style + "><v>" + v + "</v></c>";
        return '<c r="' + ref + '"' + style + ' t="inlineStr"><is><t xml:space="preserve">' + xml(v) + "</t></is></c>";
      }).join("");
      return '<row r="' + (ri + 1) + '">' + cells + "</row>";
    }).join("");
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      colsXml + "<sheetData>" + rowsXml + "</sheetData></worksheet>";
  }
  const STYLES_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
    '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>' +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

  function xlsxBlob(sheetsIn) {
    const used = {};
    const sheets = sheetsIn.map(s => ({ name: safeSheetName(s.name, used), rows: s.rows }));
    const files = [];
    const n = sheets.length;
    files.push({
      name: "[Content_Types].xml",
      data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        sheets.map((s, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join("") +
        "</Types>")
    });
    files.push({
      name: "_rels/.rels",
      data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        "</Relationships>")
    });
    files.push({
      name: "xl/workbook.xml",
      data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
        sheets.map((s, i) => '<sheet name="' + xml(s.name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join("") +
        "</sheets></workbook>")
    });
    files.push({
      name: "xl/_rels/workbook.xml.rels",
      data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        sheets.map((s, i) => '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join("") +
        '<Relationship Id="rId' + (n + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
        "</Relationships>")
    });
    sheets.forEach((s, i) => {
      files.push({ name: "xl/worksheets/sheet" + (i + 1) + ".xml", data: enc.encode(sheetXml(s.rows)) });
    });
    files.push({ name: "xl/styles.xml", data: enc.encode(STYLES_XML) });
    return zipStore(files);
  }
  CK.export.xlsxBlob = xlsxBlob;
  CK.export.xlsx = function (filename, sheets) {
    CK.download(filename, xlsxBlob(sheets), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  };

  /* ---------------- 独立网页版报表 ---------------- */
  const REPORT_CSS = [
    ":root{--primary:#0891b2;--text:#1e293b;--text-2:#475569;--text-3:#64748b;--text-4:#94a3b8;--border:#e2e8f0;--border-soft:#edf2f7;--bg-sub:#f8fafc;--bg-card:#fcfdff;--font:'Microsoft YaHei','PingFang SC',-apple-system,Segoe UI,sans-serif}",
    "*{box-sizing:border-box}body{margin:0;background:#f1f5f9;font-family:var(--font);color:var(--text);font-size:13px;line-height:1.6}",
    ".wrap{max-width:1200px;margin:0 auto;padding:22px 26px 50px;background:#fff}",
    ".panel-title{font-size:13.5px;font-weight:700;margin:16px 0 6px;display:flex;align-items:center;gap:8px;flex-wrap:wrap}",
    ".panel-title i{width:5px;height:14px;border-radius:3px;background:var(--primary);display:inline-block}",
    ".csub{font-size:11px;color:var(--text-4);font-weight:400}",
    ".rp-cards{display:grid;grid-template-columns:1fr 1.15fr;gap:10px;margin:6px 0 8px}",
    ".rp-core{background:#fff;border:1px solid var(--border);border-left:4px solid var(--primary);border-radius:12px;padding:10px 16px}",
    ".rp-core.mix{border-left-color:#d97706}",
    ".rp-core-lb{font-size:11.5px;color:var(--text-3)}.rp-core-vl{font-size:32px;font-weight:800;line-height:1.15}.rp-core.mix .rp-core-vl{font-size:28px}",
    ".rp-core-sb{font-size:11px;color:var(--text-4)}",
    ".rp-folds{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:4px 0 8px}",
    "details.rp-fold{border:1px solid var(--border-soft);border-radius:10px;background:var(--bg-card);padding:6px 12px}",
    "details.rp-fold>summary{font-weight:600;color:var(--text-2);font-size:12px;cursor:pointer}",
    ".rp-metrics{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:8px}",
    ".rp-metric{border:1px solid var(--border-soft);border-radius:9px;padding:6px 10px;background:#fff}",
    ".rp-metric .lb{font-size:10.5px;color:var(--text-3)}.rp-metric .vl{font-size:19px;font-weight:800}",
    ".rp-alert{border:1px solid #fde68a;background:#fffbeb;color:#b45309;border-radius:10px;padding:8px 14px;font-size:12.5px;margin:4px 0 8px}",
    ".rp-alert b{font-size:19px}.rp-alert.ok{background:#f0fdf4;border-color:#bbf7d0;color:#15803d}",
    ".rp-alert.warn{background:#fffbeb;border-color:#fde68a;color:#b45309}.rp-alert.bad{background:#fef2f2;border-color:#fecaca;color:#b91c1c}",
    ".rp-sec{margin-top:12px}.rp-sec .panel-title{margin:10px 0 4px}",
    ".rp-caption{font-size:10.8px;color:var(--text-4);margin:2px 0 6px;line-height:1.6}",
    ".rp-warn{border:1px solid #fde68a;background:#fffbeb;color:#92400e;border-radius:10px;padding:14px 16px;margin:10px 0}",
    ".rp-two{display:grid;grid-template-columns:1fr 1fr;gap:12px}",
    ".rp-legend{display:flex;flex-wrap:wrap;gap:14px;font-size:11px;color:var(--text-3);margin:2px 0 4px}",
    ".rp-legend i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:5px;vertical-align:-1px}",
    ".rp-legend i.round{border-radius:50%}.rp-legend i.diamond{transform:rotate(45deg);width:9px;height:9px}",
    ".rp-legend i.dash{height:0;width:16px;border-top:2px dashed #dc2626;vertical-align:3px}",
    ".rp-table{overflow:visible;border:1px solid var(--border-soft);border-radius:10px;background:#fff}",
    "table{width:100%;border-collapse:collapse;font-size:12px}",
    "th{background:var(--bg-sub);color:var(--text-3);font-size:11.5px;font-weight:600;padding:7px 8px;text-align:left;border-bottom:1px solid var(--border);white-space:nowrap}",
    "td{padding:6px 8px;border-bottom:1px solid #eef2f7;color:var(--text-2);white-space:nowrap}",
    "td.tcell{white-space:normal;word-break:break-word}td.prod{max-width:280px;overflow:hidden;text-overflow:ellipsis;color:#1e293b}",
    ".num{text-align:right;font-variant-numeric:tabular-nums}tbody tr:hover td{background:#f0f9ff}",
    ".tag{display:inline-block;padding:1px 7px;border-radius:5px;font-size:10.5px;font-weight:600}",
    ".t-done{background:#dcfce7;color:#15803d}.t-doing{background:#dbeafe;color:#1d4ed8}.t-block{background:#fee2e2;color:#b91c1c}",
    ".prog{height:6px;background:var(--border);border-radius:3px;overflow:hidden;min-width:56px;display:inline-block;width:100%}.prog i{display:block;height:100%;background:var(--primary)}",
    ".heat td{text-align:center;font-size:11px;padding:5px 6px}.heat th{text-align:center;font-size:10.5px;padding:5px 6px}.heat td.hrow,.heat th.hrow{text-align:left;background:#fff}",
    ".heat tbody tr:hover td{background:inherit}.heat td[style]{-webkit-print-color-adjust:exact;print-color-adjust:exact}",
    ".empty{text-align:center;color:var(--text-4);font-size:12px;padding:24px}",
    ".no-export,.no-print{display:none!important}",
    "@media print{body{background:#fff}.wrap{max-width:none;padding:0}.rp-sec,.rp-core,.rp-alert,.rp-table{break-inside:avoid}.rp-table{border:none}}",
    "@media (max-width:900px){.rp-cards,.rp-folds,.rp-two{grid-template-columns:1fr}}"
  ].join("\n");
  CK.export.REPORT_CSS = REPORT_CSS;

  function htmlReport(node, title) {
    const clone = node.cloneNode(true);
    clone.querySelectorAll(".no-export").forEach(el => el.remove());
    clone.querySelectorAll("input,select,textarea,button").forEach(el => el.remove());
    return "<!doctype html>\n<html lang=\"zh-CN\">\n<head>\n<meta charset=\"utf-8\">\n" +
      "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n" +
      "<title>" + esc(title) + "</title>\n<style>\n" + REPORT_CSS + "\n</style>\n</head>\n" +
      "<body>\n<div class=\"wrap\">\n" + clone.innerHTML + "\n</div>\n</body>\n</html>\n";
  }
  CK.export.htmlReport = function (filename, node, title) {
    CK.download(filename, htmlReport(node, title), "text/html;charset=utf-8");
  };
  CK.export.htmlText = htmlReport;
})(window.CK);
