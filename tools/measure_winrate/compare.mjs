// Before and after: save a set of runs, load it later, and say what changed in plain numbers.
//   hearts: the average hearts left, taken across the whole dungeon (the area under the average line / its length)
//   reach: the average share of the dungeon a run gets through (a win is 100%)
// A change is called real ("beyond noise") when it is more than about two standard errors; otherwise it may be luck.
import { readFileSync, writeFileSync } from 'node:fs';
import { heartsAt, summarize } from './simulate.mjs';

const KEYS = ['date', 'runs', 'sigmas'];                 // what has to be the same for two sets of runs to be compared

export function save(file, meta, sets) {
  writeFileSync(file, JSON.stringify({ meta, sets: sets.map((s) => ({ sigma: s.sigma, runs: s.runs })) }));
}

export function load(file, meta) {
  const d = JSON.parse(readFileSync(file, 'utf8'));
  for (const k of KEYS) if (JSON.stringify(d.meta[k]) !== JSON.stringify(meta[k])) throw new Error('Not comparable: ' + k + ' was ' + JSON.stringify(d.meta[k]) + ' in ' + file + ' and is ' + JSON.stringify(meta[k]) + ' now.');
  return d.sets.map((s) => ({ sigma: s.sigma, runs: s.runs, stats: summarize(s.runs), max: d.meta.hearts }));
}

const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const variance = (xs) => { const m = mean(xs); return xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1); };
const hearts = (run, max) => { let s = 0; for (let b = 0; b <= 100; b++) s += heartsAt(run, b / 100, max); return s / 101; };
const reach = (run) => (run.won ? 1 : run.end);

// the change from a set of runs to another, with how many standard errors it is
function change(before, after) {
  const d = mean(after) - mean(before), se = Math.sqrt(variance(before) / before.length + variance(after) / after.length);
  return { d, real: se > 0 && Math.abs(d / se) > 1.96, se };
}

// each side counts its hearts against its own number of hearts, so a change to how many hearts there are is measured too
export function compare(before, after) {
  const w = (s) => s.runs.map((r) => (r.won ? 1 : 0)), h = (s) => s.runs.map((r) => hearts(r, s.max));
  return { win: change(w(before), w(after)), hearts: change(h(before), h(after)),
           reach: change(before.runs.map(reach), after.runs.map(reach)) };
}

// the answer to "how did this change the game?", one line for each timing error
export function sentence(before, after) {
  const c = compare(before, after), pct = (x) => (x >= 0 ? '+' : '') + (100 * x).toFixed(1);
  const tag = (x) => (x.real ? 'beyond noise' : 'within noise');
  return 'Off by ' + before.sigma + ' frames: win rate ' + before.stats.winPct.toFixed(1) + '% -> ' + after.stats.winPct.toFixed(1) + '% (' + pct(c.win.d) + ' points, ' + tag(c.win) + '); ' +
    'hearts left ' + (c.hearts.d >= 0 ? '+' : '') + c.hearts.d.toFixed(2) + ' on average, of ' + before.max + ' before and ' + after.max + ' after (' + tag(c.hearts) + '); ' +
    'gets ' + pct(c.reach.d) + ' points further (' + tag(c.reach) + ')';
}
