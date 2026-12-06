// How much room does the best possible player have, stretch by stretch? For each slice of a day's dungeon, the hazards in
// it are made bigger by m pixels (on a copy of the level; the physics and the solver are untouched) and the solver is asked
// whether there is still a way through without a hit. The biggest m that still has one is the room in that slice:
// a small m is a stretch with almost no room (hard), a large m one that forgives a lot. "No way through" is the answer
// that ends the search, not an error. Writes a chart of how hard each slice is across the dungeon (see README.md).
//   node tools/measure_winrate/clearance.mjs [--date YYYY-MM-DD] [--slices 20] [--level 0] [--jobs 8] [--out clearance.html]
import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const G = require('../../src/generate.js'), P = require('../../src/physics.js');
const MAXPAD = 64;                                       // px; the room worth looking for (about 200 ms of running)
const GROWS = ['crate', 'barrel', 'spikes', 'flame', 'bat'];   // bigger sideways and up (a bat down: it flies at a set height)

// the day's dungeon with the hazards that start between x = a and b made m px bigger on every side that can grow.
// The demon, troll, lich and dragon keep their sizes: those are constants in the physics, not on the item (issue #32).
function padded(a, args, b, m) {
  const L = G.build(args.date, args.salt, null, args.level), inside = (x) => x >= a && x < b;
  let count = 0;
  L.items.forEach((o) => {
    if (!inside(o.x)) return;
    if (GROWS.includes(o.k)) { o.x -= m; o.w += 2 * m; o.h += m; count++; }
    else if (o.k === 'beam') { o.x -= m; o.w += 2 * m; o.bottom += m; count++; }
    else if (o.k === 'foe') { o.w += 2 * m; o.h += m; count++; }
  });
  L.arrows.forEach((c) => { if (inside(c.from.x)) { c.w += 2 * m; c.h += m; } });
  L.pits.forEach((p) => { if (inside(p[0])) { p[0] -= m; p[1] += m; count++; } });
  L.items.sort((p, q) => p.x - q.x);                       // the physics looks things up by x
  L.count = count;
  return L;
}

// the biggest padding (up to MAXPAD) the slice from a to b still has a way through for, and how many hazards it has
function room(a, b, args) {
  const ok = (m) => G.solve(padded(a, args, b, m)).ok;
  const count = padded(a, args, b, 0).count;
  if (!count || ok(MAXPAD)) return { m: MAXPAD, count, atLeast: true };
  let lo = 0, hi = MAXPAD;                                 // lo has a way through, hi hasn't
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (ok(mid)) lo = mid; else hi = mid; }
  return { m: lo, count, atLeast: false };
}

if (!isMainThread) {                                       // a worker: its slices
  parentPort.postMessage(workerData.slices.map((s) => Object.assign({ i: s.i }, room(s.a, s.b, workerData.args))));
} else {
  const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
  const date = arg('date', G.gameDate(Date.now())), level = +arg('level', 0), n = +arg('slices', 20), out = arg('out', 'clearance.html');
  const jobs = Math.max(1, Math.min(+arg('jobs', availableParallelism()), n));
  const t0 = Date.now(), L0 = G.course(date, level), args = { date, level, salt: L0.salt };
  const edge = (i) => P.PX + P.RUN * i / n, slices = Array.from({ length: n }, (_, i) => ({ i, a: edge(i), b: i === n - 1 ? Infinity : edge(i + 1) }));
  const parts = Array.from({ length: jobs }, (_, w) => new Promise((resolve, reject) => {
    const wk = new Worker(new URL(import.meta.url), { workerData: { args, slices: slices.filter((s) => s.i % jobs === w) } });
    wk.on('message', resolve); wk.on('error', reject);
  }));
  const rows = (await Promise.all(parts)).flat().sort((p, q) => p.i - q.i).map((r) => {
    const mid = edge(r.i + 0.5), ms = r.m / P.speedAt(mid) * 1000;
    return Object.assign(r, { ms, from: Math.round(100 * r.i / n), to: Math.round(100 * (r.i + 1) / n) });
  });
  console.log('Dungeon ' + date + ' (level ' + level + ', salt ' + args.salt + '), ' + n + ' slices, room = the most the hazards can grow with a way through still:\n');
  console.log('slice        hazards   room      about');
  rows.forEach((r) => console.log((r.from + '-' + r.to + '%').padEnd(13) + String(r.count).padStart(5) + '   ' + ((r.atLeast ? '>= ' : '') + r.m + ' px').padEnd(9) + ((r.atLeast ? '>= ' : '') + Math.round(r.ms) + ' ms each side')));
  writeFileSync(out, chart(date, rows, L0));
  console.log('\nChart: ' + out + '   (' + ((Date.now() - t0) / 1000).toFixed(1) + ' s, ' + jobs + ' workers)');
}

