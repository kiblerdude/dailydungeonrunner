// The charts of the runs: one thin, see-through line each, hearts left against how far through the dungeon.
// Lines that pile up show where most runs are; the thick line is the average (a run that is down counts as 0 hearts).
// page() is the one HTML file: every timing error on one chart, then one chart each.
import { landmarks, heartsAt } from './simulate.mjs';

const W = 960, H = 440, M = { l: 56, r: 20, t: 46, b: 48 };
const COLORS = ['#0072B2', '#E69F00', '#009E73', '#D55E00', '#CC79A7', '#56B4E9', '#8c564b', '#555555'];   // one per timing error, told apart by the colour blind too
const FEW = 10;                                          // this many winners or fewer are drawn dark, so they show
const px = (p) => M.l + p * (W - M.l - M.r);
const ms = (sigma) => Math.round(sigma * 1000 / 60);

const tag = (name, attrs, inner) => '<' + name + Object.entries(attrs).map(([k, v]) => ' ' + k + '="' + v + '"').join('') + (inner == null ? '/>' : '>' + inner + '</' + name + '>');
const text = (x, y, s, attrs) => tag('text', Object.assign({ x, y, 'font-size': 12 }, attrs), s);
const vline = (x, attrs) => tag('line', Object.assign({ x1: x, x2: x, y1: M.t, y2: H - M.b }, attrs));

// a run as a path: along, and down a step at every hit; jit is a little vertical spread so lines don't sit on each other
function runPath(run, max, py, jit) {
  const pt = (p, h) => px(p).toFixed(1) + ',' + py(h + jit).toFixed(1);
  let d = 'M' + pt(0, max), h = max;
  for (const [p, lost] of run.trace.slice(1)) {
    d += 'L' + pt(p, h);
    h = max - lost;
    d += 'L' + pt(p, h);
  }
  return d + 'L' + pt(run.won ? 1 : run.end, h);
}

function meanPath(runs, max, py) {
  let d = '';
  for (let b = 0; b <= 100; b++) {
    const mean = runs.reduce((s, r) => s + heartsAt(r, b / 100, max), 0) / runs.length;
    d += (b ? 'L' : 'M') + px(b / 100).toFixed(1) + ',' + py(mean).toFixed(1);
  }
  return d;
}

// the key of the chart with every timing error: a colour for each
function key(sets) {
  const x = W - M.r - 352, row = (k) => M.t + 17 + k * 18;
  return tag('rect', { x, y: M.t + 4, width: 348, height: sets.length * 18 + 8, fill: '#fff', 'fill-opacity': 0.85, stroke: '#e5e7eb' }) +
    sets.map((s, k) => tag('line', { x1: x + 8, x2: x + 28, y1: row(k), y2: row(k), stroke: COLORS[k % COLORS.length], 'stroke-width': 3 }) +
      text(x + 34, row(k) + 4, (s.label || 'off by ' + s.sigma + ' frames (' + ms(s.sigma) + ' ms)') + ': won ' + s.stats.wins + ' of ' + s.stats.n + ' (' + s.stats.winPct.toFixed(1) + '%)')).join('');
}

