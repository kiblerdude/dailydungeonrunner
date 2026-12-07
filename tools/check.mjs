// The solver check: builds every day's dungeon and proves each can be finished without a hit, as the daily job does,
// then plays the solver's way through each one with the real rules (as the api replays a run) and makes sure it escapes
// without losing a heart: the solver and the rules must agree.
//   node tools/check.mjs [days, default 365] [from YYYY-MM-DD, default today] [--kids] [--jobs n]
// --kids checks the kids' dungeons (src/kids.js) instead, with the kids' physics and rules (four hearts, two minutes long).
// The days are independent, so they are shared out over worker threads (--jobs: default one a core); the answer is the
// same whatever the number of workers.
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const argv = process.argv, G = require('../src/generate.js');
const KIDS = isMainThread ? argv.includes('--kids') : workerData.kids;
const days = isMainThread ? +(argv.find((a) => /^\d+$/.test(a) && argv[argv.indexOf(a) - 1] !== '--jobs') || 365) : workerData.days;
const from = isMainThread ? argv.find((a) => /^\d{4}-\d\d-\d\d$/.test(a)) || G.gameDate(Date.now()) : workerData.from;
const d0 = Date.parse(from + 'T12:00:00Z');

// one day: how its dungeon was found and whether the solver's way through survives the real rules
function checkDay(i, K, E, RULES) {
  const build = KIDS ? K.build : G.build, course = KIDS ? K.course : G.course, day = KIDS ? K.day : G.day;
  const date = new Date(d0 + i * 864e5).toISOString().slice(0, 10), out = { i, first: 0, rebuilt: null, failed: null, hurt: null };
  if (G.solve(build(date, 0)).ok) out.first = 1;
  else {
    let L = null;
    try { L = course(date); } catch (e) {}
    if (L && G.solve(L).ok) out.rebuilt = date + ' (salt ' + L.salt + ')'; else { out.failed = date; return out; }
  }
  const D = day(date, { path: true }), r = RULES.replay(RULES.level(JSON.parse(JSON.stringify(D))), D.path);
  if (!r.won || r.hits) out.hurt = date + ' (' + (r.won ? r.hits + ' heart(s) lost' : 'never escapes, ' + r.percent + '%') + ')';
  return out;
}

if (!isMainThread) {
  const K = require('../src/kids.js'), E = KIDS ? K.physics : require('../src/physics.js'), RULES = require('../src/rules.js')(E);
  const mine = [];
  for (let i = workerData.w; i < days; i += workerData.jobs) mine.push(checkDay(i, K, E, RULES));
  parentPort.postMessage(mine);
} else {
  const t0 = Date.now(), j = argv.indexOf('--jobs'), jobs = Math.max(1, Math.min(j > 0 ? +argv[j + 1] : availableParallelism(), days));
  const parts = Array.from({ length: jobs }, (_, w) => new Promise((resolve, reject) => {
    const wk = new Worker(new URL(import.meta.url), { workerData: { kids: KIDS, days, from, w, jobs } });
    wk.on('message', resolve); wk.on('error', reject);
  }));
  const all = (await Promise.all(parts)).flat().sort((a, b) => a.i - b.i);
  const first = all.reduce((n, r) => n + r.first, 0), pick = (k) => all.map((r) => r[k]).filter(Boolean);
  const rebuilt = pick('rebuilt'), failed = pick('failed'), hurt = pick('hurt');
  console.log((KIDS ? 'Kids days' : 'Days') + ' checked: ' + days + ' from ' + from);
  console.log('Solvable on the first build: ' + first);
  console.log('Solvable after a rebuild: ' + rebuilt.length + (rebuilt.length ? ': ' + rebuilt.join(', ') : ''));
  console.log('Not solvable: ' + failed.length + (failed.length ? ': ' + failed.join(', ') : ''));
  console.log('Ways through that lose hearts in the real rules: ' + hurt.length + (hurt.length ? ': ' + hurt.join(', ') : ''));
  console.log('Seconds: ' + ((Date.now() - t0) / 1000).toFixed(1));
  process.exit(failed.length || hurt.length ? 1 : 0);
}
