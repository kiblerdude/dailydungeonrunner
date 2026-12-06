// How tight is the game for a real player? Takes the jumps you pressed in a dev build (see README.md) and measures
//   - the safe window of each jump: how many milliseconds earlier or later it could have been, the rest of your run
//     the same, without losing more hearts or getting less far
//   - how often your run would still have come out the same with timing noise on every jump
// and does the same for the solver's way through the same stretch, to put the two side by side.
//   node tools/measure_winrate/human.mjs mine.json [--day dist/day.json | --date YYYY-MM-DD] [--trials 300]
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { gauss } from './simulate.mjs';

const require = createRequire(import.meta.url);
const G = require('../../src/generate.js'), P = require('../../src/physics.js'), makeRules = require('../../src/rules.js');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const mine = JSON.parse(readFileSync(process.argv[2], 'utf8'));          // { presses: [frames], frames: how long the run was }
const trials = +arg('trials', 300), WIN = 20, MS = 1000 * P.DT;           // WIN: how far a jump is tried either side

// the day the page played: dist/day.json (what tools/render.mjs rendered) says its date, level and salt
const dayFile = arg('day', 'dist/day.json');
const day = existsSync(dayFile) && !arg('date', null) ? JSON.parse(readFileSync(dayFile, 'utf8')) : { date: arg('date', G.gameDate(Date.now())) };
const D = G.day(day.date, { level: day.level, salt: day.salt, path: true }), rules = makeRules(P), L = rules.level(D);

// the run as far as `frames`: where it got to and the hearts it cost
function run(presses, frames) {
  const set = new Set(presses), R = rules.newRun(L);
  for (let f = 0; f < frames && !R.over; f++) rules.step(L, R, set.has(R.f));
  return { hits: R.hits, end: rules.progress(L, R) };
}
const ranks = (xs, q) => xs[Math.min(xs.length - 1, Math.floor(q * xs.length))];

// one player's jumps, as far as `frames`: windows and noise
function study(presses, frames) {
  const base = run(presses, frames), same = (r) => r.end >= base.end - 1e-9 && r.hits <= base.hits;
  const at = (i, d) => same(run(presses.map((f, j) => (j === i ? f + d : f)), frames));
  const widths = presses.map((f, i) => {
    let lo = 0, hi = 0;
    while (lo > -WIN && at(i, lo - 1)) lo--;
    while (hi < WIN && at(i, hi + 1)) hi++;
    return (hi - lo + 1) * MS;
  }).sort((a, b) => a - b);
  const survive = [25, 50, 100, 150].map((sigma) => {
    let ok = 0;
    for (let k = 0; k < trials; k++) if (same(run(presses.map((f, j) => Math.max(0, Math.round(f + sigma / MS * gauss(k, j)))), frames))) ok++;
    return 100 * ok / trials;
  });
  return { jumps: presses.length, reached: base.end, lost: base.hits, widths, survive };
}

const frames = mine.frames, you = study(mine.presses, frames), solver = study(D.path.filter((f) => f < frames), frames);
const row = (name, a, b, fmt) => console.log(name.padEnd(46) + String(fmt(a)).padStart(8) + String(fmt(b)).padStart(10));
console.log('Dungeon ' + day.date + ', your run of ' + frames + ' frames (' + (frames * MS / 1000).toFixed(1) + ' s), the solver\'s route over the same stretch\n');
console.log(''.padEnd(46) + 'you'.padStart(8) + 'solver'.padStart(10));
row('got through (% of the dungeon)', you, solver, (s) => Math.round(100 * s.reached));
row('hearts lost on the way', you, solver, (s) => s.lost);
row('jumps pressed', you, solver, (s) => s.jumps);
row('safe window per jump, median (ms)', you, solver, (s) => Math.round(ranks(s.widths, 0.5)));
row('safe window, the tightest tenth of jumps (ms)', you, solver, (s) => Math.round(ranks(s.widths, 0.1)));
row('jumps with a window under 100 ms', you, solver, (s) => s.widths.filter((w) => w < 100).length);
row('jumps with a window under 50 ms', you, solver, (s) => s.widths.filter((w) => w < 50).length);
console.log('\nHow often the run comes out as good with timing noise on every jump (normal, early and late):');
[25, 50, 100, 150].forEach((sg, i) => row('  noise of ' + sg + ' ms', you, solver, (s) => s.survive[i].toFixed(0) + '%'));
console.log('\n(Windows are measured with all the other jumps held where they were, and stop at ' + Math.round(WIN * MS) + ' ms each way.)');
if (you.lost >= rules.COUNTS) console.log('Note: your run ended in a death at ' + Math.round(100 * you.reached) + '%, so the windows above only describe the stretch you got through.');
