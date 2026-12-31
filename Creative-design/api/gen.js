/* 包装参考工作台 · 服务端函数（Vercel Serverless）
   职责：
   1. POST ?action=plan     调用 DeepSeek 为「一句话」产出风格标题/卖点（纯文字，不含极限词）
   2. POST ?action=image    调 Seedream Flash 生图（已给参考图走 /ai_edit，否则文生图）
   3. POST ?action=element  批量生成同画风香料元素插画（P2 预留）
   4. GET  ?action=health   健康检查（告知哪些 Key 已配置）
   Key 只放 Vercel 环境变量：DEEPSEEK_API_KEY / ARK_KEY / ARK_KEY_FLASH，前端永不出现 */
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
const DS_KEY = (process.env.DEEPSEEK_API_KEY || '').trim();
const DS_BASE = (process.env.DEEPSEEK_BASE || 'https://api.deepseek.com').replace(/\/$/, '');
const ARK_KEY = (process.env.ARK_KEY || process.env.ARK_KEY_FLASH || '').trim();
const ARK_KEY_FLASH = (process.env.ARK_KEY_FLASH || ARK_KEY).trim();
const ARK_BASE = (process.env.ARK_BASE || 'https://ark.cn-beijing.volces.com/api/v3').replace(/\/$/, '');
const ARK_EDIT_MODEL = process.env.ARK_EDIT_MODEL || 'doubao-seedream-5-0-flash-260915';
const PRO_MODEL = process.env.ARK_MODEL || 'doubao-seedream-5-0-pro-260628';

async function postJson(url, body, bearer, timeoutMs = 60000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: Object.assign({ 'Content-Type': 'application/json' }, bearer ? { Authorization: 'Bearer ' + bearer } : {}),
      body: JSON.stringify(body), signal: ctrl.signal,
    });
    const text = await r.text();
    let j = null; try { j = JSON.parse(text); } catch (e) {}
    return { status: r.status, text, json: j };
  } finally { clearTimeout(t); }
}

const BAN = '不要出现极限词或虚假宣传词（最、第一、纯天然、无添加、100%、根治、特效、保健、医用、国家级、顶级、极品、绝对、唯一、首家）';

async function doPlan(req, res, body) {
  const input = String(body.input || '').trim().slice(0, 30) || '香辛料';
  const styles = Array.isArray(body.styles) && body.styles.length ? body.styles : ['guofeng', 'retail', 'realistic'];
  const styleName = { guofeng: '国风', retail: '即时零售简约', realistic: '食欲写实' };
  const tags = Array.isArray(body.tags) ? body.tags.join(' / ') : '';
  if (!DS_KEY) return send(res, 200, { ok: true, source: 'local', copy: null, note: '未配置 DEEPSEEK_API_KEY，使用本地文案' });
  const sys = '你是川珍香辛料食品包装文案创意助手。只输出 JSON 数组，不要解释。';
  const usr = `产品：${input}（食品调味品）\n需求标签：${tags || '无'}\n请为以下 ${styles.length} 种风格各写一组包装创意文案：${styles.map((s) => styleName[s] || s).join('、')}。\n每个元素含 style, title（≤5字包装主标题，不含品牌名）, subtitle（≤12字副标题/卖点）, en（英文短词）, palette（3 个 #RRGGBB 色值）, element（一句香料元素画面描述）。\n${BAN}；标题与卖点必须正向、客观、可复制，不要疗效功效。`;
  try {
    const o = await postJson(DS_BASE + '/chat/completions', {
      model: body.model || 'deepseek-chat',
      messages: [{ role: 'system', content: sys }, { role: 'user', content: usr }],
      temperature: 0.85, max_tokens: 900,
    }, DS_KEY, 60000);
    if (o.status !== 200 || !o.json) return send(res, 502, { ok: false, error: '分析模型失败 HTTP ' + o.status, raw: String(o.text).slice(0, 300) });
    const txt = (((o.json.choices || [])[0] || {}).message || {}).content || '';
    let copy = null;
    const m = txt.match(/\[[\s\S]*\]/);
    if (m) { try { copy = JSON.parse(m[0]); } catch (e) { copy = null; } }
    return send(res, 200, { ok: true, source: copy ? 'deepseek' : 'local', copy });
  } catch (e) {
    return send(res, 200, { ok: true, source: 'local', copy: null, note: '分析模型超时/失败：' + String(e.message || e).slice(0, 120) });
  }
}

function extractUrl(j) {
  if (!j) return '';
  if (j.data && j.data[0] && j.data[0].url) return j.data[0].url;
  if (j.data && j.data[0] && j.data[0].b64_json) return 'data:image/png;base64,' + j.data[0].b64_json;
  if (j.data && j.data.image_urls) return j.data.image_urls[0];
  if (j.image_urls) return j.image_urls[0];
  if (j.image) return j.image;
  if (j.url) return j.url;
  return '';
}

