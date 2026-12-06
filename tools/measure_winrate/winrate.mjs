// How far do simulated players get in one day's dungeon? Prints the numbers and writes the charts (see README.md).
//   node tools/measure_winrate/winrate.mjs [--date YYYY-MM-DD] [--runs 2000] [--sigma 125,150,175,200] [--out runs.html]
//                                           [--save before.json]      keep these runs, to compare against later
//                                           [--compare before.json]   what changed since they were saved
//                                           [--jobs 8]                how many workers play runs at once (default: one a core)
import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import { setup, summarize, today, routeHearts } from './simulate.mjs';
import { page, comparePage } from './chart.mjs';
import { save, load, sentence } from './compare.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const date = arg('date', today()), n = +arg('runs', 2000), out = arg('out', 'runs.html');
const sigmas = arg('sigma', '125,150,175,200').split(',').map(Number), meta = { date, runs: n, sigmas };
const jobs = Math.max(1, Math.min(+arg('jobs', availableParallelism()), n));

// every worker plays its slice of each timing error's runs; the pieces are put back in order, so the answer is the same
// whatever the number of workers
function playAll(known) {
  const tasks = Array.from({ length: jobs }, () => []);
  for (const sigma of sigmas) for (let w = 0; w < jobs; w++) tasks[w].push({ sigma, from: Math.floor(n * w / jobs), to: Math.floor(n * (w + 1) / jobs) });
  const parts = tasks.map((t) => new Promise((resolve, reject) => {
    const w = new Worker(new URL('./worker.mjs', import.meta.url), { workerData: { date, known, tasks: t } });
    w.on('message', resolve); w.on('error', reject);
  }));
  return Promise.all(parts).then((all) => sigmas.map((sigma) => ({
    sigma, runs: all.flat().filter((p) => p.sigma === sigma).sort((a, b) => a.from - b.from).flatMap((p) => p.runs)
  })));
}

const t0 = Date.now(), ctx = setup(date), t1 = Date.now();
console.log('Dungeon ' + date + ', ' + n + ' runs for each timing error, ' + jobs + ' at a time');
const lost = routeHearts(ctx);
if (lost) {
  ctx.warn = 'Warning: the solver\'s way through, played with no error at all, loses ' + lost + (lost === 1 ? ' heart' : ' hearts') + ' here, so every run starts that far behind.';
  console.log('\n' + ctx.warn);
}
const sets = (await playAll({ salt: ctx.salt, path: ctx.path })).map(({ sigma, runs }) => {
  const s = summarize(runs);
  console.log('\nOff by ' + sigma + ' ms: won ' + s.wins + ' of ' + n + ' (' + s.winPct.toFixed(1) + '%, 95%: ' + s.lo.toFixed(1) + ' to ' + s.hi.toFixed(1) + ')' +
    (s.medianEnd == null ? '' : ', median death ' + Math.round(100 * s.medianEnd) + '%'));
  console.log('  still running at 10%..100% of the way:' + s.alive.map((a) => String(Math.round(a)).padStart(4)).join(''));
  return { sigma, runs, stats: s, max: ctx.hearts };
});

const was = arg('compare', null);
if (arg('save', null)) { save(arg('save'), Object.assign({ hearts: ctx.hearts }, meta), sets); console.log('\nSaved: ' + arg('save')); }
if (was) {
  const before = load(was, meta), lines = sets.map((s, i) => sentence(before[i], s));
  console.log('\nWhat changed since ' + was + ':\n' + lines.join('\n'));
  writeFileSync(out, comparePage(ctx, sets.map((s, i) => ({ sigma: s.sigma, before: before[i], after: s })), lines));
} else writeFileSync(out, page(ctx, sets));
console.log('\nCharts: ' + out + '   (solver ' + ((t1 - t0) / 1000).toFixed(1) + ' s, runs ' + ((Date.now() - t1) / 1000).toFixed(1) + ' s)');
