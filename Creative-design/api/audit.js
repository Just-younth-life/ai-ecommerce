/* 包装审核工作台 · 服务端函数（Vercel Serverless，零依赖单独部署）
   职责：
   1. POST ?action=parse-doc    本地解析白签文档（docx/doc/txt/img；PDF 返回专用标记走前端）
   2. POST ?action=vision       服务端调用视觉大模型（豆包 VL / Qwen-VL / 兼容 OpenAI 通道）
   3. POST ?action=export-xlsx  生成字段比对/审核结果 Excel（纯手写 zip，零依赖）
   4. POST ?action=report       生成合规审核报告文本
   5. GET  ?action=health       健康检查（告知哪些 Key 已配置）
   Key 只放 Vercel 环境变量：ARK_API_KEY / QWEN_API_KEY / VISION_API_KEY，前端永不出现 */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Content-Type': 'application/json; charset=utf-8',
};
function send(res, code, obj) {
  res.statusCode = code;
  Object.keys(CORS).forEach((k) => res.setHeader(k, CORS[k]));
  res.end(JSON.stringify(obj));
}
async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string' && req.body) { try { return JSON.parse(req.body); } catch (e) { return {}; } }
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString('utf8');
  try { return raw ? JSON.parse(raw) : {}; } catch (e) { return {}; }
}

/* ---------------- 1. 白签文档本地解析 ---------------- */
function parseDocx(base64) {
  // docx = zip，用最简 inflate 解析 word/document.xml，零依赖
  const zlib = require('zlib');
  const buf = Buffer.from(base64, 'base64');
  let p = 0, xml = null;
  while (p < buf.length - 4) {
    const sig = buf.readUInt32LE(p);
    if (sig !== 0x04034b50) { p++; continue; }
    const flags = buf.readUInt16LE(p + 6);
    const method = buf.readUInt16LE(p + 8);
    const compSize = buf.readUInt32LE(p + 18);
    const nameLen = buf.readUInt16LE(p + 26);
    const extraLen = buf.readUInt16LE(p + 28);
    const name = buf.slice(p + 30, p + 30 + nameLen).toString('utf8');
    const dataStart = p + 30 + nameLen + extraLen;
    if (name === 'word/document.xml') {
      let data = buf.slice(dataStart, dataStart + compSize);
      if (method === 8) { try { data = zlib.inflateRawSync(data); } catch (e) { return null; } }
      xml = data.toString('utf8');
      break;
    }
    // 数据描述符标志位时无法提前获知尺寸，直接顺序扫描定位下一个本地文件头
    p = dataStart + compSize;
  }
  if (!xml) return null;
  // <w:t>…</w:t> 取文本，<w:p> 分段
  const paras = xml.split(/<\/w:p>/).map((para) => {
    const ts = [...para.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g)].map((m) => decodeXml(m[1]));
    return ts.join('');
  }).filter((s) => s.trim());
  return paras.join('\n');
}

function decodeXml(s) {
  return String(s).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'");
}

