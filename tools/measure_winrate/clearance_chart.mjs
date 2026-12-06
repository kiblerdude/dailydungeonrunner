// The charts of clearance.mjs: how much room each stretch of a dungeon has. chart() is one dungeon; compareChart() is before
// and after (both lines on one axis, and under it how much each stretch changed). Up is more room (easier), down is less
// (harder); the median stretch is the middle of the axis; colour goes red at the bottom to green at the top.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const P = require('../../src/physics.js');
const W = 960, M = { l: 64, r: 20, t: 58, b: 48 };
const SAME_MS = 10;                                      // a change smaller than this (about 3 px) isn't called a change

const attrs = (a) => (a ? Object.entries(a).map(([k, v]) => ' ' + k + '="' + v + '"').join('') : '');
const text = (x, y, s, a) => '<text x="' + x + '" y="' + y + '"' + attrs(Object.assign({ 'font-size': 12 }, a)) + '>' + s + '</text>';
const line = (x1, y1, x2, y2, a) => '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '"' + attrs(a) + '/>';
const svgOf = (H, inner) => '<svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" style="display:block;max-width:100%;height:auto;margin-bottom:12px">' + inner + '</svg>';
const page = (date, body) => '<!DOCTYPE html><meta charset="utf-8"><title>Room ' + date + '</title><body style="font-family:sans-serif;margin:16px">' + body + '</body>';

// the axis: ms of room, with the median of `base` in the middle and the most room (the cap) at the top
function axis(rows, base, maxpad, H) {
  const n = rows.length, plotH = H - M.t - M.b, bw = (W - M.l - M.r) / n;
  const capMs = Math.max(...rows.map((r) => maxpad / P.speedAt(P.PX + P.RUN * (r.i + 0.5) / n) * 1000));
  const val = (r) => (r.atLeast ? capMs : r.ms), sorted = base.map(val).sort((p, q) => p - q);
  const med = (sorted[(n - 1) >> 1] + sorted[n >> 1]) / 2;
  const f = (v) => (v <= med ? 0.5 * v / med : 0.5 + 0.5 * (v - med) / Math.max(1e-9, capMs - med));
  return { n, plotH, bw, capMs, med, val, bottom: M.t + plotH, medY: M.t + plotH / 2,
           y: (v) => M.t + (1 - f(v)) * plotH, x: (i) => M.l + (i + 0.5) * bw,
           back: (g) => (g <= 0.5 ? 2 * g * med : med + (2 * g - 1) * (capMs - med)), px: (p) => M.l + p * (W - M.l - M.r) };
}

// what both charts share: the gradient, the ticks, the median line, where the big ones stand, the labels
function frame(A, H, title, sub, L0, medLabel) {
  let s = '<defs><linearGradient id="room" gradientUnits="userSpaceOnUse" x1="0" y1="' + A.bottom + '" x2="0" y2="' + M.t + '">' +
    '<stop offset="0" stop-color="#dc2626"/><stop offset="0.5" stop-color="#eab308"/><stop offset="1" stop-color="#16a34a"/></linearGradient></defs>' +
    text(M.l, 20, title, { 'font-size': 15, 'font-weight': 'bold' }) + text(M.l, 38, sub, { 'font-size': 11, fill: '#444' });
  for (let k = 0; k <= 4; k++) s += line(M.l, M.t + A.plotH * k / 4, W - M.r, M.t + A.plotH * k / 4, { stroke: '#e5e7eb' }) + text(M.l - 8, M.t + A.plotH * k / 4 + 4, Math.round(A.back(1 - k / 4)), { 'text-anchor': 'end' });
  s += line(M.l, A.medY, W - M.r, A.medY, { stroke: '#475569', 'stroke-dasharray': '5 4' }) + text(W - M.r - 4, A.medY - 5, medLabel + ' ' + Math.round(A.med) + ' ms', { 'text-anchor': 'end', fill: '#475569' });
  L0.items.filter((o) => ['troll', 'demon', 'lich', 'boss'].includes(o.k)).forEach((o) => {
    const p = A.px(Math.max(0, Math.min(1, (o.x - P.PX) / P.RUN)));
    s += line(p, M.t, p, A.bottom, { stroke: '#6b7280', 'stroke-dasharray': '3 4' }) + text(p + 3, A.bottom - 5, (o.k === 'boss' ? 'dragon' : o.k) + ' (not padded)', { 'font-size': 11, fill: '#6b7280' });
  });
  return s + text(M.l + (W - M.l - M.r) / 2, H - 8, 'how far through the dungeon (%, the start of each slice)', { 'text-anchor': 'middle', 'font-size': 13 }) +
    '<text transform="translate(14,' + (M.t + A.plotH / 2) + ') rotate(-90)" text-anchor="middle" font-size="13">room each side, ms (up: more room)</text>';
}

const pts = (A, rows) => rows.map((r) => A.x(r.i).toFixed(1) + ',' + A.y(A.val(r)).toFixed(1));
// the line, flat out to the edges of the plot
const lineD = (A, rows) => 'M' + M.l + ',' + A.y(A.val(rows[0])).toFixed(1) + 'L' + pts(A, rows).join('L') + 'L' + (W - M.r) + ',' + A.y(A.val(rows[rows.length - 1])).toFixed(1);
const label = (r) => (r.atLeast ? '&gt;=' : '') + Math.round(r.ms);

