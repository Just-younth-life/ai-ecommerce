/* ============================================================
   创意看板 · 纯前端 Excel / CSV 读取层（零 CDN、file:// 可用）
   xlsx = ZIP + OOXML：本地文件头/中央目录解析 + DecompressionStream('deflate-raw')
   CSV  = UTF-8 / GBK 自动探测 + 标准引号转义
   输出统一为 { filename, sheets: [{ name, rows: [[cell,...],...] }] }
   ============================================================ */
window.CK = window.CK || {};
(function (CK) {
  "use strict";
  CK.importer = CK.importer || {};

  /* ---------------- CSV ---------------- */
  function decodeText(buf) {
    try { return new TextDecoder("utf-8", { fatal: true }).decode(buf); }
    catch (e) {
      try { return new TextDecoder("gbk").decode(buf); }
      catch (e2) { return new TextDecoder("utf-8").decode(buf); }
    }
  }
  function parseCsv(text) {
    text = text.replace(/^\ufeff/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    const rows = []; let row = [], cell = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += c;
      } else if (c === '"') q = true;
      else if (c === "," || c === "\t") { row.push(cell); cell = ""; }
      else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
      else cell += c;
    }
    if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(r => r.some(v => String(v).trim() !== ""));
  }

  /* ---------------- ZIP ---------------- */
  function findEOCD(u8) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const min = Math.max(0, u8.length - 65558);
    for (let i = u8.length - 22; i >= min; i--) {
      if (dv.getUint32(i, true) === 0x06054b50) return i;
    }
    return -1;
  }
  function readZip(u8) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const eo = findEOCD(u8);
    if (eo < 0) throw new Error("不是有效的 xlsx（未找到 ZIP 结尾）");
    const count = dv.getUint16(eo + 10, true);
    let p = dv.getUint32(eo + 16, true);
    const entries = [];
    const dec = new TextDecoder("utf-8");
    for (let i = 0; i < count; i++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const method = dv.getUint16(p + 10, true);
      const csize = dv.getUint32(p + 20, true);
      const usize = dv.getUint32(p + 24, true);
      const nlen = dv.getUint16(p + 28, true);
      const elen = dv.getUint16(p + 30, true);
      const clen = dv.getUint16(p + 32, true);
      const lho = dv.getUint32(p + 42, true);
      const name = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
      entries.push({ name, method, csize, usize, lho });
      p += 46 + nlen + elen + clen;
    }
    return { u8, dv, entries };
  }
  function entryData(z, e) {
    const { u8, dv } = z;
    if (dv.getUint32(e.lho, true) !== 0x04034b50) throw new Error("xlsx 内部文件头损坏：" + e.name);
    const nlen = dv.getUint16(e.lho + 26, true);
    const elen = dv.getUint16(e.lho + 28, true);
    const start = e.lho + 30 + nlen + elen;
    return u8.subarray(start, start + e.csize);
  }
  async function inflateRaw(u8) {
    if (typeof DecompressionStream === "undefined") {
      throw new Error("当前浏览器不支持解压 xlsx，请用新版 Edge/Chrome，或把表格另存为 CSV 再导入");
    }
    const ds = new DecompressionStream("deflate-raw");
    const stream = new Blob([u8]).stream().pipeThrough(ds);
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  async function zipFiles(z) {
    const out = {};
    const dec = new TextDecoder("utf-8");
    for (const e of z.entries) {
      if (!/^(xl\/|\[Content_Types\]|_rels\/)/.test(e.name)) continue;
      if (!/\.xml$|\.rels$/.test(e.name)) continue;
      const raw = entryData(z, e);
      const data = e.method === 0 ? raw : (e.method === 8 ? await inflateRaw(raw) : null);
      if (data) out[e.name] = dec.decode(data);
    }
    return out;
  }

  /* ---------------- OOXML ---------------- */
  function xmlDoc(s) {
    const d = new DOMParser().parseFromString(s, "application/xml");
    if (d.querySelector("parsererror")) throw new Error("xlsx 内部 XML 解析失败");
    return d;
  }
  const attrs = (el, name) => el.getAttribute(name) || "";
  function colIndex(ref) {
    const m = String(ref || "").match(/^([A-Z]+)/);
    if (!m) return 0;
    let n = 0;
    for (const ch of m[1]) n = n * 26 + (ch.charCodeAt(0) - 64);
    return n - 1;
  }
  function sharedStrings(files) {
    const s = files["xl/sharedStrings.xml"];
    if (!s) return [];
    const d = xmlDoc(s);
    return Array.prototype.map.call(d.getElementsByTagName("si"), si =>
      Array.prototype.map.call(si.getElementsByTagName("t"), t => t.textContent || "").join(""));
  }
  function excelSerialToDate(v) {
    const n = Number(v);
    if (!isFinite(n) || n < 20000 || n > 80000) return null;
    const d = new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 86400000);
    return d.toISOString().slice(0, 10);
  }
  function sheetRows(files, path, ss) {
    const s = files[path];
    if (!s) return [];
    const d = xmlDoc(s);
    const rows = [];
    Array.prototype.forEach.call(d.getElementsByTagName("row"), row => {
      const arr = [];
      Array.prototype.forEach.call(row.getElementsByTagName("c"), c => {
        const ci = colIndex(attrs(c, "r"));
        const t = attrs(c, "t");
        let v = "";
        if (t === "inlineStr") {
          const is = c.getElementsByTagName("is")[0];
          if (is) v = Array.prototype.map.call(is.getElementsByTagName("t"), x => x.textContent || "").join("");
        } else {
          const vn = c.getElementsByTagName("v")[0];
          v = vn ? (vn.textContent || "") : "";
          if (t === "s") v = ss[Number(v)] != null ? ss[Number(v)] : "";
          else if (t !== "str" && t !== "e" && v !== "") {
            const dt = excelSerialToDate(v);
            if (dt) v = dt;
          }
        }
        arr[ci] = String(v == null ? "" : v);
      });
      for (let i = 0; i < arr.length; i++) if (arr[i] == null) arr[i] = "";
      rows.push(arr);
    });
    return rows.filter(r => r.some(v => String(v).trim() !== ""));
  }
  async function parseXlsx(buf) {
    const z = readZip(new Uint8Array(buf));
    const files = await zipFiles(z);
    const wb = files["xl/workbook.xml"];
    if (!wb) throw new Error("xlsx 缺少 workbook.xml");
    const rels = files["xl/_rels/workbook.xml.rels"] || "";
    const relMap = {};
    if (rels) {
      const rd = xmlDoc(rels);
      Array.prototype.forEach.call(rd.getElementsByTagName("Relationship"), r => {
        let target = attrs(r, "Target");
        if (target.indexOf("/") === 0) target = target.slice(1);
        else if (target.indexOf("xl/") !== 0) target = "xl/" + target.replace(/^\.\//, "");
        relMap[attrs(r, "Id")] = target;
      });
    }
    const ss = sharedStrings(files);
    const wd = xmlDoc(wb);
    const sheets = [];
    Array.prototype.forEach.call(wd.getElementsByTagName("sheet"), sh => {
      const name = attrs(sh, "name");
      const rid = attrs(sh, "r:id") || attrs(sh, "id");
      const path = relMap[rid] || ("xl/worksheets/sheet" + (sheets.length + 1) + ".xml");
      sheets.push({ name: name, rows: sheetRows(files, path, ss) });
    });
    return sheets;
  }

  /* ---------------- 对外入口 ---------------- */
  async function readFile(file) {
    const filename = file.name || "本地导入";
    const buf = await file.arrayBuffer();
    if (/\.csv$/i.test(filename)) {
      return { filename, sheets: [{ name: "CSV", rows: parseCsv(decodeText(buf)) }] };
    }
    if (/\.xls$/i.test(filename)) {
      throw new Error(".xls 是旧版二进制格式，请另存为 .xlsx 或 .csv 再导入");
    }
    return { filename, sheets: await parseXlsx(buf) };
  }
  CK.importer.readFile = readFile;
  CK.importer.parseCsv = parseCsv;
  CK.importer.decodeText = decodeText;
})(window.CK);
