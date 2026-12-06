// How much room does the best possible player have, stretch by stretch? For each slice of a day's dungeon, the hazards in
// it are made bigger by m pixels (on a copy of the level; the physics and the solver are untouched) and the solver is asked
// whether there is still a way through without a hit. The biggest m that still has one is the room in that slice:
// a small m is a stretch with almost no room (hard), a large m one that forgives a lot. "No way through" is the answer
// that ends the search, not an error. Writes a chart of how hard each slice is across the dungeon (see README.md).
//   node tools/measure_winrate/clearance.mjs [--date YYYY-MM-DD] [--slices 20] [--level 0] [--jobs 8] [--out clearance.html]
//                                              [--save before.json]     keep these rooms, to compare against later
//                                              [--compare before.json]  before and after: one line a stretch, and a chart
import { writeFileSync, readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { createRequire } from 'node:module';
import { chart, compareChart, delta } from './clearance_chart.mjs';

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
  const was = arg('compare', null);
  if (arg('save', null)) { writeFileSync(arg('save'), JSON.stringify({ date, level, slices: n, rows })); console.log('Saved: ' + arg('save')); }
  if (was) {
    const b = JSON.parse(readFileSync(was, 'utf8'));
    if (b.date !== date || b.level !== level || b.slices !== n) throw new Error('Those rooms are for ' + b.date + ', level ' + b.level + ', ' + b.slices + ' slices: not the same run.');
    console.log('\nWhat changed since ' + was + ' (ms each side, + is easier):');
    rows.forEach((r, i) => { const d = Math.round(delta(b.rows[i], r)); if (Math.abs(d) >= 10) console.log('  ' + r.from + '-' + r.to + '%: ' + (d > 0 ? '+' : '') + d + ' ms, ' + (d > 0 ? 'easier' : 'harder')); });
    if (rows.every((r, i) => Math.abs(delta(b.rows[i], r)) < 10)) console.log('  no stretch changed by 10 ms or more');
    writeFileSync(out, compareChart(date, b.rows, rows, L0, MAXPAD));
  } else writeFileSync(out, chart(date, rows, L0, MAXPAD));
  console.log('\nChart: ' + out + '   (' + ((Date.now() - t0) / 1000).toFixed(1) + ' s, ' + jobs + ' workers)');
}
