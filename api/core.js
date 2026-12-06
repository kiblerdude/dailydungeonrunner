/*
 * Daily Dungeon Runner's api: what it answers, the checks, and the replays. Shared by the Lambda (api/index.js, its
 * store in DynamoDB) and the local dev server (tools/dev_server.mjs, a store in memory).
 *
 *   POST /api/results {date, percent, won, lost}  every run, counted into the day's totals (nobody named or kept);
 *                                             lost: the percent each heart was lost at, for the toughest spots
 *   GET  /api/stats?date=                     the day's totals, and the toughest spots (where the most hearts are lost)
 *   POST /api/start {date}                    a run's ticket: when it started, signed (nothing about the player)
 *   POST /api/runs {date, name, presses, ticket}  a named escape: replayed here, so it escaped if it really did, and
 *                                             only if its ticket says it took about as long as the run is. The day's
 *                                             first escape is etched in the Hall of Champions for good (nobody after
 *                                             it), and makes every later dungeon harder. Nothing else is kept.
 *   GET  /api/champion?date=                  the day's champion, if anybody has escaped (also /api/board, for pages
 *                                             from before the day's board was taken out, with an empty board)
 *   GET  /api/hall                            the Hall of Champions and the level the game is at
 *
 * A store has: secret(), add(result), get(date), getDay(date), putDay(date, {level, salt}), beaten(), markBeaten(date),
 * hall(), champion(date), etch(entry) -> {etched, champion}.
 */
'use strict';
var E = require('../src/physics.js');
var RULES = require('../src/rules.js')(E);
var G = require('../src/generate.js');
var names = require('./names.js');
var crypto = require('crypto');

var DATE = /^\d{4}-\d\d-\d\d$/;
var MAX_PRESSES = 4000, MAX_FRAMES = Math.ceil((E.RUN_SECS + 20) / E.DT);

// A dungeon's date is the New York date at 4 AM; any of the last three UTC dates covers it (and a run started just
// before the turn over), without a time zone database.
function allowedDates(now) {
  var t = now == null ? Date.now() : now, out = {};
  for (var d = 0; d < 3; d++) out[new Date(t - d * 864e5).toISOString().slice(0, 10)] = true;
  return out;
}
function validDate(date, now) { return typeof date === 'string' && DATE.test(date) && !!allowedDates(now)[date]; }

/* ---------- a run's ticket: when it started, signed, so an escape can't be worked out and sent in a second ---------- */
// An escape is etched only if its ticket was given out at least about as long ago as the run took to play (85% of it,
// less 2s, for a slow start). A program can still play, but it has to play it out like everybody else.
var TICKET_FROM = '2026-12-07';       // dungeons from this day on; pages already open on earlier days had no tickets
function sign(secret, date, at) { return crypto.createHmac('sha256', secret).update(date + '.' + at).digest('base64url').slice(0, 24); }
async function ticket(store, date, now) {
  var at = Math.floor((now == null ? Date.now() : now) / 1000);
  return at + '.' + sign(await store.secret(), date, at);
}
// why a ticket won't do, or '' if it will
async function ticketWhy(store, t, date, frames, now) {
  var m = /^(\d{9,11})\.([A-Za-z0-9_-]{24})$/.exec(typeof t === 'string' ? t : '');
  if (!m) return 'no ticket';
  var want = Buffer.from(sign(await store.secret(), date, m[1])), got = Buffer.from(m[2]);
  if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return 'not ours';
  var took = (now == null ? Date.now() : now) / 1000 - +m[1];
  if (took < -5 || took > 3 * 86400) return 'stale';
  if (took < frames * E.DT * 0.85 - 2) return 'too quick';
  return '';
}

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
  return { date: date, percent: percent, won: won, lost: parseLost(data.lost, percent, won) };
}
// where a run lost its hearts: a percent a heart, in order, none past where the run ended; all three on a run that
// didn't escape, fewer on one that did. Anything else (or a page from before, with none) counts the run without them.
var HEARTS = 3;
function parseLost(list, percent, won) {
  if (!Array.isArray(list) || list.length > HEARTS || (won ? list.length >= HEARTS : list.length !== HEARTS)) return [];
  for (var i = 0; i < list.length; i++) {
    var p = list[i];
    if (typeof p !== 'number' || p !== Math.floor(p) || p < 0 || p > percent || (i && p < list[i - 1])) return [];
  }
  return list.slice();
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
           average: plays ? Math.round((+row.sum || 0) / plays) : 0, median: plays && seen === plays ? median(hist, plays) : null,
           tough: tough(row.lost) };
}
// the toughest spots: the three places the most hearts are lost. A spot is a percent and the one each side of it (a
// trap at 37% takes hearts at 36 and 38 too), the next spot at least 3 away, centered where hearts were lost. Only once 10 hearts have been lost.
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
  // only an escape is kept, and only the day's first: it's etched (a run that didn't escape is answered, not kept)
  var etched = false, champion = null;
  if (r.won && data.date >= TICKET_FROM) {
    var why = await ticketWhy(store, data.ticket, data.date, r.frames, now);
    if (why) return [400, { error: 'ticket', why: why }];
  }
  if (r.won) {
    var got = await store.etch({ name: name.name, date: data.date, num: L.num, level: L.level, gold: r.gold, hits: r.hits, at: at });
    etched = got.etched; champion = got.champion;
    await store.markBeaten(data.date);              // a set: the same day twice is once (and mends a day etched but not marked)
  } else champion = await store.champion(data.date);
  // rank, board and size: for pages from before the board was taken out
  return [200, { date: data.date, name: name.name, run: { percent: r.percent, won: r.won, gold: r.gold, hits: r.hits },
                 etched: etched, champion: brief(champion), rank: 0, board: [], size: 0 }];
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
    if (method === 'POST' && path === '/api/start') {
      var st;
      try { st = JSON.parse(body || ''); } catch (e) { st = null; }
      if (!st || !validDate(st.date, now)) return [400, { error: 'no such day' }];
      return [200, { ticket: await ticket(store, st.date, now) }];
    }
    if (method === 'POST' && path === '/api/runs') {
      var data;
      try { data = JSON.parse(body || ''); } catch (e) { return [400, { error: 'not a run' }]; }
      return await submit(store, data, now);
    }
    if (method === 'GET' && (path === '/api/champion' || path === '/api/board')) {
      if (!validDate((query || {}).date, now)) return [400, { error: 'no such day' }];
      var c = brief(await store.champion(query.date));
      return [200, path === '/api/board' ? { date: query.date, board: [], size: 0, champion: c } : { date: query.date, champion: c }];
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

module.exports = { handle: handle, levelFor: levelFor, parseResult: parseResult, summary: summary, tough: tough, validDate: validDate };
