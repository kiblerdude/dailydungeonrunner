// Runs Daily Dungeon Runner locally: serves dist/site/ and answers the api (api/core.js) from memory, replays and all.
//   node tools/build.mjs --dev && node tools/render.mjs --dev, then: node tools/dev_server.mjs [port], and open
//   http://localhost:8080/ (and /kids/ after node tools/render.mjs --kids)  (the day tools/render.mjs rendered is the one the api replays runs on: dist/day.json)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const core = require('../api/core.js');
const store = require('../api/store.js').Memory();
const SITE = path.join(ROOT, 'dist', 'site');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
                '.txt': 'text/plain', '.json': 'application/json',
                '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

try {
  const d = JSON.parse(fs.readFileSync(path.join(ROOT, 'dist', 'day.json'), 'utf8'));
  await store.putDay(d.date, { level: d.level, salt: d.salt });
} catch (e) {}

const port = +(process.argv[2] || 8080);
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  if (u.pathname.startsWith('/api/')) {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', async () => {
      const [status, payload] = await core.handle(store, req.method, u.pathname, body || null, Object.fromEntries(u.searchParams));
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(payload));
    });
    return;
  }
  if (u.pathname === '/kids') { res.writeHead(301, { Location: '/kids/' }); res.end(); return; }
  const file = path.join(SITE, path.normalize(u.pathname.endsWith('/') ? u.pathname + 'index.html' : u.pathname));   // /kids/: the kids' dungeon
  if (!file.startsWith(SITE) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
}).listen(port, '127.0.0.1', () => console.log('Daily Dungeon Runner on http://localhost:' + port + '/'));
