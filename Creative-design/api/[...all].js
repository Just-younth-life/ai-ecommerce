/* 云端代理（Vercel Serverless）：把原 ark_proxy.ps1 的路由搬到 Vercel，
   Key 从 Vercel 环境变量读取（ARK_KEY / ARK_KEY_FLASH / MM_KEY），前端永不出现 Key。
   访问：https://<域名>/api/proxy/...（与工作台同源，无 CORS 问题） */
const ARK_BASE = process.env.ARK_BASE || 'https://ark.cn-beijing.volces.com/api/v3';
const DEFAULT_MODEL = process.env.ARK_MODEL || 'doubao-seedream-5-0-pro-260628';
const EDIT_MODEL = process.env.ARK_EDIT_MODEL || 'doubao-seedream-5-0-flash-260915';
const ARK_KEY = (process.env.ARK_KEY || '').trim();
const ARK_KEY_FLASH = (process.env.ARK_KEY_FLASH || ARK_KEY || '').trim();
const MM_KEY = (process.env.MM_KEY || '').trim();
const MM_GROUP = (process.env.MM_GROUP || '').trim();
const MM_BASES = String(process.env.MM_BASE || 'https://api.minimaxi.com/v1/images/generations')
  .split(',').map(s => s.trim()).filter(Boolean);

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Content-Type': 'application/json; charset=utf-8'
};
const sendJson = (res, code, obj, extra) => {
  res.statusCode = code;
  Object.keys(CORS).forEach(k => res.setHeader(k, CORS[k]));
  if (extra) Object.keys(extra).forEach(k => res.setHeader(k, extra[k]));
  res.end(JSON.stringify(obj));
};
const keyFor = (model) => /flash/i.test(String(model || '')) ? ARK_KEY_FLASH : ARK_KEY;
const withGroup = (u) => MM_GROUP ? u + (u.includes('?') ? '&' : '?') + 'GroupId=' + encodeURIComponent(MM_GROUP) : u;

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string' && req.body) { try { return JSON.parse(req.body) } catch (e) { return {} } }
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString('utf8');
  try { return raw ? JSON.parse(raw) : {} } catch (e) { return {} }
}

async function callUpstream(url, body, bearer) {
  const r = await fetch(url, {
    method: 'POST',
    headers: Object.assign({ 'Content-Type': 'application/json' }, bearer ? { Authorization: 'Bearer ' + bearer } : {}),
    body: JSON.stringify(body)
  });
  const text = await r.text();
  return { status: r.status, text };
}

const MODELS = [
  { id: 'doubao-seedream-5-0-flash-260915', name: 'Seedream 5.0 Flash' },
  { id: 'doubao-seedream-5-0-pro-260628', name: 'Seedream 5.0 Pro' },
  { id: 'MiniMax-H3-Image', name: 'MiniMax H3 Image' }
];

