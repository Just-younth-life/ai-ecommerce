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
  /* ---------------- 样式 / 日期类型识别 ---------------- */
  const DATE_FMT_IDS = {};
  [14,15,16,17,18,19,20,21,22,27,28,29,30,31,32,33,34,35,36,45,46,47,50,51,52,53,54,55,56,57,58]
    .forEach(id => { DATE_FMT_IDS[id] = true; });
  function parseStyles(files) {
    const s = files["xl/styles.xml"];
    if (!s) return null;
    try {
      const d = xmlDoc(s);
      const custom = {};
      Array.prototype.forEach.call(d.getElementsByTagName("numFmt"), nf => {
        custom[attrs(nf, "numFmtId")] = attrs(nf, "formatCode") || "";
      });
      const xfs = d.getElementsByTagName("cellXfs")[0];
      if (!xfs) return null;
      return Array.prototype.map.call(xfs.getElementsByTagName("xf"), xf => {
        const id = Number(attrs(xf, "numFmtId") || "0");
        return { numFmtId: id, code: custom[id] || "" };
      });
    } catch (e) { return null; }
  }
  function isDateStyle(styles, sIdx) {
    if (!styles) return null;
    const xf = styles[Number(sIdx) || 0];
    if (!xf) return false;
    if (DATE_FMT_IDS[xf.numFmtId]) return true;
    if (xf.code) {
      const code = xf.code.replace(/"[^"]*"/g, "").replace(/\[[^\]]*\]/g, "").replace(/\\./g, "");
      return /[ymdhs]/i.test(code);
    }
    return false;
  }
  function serialToDate(v) {
    const n = Number(v);
    if (!isFinite(n) || n < 20000 || n > 80000) return null;
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(n + 1e-9) * 86400000);
    return d.toISOString().slice(0, 10);
  }
  function normIsoDate(v) {
    const m = String(v || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? m[1] + "-" + m[2] + "-" + m[3] : "";
  }
  function cellValue(c, ss, styles) {
    const t = attrs(c, "t");
    if (t === "inlineStr") {
      const is = c.getElementsByTagName("is")[0];
      return is ? Array.prototype.map.call(is.getElementsByTagName("t"), x => x.textContent || "").join("") : "";
    }
    const vn = c.getElementsByTagName("v")[0];
    const v = vn ? (vn.textContent || "") : "";
    if (t === "s") return ss[Number(v)] != null ? ss[Number(v)] : "";
    if (t === "str" || t === "e" || t === "b") return v;
    if (t === "d") return normIsoDate(v) || v;
    if (v === "") return "";
    const sIdx = attrs(c, "s");
    const isDate = isDateStyle(styles, sIdx);
    if (isDate === true) return serialToDate(v) || v;
    const xf = styles ? styles[Number(sIdx) || 0] : null;
    if (xf && xf.numFmtId && xf.numFmtId !== 0 && !isDate) return v;
    return serialToDate(v) || v;
  }
  function sheetRows(files, path, ss, styles) {
    const s = files[path];
    if (!s) return [];
    const d = xmlDoc(s);
    const rawRows = [];
    Array.prototype.forEach.call(d.getElementsByTagName("row"), row => {
      const rn = Number(attrs(row, "r")) || (rawRows.length ? rawRows[rawRows.length - 1].num + 1 : 1);
      const arr = [];
      let nextCol = 0;
      Array.prototype.forEach.call(row.getElementsByTagName("c"), c => {
        const ref = attrs(c, "r");
        const ci = ref ? colIndex(ref) : nextCol;
        nextCol = ci + 1;
        const cv = cellValue(c, ss, styles);
        arr[ci] = cv == null ? "" : String(cv);
      });
      for (let i = 0; i < arr.length; i++) if (arr[i] == null) arr[i] = "";
      rawRows.push({ num: rn, arr: arr });
    });
    const byNum = {};
    rawRows.forEach(r => { byNum[r.num] = r.arr; });
    Array.prototype.forEach.call(d.getElementsByTagName("mergeCell"), m => {
      const mm = attrs(m, "ref").match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/);
      if (!mm) return;
      const c1 = colIndex(mm[1]), r1 = Number(mm[2]), c2 = colIndex(mm[3]), r2 = Number(mm[4]);
      const top = byNum[r1];
      if (!top) return;
      for (let r = r1; r <= r2; r++) {
        const row = byNum[r];
        if (!row) continue;
        for (let c = c1; c <= c2; c++) {
          if ((row[c] == null || row[c] === "") && top[c] != null && top[c] !== "") row[c] = top[c];
        }
      }
    });
    return rawRows.sort((a, b) => a.num - b.num)
      .map(r => r.arr)
      .filter(r => r.some(v => String(v).trim() !== ""));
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
    const styles = parseStyles(files);
    const wd = xmlDoc(wb);
    const sheets = [];
    Array.prototype.forEach.call(wd.getElementsByTagName("sheet"), sh => {
      const name = attrs(sh, "name");
      const rid = attrs(sh, "r:id") || attrs(sh, "id");
      const path = relMap[rid] || ("xl/worksheets/sheet" + (sheets.length + 1) + ".xml");
      sheets.push({ name: name, rows: sheetRows(files, path, ss, styles) });
    });
    return sheets;
  }

  /* ---------------- 对外入口 / 文件校验 ---------------- */
  const MAX_FILE_SIZE = 20 * 1024 * 1024;
  function validateFile(file) {
    const name = (file && file.name) || "";
    if (!file) return { ok: false, error: "未选择文件" };
    if (/\.xls$/i.test(name)) return { ok: false, error: ".xls 是旧版二进制格式，请另存为 .xlsx 或 .csv 再导入" };
    if (!/\.(xlsx|csv)$/i.test(name)) return { ok: false, error: "不支持的文件格式（仅支持 .xlsx / .csv）：" + name };
    if (!file.size) return { ok: false, error: "文件为空（0 字节）：" + name };
    if (file.size > MAX_FILE_SIZE) return { ok: false, error: "文件过大（" + (file.size / 1048576).toFixed(1) + " MB，上限 20 MB）：" + name };
    return { ok: true };
  }
  async function readFile(file) {
    const chk = validateFile(file);
    if (!chk.ok) throw new Error(chk.error);
    const filename = file.name || "本地导入";
    let buf;
    try { buf = await file.arrayBuffer(); }
    catch (e) { throw new Error("读取文件失败：" + (e && e.message ? e.message : e)); }
    if (/\.csv$/i.test(filename)) {
      const head = new Uint8Array(buf, 0, Math.min(buf.byteLength, 4096));
      let nul = 0;
      for (let i = 0; i < head.length; i++) if (head[i] === 0) nul++;
      if (nul > 8) throw new Error("CSV 文件可能已损坏或不是文本文件（含大量空字节）");
      return { filename, sheets: [{ name: "CSV", rows: parseCsv(decodeText(buf)) }] };
    }
    const u8 = new Uint8Array(buf, 0, Math.min(buf.byteLength, 4));
    const zipMagic = u8[0] === 0x50 && u8[1] === 0x4B &&
      ((u8[2] === 0x03 && u8[3] === 0x04) || (u8[2] === 0x05 && u8[3] === 0x06) || (u8[2] === 0x07 && u8[3] === 0x08));
    if (!zipMagic) throw new Error("xlsx 文件已损坏或不是有效的 Excel 文件（缺少 ZIP 文件头）");
    try {
      return { filename, sheets: await parseXlsx(buf) };
    } catch (e) {
      throw new Error("解析 xlsx 失败：" + (e && e.message ? e.message : e));
    }
  }
  CK.importer.readFile = readFile;
  CK.importer.validateFile = validateFile;
  CK.importer.parseCsv = parseCsv;
  CK.importer.decodeText = decodeText;
})(window.CK);