/** 从自由文本中抽取 21 字段（宽松匹配：字段名: 值 / 字段名 值） */
const FIELD_RULES = [
  ['食品名称', ['食品名称', '产品名称', '品名', '名称']],
  ['配料表', ['配料表', '配料', '原料与辅料', '原料']],
  ['净含量', ['净含量', '规格']],
  ['生产日期', ['生产日期', '生产日期/批号']],
  ['保质期', ['保质期', '保质期/贮存']],
  ['贮存条件', ['贮存条件', '贮存方法', '贮存']],
  ['产品标准代号', ['产品标准代号', '执行标准', '标准代号', '产品标准号', '标准号']],
  ['食品生产许可证号', ['食品生产许可证号', '生产许可证号', '生产许可证', '许可证号', 'SC号']],
  ['产地', ['产地', '原产地']],
  ['致敏物质信息', ['致敏物质信息', '致敏物质', '过敏原', '致敏信息', '过敏原提示']],
  ['能量 (kJ/100g)', ['能量']],
  ['蛋白质 (g/100g)', ['蛋白质']],
  ['脂肪 (g/100g)', ['脂肪']],
  ['碳水化合物 (g/100g)', ['碳水化合物', '碳水']],
  ['钠 (mg/100g)', ['钠']],
  ['生产商名称', ['生产商名称', '生产商', '生产者名称', '生产者', '制造商']],
  ['生产商地址', ['生产商地址', '生产者地址', '地址']],
  ['生产商电话', ['生产商电话', '生产者电话', '联系电话', '电话']],
  ['委托方名称', ['委托方名称', '委托方', '委托商', '委托单位']],
  ['被委托方名称', ['被委托方名称', '被委托方', '受托方', '受委托方']],
  ['许可证号 (SC)', ['许可证号 (SC)', 'SC编号', 'SC']],
];
function extractFromText(text) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const out = {};
  for (const [field, aliases] of FIELD_RULES) {
    const hit = lines.find((l) => aliases.some((a) => l.includes(a)));
    if (!hit) continue;
    const m = hit.match(/[:：]\s*(.+)$/) || hit.match(/\s{1,}(.+)$/);
    let v = m ? m[1].trim() : '';
    v = v.replace(/^[-—–\s]+/, '').replace(/[；;]\s*$/, '');
    if (v) out[field] = v;
  }
  return out;
}

/* ---------------- 2. 视觉大模型调用（服务端持 Key） ---------------- */
const VISION_HINT = `你是食品包装标签审核助手。请识别图片中的所有标签文字信息，并严格输出 JSON 对象，不要输出任何解释。
JSON 结构为：{"fields":{"食品名称":"","配料表":"","净含量":"","生产日期":"","保质期":"","贮存条件":"","产品标准代号":"","食品生产许可证号":"","产地":"","致敏物质信息":"","能量 (kJ/100g)":"","蛋白质 (g/100g)":"","脂肪 (g/100g)":"","碳水化合物 (g/100g)":"","钠 (mg/100g)":"","生产商名称":"","生产商地址":"","生产商电话":"","委托方名称":"","被委托方名称":"","许可证号 (SC)":""}}
查不到或图片中不存在的字段填空字符串 ""，不要编造。营养表按数值+单位（g/100g、kJ/100g、mg/100g）填写。`;

