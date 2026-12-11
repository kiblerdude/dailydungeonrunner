// How much gold a run collects: the solver's way through (every jump on time) and simulated players with timing noise.
//   node tools/measure_winrate/gold.mjs [days, default 10] [--runs 300] [--sigma 150]
import { createRequire } from 'node:module';
import { setup, gauss } from './simulate.mjs';

const require = createRequire(import.meta.url);
const G = require('../../src/generate.js'), P = require('../../src/physics.js');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? +process.argv[i + 1] : d; };
const days = +(process.argv[2] && /^\d+$/.test(process.argv[2]) ? process.argv[2] : 10), runs = arg('runs', 300), sigma = arg('sigma', 150);
const d0 = Date.parse(G.gameDate(Date.now()) + 'T12:00:00Z');
const q = (xs, p) => xs[Math.min(xs.length - 1, Math.floor(p * xs.length))];
const all = [], best = [];
for (let i = 0; i < days; i++) {
  const ctx = setup(new Date(d0 - i * 864e5).toISOString().slice(0, 10));
  const one = (press) => { const R = ctx.rules.newRun(ctx.L); for (let n = 0; n < 20000 && !R.over; n++) ctx.rules.step(ctx.L, R, press.has(R.f)); return R.gold; };
  const full = one(new Set(ctx.path)); best.push(full);
  const golds = [];
  for (let k = 0; k < runs; k++) {
    const fr = sigma / 1000 / P.DT;
    golds.push(one(new Set(ctx.path.map((f, j) => Math.max(0, Math.round(f + fr * gauss(k, j)))))));
  }
  golds.sort((a, b) => a - b); all.push(...golds);
  console.log(ctx.date + '  escape (solver) ' + full + '  players: median ' + q(golds, 0.5) + ', 25% ' + q(golds, 0.25) + ', 75% ' + q(golds, 0.75));
}
all.sort((a, b) => a - b); best.sort((a, b) => a - b);
console.log('all days: players median ' + q(all, 0.5) + ' (25% ' + q(all, 0.25) + ', 75% ' + q(all, 0.75) + ', 90% ' + q(all, 0.9) + '), escapes median ' + q(best, 0.5));
