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
const generate = require('../src/generate.js');
const { render, gameDate } = require('../src/render.js');
const SITE = path.join(ROOT, 'dist', 'site');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
                '.txt': 'text/plain', '.json': 'application/json',
                '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

try {
  const d = JSON.parse(fs.readFileSync(path.join(ROOT, 'dist', 'day.json'), 'utf8'));
  await store.putDay(d.date, { level: d.level, salt: d.salt });
} catch (e) {}

// --report YYYY-MM-DD: that day played by a few hundred made-up runs (the solver's way through, each press off by a
// little, more for some than others), and its report's dungeon part worked out, so /?report= has something to show
const ri = process.argv.indexOf('--report');
if (ri > 0) {
  const date = process.argv[ri + 1], E = require('../src/physics.js'), RULES = require('../src/rules.js')(E), REPORT = require('../api/report.js');
  const D = generate.day(date, { level: 3, path: true }), L = RULES.level(D);
  await store.putDay(date, { level: D.level, salt: D.salt });
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let n = 0; n < 300; n++) {
    const slop = 0.4 + rnd() * rnd() * 4, presses = new Set(D.path.map((f) => f + Math.round((rnd() + rnd() + rnd() - 1.5) * slop)));
    const R = RULES.newRun(L), lost = [];
    const on = (ev) => { if (ev === 'hurt' || ev === 'boss') { const p = Math.round(RULES.progress(L, R) * 100); while (lost.length < Math.min(R.hits, 3)) lost.push(p); } };
    for (let i = 0; i < 30000 && !R.over; i++) RULES.step(L, R, presses.has(R.f), on);
    const won = R.over === 'exit', percent = won ? 100 : Math.round(RULES.progress(L, R) * 100);
    await store.add({ date, percent, won, lost: lost.slice(0, 3), got: RULES.gotLoot(L) });
    if (won && !(await store.champion(date))) await store.etch({ date, name: 'Testy McTest', at: Date.parse(date + 'T15:20:00Z'), gold: R.gold, hits: R.hits, replay: false });
  }
  console.log('seeded', date, (await store.get(date)).plays, 'runs; timing the jumps...');
  await store.putReport(date, REPORT.layout(date, D.level, D.salt));
  console.log('report ready');
}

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
  // the asset review: today's page with its review panel open (a dev build: tools/build.mjs --dev)
  if (u.pathname === '/review' || u.pathname === '/review/') { res.writeHead(302, { Location: '/?review' }); res.end(); return; }
  // every chunk the dungeon builder strings a day together from, each as it builds the first one in a dungeon of only it:
  // its width and what's in it, from where it starts (x 0)
  if (u.pathname === '/review/chunks') {
    const date = gameDate(Date.now());
    const out = generate.chunkNames().map((name) => {
      const L = generate.build(date, 0, [name], 0), [x0, w] = L.starts[0], x1 = x0 + w;
      const near = (a, b) => b > x0 - 150 && a < x1 + 150;
      const items = L.items.filter((o) => near(o.x, o.x + (o.w || 0)) && !['troll', 'demon', 'lich', 'boss'].includes(o.k))
        .map((o) => { const c = {}; generate.KEEP.forEach((k) => { if (o[k] != null) c[k] = o[k]; }); c.x -= x0; return c; });
      return { name, w, items,
               pits: L.pits.filter((p) => near(p[0], p[1])).map((p) => [p[0] - x0, p[1] - x0]),
               slopes: L.slopes.filter((s) => near(s[0], s[1])).map((s) => [s[0] - x0, s[1] - x0, s[2], s[3]]) };
    });
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(out));
    return;
  }
  // a dungeon of nothing but the chunks in ?only= (comma separated), with the big monsters in ?keep= (troll, demon, lich,
  // boss); the page's ?zone= and the rest are read by the page itself
  if (u.pathname === '/review/play') {
    try {
      const only = (u.searchParams.get('only') || 'crate').split(',').filter((n) => n);
      const keep = (u.searchParams.get('keep') || '').split(',').filter((n) => n);
      const date = u.searchParams.get('date') || gameDate(Date.now());
      const template = fs.readFileSync(path.join(ROOT, 'dist', 'daily', 'page.html'), 'utf8');
      const out = render(template, date, { path: true, only: only, keep: keep, level: +(u.searchParams.get('level') || 0) });
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(out.html);
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'text/plain' }); res.end(String(e && e.stack || e));
    }
    return;
  }
  const file = path.join(SITE, path.normalize(u.pathname.endsWith('/') ? u.pathname + 'index.html' : u.pathname));   // /kids/: the kids' dungeon
  if (!file.startsWith(SITE) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
}).listen(port, '127.0.0.1', () => console.log('Daily Dungeon Runner on http://localhost:' + port + '/'));
