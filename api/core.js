/*
 * Daily Dungeon Runner's api: what it answers, the checks, and the replays. Shared by the Lambda (api/index.js, its
 * store in DynamoDB) and the local dev server (tools/dev_server.mjs, a store in memory).
 *
 *   POST /api/results {date, percent, won}    every run, counted into the day's totals (nobody named or kept)
 *   GET  /api/stats?date=                     the day's totals
 *   POST /api/runs {date, name, presses}      a named run: replayed here, so what it scored is what really happened.
 *                                             The name's best of the day goes on the day's board; the day's first
 *                                             escape is etched in the Hall of Champions for good (nobody after it),
 *                                             and makes every later dungeon harder.
 *   GET  /api/board?date=                     the day's best runs, a name each, and the day's champion
 *   GET  /api/hall                            the Hall of Champions and the level the game is at
 *
 * A store has: add(result), get(date), getDay(date), putDay(date, {level, salt}), beaten(), markBeaten(date),
 * board(date), saveBoard(date, entries, version), hall(), champion(date), etch(entry) -> {etched, champion}.
 */
'use strict';
var E = require('../src/physics.js');
var RULES = require('../src/rules.js')(E);
var G = require('../src/generate.js');
var names = require('./names.js');

var DATE = /^\d{4}-\d\d-\d\d$/;
var BOARD_SIZE = 50, MAX_PRESSES = 4000, MAX_FRAMES = Math.ceil((E.RUN_SECS + 20) / E.DT);

// A dungeon's date is the New York date at 4 AM; any of the last three UTC dates covers it (and a run started just
// before the turn over), without a time zone database.
function allowedDates(now) {
  var t = now == null ? Date.now() : now, out = {};
  for (var d = 0; d < 3; d++) out[new Date(t - d * 864e5).toISOString().slice(0, 10)] = true;
  return out;
}
function validDate(date, now) { return typeof date === 'string' && DATE.test(date) && !!allowedDates(now)[date]; }

// the level a day's dungeon is built at: one for every earlier day somebody escaped
function levelFor(date, beatenDates) { return (beatenDates || []).filter(function (d) { return d < date; }).length; }

/* ---------- the day's totals (no names) ---------- */
function parseResult(body, now) {
  var data;
  try { data = JSON.parse(body || ''); } catch (e) { return null; }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  var date = data.date, percent = data.percent, won = data.won;
  if (!validDate(date, now)) return null;
  if (typeof percent !== 'number' || !isFinite(percent) || percent < 0 || percent > 100) return null;
  if (typeof won !== 'boolean') return null;
  percent = Math.round(percent);
  if (won !== (percent === 100)) return null;
  return { date: date, percent: percent, won: won };
}
// a day's row: plays, sum, wins and hist (runs at each percent, 0 to 100), which gives the best, the worst and the
// median. Days from before the hist was kept have best and worst of their own, and no median.
function summary(date, row) {
  row = row || {};
  var plays = +row.plays || 0, hist = row.hist || {}, seen = 0, lo = null, hi = null, p;
  for (p = 0; p <= 100; p++) if (hist[p]) { seen += hist[p]; if (lo == null) lo = p; hi = p; }
  var best = Math.max(hi == null ? -1 : hi, row.best == null ? -1 : +row.best);
  var worst = Math.min(lo == null ? 101 : lo, row.worst == null ? 101 : +row.worst);
  return { date: date, plays: plays, escaped: +row.wins || 0, best: plays ? best : 0, worst: plays ? worst : 0,
           average: plays ? Math.round((+row.sum || 0) / plays) : 0, median: plays && seen === plays ? median(hist, plays) : null };
}
// the middle run's percent (the two middle runs' average when there's an even number of them, rounded)
function median(hist, n) {
  var at = function (k) { for (var p = 0, c = 0; p <= 100; p++) { c += hist[p] || 0; if (c > k) return p; } return 100; };
  return n % 2 ? at((n - 1) / 2) : Math.round((at(n / 2 - 1) + at(n / 2)) / 2);
}