module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') { res.statusCode = 204; Object.keys(CORS).forEach(k => res.setHeader(k, CORS[k])); res.end(); return; }

  const url = new URL(req.url, 'http://x');
  let path = url.pathname.replace(/^\/api\/proxy/, '') || '/';
  if (!path.startsWith('/')) path = '/' + path;
  const q = url.searchParams;

  try {
    /* 根 / 健康检查 */
    if (path === '/' || path === '/health') {
      return sendJson(res, 200, {
        ok: true, ai: !!ARK_KEY, apis: ['ark-gen', 'ark-edits', 'minimax'],
        model: DEFAULT_MODEL, minimax: !!MM_KEY,
        endpoints: ['GET /health', 'GET /models', 'POST /v1/images/generations', 'POST /v1/flash/images/generations', 'POST /v1/pro/images/generations', 'POST /v1/mm/images/generations', 'POST /ai_edit', 'POST /analysis', 'POST /v1/analysis', 'POST /v1/test'],
        analysis: !!(process.env.DEEPSEEK_API_KEY || process.env.ANALYSIS_API_KEY)
      });
    }

    if (path === '/models') {
      return sendJson(res, 200, { data: MODELS, model: DEFAULT_MODEL });
    }

    if (path === '/v1/test') {
      const body = await readBody(req);
      const kind = body.kind || 'pro';
      if (kind === 'minimax') {
        if (!MM_KEY) return sendJson(res, 200, { ok: false, kind, error: '云端未配置 MM_KEY（MiniMax Key）' });
        const model = body.model || 'MiniMax-H3-Image';
        try {
          const o = await callUpstream(withGroup(MM_BASES[0]), { model, prompt: 'ping', n: 1, area: '1K', aspect_ratio: '1:1' }, MM_KEY);
          const ok = o.status !== 401 && o.status !== 403;
          return sendJson(res, 200, { ok, kind, model, status: o.status, body: String(o.text).slice(0, 300) });
        } catch (e) { return sendJson(res, 200, { ok: false, kind, model, error: String(e.message || e) }); }
      }
      const model = kind === 'flash' ? 'doubao-seedream-5-0-flash-260915' : (kind === 'pro' ? 'doubao-seedream-5-0-pro-260628' : (body.model || DEFAULT_MODEL));
      if (!ARK_KEY) return sendJson(res, 200, { ok: false, kind, error: '云端未配置 ARK_KEY（方舟 Key）' });
      try {
        const o = await callUpstream(ARK_BASE + '/images/generations', { model, prompt: 'ping', size: '1x1', response_format: 'url' }, ARK_KEY);
        let code = ''; try { code = (JSON.parse(o.text).error || {}).code || '' } catch (e) {}
        const ok = o.status !== 401 && o.status !== 403;
        return sendJson(res, 200, { ok, kind, model, status: o.status, code, body: String(o.text).slice(0, 300) });
      } catch (e) { return sendJson(res, 200, { ok: false, kind, model, error: String(e.message || e) }); }
    }

    /* 方舟生图：/v1/images/generations、/v1/{flash|pro}/images/generations（+edits 同路由） */
    const m = path.match(/^\/v1\/(?:(flash|pro)\/)?images\/(?:generations|edits)$/);
    if (m) {
      const body = await readBody(req);
      if (!body || typeof body !== 'object' || Array.isArray(body)) return sendJson(res, 400, { error: '请求体不是合法 JSON' });
      const ns = m[1];
      if (ns === 'pro') body.model = 'doubao-seedream-5-0-pro-260628';
      else if (ns === 'flash') body.model = 'doubao-seedream-5-0-flash-260915';
      else if (!body.model) body.model = DEFAULT_MODEL;
      if (body.prompt == null) body.prompt = '';
      if (!body.size) body.size = '1024x1024';
      if (!body.response_format) body.response_format = 'url';
      if (body.watermark == null) body.watermark = false;
      try {
        const o = await callUpstream(ARK_BASE + '/images/generations', body, keyFor(body.model));
        res.statusCode = o.status;
        Object.keys(CORS).forEach(k => res.setHeader(k, CORS[k]));
        res.end(o.text);
      } catch (e) { return sendJson(res, 502, { error: '方舟网络失败：' + (e.message || e) }); }
      return;
    }

    /* MiniMax 生图 */
    if (path === '/v1/mm/images/generations') {
      if (!MM_KEY) return sendJson(res, 400, { error: '云端未配置 MM_KEY（MiniMax Key）' });
      const raw = await readBody(req);
      const bases = q.get('base') ? [MM_BASES[Number(q.get('base')) || 0]].filter(Boolean) : MM_BASES;
      let lastStatus = 502, lastText = '';
      for (const b of bases) {
        try {
          const o = await callUpstream(withGroup(b), raw, MM_KEY);
          if ((o.status === 401 || o.status === 403 || o.status === 404) && bases.length > 1) { lastStatus = o.status; lastText = o.text; continue; }
          res.statusCode = o.status;
          Object.keys(CORS).forEach(k => res.setHeader(k, CORS[k]));
          res.end(o.text);
          return;
        } catch (e) { lastStatus = 502; lastText = JSON.stringify({ error: 'MiniMax 网络失败：' + (e.message || e) }); }
      }
      return sendJson(res, lastStatus, JSON.parse(lastText || '{"error":"MiniMax 失败"}'));
    }

    /* 局部改字 / 图像编辑（Seedream Flash） */
    /* 分析模型（DeepSeek 等 OpenAI 兼容 /chat/completions）透传：Key 只在环境变量 DEEPSEEK_API_KEY，前端不保存明文 */
    if (path === '/v1/analysis' || path === '/v1/analysis/chat/completions' || path === '/analysis' || path === '/analysis/chat/completions') {
      const dsKey = (process.env.DEEPSEEK_API_KEY || process.env.ANALYSIS_API_KEY || '').trim();
      if (!dsKey) return sendJson(res, 400, { error: '未配置 DEEPSEEK_API_KEY（Vercel 环境变量）' });
      const body = await readBody(req);
      const base = (process.env.DEEPSEEK_BASE || 'https://api.deepseek.com').replace(/\/$/, '');
      try {
        const o = await callUpstream(base + '/chat/completions', body, dsKey);
        res.statusCode = o.status; Object.keys(CORS).forEach(k => res.setHeader(k, CORS[k])); res.end(o.text);
      } catch (e) { sendJson(res, 502, { error: '分析模型中转失败：' + (e.message || e) }); }
      return;
    }

    if (path === '/ai_edit') {
      const obj = await readBody(req);
      const img = obj && (obj.image || obj.image_url);
      if (!img) return sendJson(res, 400, { error: '缺少 image', ok: false });
      const note = obj.note || obj.prompt || obj.task || '';
      const payload = {
        model: obj.model || EDIT_MODEL,
        prompt: String(note),
        image: String(img),
        size: obj.size || '1024x1024',
        response_format: 'url',
        watermark: false
      };
      try {
        let o = await callUpstream(ARK_BASE + '/images/generations', payload, keyFor(payload.model));
        /* 上游瞬时 429/5xx 自动补一次，降低批量 8 张偶发失败（400 参数错误不重试） */
        if ([429, 500, 502, 503, 504].includes(o.status)) {
          await new Promise(r => setTimeout(r, 900));
          o = await callUpstream(ARK_BASE + '/images/generations', payload, keyFor(payload.model));
        }
        let j = null; try { j = JSON.parse(o.text) } catch (e) {}
        let u = '';
        if (j) {
          if (j.data && j.data[0] && j.data[0].url) u = j.data[0].url;
          else if (j.data && j.data[0] && j.data[0].b64_json) u = 'data:image/png;base64,' + j.data[0].b64_json;
          else if (j.data && j.data.image_urls) u = j.data.image_urls[0];
          else if (j.image_urls) u = j.image_urls[0];
        }
        if (o.status !== 200) { res.statusCode = o.status; Object.keys(CORS).forEach(k => res.setHeader(k, CORS[k])); res.end(o.text); return; }
        if (!u) return sendJson(res, 502, { ok: false, error: '上游无图片字段', raw: String(o.text).slice(0, 500) });
        return sendJson(res, 200, { ok: true, image: u, url: u });
      } catch (e) { return sendJson(res, 502, { ok: false, error: '方舟网络失败：' + (e.message || e) }); }
    }

    /* 图片中转（/img?url=...）：解决浏览器跨域下载图片 */
    if (path === '/img') {
      const u = q.get('url');
      if (!u || !/^https?:\/\//.test(u)) return sendJson(res, 400, { error: '缺少或非法 url 参数' });
      try {
        const r = await fetch(u);
        if (!r.ok) return sendJson(res, r.status, { error: '图片下载失败 HTTP ' + r.status });
        const buf = Buffer.from(await r.arrayBuffer());
        res.statusCode = 200;
        res.setHeader('Content-Type', r.headers.get('content-type') || 'image/jpeg');
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.end(buf);
      } catch (e) { return sendJson(res, 502, { error: '图片中转失败：' + (e.message || e) }); }
      return;
    }

    return sendJson(res, 404, { error: 'not found', message: 'not found' });
  } catch (e) {
    return sendJson(res, 500, { error: String(e && e.message || e) });
  }
};
