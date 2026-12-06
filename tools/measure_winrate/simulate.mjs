// Plays simulated runs of one day's dungeon through the real rules (src/rules.js): hearts, the time you can't be hit
// after a hit, the demon and lich taking two hearts, the dragon taking all of them, pits.
// A simulated player is the solver's way through with every jump press shifted by normal noise (early or late).
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const G = require('../../src/generate.js'), P = require('../../src/physics.js'), makeRules = require('../../src/rules.js');
const MAX_FRAMES = 20000;

// the day as the page and the server get it, plus the solver's way through (frames a jump is pressed on). known: the
// salt and way through a first setup found, so another one (a worker) needn't solve the dungeon again
export function setup(date, known) {
  const D = G.day(date, known ? { salt: known.salt } : { path: true }), rules = makeRules(P), L = rules.level(D);
  if (known) D.path = known.path;
  return { date, L, rules, path: D.path, salt: D.salt, hearts: rules.COUNTS };
}

// normal noise from a seed (run, press): the same every time this is run, so two runs of the tool differ only by the game
export function gauss(a, b) {
  let t = (Math.imul(a + 1, 0x9E3779B1) ^ Math.imul(b + 1, 0x85EBCA6B)) | 0;
  const r = () => { t = (t + 0x6D2B79F5) | 0; let x = Math.imul(t ^ (t >>> 15), 1 | t); x ^= x + Math.imul(x ^ (x >>> 7), 61 | x); return (((x ^ (x >>> 14)) >>> 0) + 1) / 4294967297; };
  return Math.sqrt(-2 * Math.log(r())) * Math.cos(6.283185307 * r());
}

// one run, number k, with timing noise sigma (milliseconds, a normal spread: early and late equally; presses land on whole frames).
// Returns { won, end (how far it got, 0 to 1), trace: [[progress, hearts lost]...] at every hit }
export function play(ctx, sigma, k) {
  const frames = sigma / 1000 / P.DT;
  const { L, rules, path } = ctx;
  const press = new Set(path.map((f, j) => Math.max(0, Math.round(f + frames * gauss(k, j)))));
  const R = rules.newRun(L), trace = [[0, 0]];
  for (let n = 0; n < MAX_FRAMES && !R.over; n++) {
    const before = R.hits;
    rules.step(L, R, press.has(R.f));
    if (R.hits !== before) trace.push([rules.progress(L, R), R.hits]);
  }
  return { won: R.over === 'exit', end: rules.progress(L, R), trace };
}

// where on the way (0 to 1) the big ones stand, for the chart
export function landmarks(ctx) {
  const at = (o) => Math.max(0, Math.min(1, (o.x - P.PX) / P.RUN));
  const out = (ctx.L.minis || []).map((o) => ({ name: o.k, at: at(o) }));
  if (ctx.L.boss) out.push({ name: 'dragon', at: at(ctx.L.boss) });
  return out;
}

export const today = () => G.gameDate(Date.now());

// a run's hearts left at progress p (0 to 1): its trace until it ends, 0 after a death, what's left after a win
export function heartsAt(run, p, max) {
  if (p > run.end) return run.won ? max - run.trace[run.trace.length - 1][1] : 0;
  let lost = 0;
  for (const [q, n] of run.trace) if (q <= p) lost = n;
  return max - lost;
}

// the hearts the solver's way through costs when it is played exactly (no noise) in the real rules; it should be 0, and
// when it isn't, every simulated player starts that far behind (the solver doesn't play planks as the game does)
export const routeHearts = (ctx) => play(ctx, 0, 0).trace.slice(-1)[0][1];

// what a set of runs came to: wins with the 95% interval of the win rate (Wilson), the median death point, and the
// share of runs still going at each tenth of the way
export function summarize(runs) {
  const n = runs.length, wins = runs.filter((r) => r.won).length, p = wins / n, z = 1.96;
  const mid = (p + z * z / (2 * n)) / (1 + z * z / n), half = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / (1 + z * z / n);
  const down = runs.filter((r) => !r.won).map((r) => r.end).sort((a, b) => a - b);
  const alive = [];
  for (let b = 1; b <= 10; b++) alive.push(100 * runs.filter((r) => r.won || r.end >= b / 10).length / n);
  return { wins, n, winPct: 100 * p, lo: 100 * (mid - half), hi: 100 * (mid + half), medianEnd: down.length ? down[Math.floor(down.length / 2)] : null, alive };
}