async function callVision(body) {
  const { dataUrls = [], fileNames = [], provider = 'ark', model: reqModel } = body || {};
  if (!dataUrls.length) return { error: '缺少图片' };
  const content = [{ type: 'text', text: VISION_HINT + '\n本次图片：' + fileNames.join('、') }];
  dataUrls.forEach((u) => content.push({ type: 'image_url', image_url: { url: u } }));

  let base, key, model;
  if (provider === 'qwen') {
    base = process.env.QWEN_BASE || 'https://dashscope.aliyuncs.com/compatible-mode/v1';
    key = (process.env.QWEN_API_KEY || '').trim();
    model = reqModel || process.env.QWEN_VL_MODEL || 'qwen-vl-max';
  } else if (provider === 'generic') {
    base = process.env.VISION_BASE || '';
    key = (process.env.VISION_API_KEY || '').trim();
    model = reqModel || process.env.VISION_MODEL || 'gpt-4o-mini';
  } else if (provider === 'deepseek') {
    // 复用现有 /api/proxy/analysis 通道（DeepSeek 后端），走服务端转发，不暴露 Key
    const dsKey = (process.env.DEEPSEEK_API_KEY || process.env.ANALYSIS_API_KEY || '').trim();
    if (!dsKey) return { error: { code: 'NO_KEY', message: '服务端未配置 DEEPSEEK_API_KEY' } };
    base = process.env.DEEPSEEK_BASE || 'https://api.deepseek.com';
    key = dsKey;
    model = reqModel || process.env.DEEPSEEK_MODEL || 'deepseek-chat';
  } else {
    base = process.env.ARK_VL_BASE || 'https://ark.cn-beijing.volces.com/api/v3';
    key = (process.env.ARK_API_KEY || process.env.ARK_KEY || '').trim();
    model = reqModel || process.env.ARK_VL_MODEL || 'doubao-1-5-vision-pro-32k-250115';
  }
  if (!key || !base) return { error: { code: 'NO_KEY', message: '服务端未配置该通道的 API Key（Vercel 环境变量）' } };

  const r = await fetch(base.replace(/\/$/, '') + '/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
    body: JSON.stringify({ model, temperature: 0.1, max_tokens: 2500, messages: [
      { role: 'system', content: '你是严谨的食品标签识别与合规审核助手。' },
      { role: 'user', content },
    ] }),
  });
  const text = await r.text();
  if (!r.ok) {
    let hint = '';
    if (provider === 'ark' && /NotFound|does not exist|no access|ModelNotOpen/i.test(text)) {
      hint = '（方舟账号未开通该视觉模型：请到方舟控制台开通 ' + model + '，或把 ARK_VL_MODEL 改为你已开通的视觉模型 ID，如 doubao-1.5-vision-pro-32k / doubao-seed-1-6-vision 等）';
    }
    return { error: { code: 'UPSTREAM_' + r.status, message: text.slice(0, 300) + hint } };
  }
  let data;
  try { data = JSON.parse(text); } catch (e) { return { error: { code: 'BAD_RESPONSE', message: text.slice(0, 200) } }; }
  let contentText = data?.choices?.[0]?.message?.content || '';
  if (Array.isArray(contentText)) contentText = contentText.map((c) => c.text || '').join('');
  // 兼容部分模型直接返回标准 JSON 或带代码块
  const m = String(contentText).match(/\{[\s\S]*\}/);
  if (!m) return { error: { code: 'NO_JSON', message: String(contentText).slice(0, 200) } };
  try { return { ok: true, provider, model, fields: JSON.parse(m[0]) }; }
  catch (e) { return { error: { code: 'BAD_JSON', message: '模型返回不是合法 JSON：' + String(contentText).slice(0, 160) } }; }
}

