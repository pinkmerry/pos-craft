/* POS Craft on your own computer or server (Docker, AWS Lightsail, Alibaba Cloud ECS, Google Compute Engine, a Raspberry Pi).
   One small program serves the app and the shop API. Data is kept in one SQLite file (DATA_DIR/poscraft.db), or in Supabase
   when SUPABASE_URL and SUPABASE_SECRET_KEY are set.

     node server/node.js            then open http://localhost:8080
     PORT=80 DATA_DIR=/data node server/node.js

   Phones need HTTPS to install the app and use the camera, so put this behind HTTPS (Caddy, Cloudflare Tunnel, a load balancer). */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handle } from './core.js';
import { pickStore } from './stores.js';
import { fileStore } from './store-file.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'app');
const PORT = +process.env.PORT || 8080;
const DATA = path.resolve(process.env.DATA_DIR || 'data');
fs.mkdirSync(DATA, { recursive: true });
const store = pickStore(process.env, null);
const db = store.kind === 'none' ? fileStore(path.join(DATA, 'poscraft.db')) : store;

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8' };

/* the same headers app/_headers gives on Cloudflare */
const SECURITY = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin', 'x-frame-options': 'SAMEORIGIN',
  'content-security-policy': "frame-ancestors 'self'; object-src 'none'; base-uri 'self'", 'permissions-policy': 'camera=(self), geolocation=(self), microphone=()' };
function serveFile(req, res, urlPath) {
  let rel = decodeURIComponent(urlPath.split('?')[0]);
  if (rel.endsWith('/')) rel += 'index.html';
  let file = path.join(ROOT, path.normalize(rel));
  if (!file.startsWith(ROOT)) { res.writeHead(403).end(); return; }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(ROOT, 'index.html');
  const ext = path.extname(file);
  const headers = { 'content-type': TYPES[ext] || 'application/octet-stream', ...SECURITY };
  if (ext === '.html' || file.endsWith('sw.js') || file.endsWith('pos-craft-db.js')) headers['cache-control'] = 'no-cache';
  res.writeHead(200, headers);
  if (req.method === 'HEAD') { res.end(); return; }
  fs.createReadStream(file).pipe(res);
}

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));
    if (url.pathname !== '/api' && !url.pathname.startsWith('/api/')) return serveFile(req, res, url.pathname);
    const chunks = []; let size = 0;
    for await (const c of req) { size += c.length; if (size > 400 * 1024) { res.writeHead(413).end(); return; } chunks.push(c); }
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
    const request = new Request(url, { method: req.method, headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) });
    const out = await handle(request, process.env, db, { ip: process.env.TRUST_PROXY ? String(req.headers['x-forwarded-for'] || '').split(',').map((x) => x.trim()).filter(Boolean).pop() || req.socket.remoteAddress : req.socket.remoteAddress });   // TRUST_PROXY=1 behind a proxy that sets X-Forwarded-For
    res.writeHead(out.status, Object.fromEntries(out.headers));
    res.end(Buffer.from(await out.arrayBuffer()));
  } catch (e) {
    console.error(e);
    if (!res.headersSent) res.writeHead(500, { 'content-type': 'application/json' });
    res.end('{"error":"Server error"}');
  }
}).listen(PORT, () => console.log(`POS Craft on http://localhost:${PORT}  (database: ${db.label}${db.kind === 'sqlite' ? ', ' + path.join(DATA, 'poscraft.db') : ''})`));