// one chart. sets: [{ sigma, runs, stats }]. One set draws green and red lines and a black average; several draw
// each set in its own colour, the lines fainter.
function svg(ctx, sets, title, sub) {
  const max = Math.max(...sets.map((s) => s.max || ctx.hearts)), one = sets.length === 1, py = (h) => M.t + (1 - h / (max + 0.2)) * (H - M.t - M.b);
  const lines = [], means = [];
  sets.forEach((set, k) => {
    const hp = set.max || max, color = COLORS[k % COLORS.length], faint = one ? 0.13 : Math.max(0.03, 0.06 - sets.length * 0.004);
    set.runs.forEach((run, i) => {
      const few = run.won && set.stats.wins <= FEW;
      lines.push(tag('path', {
        d: runPath(run, hp, py, ((((i + k * 31) * 7919) % 101) / 101 - 0.5) * 0.3), fill: 'none',
        stroke: one ? (run.won ? '#16a34a' : '#dc2626') : color, 'stroke-opacity': few ? 0.75 : faint, 'stroke-width': few ? 1.8 : 1
      }));
    });
    means.push(tag('path', { d: meanPath(set.runs, hp, py), fill: 'none', stroke: one ? '#111' : color, 'stroke-width': 3 }));
  });
  const grid = [];
  for (let h = 0; h <= max; h++) {
    grid.push(tag('line', { x1: M.l, x2: W - M.r, y1: py(h), y2: py(h), stroke: '#e5e7eb' }) + text(M.l - 8, py(h) + 4, h, { 'text-anchor': 'end' }));
  }
  for (let p = 0; p <= 100; p += 10) grid.push(text(px(p / 100), H - M.b + 18, p + '%', { 'text-anchor': 'middle' }));
  const marks = landmarks(ctx).map((m) => vline(px(m.at), { stroke: '#9ca3af', 'stroke-dasharray': '3 4' }) + text(px(m.at) + 3, M.t + 11, m.name, { 'font-size': 11, fill: '#6b7280' }));
  const median = one ? sets[0].stats.medianEnd : null;
  const extra = !one ? key(sets) : median == null ? '' :
    vline(px(median), { stroke: '#111', 'stroke-width': 1.5 }) + text(px(median) + 4, H - M.b - 6, 'median death ' + Math.round(100 * median) + '%');
  return tag('svg', { width: W, height: H, viewBox: '0 0 ' + W + ' ' + H, style: 'display:block;margin-bottom:24px;width:100%;max-width:' + W + 'px;height:auto' },
    text(M.l, 20, title, { 'font-size': 15, 'font-weight': 'bold' }) + text(M.l, 37, sub, { fill: '#444' }) + (ctx.warn ? text(M.l, 51, ctx.warn, { fill: '#b91c1c' }) : '') +
    grid.join('') + marks.join('') + lines.join('') + means.join('') + extra +
    text(M.l + (W - M.l - M.r) / 2, H - 8, 'how far through the dungeon', { 'text-anchor': 'middle', 'font-size': 13 }) +
    text(0, 0, 'hearts left', { transform: 'translate(14,' + (M.t + (H - M.t - M.b) / 2) + ') rotate(-90)', 'text-anchor': 'middle', 'font-size': 13 }));
}

// before and after: for each timing error, the two charts side by side, then both on one chart. rows: [{ sigma, before, after }]
export function comparePage(ctx, rows, lines) {
  const body = rows.map((r) => {
    const t = (name) => 'Dungeon ' + ctx.date + ', ' + name + ', presses off by about ' + r.sigma + ' frames (' + ms(r.sigma) + ' ms)';
    const sub = (s) => 'Won ' + s.stats.wins + ' of ' + s.stats.n + ' (' + s.stats.winPct.toFixed(1) + '%). Black line: the average.';
    const both = [Object.assign({}, r.before, { label: 'before' }), Object.assign({}, r.after, { label: 'after' })];
    return '<div style="display:flex;gap:16px;flex-wrap:wrap">' + svg(ctx, [r.before], t('before'), sub(r.before)) + svg(ctx, [r.after], t('after'), sub(r.after)) + '</div>' +
      svg(ctx, both, t('before and after on one chart'), 'Blue: before. Orange: after. Thin lines are single runs, the thick lines their averages.');
  });
  return '<!DOCTYPE html><meta charset="utf-8"><title>Before and after ' + ctx.date + '</title><body style="font-family:sans-serif;margin:16px">' +
    '<pre style="font-size:14px">' + lines.join('\n') + '</pre>' + body.join('<hr>') + '</body>';
}

export function page(ctx, sets) {
  const n = sets[0].runs.length, title = 'Dungeon ' + ctx.date + ': ';
  const all = sets.length < 2 ? '' : svg(ctx, sets, title + 'every timing error on one chart (' + n + ' runs each)',
    'One colour for each amount the jump presses are off by. Thin lines are single runs, the thick line in the same colour is their average.');
  const each = sets.map((s) => svg(ctx, [s], title + n + ' simulated runs, presses off by about ' + s.sigma + ' frames (' + ms(s.sigma) + ' ms)',
    'Won ' + s.stats.wins + ' of ' + s.stats.n + ' (' + s.stats.winPct.toFixed(1) + '%, 95%: ' + s.stats.lo.toFixed(1) + ' to ' + s.stats.hi.toFixed(1) + '). Green: a run that won. Red: a run that went down. Black line: the average.'));
  return '<!DOCTYPE html><meta charset="utf-8"><title>Runs ' + ctx.date + '</title><body style="font-family:sans-serif;margin:16px">' + all + each.join('') + '</body>';
}