// the chart: up is more room (easier), down is less (harder), the median stretch is the middle of the axis. Faint bars show
// each slice's own value; the line and the area run through them, all coloured by height, red at the bottom to green at the top.
function chart(date, rows, L0) {
  const W = 960, H = 460, M = { l: 64, r: 20, t: 58, b: 48 }, plotH = H - M.t - M.b, n = rows.length, bw = (W - M.l - M.r) / n;
  const capMs = Math.max(...rows.map((r) => MAXPAD / P.speedAt(P.PX + P.RUN * (r.i + 0.5) / n) * 1000));
  const val = (r) => (r.atLeast ? capMs : r.ms), sorted = rows.map(val).sort((p, q) => p - q);
  const med = (sorted[(n - 1) >> 1] + sorted[n >> 1]) / 2;
  const f = (v) => (v <= med ? 0.5 * v / med : 0.5 + 0.5 * (v - med) / Math.max(1e-9, capMs - med));   // the median is the middle
  const back = (g) => (g <= 0.5 ? 2 * g * med : med + (2 * g - 1) * (capMs - med));                      // and the axis labels
  const y = (v) => M.t + (1 - f(v)) * plotH, x = (i) => M.l + (i + 0.5) * bw, bottom = M.t + plotH, medY = M.t + plotH / 2, px = (p) => M.l + p * (W - M.l - M.r);
  const t = (tx, ty, s, a) => '<text x="' + tx + '" y="' + ty + '" font-size="' + ((a && a.size) || 12) + '"' + (a && a.anchor ? ' text-anchor="' + a.anchor + '"' : '') + (a && a.fill ? ' fill="' + a.fill + '"' : '') + (a && a.weight ? ' font-weight="' + a.weight + '"' : '') + '>' + s + '</text>';
  const grad = 'url(#room)', pts = rows.map((r) => x(r.i).toFixed(1) + ',' + y(val(r)).toFixed(1));
  let svg = '<defs><linearGradient id="room" gradientUnits="userSpaceOnUse" x1="0" y1="' + bottom + '" x2="0" y2="' + M.t + '">' +
    '<stop offset="0" stop-color="#dc2626"/><stop offset="0.5" stop-color="#eab308"/><stop offset="1" stop-color="#16a34a"/></linearGradient></defs>';
  for (let k = 0; k <= 4; k++) svg += '<line x1="' + M.l + '" x2="' + (W - M.r) + '" y1="' + (M.t + plotH * k / 4) + '" y2="' + (M.t + plotH * k / 4) + '" stroke="#e5e7eb"/>' + t(M.l - 8, M.t + plotH * k / 4 + 4, Math.round(back(1 - k / 4)), { anchor: 'end' });
  svg += '<line x1="' + M.l + '" x2="' + (W - M.r) + '" y1="' + (M.t + plotH / 2) + '" y2="' + (M.t + plotH / 2) + '" stroke="#475569" stroke-dasharray="5 4"/>' + t(W - M.r - 4, M.t + plotH / 2 - 5, 'median ' + Math.round(med) + ' ms', { anchor: 'end', fill: '#475569' });
  rows.forEach((r) => { svg += '<rect x="' + (M.l + r.i * bw + 3) + '" y="' + Math.min(y(val(r)), medY) + '" width="' + (bw - 6) + '" height="' + Math.abs(y(val(r)) - medY) + '" fill="' + (r.count ? grad : '#cbd5e1') + '" fill-opacity="0.22"/>'; });
  // the area between the line and the median, so what is above it (easier than the median) and below it (harder) both show
  svg += '<path d="M' + M.l + ',' + medY + 'L' + M.l + ',' + y(val(rows[0])).toFixed(1) + 'L' + pts.join('L') + 'L' + (W - M.r) + ',' + y(val(rows[n - 1])).toFixed(1) + 'L' + (W - M.r) + ',' + medY + 'Z" fill="' + grad + '" fill-opacity="0.4"/>' +
    '<path d="M' + M.l + ',' + y(val(rows[0])).toFixed(1) + 'L' + pts.join('L') + 'L' + (W - M.r) + ',' + y(val(rows[n - 1])).toFixed(1) + '" fill="none" stroke="' + grad + '" stroke-width="3" stroke-linejoin="round"/>';
  rows.forEach((r) => {
    svg += '<circle cx="' + x(r.i) + '" cy="' + y(val(r)) + '" r="4" fill="#fff" stroke="' + grad + '" stroke-width="2"/>' +
      t(x(r.i), y(val(r)) - 9, (r.atLeast ? '&gt;=' : '') + Math.round(r.ms), { anchor: 'middle', size: 11 }) + t(M.l + r.i * bw + bw / 2, H - M.b + 16, r.from + '', { anchor: 'middle', size: 11 });
  });
  L0.items.filter((o) => ['troll', 'demon', 'lich', 'boss'].includes(o.k)).forEach((o) => {
    const p = Math.max(0, Math.min(1, (o.x - P.PX) / P.RUN));
    svg += '<line x1="' + px(p) + '" x2="' + px(p) + '" y1="' + M.t + '" y2="' + bottom + '" stroke="#6b7280" stroke-dasharray="3 4"/>' + t(px(p) + 3, bottom - 5, (o.k === 'boss' ? 'dragon' : o.k) + ' (not padded)', { size: 11, fill: '#6b7280' });
  });
  return '<!DOCTYPE html><meta charset="utf-8"><title>Room ' + date + '</title><body style="font-family:sans-serif;margin:16px"><svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" style="max-width:100%;height:auto">' +
    t(M.l, 20, 'Dungeon ' + date + ': how much room the best possible player has, stretch by stretch', { size: 15, weight: 'bold' }) +
    t(M.l, 38, 'Up is easier, down is harder; the dashed line is the median stretch. Each stretch: its hazards made bigger until the solver finds no way through, in ms each side.', { fill: '#444', size: 11 }) +
    svg + t(M.l + (W - M.l - M.r) / 2, H - 8, 'how far through the dungeon (%, the start of each slice)', { anchor: 'middle', size: 13 }) +
    '<text transform="translate(14,' + (M.t + plotH / 2) + ') rotate(-90)" text-anchor="middle" font-size="13">room each side, ms (up: more room)</text></svg></body>';
}