/* ---------------- 3. Excel 导出（极简 xlsx：内联字符串 + sheet1） ---------------- */
function xmlEsc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function colName(n) {
  let s = '';
  n += 1;
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}
function toXlsx(rows, sheetName = '比对表') {
  const zlib = require('zlib');
  const sheetRows = rows.map((row, ri) => {
    const cells = row.map((v, ci) => {
      const ref = colName(ci) + (ri + 1);
      if (typeof v === 'number' && isFinite(v)) return `<c r="${ref}"><v>${v}</v></c>`;
      return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlEsc(v)}</t></is></c>`;
    }).join('');
    return `<row r="${ri + 1}">${cells}</row>`;
  }).join('');
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows}</sheetData></worksheet>`;
  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${xmlEsc(sheetName)}" sheetId="1" r:id="rId1"/></sheets></workbook>`;
  const wbRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`;
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`;
  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;

  const files = [
    ['[Content_Types].xml', contentTypes],
    ['_rels/.rels', rootRels],
    ['xl/workbook.xml', workbook],
    ['xl/_rels/workbook.xml.rels', wbRels],
    ['xl/worksheets/sheet1.xml', sheet],
  ];
  const parts = [];
  let offset = 0;
  const central = [];
  for (const [name, content] of files) {
    const nameBuf = Buffer.from(name, 'utf8');
    const data = Buffer.from(content, 'utf8');
    const comp = zlib.deflateRawSync(data);
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8); local.writeUInt32LE(crc, 14); local.writeUInt32LE(comp.length, 18);
    local.writeUInt32LE(data.length, 22); local.writeUInt16LE(nameBuf.length, 26);
    parts.push(local, nameBuf, comp);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8);
    c.writeUInt16LE(8, 10); c.writeUInt32LE(crc, 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(data.length, 24);
    c.writeUInt16LE(nameBuf.length, 28); c.writeUInt32LE(offset, 42);
    central.push(c, nameBuf);
    offset += 30 + nameBuf.length + comp.length;
  }
  const cdBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cdBuf.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, cdBuf, end]).toString('base64');
}
let CRC_TABLE = null;
function crc32(buf) {
  if (!CRC_TABLE) {
    CRC_TABLE = new Int32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC_TABLE[n] = c; }
  }
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/* ---------------- 入口 ---------------- */
module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') { res.statusCode = 204; Object.keys(CORS).forEach((k) => res.setHeader(k, CORS[k])); res.end(); return; }
  const url = new URL(req.url, 'http://x');
  const action = url.searchParams.get('action') || (url.pathname.split('/').pop() === 'health' ? 'health' : '');
  try {
    if (req.method === 'GET' && action === 'health') {
      return send(res, 200, { ok: true, service: 'pack-audit', keys: {
        ark: !!(process.env.ARK_API_KEY || process.env.ARK_KEY), qwen: !!process.env.QWEN_API_KEY,
        generic: !!process.env.VISION_API_KEY, deepseek: !!(process.env.DEEPSEEK_API_KEY || process.env.ANALYSIS_API_KEY),
      }, models: {
        ark: process.env.ARK_VL_MODEL || 'doubao-1-5-vision-pro-32k-250115',
        qwen: process.env.QWEN_VL_MODEL || 'qwen-vl-max',
        deepseek: process.env.DEEPSEEK_MODEL || 'deepseek-chat',
      } });
    }
    const body = await readBody(req);
    if (action === 'parse-doc') {
      const { name = '', base64 = '' } = body;
      const lower = String(name).toLowerCase();
      if (lower.endsWith('.docx')) {
        const text = parseDocx(base64);
        if (text === null) return send(res, 200, { ok: false, error: 'DOCX 解析失败' });
        return send(res, 200, { ok: true, kind: 'docx', text: text.slice(0, 20000), fields: extractFromText(text) });
      }
      if (lower.endsWith('.txt') || lower.endsWith('.csv')) {
        const text = Buffer.from(base64, 'base64').toString('utf8');
        return send(res, 200, { ok: true, kind: 'txt', text: text.slice(0, 20000), fields: extractFromText(text) });
      }
      if (lower.endsWith('.pdf')) {
        // PDF 在浏览器端用 pdfjs 解析，服务端只标记类型
        return send(res, 200, { ok: true, kind: 'pdf-needs-client', text: '', fields: {} });
      }
      if (lower.endsWith('.doc')) {
        const text = Buffer.from(base64, 'base64').toString('utf8');
        const m = text.match(/[\u4e00-\u9fa5A-Za-z0-9：:，,。；;.\s]{4,}/g) || [];
        const clean = m.join('\n');
        return send(res, 200, { ok: true, kind: 'doc', text: clean.slice(0, 20000), fields: extractFromText(clean) });
      }
      return send(res, 400, { ok: false, error: '不支持的文件类型' });
    }
    if (action === 'vision') {
      const out = await callVision(body);
      return send(res, out.error ? 502 : 200, out);
    }
    if (action === 'export-xlsx') {
      const { rows = [], sheet = '比对表' } = body;
      return send(res, 200, { ok: true, file: toXlsx(rows, sheet), mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    }
    if (action === 'report') {
      const { title = '合规审核报告', lines = [] } = body;
      return send(res, 200, { ok: true, content: title + '\n\n' + lines.join('\n') });
    }
    return send(res, 404, { ok: false, error: 'unknown action: ' + action });
  } catch (e) {
    return send(res, 500, { ok: false, error: String(e && e.message || e) });
  }
};