/* ---------- a named run, replayed ---------- */
// the level a day was played on, as the daily job built it (kept in a small cache: a replay needs it every time)
var levels = {};
async function levelOf(store, date) {
  if (levels[date]) return levels[date];
  var meta = await store.getDay(date), D;
  if (meta) D = G.day(date, { level: meta.level, salt: meta.salt });
  else {
    // not built by the daily job (the dev server, or a day from before it kept them): build it as it would have
    var level = levelFor(date, await store.beaten());
    D = G.day(date, { level: level });
    await store.putDay(date, { level: D.level, salt: D.salt });
  }
  var L = RULES.level(JSON.parse(JSON.stringify(D)));
  L.num = D.num; L.level = D.level;
  var keys = Object.keys(levels);
  if (keys.length > 4) delete levels[keys.sort()[0]];
  levels[date] = L;
  return L;
}
function parsePresses(list) {
  if (!Array.isArray(list) || list.length > MAX_PRESSES) return null;
  for (var i = 0; i < list.length; i++) {
    var f = list[i];
    if (typeof f !== 'number' || f !== Math.floor(f) || f < 0 || f >= MAX_FRAMES || (i && f <= list[i - 1])) return null;
  }
  return list;
}
// the board's order: furthest, then most gold, then fewest hits, then whoever got there first
function better(a, b) {
  if (a.percent !== b.percent) return a.percent > b.percent;
  if (a.gold !== b.gold) return a.gold > b.gold;
  if (a.hits !== b.hits) return a.hits < b.hits;
  return false;
}
function sortBoard(list) {
  return list.slice().sort(function (a, b) { return better(a, b) ? -1 : better(b, a) ? 1 : a.at < b.at ? -1 : 1; });
}
async function submit(store, data, now) {
  if (!data || typeof data !== 'object') return [400, { error: 'not a run' }];
  if (!validDate(data.date, now)) return [400, { error: 'no such day' }];
  var name = names.clean(data.name);
  if (!name.ok) return [400, { error: 'name', why: name.why }];
  var presses = parsePresses(data.presses);
  if (!presses) return [400, { error: 'not a run' }];
  var L = await levelOf(store, data.date), r = RULES.replay(L, presses);
  if (!r.over) return [400, { error: 'not a run' }];
  var at = new Date(now == null ? Date.now() : now).toISOString();
  var entry = { name: name.name, percent: r.percent, gold: r.gold, hits: r.hits, at: at };
  // the board: this name's best of the day (a few tries if two land at once)
  var board = null, saved = false;
  for (var tries = 0; tries < 4 && !saved; tries++) {
    var cur = await store.board(data.date), list = cur.entries.slice(), key = names.key(name.name), i;
    for (i = 0; i < list.length && names.key(list[i].name) !== key; i++);
    var mine = list[i];
    if (mine && !better(entry, mine)) { board = cur.entries; saved = true; break; }
    if (mine) list.splice(i, 1);
    list.push(entry);
    list = sortBoard(list).slice(0, BOARD_SIZE);
    saved = await store.saveBoard(data.date, list, cur.version);
    if (saved) board = list;
  }
  if (!saved) return [503, { error: 'busy' }];
  var etched = false, champion = null;
  if (r.won) {
    var got = await store.etch({ name: name.name, date: data.date, num: L.num, level: L.level, gold: r.gold, hits: r.hits, at: at });
    etched = got.etched; champion = got.champion;
    await store.markBeaten(data.date);              // a set: the same day twice is once (and mends a day etched but not marked)
  }
  var rank = 0;
  for (var k = 0; k < board.length; k++) if (names.key(board[k].name) === names.key(name.name)) { rank = k + 1; break; }
  return [200, { date: data.date, name: name.name, run: { percent: r.percent, won: r.won, gold: r.gold, hits: r.hits },
                 rank: rank, board: board.slice(0, 10), size: board.length, etched: etched, champion: brief(champion) }];
}

// who escaped first, for the page: the name and when
function brief(c) { return c ? { name: c.name, at: c.at } : null; }

async function handle(store, method, path, body, query, now) {
  try {
    if (method === 'POST' && path === '/api/results') {
      var r = parseResult(body, now);
      if (!r) return [400, { error: 'not a result' }];
      return [200, summary(r.date, await store.add(r))];
    }
    if (method === 'GET' && path === '/api/stats') {
      if (!validDate((query || {}).date, now)) return [400, { error: 'no such day' }];
      return [200, summary(query.date, await store.get(query.date))];
    }
    if (method === 'POST' && path === '/api/runs') {
      var data;
      try { data = JSON.parse(body || ''); } catch (e) { return [400, { error: 'not a run' }]; }
      return await submit(store, data, now);
    }
    if (method === 'GET' && path === '/api/board') {
      if (!validDate((query || {}).date, now)) return [400, { error: 'no such day' }];
      var b = await store.board(query.date), c = await store.champion(query.date);
      return [200, { date: query.date, board: b.entries.slice(0, 10), size: b.entries.length, champion: brief(c) }];
    }
    if (method === 'GET' && path === '/api/hall') {
      var hall = await store.hall(), beaten = await store.beaten();
      var today = new Date(now == null ? Date.now() : now).toISOString().slice(0, 10);
      return [200, { champions: hall.slice(-500).reverse(), total: hall.length, days: beaten.length,
                     level: levelFor(today + '~', beaten) }];
    }
    return [404, { error: 'not found' }];
  } catch (e) {
    console.error(e && e.stack || e);
    return [500, { error: 'server' }];
  }
}

module.exports = { summary: summary,  handle: handle, levelFor: levelFor, parseResult: parseResult, summary: summary, validDate: validDate,
                   sortBoard: sortBoard };
