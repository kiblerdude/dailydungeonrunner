/*
 * A day's report, once the day is over: where its runs went down and lost their hearts, how far they got past each
 * boss, how many picked up each item, and how much room each jump has.
 *
 * Most of it is the day's own row (api/store.js: the runs at each percent, the hearts lost at each, the runs that got
 * each item). The rest is the dungeon's: where each thing is, and the room each jump of the solver's clean way through
 * has (RULES.windows: about 15 seconds of replays, too long for the api), worked out once by the daily job for each day
 * that's over and kept for good in its own row (report#YYYY-MM-DD, a few KB). A day the job hasn't reached yet has a
 * report without them. The finished report goes in the site bucket as a file (publish), so reading one is no api call.
 * Shared by the api (api/core.js) and the daily job (lambda/daily/index.js).
 */
'use strict';
var E = require('../src/physics.js');
var RULES = require('../src/rules.js')(E);
var G = require('../src/generate.js');
var BOOK = require('./book.js');

// what a heart can be lost to, by the short name the page knows it by
var DANGER = { pit: 1, crate: 1, barrel: 1, planks: 1, spikes: 1, flame: 1, bat: 1, beam: 1, foe: 1, troll: 1, demon: 1, lich: 1, boss: 1 };

// where a thing is, as a share of the run in tenths of a percent (0 to 1000): where the hero reaches it
function at(x) { return Math.max(0, Math.min(1000, Math.round((x - E.PX) / E.RUN * 1000))); }

// the dungeon's part of the report: worked out from the day's level and salt, as the daily job built it
function layout(date, level, salt) {
  var D = G.day(date, { level: level, salt: salt, path: true }), L = RULES.level(D);
  var things = {}, bosses = [];
  L.items.forEach(function (o) {
    if (!DANGER[o.k]) return;
    // the beasts of the zones from Dec 14, 2026 that are a jet or a beam to the rules go by their own names
    var name = o.k === 'foe' ? o.kind || 'skeleton' : o.k === 'flame' && /^(pendulum|bolt|sentry)$/.test(o.kind) ? o.kind : o.k === 'beam' && o.low != null ? 'vine' : o.k;
    (things[name] = things[name] || []).push(at(o.x));
    if (o.k === 'troll' || o.k === 'demon' || o.k === 'lich' || o.k === 'boss') bosses.push({ k: o.k, at: at(o.x) });
  });
  if (L.arrows.length) things.arrow = L.arrows.map(function (a) { return at(a.x0); });
  var loot = RULES.loot(L).map(function (o) { return { p: o.k === 'bag' ? 'bag' : o.p, at: at(o.x) }; });
  var w = D.path && D.path.length ? RULES.windows(L, D.path) : null;
  // a jump: where it is, and how many frames it can come early and late and still get through clean
  var jumps = w ? w.map(function (j) { return [Math.round(j.at * 1000), j.early, j.late]; }) : null;
  return { v: 1, things: things, bosses: bosses, loot: loot, jumps: jumps, ms: 1000 * E.DT };
}

// the daily job: the reports of the last days that are over that don't have their dungeon's part yet, newest first,
// for as long as it has. A day is started only if it should be done by `until`: as long as the slowest day so far
// took, with some to spare, and before the first one, GUESS (on the Lambda a day took about 2 minutes, at 1024 MB).
var BACK_DAYS = 45, GUESS = 150e3, SPARE = 1.25;
async function keep(store, today, until) {
  var dates = [], d = new Date(today + 'T12:00:00Z'), wrote = [];
  for (var i = 1; i <= BACK_DAYS; i++) {
    d.setUTCDate(d.getUTCDate() - 1);
    var date = d.toISOString().slice(0, 10);
    if (date < BOOK.FIRST) break;
    dates.push(date);
  }
  var have = await store.reports(dates), todo = dates.filter(function (x) { return !have[x]; });
  if (!todo.length) return wrote;
  var rows = await store.many(todo);
  var slowest = GUESS;
  for (var j = 0; j < todo.length && Date.now() + slowest * SPARE < until; j++) {
    var meta = rows[todo[j]] && rows[todo[j]].meta;
    if (!meta) continue;                                   // a day the job never built: nothing to replay
    var t = Date.now();
    await store.putReport(todo[j], layout(todo[j], meta.level, meta.salt));
    slowest = Math.max(slowest === GUESS ? 0 : slowest, Date.now() - t);
    console.log('report ' + todo[j] + ': ' + Math.round((Date.now() - t) / 1000) + 's');
    wrote.push(todo[j]);
  }
  return wrote;
}

// the report the api answers: the day's numbers and its row's counts, its champion, and the dungeon's part if kept
async function report(store, date) {
  var rows = await store.many([date]), r = rows[date] || {}, row = r.row || {}, meta = r.meta;
  var s = BOOK.summary(date, row), champ = await store.champion(date), kept = await store.report(date);
  return {
    date: date, num: G.dungeonNumber(date), level: meta ? meta.level : null,
    plays: s.plays, escaped: s.escaped, average: s.average, median: s.median, best: s.best, worst: s.worst, tough: s.tough,
    hist: row.hist || {}, lost: row.lost || {}, got: row.got || {},
    champion: champ ? { name: champ.name, at: champ.at, gold: champ.gold, hits: champ.hits, replay: !!champ.replay } : null,
    dungeon: kept
  };
}

// The reports as files: the daily job writes each finished day's report to the site bucket (reports/YYYY-MM-DD.json),
// served by CloudFront like the page, so reading one costs no api call (the page asks /api/report only for a day that
// has no file yet). A day still takes late runs for a couple of days after it's over (api/core.js: allowedDates), so
// the last RECENT days are written again every morning; so is a day whose dungeon part was just worked out (fresh), and
// any day in the last BACK_DAYS without a file. io: has(key) -> bool, put(key, json).
var RECENT = 3;
function fileKey(date) { return 'reports/' + date + '.json'; }
async function publish(store, today, fresh, io) {
  var d = new Date(today + 'T12:00:00Z'), wrote = [];
  for (var i = 1; i <= BACK_DAYS; i++) {
    d.setUTCDate(d.getUTCDate() - 1);
    var date = d.toISOString().slice(0, 10);
    if (date < BOOK.FIRST) break;
    if (i > RECENT && (fresh || []).indexOf(date) < 0 && await io.has(fileKey(date))) continue;
    await io.put(fileKey(date), JSON.stringify(await report(store, date)));
    wrote.push(date);
  }
  return wrote;
}

module.exports = { layout: layout, keep: keep, report: report, publish: publish, fileKey: fileKey, DANGER: DANGER };
