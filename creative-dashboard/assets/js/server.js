/* 零依赖本地服务：Node 内置 http + JSON 文件存储（无需 npm install，任何 Node 版本可用） */
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const PORT = Number(process.env.PORT || 3000);
const ROOT = path.join(__dirname, "..", "..");
const DATA_DIR = path.join(__dirname, "data");
fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_FILE = path.join(DATA_DIR, "dashboard.json");
const db = new DatabaseSync(path.join(DATA_DIR, "dashboard.db"));
db.exec("PRAGMA journal_mode = WAL;");
db.exec(`
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  task_key TEXT NOT NULL,
  owner TEXT, product TEXT, created_date TEXT, contact TEXT, status TEXT, dept TEXT,
  import_batch TEXT, source_file TEXT, created_at TEXT,
  payload TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tasks_key ON tasks(task_key);
CREATE INDEX IF NOT EXISTS idx_tasks_batch ON tasks(import_batch);
CREATE TABLE IF NOT EXISTS batches (
  id TEXT PRIMARY KEY,
  time TEXT, files TEXT, sheets INTEGER, total INTEGER,
  added INTEGER, duplicates INTEGER, anomalies INTEGER,
  note TEXT, meta TEXT
);
`);

const keyOf = r => [r.owner, r.product, r.created_date, r.contact].join("|");
const nowStr = () => {
  const d = new Date(), p = n => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " +
    p(d.getHours()) + ":" + p(d.getMinutes()) + ":" + p(d.getSeconds());
};
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,DELETE,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};
const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8",
  ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".ico": "image/x-icon"
};
function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, Object.assign({ "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body) }, CORS));
  res.end(body);
}
function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on("data", c => {
      size += c.length;
      if (size > 64 * 1024 * 1024) { reject(new Error("请求体超过 64MB")); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))); }
      catch (e) { reject(new Error("请求体不是合法 JSON")); }
    });
    req.on("error", reject);
  });
}
function serveStatic(req, res, pathname) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch (e) { rel = pathname; }
  if (rel === "/") rel = "/index.html";
  const rel_ = rel.replace(/\\/g, "/");
  if (/\.db($|-wal|-shm)/.test(rel_) || /\/assets\/js\/data(\/|$)/.test(rel_) || /\/assets\/js\/server\.js$/.test(rel_)) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Forbidden");
  }
  const file = path.normalize(path.join(ROOT, rel));
  if (file.indexOf(ROOT) !== 0) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Forbidden");
  }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("404 Not Found");
    }
    res.writeHead(200, { "Content-Type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream",
      "Content-Length": st.size, "Cache-Control": "no-cache" });
    fs.createReadStream(file).pipe(res);
  });
}

async function handleApi(req, res, u) {
  const pathname = u.pathname;
  if (req.method === "GET" && pathname === "/api/health") {
    return sendJson(res, 200, { ok: true, service: "creative-dashboard", db: "JSON 文件", time: new Date().toISOString() });
  }

  if (req.method === "GET" && pathname === "/api/tasks") {
    const q = u.searchParams;
    const rows = listTasks({ owner: q.get("owner"), dept: q.get("dept"), start: q.get("start"), end: q.get("end") });
    return sendJson(res, 200, { ok: true, total: rows.length, rows });
  }

  if (req.method === "POST" && pathname === "/api/import") {
    const body = await readJson(req);
    const rows = Array.isArray(body.rows) ? body.rows : [];
    const meta = body.meta || {};
    const dedupe = body.dedupe !== false;
    if (!rows.length) return sendJson(res, 400, { ok: false, error: "rows 不能为空" });
    return sendJson(res, 200, importTasks(rows, meta, dedupe));
  }

  if (req.method === "GET" && pathname === "/api/batches") {
    const rows = store.batches.slice().sort((a, b) => String(b.time || "").localeCompare(String(a.time || "")));
    return sendJson(res, 200, { ok: true, rows });
  }

  if (req.method === "DELETE" && /^\/api\/batches\/[^/]+$/.test(pathname)) {
    let id = pathname.split("/").pop();
    try { id = decodeURIComponent(id); } catch (e) { /* ignore */ }
    deleteBatch(id);
    return sendJson(res, 200, { ok: true, id });
  }

  return sendJson(res, 404, { ok: false, error: "接口不存在：" + req.method + " " + pathname });
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, "http://localhost");
  if (req.method === "OPTIONS") { res.writeHead(204, CORS); return res.end(); }
  if (!u.pathname.startsWith("/api/")) return serveStatic(req, res, u.pathname);
  try {
    await handleApi(req, res, u);
  } catch (e) {
    sendJson(res, 500, { ok: false, error: e && e.message ? e.message : String(e) });
  }
});

server.on("error", err => {
  if (err && err.code === "EADDRINUSE") {
    console.error("启动失败：端口 " + PORT + " 已被占用。请关闭占用程序，或用环境变量换端口：set PORT=3001 && node assets\\js\\server.js");
  } else {
    console.error("启动失败：" + (err && err.stack ? err.stack : err));
  }
  process.exit(1);
});

server.listen(PORT, () => {
  console.log("创意看板服务已启动: http://localhost:" + PORT);
  console.log("静态目录: " + ROOT);
  console.log("数据文件: " + DB_FILE);
});