async function doImage(req, res, body) {
  const prompt = String(body.prompt || '').trim();
  if (!prompt) return send(res, 400, { ok: false, error: '缺少 prompt' });
  if (!ARK_KEY) return send(res, 400, { ok: false, error: '未配置 ARK Key（Vercel 环境变量 ARK_KEY）' });
  const ref = body.image || body.image_url || '';
  // 创意参考默认走 pro（seedream-5.0-pro）；只有显式传 pro:false 才降到 flash。
  // 之前默认 flash，画质与提案稿差一档，是"生出来的图不如手测好"的主因。
  const model = body.model || (body.pro === false ? ARK_EDIT_MODEL : (ARK_KEY ? PRO_MODEL : ARK_EDIT_MODEL));
  const key = /pro/i.test(model) ? ARK_KEY : ARK_KEY_FLASH;
  const wantSize = String(body.size || '1024x1024');
  const seedRaw = body.seed;
  const seed = (seedRaw === undefined || seedRaw === null || seedRaw === '' || !Number.isFinite(Number(seedRaw))) ? undefined : Number(seedRaw);
  const payloadOf = (size) => {
    const p = { model, prompt, size: ref ? (process.env.ARK_EDIT_SIZE || '2K') : size, response_format: 'url', watermark: false };
    if (ref) p.image = String(ref);
    if (seed !== undefined) p.seed = seed;
    return p;
  };
  let usedSize = ref ? (process.env.ARK_EDIT_SIZE || '2K') : wantSize;
  let o = await postJson(ARK_BASE + '/images/generations', payloadOf(usedSize), key, 110000);
  if ([429, 500, 502, 503, 504].includes(o.status)) {
    await new Promise((r) => setTimeout(r, 900));
    o = await postJson(ARK_BASE + '/images/generations', payloadOf(usedSize), key, 110000);
  }
  // 竖版/横版尺寸不被上游接受时自动回退方图，把回退原因带回前端（不静默）
  let sizeNote = '';
  if (o.status === 400 && !ref && usedSize !== '1024x1024' && /size|尺寸|resolution|ratio/i.test(String(o.text || ''))) {
    const firstErr = String(o.text || '').slice(0, 160);
    usedSize = '1024x1024';
    o = await postJson(ARK_BASE + '/images/generations', payloadOf(usedSize), key, 110000);
    if (o.status === 200 && extractUrl(o.json)) sizeNote = '竖版尺寸被上游拒绝，已回退 1024x1024（' + firstErr.slice(0, 80) + '）';
  }
  const u = extractUrl(o.json);
  if (o.status !== 200 || !u) {
    const em = (o.json && o.json.error && (o.json.error.message || o.json.error.code)) || ('上游 HTTP ' + o.status);
    return send(res, 502, { ok: false, error: String(em).slice(0, 240), status: o.status, raw: String(o.text || '').slice(0, 300), size: usedSize });
  }
  return send(res, 200, { ok: true, image: u, url: u, model, size: usedSize, seed: seed === undefined ? null : seed, note: sizeNote });
}

async function doElement(req, res, body) {
  const items = Array.isArray(body.items) && body.items.length ? body.items : [];
  if (!items.length) return send(res, 400, { ok: false, error: '缺少 items' });
  if (!ARK_KEY) return send(res, 400, { ok: false, error: '未配置 ARK Key' });
  const styleHint = String(body.styleHint || 'flat vector illustration with clean lines, white background, hand-drawn spice icon style, no text, no Chinese characters, consistent soft colors');
  const out = [];
  for (const it of items.slice(0, 8)) {
    const prompt = `${it.name || it}: ${styleHint}`;
    const o = await postJson(ARK_BASE + '/images/generations', { model: ARK_EDIT_MODEL, prompt, size: '1024x1024', response_format: 'url', watermark: false }, ARK_KEY_FLASH, 110000);
    const u = extractUrl(o.json);
    out.push({ name: it.name || it, ok: !!u, url: u || '', error: u ? '' : ('HTTP ' + o.status) });
  }
  return send(res, 200, { ok: true, items: out, license: 'AI 生成 · 内部自有 · 免费商用' });
}


async function doBrief(req, res, body) {
  const prompt = String(body.prompt || '').trim();
  if (!prompt) return send(res, 400, { ok: false, error: '缺少 prompt' });
  if (!DS_KEY) return send(res, 200, { ok: false, error: '未配置 DEEPSEEK_API_KEY' });
  try {
    const o = await postJson(DS_BASE + '/chat/completions', {
      model: body.model || 'deepseek-chat',
      messages: [{ role: 'system', content: '你是川珍香辛料食品包装需求翻译 Agent，只输出 JSON，不要解释。' }, { role: 'user', content: prompt }],
      temperature: 0.5, max_tokens: 1200,
    }, DS_KEY, 60000);
    if (o.status !== 200 || !o.json) return send(res, 502, { ok: false, error: '分析模型失败 HTTP ' + o.status });
    const txt = (((o.json.choices || [])[0] || {}).message || {}).content || '';
    let data = null;
    const m = txt.match(/\{[\s\S]*\}/);
    if (m) { try { data = JSON.parse(m[0]); } catch (e) {} }
    return send(res, 200, { ok: !!data, data, source: data ? 'deepseek' : 'local' });
  } catch (e) { return send(res, 200, { ok: false, error: String(e.message || e).slice(0, 160) }); }
}

module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return send(res, 204, {});
  const url = new URL(req.url, 'http://x');
  const action = url.searchParams.get('action') || '';
  if (req.method === 'GET' && action === 'health') {
    return send(res, 200, { ok: true, service: 'package-ref', keys: { deepseek: !!DS_KEY, ark: !!ARK_KEY }, models: { deepseek: 'deepseek-chat', image: ARK_EDIT_MODEL } });
  }
  if (req.method === 'POST') {
    const body = await readBody(req);
    if (action === 'plan') return doPlan(req, res, body);
    if (action === 'image') return doImage(req, res, body);
    if (action === 'element') return doElement(req, res, body);
    if (action === 'brief') return doBrief(req, res, body);
  }
  return send(res, 404, { ok: false, error: 'unknown action: ' + action });
};
