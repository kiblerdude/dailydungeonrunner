// Runs Daily Dungeon Runner locally: serves dist/site/ and answers the api (api/core.js) from memory, replays and all.
//   node tools/build.mjs --dev && node tools/render.mjs --dev, then: node tools/dev_server.mjs [port], and open
//   http://localhost:8080/ (and /kids/ and /race/ after node tools/render.mjs --kids)  (the day tools/render.mjs rendered is the one the api replays runs on: dist/day.json)
import http from 'node:http';
import crypto from 'node:crypto';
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
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  // a live race: the channel is this server's stand-in for AppSync Events (below), on the same port
  if (u.pathname === '/api/race') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ host: req.headers.host, ws: 'ws://' + req.headers.host + '/event/realtime', key: 'dev' }));
    return;
  }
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
  if (u.pathname === '/kids' || u.pathname === '/race') { res.writeHead(301, { Location: u.pathname + '/' + u.search }); res.end(); return; }
  if (u.pathname === '/race/') u.pathname = '/kids/';                                     // a race is run on the kids' dungeon
  const file = path.join(SITE, path.normalize(u.pathname.endsWith('/') ? u.pathname + 'index.html' : u.pathname));   // /kids/: the kids' dungeon
  if (!file.startsWith(SITE) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
});

// AppSync Events, as far as a race uses it: a WebSocket at /event/realtime (subprotocol aws-appsync-event-ws), then
// connection_init -> connection_ack, subscribe -> subscribe_success, and publish -> publish_success, with each event
// sent to everyone on the channel as {type: 'data', id, event}. Only what a race needs: no auth, nothing kept.
const channels = new Map();   // channel -> Set of sockets
server.on('upgrade', (req, sock) => {
  const protos = String(req.headers['sec-websocket-protocol'] || '').split(',').map((p) => p.trim());
  if (!req.url.startsWith('/event/realtime') || !protos.includes('aws-appsync-event-ws')) { sock.destroy(); return; }
  const accept = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
             'Sec-WebSocket-Accept: ' + accept + '\r\nSec-WebSocket-Protocol: aws-appsync-event-ws\r\n\r\n');
  const subs = new Map();     // subscription id -> channel
  const send = (o) => {
    const b = Buffer.from(JSON.stringify(o)), n = b.length;
    const head = n < 126 ? Buffer.from([0x81, n]) : n < 65536 ? Buffer.from([0x81, 126, n >> 8, n & 255]) : null;
    if (head && !sock.destroyed) sock.write(Buffer.concat([head, b]));
  };
  sock.send = send; sock.subs = subs;
  let buf = Buffer.alloc(0);
  sock.on('data', (d) => {
    buf = Buffer.concat([buf, d]);
    for (;;) {                // a browser's frames: masked, small, never split into pieces
      if (buf.length < 2) return;
      const op = buf[0] & 15; let n = buf[1] & 127, at = 2;
      if (n === 126) { if (buf.length < 4) return; n = buf.readUInt16BE(2); at = 4; }
      else if (n === 127) { sock.destroy(); return; }
      if (buf.length < at + 4 + n) return;
      const mask = buf.subarray(at, at + 4), body = Buffer.from(buf.subarray(at + 4, at + 4 + n));
      for (let i = 0; i < n; i++) body[i] ^= mask[i & 3];
      buf = buf.subarray(at + 4 + n);
      if (op === 8) { sock.end(); return; }
      if (op === 1) message(body.toString('utf8'));
    }
  });
  function message(text) {
    let m; try { m = JSON.parse(text); } catch (e) { return; }
    if (m.type === 'connection_init') send({ type: 'connection_ack', connectionTimeoutMs: 300000 });
    else if (m.type === 'subscribe') {
      subs.set(m.id, m.channel);
      if (!channels.has(m.channel)) channels.set(m.channel, new Set());
      channels.get(m.channel).add(sock);
      send({ type: 'subscribe_success', id: m.id });
    } else if (m.type === 'publish') {
      for (const s of channels.get(m.channel) || []) {
        for (const [sid, ch] of s.subs) if (ch === m.channel) for (const ev of m.events || []) s.send({ type: 'data', id: sid, event: ev });
      }
      send({ type: 'publish_success', id: m.id, successful: (m.events || []).map((e, i) => ({ identifier: String(i), index: i })), failed: [] });
    }
  }
  const gone = () => { for (const ch of subs.values()) channels.get(ch)?.delete(sock); subs.clear(); };
  sock.on('close', gone); sock.on('error', gone);
});
server.listen(port, '127.0.0.1', () => console.log('Daily Dungeon Runner on http://localhost:' + port + '/'));
