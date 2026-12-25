// 豆包（火山方舟 Ark）本地代理 —— 只在本机运行，Key 不出现在工作台前端
// 启动：node ark_proxy.mjs     默认 http://127.0.0.1:8879
// 工作台里把「生图供应商」接口地址填：http://127.0.0.1:8879/v1/images/generations
// 工具服务地址填：http://127.0.0.1:8879
import http from 'node:http';
import fs from 'node:fs';
import crypto from 'node:crypto';

const PORT = process.env.PORT || 8879;
const ARK_BASE = process.env.ARK_BASE || 'https://ark.cn-beijing.volces.com/api/v3';
/* Key 优先取环境变量；没有再读同目录 ark_key.txt（避免命令行引号/中文占位符被当成真 Key） */
let ARK_KEY = (process.env.ARK_KEY || '').trim();
let KEY_FROM = 'env ARK_KEY';
if (!ARK_KEY) {
  try {
    ARK_KEY = fs.readFileSync(new URL('./ark_key.txt', import.meta.url), 'utf8').trim();
    KEY_FROM = 'ark_key.txt';
  } catch { /* 没有该文件就走下面的报错 */ }
}
if (!ARK_KEY) {
  console.error('[ark-proxy] 缺少 Key。二选一：\n  1) PowerShell: $env:ARK_KEY="真实的方舟Key"; node ark_proxy.mjs\n  2) 在本目录新建 ark_key.txt，里面只写一行真实 Key，再直接 node ark_proxy.mjs');
  process.exit(1);
}
if (!/^[\x20-\x7E]+$/.test(ARK_KEY)) {
  console.error('[ark-proxy] Key 含中文或全角字符（当前来源：' + KEY_FROM + '）。这通常是照抄了文档里的占位符"你的方舟Key"。请换成控制台里的真实 Key 后重启。');
  process.exit(1);
}
console.log('[ark-proxy] Key 来源：' + KEY_FROM + '，长度 ' + ARK_KEY.length);
const DEFAULT_MODEL = process.env.ARK_MODEL || 'doubao-seedream-5-0-flash-260915';

/* MiniMax：Key 同样只放本机（环境变量 MM_KEY 或同目录 mm_key.txt），前端只填 /v1/mm/images/generations */
let MM_KEY = (process.env.MM_KEY || '').trim();
let MM_KEY_FROM = 'env MM_KEY';
if (!MM_KEY) {
  try {
    MM_KEY = fs.readFileSync(new URL('./mm_key.txt', import.meta.url), 'utf8').trim();
    MM_KEY_FROM = 'mm_key.txt';
  } catch { /* 未配置 MiniMax 时不影响方舟 */ }
}
if (MM_KEY && !/^[\x20-\x7E]+$/.test(MM_KEY)) {
  console.error('[ark-proxy] MiniMax Key 含中文/全角字符（来源：' + MM_KEY_FROM + '），已忽略。请填控制台里的真实 Key。');
  MM_KEY = '';
}
/* 上游地址：已实测 api.minimaxi.com/v1/images/generations + MiniMax-H3-Image 可用；换站点时用 MM_BASE 覆盖（多地址逗号分隔） */
const MM_BASES = String(process.env.MM_BASE || 'https://api.minimaxi.com/v1/images/generations').split(',').map(s => s.trim()).filter(Boolean);
const MM_BASE = MM_BASES[0];
/* 部分 MiniMax 账号（老版 image_generation）要求 URL 带 GroupId，可放环境变量 MM_GROUP 或 mm_group.txt */
let MM_GROUP = (process.env.MM_GROUP || '').trim();
if (!MM_GROUP) {
  try { MM_GROUP = fs.readFileSync(new URL('./mm_group.txt', import.meta.url), 'utf8').trim(); } catch { /* 可选项 */ }
}
if (MM_GROUP && !/^[\x20-\x7E]+$/.test(MM_GROUP)) MM_GROUP = '';
const withGroup = (u) => MM_GROUP ? u + (u.includes('?') ? '&' : '?') + 'GroupId=' + encodeURIComponent(MM_GROUP) : u;
if (MM_KEY) console.log('[ark-proxy] MiniMax Key 来源：' + MM_KEY_FROM + '，长度 ' + MM_KEY.length + '，指纹 ' + crypto.createHash('sha256').update(MM_KEY).digest('hex').slice(0, 8) + '；上游 ' + MM_BASE + (MM_GROUP ? '；GroupId 已配置' : ''));

function send(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  });
  res.end(body);
}

async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  /* 容忍 BOM / 前后空白，否则 JSON.parse 失败会静默回落成 {}，导致 model 被默认值覆盖 */
  const raw = Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/, '').trim();
  try { return raw ? JSON.parse(raw) : {}; } catch (e) {
    console.error('[ark] 请求体不是合法 JSON（长度 ' + raw.length + '）：' + raw.slice(0, 200));
    return {};
  }
}

