/*
 * The day's numbers, and The Book of Souls: every day's, a month at a time.
 *
 * A day's row (api/store.js) is kept 400 days. Once a day is over the daily job writes its page in the Book for good
 * (keep): a summary of a hundred-odd bytes in its month's row (book#YYYY-MM), so a month is one read however long the
 * game has run. The month api (month) reads that row, and works out from the day's own row any day not in it yet
 * (today, and a day the job hasn't written).
 * Shared by the api (api/core.js) and the daily job (lambda/daily/index.js).
 */
'use strict';
var G = require('../src/generate.js');

var FIRST = '2026-12-01';             // the first dungeon

// a day's row: plays, sum, wins and hist (runs at each percent, 0 to 100), which gives the best, the worst and the
// median. Days from before the hist was kept have best and worst of their own, and no median. got: the runs that got
// each item, by its index in the level's loot (src/rules.js), for the day's numbers only, never the Book.
function summary(date, row) {
  row = row || {};
  var plays = +row.plays || 0, hist = row.hist || {}, seen = 0, lo = null, hi = null, p;
  for (p = 0; p <= 100; p++) if (hist[p]) { seen += hist[p]; if (lo == null) lo = p; hi = p; }
  var best = Math.max(hi == null ? -1 : hi, row.best == null ? -1 : +row.best);
  var worst = Math.min(lo == null ? 101 : lo, row.worst == null ? 101 : +row.worst);
  return { date: date, plays: plays, escaped: +row.wins || 0, best: plays ? best : 0, worst: plays ? worst : 0,
           average: plays ? Math.round((+row.sum || 0) / plays) : 0, median: plays && seen === plays ? median(hist, plays) : null,
           tough: tough(row.lost), got: Object.assign({}, row.got) };
}
// the toughest spots: the three places the most hearts are lost. A spot is a percent and the one each side of it (a
// trap at 37% takes hearts at 36 and 38 too), the next spot at least 3 away, centered where hearts were lost. Only
// once 10 hearts have been lost.
var TOUGH_MIN = 10;
function tough(lost) {
  lost = lost || {};
  var n = function (p) { return +lost[p] || 0; }, total = 0, p;
  for (p = 0; p <= 100; p++) total += n(p);
  if (total < TOUGH_MIN) return [];
  var out = [];
  while (out.length < 3) {
    var at = -1, most = 0;
    for (p = 0; p <= 100; p++) {
      if (out.some(function (o) { return Math.abs(o.at - p) < 3; }) || !n(p)) continue;
      var c = n(p - 1) + n(p) + n(p + 1);
      if (c > most) { most = c; at = p; }
    }
    if (at < 0) break;
    out.push({ at: at, lost: most });
  }
  return out;
}
// the middle run's percent (the two middle runs' average when there's an even number of them, rounded)
function median(hist, n) {
  var at = function (k) { for (var p = 0, c = 0; p <= 100; p++) { c += hist[p] || 0; if (c > k) return p; } return 100; };
  return n % 2 ? at((n - 1) / 2) : Math.round((at(n / 2 - 1) + at(n / 2)) / 2);
}

/* ---------- The Book of Souls ---------- */
// a day's page: its dungeon, its level and its numbers (the champion is read from the Hall, which keeps it for good)
function page(date, row, meta) {
  var s = summary(date, row);
  delete s.date;
  delete s.got;                                                // the items got stay in the day's row
  s.num = G.dungeonNumber(date);
  s.level = meta ? meta.level : null;
  return s;
}
// a month's days that have had a dungeon, up to today
function days(month, today) {
  var out = [], d = new Date(month + '-01T12:00:00Z');
  for (; d.toISOString().slice(0, 7) === month; d.setUTCDate(d.getUTCDate() + 1)) {
    var date = d.toISOString().slice(0, 10);
    if (date >= FIRST && date <= today) out.push(date);
  }
  return out;
}
function monthOf(date) { return date.slice(0, 7); }
function firstMonth() { return monthOf(FIRST); }

// a month for the Book: what's written, the rest worked out from the days' own rows; today is still being played
async function month(store, m, today) {
  var all = days(m, today), written = await store.book(m), champs = await store.monthChampions(m);
  var missing = all.filter(function (d) { return !written[d] || d >= today; });
  var rows = missing.length ? await store.many(missing) : {};
  var out = {};
  all.forEach(function (d) {
    var p = written[d] && d < today ? written[d] : page(d, rows[d] && rows[d].row, rows[d] && rows[d].meta);
    if (d >= today) p.today = true;
    var c = champs[d];
    p.champion = c ? { name: c.name, at: c.at, replay: !!c.replay } : null;
    out[d] = p;
  });
  return out;
}
// the daily job: write every finished day of this month and last month that isn't in the Book yet (the first run
// fills it in from the start, and a missed run is made up the next day). A day's row is gone after 400 days, so a
// day is written only while it's there.
async function keep(store, today) {
  var months = [monthOf(today)], prev = new Date(today.slice(0, 7) + '-01T12:00:00Z');
  prev.setUTCMonth(prev.getUTCMonth() - 1);
  if (monthOf(prev.toISOString()) >= firstMonth()) months.unshift(monthOf(prev.toISOString()));
  var wrote = [];
  for (var i = 0; i < months.length; i++) {
    var written = await store.book(months[i]);
    var todo = days(months[i], today).filter(function (d) { return d < today && !written[d]; });
    if (!todo.length) continue;
    var rows = await store.many(todo);
    for (var j = 0; j < todo.length; j++) {
      var r = rows[todo[j]] || {};
      await store.putBook(todo[j], page(todo[j], r.row, r.meta));
      wrote.push(todo[j]);
    }
  }
  return wrote;
}

module.exports = { summary: summary, tough: tough, median: median, page: page, days: days, month: month, keep: keep,
                   firstMonth: firstMonth, FIRST: FIRST };
