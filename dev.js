// Runs the whole site on your own computer: node dev.js, then open http://localhost:3000
// Scores are kept in .local-scores.json instead of a real database.
// PUBLIC=1 node dev.js shows it the way players will see it: no replays, no future problems.
const http = require("http"), fs = require("fs"), path = require("path"), PORT = +process.env.PORT || 3000, FILE = process.env.SCORES || path.join(__dirname, ".local-scores.json");
let db = {}; try { db = JSON.parse(fs.readFileSync(FILE, "utf8")); } catch {}
for (const k of Object.keys(db)) if (/^(lock|hits):/.test(k)) delete db[k];
const top = k => Object.entries(db[k] || {}).sort((a, b) => b[1] - a[1]), at = k => db[k] ??= {};
const redis = {
  SET: (k, v, ...o) => o.includes("NX") && k in db ? null : (db[k] = v, "OK"), GET: k => db[k] ?? null, DEL: k => delete db[k], EXPIRE: () => 1, INCR: k => (db[k] = (db[k] || 0) + 1), SADD: (k, v) => (at(k)[v] = 1),
  EXISTS: (...ks) => ks.filter(k => k in db).length,
  HSETNX: (k, f, v) => at(k)[f] != null ? 0 : (at(k)[f] = v, 1), HGET: (k, f) => db[k]?.[f] ?? null,
  HSET: (k, ...p) => { for (let i = 0; i < p.length; i += 2) at(k)[p[i]] = p[i + 1]; return 1; }, HDEL: (k, f) => { const had = db[k]?.[f] != null; if (had) delete db[k][f]; return +had; }, HMGET: (k, ...f) => f.map(x => db[k]?.[x] ?? null), HINCRBY: (k, f, n) => (at(k)[f] = (at(k)[f] || 0) + n),
  ZADD: (k, s, m) => (at(k)[m] = s, 1), ZREM: (k, m) => +delete at(k)[m], ZINCRBY: (k, n, m) => (at(k)[m] = (at(k)[m] || 0) + n), ZCARD: k => top(k).length,
  ZUNIONSTORE: (to, n, ...ks) => { const u = {}; for (const k of ks) for (const [m, s] of top(k)) u[m] = (u[m] || 0) + s; delete db[to]; if (Object.keys(u).length) db[to] = u; return Object.keys(u).length; }, ZMSCORE: (k, ...ms) => ms.map(m => db[k]?.[m] == null ? null : String(db[k][m])),
  ZREVRANGE: (k, a, b) => top(k).slice(a, b + 1).flatMap(([m, s]) => [m, String(s)]), ZREVRANK: (k, m) => { const i = top(k).findIndex(x => x[0] === m); return i < 0 ? null : i; }, ZSCORE: (k, m) => db[k]?.[m] == null ? null : String(db[k][m])
};
const secret = require("crypto").randomBytes(16).toString("hex");
process.env.KV_REST_API_URL = `http://127.0.0.1:${PORT}/local-db`; process.env.KV_REST_API_TOKEN = secret; if (!process.env.PUBLIC) process.env.RC_LOCAL = "1";
const api = Object.fromEntries(["puzzle", "play", "scores"].map(n => ["/api/" + n, require(`./api/${n}.js`)])), ROOT = path.join(__dirname, "public"), TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".png": "image/png", ".svg": "image/svg+xml" };
const HEADERS = require("./vercel.json").headers[0].headers;
http.createServer((req, res) => {
  // Refuse requests that reached this computer under another site's name.
  if (!["localhost", "127.0.0.1"].includes(String(req.headers.host).replace(/:\d+$/, ""))) { res.statusCode = 403; return res.end("Forbidden"); }
  const url = new URL(req.url, "http://localhost"); let body = "";
  req.on("data", c => { body += c; if (body.length > 2e5) req.destroy(); }).on("end", async () => {
    if (url.pathname === "/local-db/pipeline") {
      if (req.headers.authorization !== "Bearer " + secret) { res.statusCode = 401; return res.end(); }
      const out = JSON.parse(body).map(([c, ...a]) => ({ result: redis[c](...a) })); fs.writeFileSync(FILE, JSON.stringify(db)); return res.end(JSON.stringify(out));
    }
    for (const h of HEADERS) res.setHeader(h.key, h.value);
    if (Object.hasOwn(api, url.pathname)) { req.query = Object.fromEntries(url.searchParams); try { req.body = JSON.parse(body); } catch {} res.status = c => (res.statusCode = c, res); res.json = o => { res.setHeader("content-type", "application/json; charset=utf-8"); res.end(JSON.stringify(o)); }; return api[url.pathname](req, res); }
    let f; try { f = path.join(ROOT, decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname)); } catch { f = ""; }
    if (!f.startsWith(ROOT + path.sep) || !TYPES[path.extname(f)] || !fs.existsSync(f)) { res.statusCode = 404; return res.end("Not found"); }
    res.setHeader("content-type", TYPES[path.extname(f)]); res.setHeader("cache-control", "no-store"); res.end(fs.readFileSync(f));
  });
}).on("error", e => { console.error(e.code === "EADDRINUSE" ? `Port ${PORT} is busy. Stop the other one, or try: PORT=3001 node dev.js` : e); process.exit(1); })
  .listen(PORT, "127.0.0.1", () => console.log(`Errle is running at http://localhost:${PORT}\nPress Ctrl+C to stop.`));