export function chart(date, rows, L0, maxpad) {
  const H = 460, A = axis(rows, rows, maxpad, H), grad = 'url(#room)';
  let s = frame(A, H, 'Dungeon ' + date + ': how much room the best possible player has, stretch by stretch',
    'Up is easier, down is harder; the dashed line is the median stretch. Each stretch: its hazards made bigger until the solver finds no way through, in ms each side.', L0, 'median');
  rows.forEach((r) => {                                    // faint bars, out of the median line
    s += '<rect x="' + (M.l + r.i * A.bw + 3) + '" y="' + Math.min(A.y(A.val(r)), A.medY) + '" width="' + (A.bw - 6) + '" height="' + Math.abs(A.y(A.val(r)) - A.medY) +
      '" fill="' + (r.count ? grad : '#cbd5e1') + '" fill-opacity="0.22"/>';
  });
  // the area between the line and the median, so what is above it (easier than the median) and below it (harder) both show
  s += '<path d="M' + M.l + ',' + A.medY + 'L' + lineD(A, rows).slice(1) + 'L' + (W - M.r) + ',' + A.medY + 'Z" fill="' + grad + '" fill-opacity="0.4"/>' +
    '<path d="' + lineD(A, rows) + '" fill="none" stroke="' + grad + '" stroke-width="3" stroke-linejoin="round"/>';
  rows.forEach((r) => {
    s += '<circle cx="' + A.x(r.i) + '" cy="' + A.y(A.val(r)) + '" r="4" fill="#fff" stroke="' + grad + '" stroke-width="2"/>' +
      text(A.x(r.i), A.y(A.val(r)) - 9, label(r), { 'text-anchor': 'middle', 'font-size': 11 }) + text(A.x(r.i), H - M.b + 16, r.from, { 'text-anchor': 'middle', 'font-size': 11 });
  });
  return page(date, svgOf(H, s));
}

// the change of a stretch's room, in ms: more is easier
export const delta = (b, a) => a.ms - b.ms;

export function compareChart(date, before, after, L0, maxpad) {
  const H = 460, A = axis(after, before, maxpad, H), grad = 'url(#room)', n = A.n;
  let s = frame(A, H, 'Dungeon ' + date + ': room each stretch has, before and after',
    'Grey: before. Coloured: after. Green between the lines: easier now; red: harder now. The dashed line is the median stretch before.', L0, 'median before');
  for (let i = 0; i + 1 < n; i++) {                        // between the two lines, green where it got easier and red where harder
    const d = delta(before[i], after[i]) + delta(before[i + 1], after[i + 1]);
    s += '<path d="M' + A.x(i) + ',' + A.y(A.val(before[i])) + 'L' + A.x(i + 1) + ',' + A.y(A.val(before[i + 1])) + 'L' + A.x(i + 1) + ',' + A.y(A.val(after[i + 1])) + 'L' + A.x(i) + ',' + A.y(A.val(after[i])) +
      'Z" fill="' + (d >= 0 ? '#16a34a' : '#dc2626') + '" fill-opacity="0.35"/>';
  }
  s += '<path d="' + lineD(A, before) + '" fill="none" stroke="#64748b" stroke-width="2" stroke-dasharray="2 3"/>' +
    '<path d="' + lineD(A, after) + '" fill="none" stroke="' + grad + '" stroke-width="3" stroke-linejoin="round"/>';
  after.forEach((r, i) => {
    s += '<circle cx="' + A.x(i) + '" cy="' + A.y(A.val(r)) + '" r="4" fill="#fff" stroke="' + grad + '" stroke-width="2"/>' + text(A.x(i), H - M.b + 16, r.from, { 'text-anchor': 'middle', 'font-size': 11 });
  });
  // under it: how much each stretch changed
  const H2 = 240, T2 = 36, B2 = 40, ph = H2 - T2 - B2, big = Math.max(30, ...after.map((r, i) => Math.abs(delta(before[i], r)))), mid = T2 + ph / 2, ys = (d) => mid - (d / big) * (ph / 2);
  let d2 = text(M.l, 20, 'How much each stretch changed (ms each side): up is more room, easier', { 'font-size': 15, 'font-weight': 'bold' }) + line(M.l, mid, W - M.r, mid, { stroke: '#475569' }) +
    text(M.l - 8, mid + 4, 0, { 'text-anchor': 'end' }) + text(M.l - 8, T2 + 4, '+' + Math.round(big), { 'text-anchor': 'end' }) + text(M.l - 8, T2 + ph + 4, -Math.round(big), { 'text-anchor': 'end' });
  after.forEach((r, i) => {
    const d = delta(before[i], r), same = Math.abs(d) < SAME_MS, x = M.l + i * A.bw + 3;
    d2 += '<rect x="' + x + '" y="' + Math.min(ys(d), mid) + '" width="' + (A.bw - 6) + '" height="' + Math.abs(ys(d) - mid) + '" fill="' + (same ? '#cbd5e1' : d > 0 ? '#16a34a' : '#dc2626') + '"/>' +
      text(x + (A.bw - 6) / 2, d >= 0 ? ys(d) - 4 : ys(d) + 13, (d > 0 ? '+' : '') + Math.round(d), { 'text-anchor': 'middle', 'font-size': 11 }) + text(x + (A.bw - 6) / 2, H2 - 14, r.from, { 'text-anchor': 'middle', 'font-size': 11 });
  });
  return page(date, svgOf(H, s) + svgOf(H2, d2));
}
