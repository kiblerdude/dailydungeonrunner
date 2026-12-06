// How far do simulated players get in one day's dungeon? Prints the numbers and writes the charts (see README.md).
//   node tools/measure_winrate/winrate.mjs [--date YYYY-MM-DD] [--runs 200] [--sigma 0.2,0.3,0.5,1,2] [--out runs.html]
//                                           [--save before.json]      keep these runs, to compare against later
//                                           [--compare before.json]   what changed since they were saved
import { writeFileSync } from 'node:fs';
import { setup, play, summarize, today, routeHearts } from './simulate.mjs';
import { page, comparePage } from './chart.mjs';
import { save, load, sentence } from './compare.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const date = arg('date', today()), n = +arg('runs', 200), out = arg('out', 'runs.html');
const sigmas = arg('sigma', '0.2,0.3,0.5,1,2').split(',').map(Number), meta = { date, runs: n, sigmas };

const t0 = Date.now(), ctx = setup(date), t1 = Date.now();
console.log('Dungeon ' + date + ', ' + n + ' runs for each timing error');
const lost = routeHearts(ctx);
if (lost) {
  ctx.warn = 'Warning: the solver\'s way through, played with no error at all, loses ' + lost + (lost === 1 ? ' heart' : ' hearts') + ' here, so every run starts that far behind.';
  console.log('\n' + ctx.warn + ' (see issue #27)');
}
const sets = sigmas.map((sigma) => {
  const runs = [];
  for (let k = 0; k < n; k++) runs.push(play(ctx, sigma, k));
  const s = summarize(runs);
  console.log('\nOff by ' + sigma + ' frames (' + Math.round(sigma * 1000 / 60) + ' ms): won ' + s.wins + ' of ' + n + ' (' + s.winPct.toFixed(1) + '%, 95%: ' + s.lo.toFixed(1) + ' to ' + s.hi.toFixed(1) + ')' +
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