async function ark(path, payload) {
  const r = await fetch(ARK_BASE + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + ARK_KEY },
    body: JSON.stringify(payload),
  });
  const text = await r.text();
  let data = null;
  try { data = JSON.parse(text); } catch { data = { raw: text }; }
  if (!r.ok) {
    console.error('[ark] HTTP ' + r.status + ' → ' + text.slice(0, 300));
    const raw = data.error?.message || data.message || text.slice(0, 200);
    const hint = /has reached the set usage limit|Safe.?Experience/i.test(raw)
      ? ' ｜ 安全体验模式额度用尽：请到方舟控制台「开通管理」提高额度或关闭体验模式（转按量付费）'
      : '';
    const err = new Error('Ark ' + r.status + '：' + raw + hint);
    err.status = r.status;
    throw err;
  }
  return data;
}

function pickImage(d) {
  const it = (d.data && d.data[0]) || (d.images && d.images[0]) || {};
  return it.url || it.b64_json && ('data:image/png;base64,' + it.b64_json) || it.image || '';
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return send(res, 204, {});
  const url = new URL(req.url, 'http://localhost');

  if (req.method === 'GET' && url.pathname === '/models') {
    return send(res, 200, {
      data: [
        { id: 'doubao-seedream-5-0-flash-260915', name: 'Seedream 5.0 Flash（当前账号已验证可用）' },
        { id: 'doubao-seedream-5-5-261028', name: 'Seedream 5.5（新版·支持透明底）' },
        { id: 'doubao-seedream-5-0-lite-260128', name: 'Seedream 5.0 Lite' },
        { id: 'doubao-seedream-5-0-pro-260628', name: 'Seedream 5.0 Pro' },
        { id: 'doubao-seedream-4-0-250828', name: 'Seedream 4.0（支持图生图）' },
      ],
      model: DEFAULT_MODEL,
    });
  }

  if (req.method === 'GET' && url.pathname === '/health') {
    return send(res, 200, { ok: true, ai: true, apis: ['ark-edits', 'ark-gen'], model: DEFAULT_MODEL, minimax: !!MM_KEY });
  }

  if (req.method === 'GET' && url.pathname === '/') {
    return send(res, 200, {
      ok: true,
      service: 'ark-proxy',
      model: DEFAULT_MODEL,
      endpoints: ['GET /health', 'POST /v1/images/generations', 'POST /v1/mm/images/generations', 'POST /ai_edit'],
      tip: '方舟填 http://127.0.0.1:8879/v1/images/generations；MiniMax 填 http://127.0.0.1:8879/v1/mm/images/generations；Key 都留在本机环境变量/文件里',
    });
  }

  /* 免费诊断：空 prompt 探测鉴权与模型（不会生成图片、不计费） */
  if (req.method === 'GET' && url.pathname === '/debug/ark') {
    const model = url.searchParams.get('model') || DEFAULT_MODEL;
    try {
      const r = await fetch(ARK_BASE + '/images/generations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + ARK_KEY },
        body: JSON.stringify({ model, prompt: '' }),
      });
      const t = await r.text();
      console.log('[ark] debug model=' + model + ' status=' + r.status);
      return send(res, 200, { probeModel: model, arkStatus: r.status, arkBody: t.slice(0, 600) });
    } catch (e) {
      return send(res, 200, { probeModel: model, networkError: String(e.message || e) });
    }
  }

  /* MiniMax 透传：前端 endpoint 填 http://127.0.0.1:8879/v1/mm/images/generations，请求体原样转给 MiniMax */
  if (req.method === 'POST' && url.pathname === '/v1/mm/images/generations') {
    if (!MM_KEY) {
      const m = '代理未配置 MiniMax Key：请在本目录新建 mm_key.txt（只写一行 Key），或用 $env:MM_KEY="真实Key" 重启代理';
      return send(res, 400, { error: m, message: m });
    }
    const b = await readBody(req);
    console.log('[mm] generations model=' + (b.model || '') + ' area=' + (b.area || '') + ' ar=' + (b.aspect_ratio || ''));
    const only = url.searchParams.get('base');
    const bases = only ? [MM_BASES[/^\d+$/.test(only) ? (Number(only) | 0) : 0] || only] : MM_BASES;
    let lastStatus = 502, lastText = '';
    for (const base of bases) {
      try {
        const r = await fetch(withGroup(base), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + MM_KEY },
          body: JSON.stringify(b),
        });
        const t = await r.text();
        /* 401/403/404 多为域名与 Key 区域不匹配或路径不符，自动换下一个候选 */
        if ((r.status === 401 || r.status === 403 || r.status === 404) && bases.length > 1) {
          console.error('[mm] ' + base + ' HTTP ' + r.status + '，换下一个候选地址');
          lastStatus = r.status; lastText = t; continue;
        }
        if (!r.ok) console.error('[mm] HTTP ' + r.status + ' → ' + t.slice(0, 300));
        console.log('[mm] 命中 ' + base + ' → HTTP ' + r.status);
        res.writeHead(r.status, {
          'Content-Type': 'application/json; charset=utf-8',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Headers': '*',
          'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
        });
        return res.end(t);
      } catch (e) {
        const m = 'MiniMax 网络失败（' + base + '）：' + String(e.message || e);
        console.error('[mm] ' + m);
        lastStatus = 502; lastText = JSON.stringify({ error: m, message: m });
      }
    }
    res.writeHead(lastStatus, {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': '*',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    });
    return res.end(lastText || JSON.stringify({ error: 'MiniMax 所有候选地址均失败', message: 'MiniMax 所有候选地址均失败' }));
  }

  /* 免费诊断：空 prompt 探测 MiniMax（不生成图片、不计费）。默认把所有候选域名都试一遍，401/404 直接暴露区域或路径不匹配 */
  if (req.method === 'GET' && url.pathname === '/debug/mm') {
    if (!MM_KEY) return send(res, 200, { ok: false, error: '未配置 MiniMax Key（env MM_KEY 或 mm_key.txt）' });
    const model = url.searchParams.get('model') || 'MiniMax-H3-Image';
    const only = url.searchParams.get('base');
    const bases = only ? [MM_BASES[/^\d+$/.test(only) ? (Number(only) | 0) : 0] || only] : MM_BASES;
    const results = [];
    for (const base of bases) {
      try {
        const r = await fetch(withGroup(base), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + MM_KEY },
          body: JSON.stringify({ model, prompt: '' }),
        });
        const t = await r.text();
        console.log('[mm] debug ' + base + ' model=' + model + ' status=' + r.status);
        results.push({ base, status: r.status, body: t.slice(0, 500) });
      } catch (e) {
        results.push({ base, status: 0, error: String(e.message || e) });
      }
    }
    const hit = results.find(x => x.status && x.status !== 401 && x.status !== 404 && x.status !== 403);
    return send(res, 200, { probeModel: model, keyFrom: MM_KEY_FROM, keyLen: MM_KEY.length, keySha8: crypto.createHash('sha256').update(MM_KEY).digest('hex').slice(0, 8), group: !!MM_GROUP, mmStatus: (hit || results[0] || {}).status || 0, mmBody: (hit || results[0] || {}).body || '', base: (hit || results[0] || {}).base || '', all: results });
  }

  try {
    if (req.method === 'POST' && url.pathname === '/v1/images/generations') {
      const b = await readBody(req);
      /* 原样透传前端 JSON（与方舟文档一致），只做必要兜底 */
      const payload = Object.assign({}, b);
      if (!payload.model) payload.model = DEFAULT_MODEL;
      if (!payload.prompt) payload.prompt = '';
      if (!payload.size) payload.size = '1024x1024';
      if (!payload.response_format) payload.response_format = 'url';
      if (payload.watermark === undefined) payload.watermark = false;
      /* image 保持 data URI 原样：方舟只认 URL / data:image/...;base64,，剥掉前缀会报 invalid url */
      console.log('[ark] generations model=' + payload.model + ' size=' + payload.size + (payload.image ? ' image=yes' : ' image=no'));
      const d = await ark('/images/generations', payload);
      return send(res, 200, d);
    }

    // 工作台 /ai_edit：统一按「原图 + 提示词」转发给方舟做图生图/改图
    if (req.method === 'POST' && url.pathname === '/ai_edit') {
      const b = await readBody(req);
      const img = b.image || b.image_url || '';
      const note = b.note || b.prompt || b.task || '';
      if (!img) return send(res, 400, { error: '缺少 image' });
      const d = await ark('/images/generations', {
        model: b.model || DEFAULT_MODEL,
        prompt: note,
        image: String(img),
        size: b.size || '1024x1024',
        response_format: 'url',
        watermark: false,
      });
      const out = pickImage(d);
      return send(res, 200, { ok: true, image: out, url: out });
    }

    send(res, 404, { error: 'not found' });
  } catch (e) {
    console.error('[ark] 失败：' + String(e.message || e));
    /* 同时给 error 与 message 两个字段，前端两种解析方式都能读到原因 */
    const msg = String(e.message || e);
    const hint = /ByteString/i.test(msg)
      ? '方舟 Key 含中文/全角等非法字符（很可能是占位符"你的方舟Key"）。请在环境变量或 ark_key.txt 里填真实 Key 后重启代理'
      : msg;
    send(res, (e && e.status) || 502, { error: hint, message: hint, status: (e && e.status) || 502 });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('[ark-proxy] listening http://127.0.0.1:' + PORT + '  model=' + DEFAULT_MODEL);
});
