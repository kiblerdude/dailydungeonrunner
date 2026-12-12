/*
 * Daily Dungeon Runner's api: what it answers, the checks, and the replays. Shared by the Lambda (api/index.js, its
 * store in DynamoDB) and the local dev server (tools/dev_server.mjs, a store in memory).
 *
 *   POST /api/results {date, percent, won, lost}  every run, counted into the day's totals (nobody named or kept);
 *                                             lost: the percent each heart was lost at, for the toughest spots
 *   GET  /api/stats?date=                     the day's totals, and the toughest spots (where the most hearts are lost)
 *   POST /api/start {date}                    a run's ticket: when it started, signed (nothing about the player)
 *   POST /api/runs {date, name, presses, ticket, look}  a named escape: replayed here, so it escaped if it really did, and
 *                                             only if its ticket says it took about as long as the run is. The day's
 *                                             first escape is etched in the Hall of Champions for good (nobody after
 *                                             it), with its presses and what the hero wore (the Armory's slots), so
 *                                             it can be watched as it was, and makes every later
 *                                             dungeon harder. Nothing else is kept. A run carried on from
 *                                             checkpoints sends its tries (presses: [[...], [...]]): replayed the same
 *                                             way (src/rules.js), its stone says how many continues it took.
 *   GET  /api/champion?date=                  the day's champion, if anybody has escaped (also /api/board, for pages
 *                                             from before the day's board was taken out, with an empty board)
 *   GET  /api/hall                            the Hall of Champions and the level the game is at
 *   GET  /api/month?m=YYYY-MM                 The Book of Souls: each day of the month, its numbers and its champion
 *   GET  /api/replay?date=                    a champion's escape, to watch: the day's dungeon, the presses and the look (only
 *                                             once the day is over, so today's way through isn't given away)
 *   GET  /api/push                            the key a browser needs to be sent notifications
 *   POST /api/push {sub, hour}                tell this browser of each new dungeon at that hour (UTC); {endpoint, off}
 *                                             stops it (api/push.js; no name, nothing about the player)
 *   GET  /api/report?date=                    a day's report, once it's over (api/report.js): its runs, where they lost
 *                                             their hearts, its bosses and items, and the room each jump has
 *
 * A store has: vapid(make), subscribe({id, hour, sub, days}), unsubscribe(id), subscribers(hour), secret(), add(result), get(date), getDay(date), putDay(date, {level, salt}), beaten(), markBeaten(date),
 * hall(), champion(date), etch(entry) -> {etched, champion}, monthChampions(month), book(month), putBook(date, page),
 * many(dates) -> {date: {row, meta}}, putReplay(date, {presses, level, salt}), replay(date), putReport(date, r),
 * report(date), reports(dates) -> {date: true}.
 */
'use strict';
var E = require('../src/physics.js');
var RULES = require('../src/rules.js')(E);
var G = require('../src/generate.js');
var names = require('./names.js');
var BOOK = require('./book.js');
var PUSH = require('./push.js');
var REPORT = require('./report.js');
var crypto = require('crypto');

var DATE = /^\d{4}-\d\d-\d\d$/;
var MAX_PRESSES = 4000, MAX_FRAMES = Math.ceil((E.RUN_SECS + 20) / E.DT), MAX_TRIES = 200, MAX_ALL = 20000;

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
  return { date: date, percent: percent, won: won, lost: parseLost(data.lost, percent, won), got: parseGot(data.got) };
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
// the items a run got: each one's index in the level's loot (src/rules.js: the power-ups, the chest and the gold bags),
// in order, each once. Anything else (or a page from before, with none) counts the run without them.
var MAX_LOOT = 64;
function parseGot(list) {
  if (!Array.isArray(list) || list.length > MAX_LOOT) return [];
  for (var i = 0; i < list.length; i++) {
    var n = list[i];
    if (typeof n !== 'number' || n !== Math.floor(n) || n < 0 || n >= MAX_LOOT || (i && n <= list[i - 1])) return [];
  }
  return list.slice();
}
// the summary of a day's row, and the toughest spots: api/book.js
var summary = BOOK.summary, tough = BOOK.tough;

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
  L.num = D.num; L.level = D.level; L.salt = D.salt;
  var keys = Object.keys(levels);
  if (keys.length > 4) delete levels[keys.sort()[0]];
  levels[date] = L;
  return L;
}
// a run's presses: the frames a jump was pressed on, or a run carried on from checkpoints, its tries' presses (a try
// after the first counts on from its checkpoint's frame, so it can go past MAX_FRAMES, never past twice it)
function parsePresses(list) {
  if (RULES.isChain(list)) {
    if (list.length > MAX_TRIES) return null;
    var all = 0;
    for (var t = 0; t < list.length; t++) {
      if (!pressList(list[t], t ? 2 * MAX_FRAMES : MAX_FRAMES)) return null;
      all += list[t].length;
    }
    return all <= MAX_ALL ? (list.length === 1 ? list[0] : list) : null;
  }
  return pressList(list, MAX_FRAMES) ? list : null;
}
function pressList(list, max) {
  if (!Array.isArray(list) || list.length > MAX_PRESSES) return false;
  for (var i = 0; i < list.length; i++) {
    var f = list[i];
    if (typeof f !== 'number' || f !== Math.floor(f) || f < 0 || f >= max || (i && f <= list[i - 1])) return false;
  }
  return true;
}
// what the hero wore for a run (the Armory's slots, each a thing's id such as 'hood:teal'), or null. The page draws only
// what it knows, so this only checks the shape.
var LOOK_SLOTS = ['head', 'chest', 'legs', 'boots', 'cape', 'weapon'];
function parseLook(look) {
  if (!look || typeof look !== 'object' || Array.isArray(look)) return null;
  var out = {};
  for (var k in look) {
    if (LOOK_SLOTS.indexOf(k) < 0 || typeof look[k] !== 'string' || !/^[a-z]{1,12}:[a-z]{1,12}$/.test(look[k])) return null;
    out[k] = look[k];
  }
  return out;
}
async function submit(store, data, now) {
  if (!data || typeof data !== 'object') return [400, { error: 'not a run' }];
  if (!validDate(data.date, now)) return [400, { error: 'no such day' }];
  var name = names.clean(data.name);
  if (!name.ok) return [400, { error: 'name', why: name.why }];
  var presses = parsePresses(data.presses);
  if (!presses) return [400, { error: 'not a run' }];
  var L = await levelOf(store, data.date), r = RULES.replay(L, presses);
  if (!r.over || r.bad) return [400, { error: 'not a run' }];
  var at = new Date(now == null ? Date.now() : now).toISOString();
  // only an escape is kept, and only the day's first: it's etched (a run that didn't escape is answered, not kept)
  var etched = false, champion = null;
  if (r.won && data.date >= TICKET_FROM) {
    var why = await ticketWhy(store, data.ticket, data.date, r.frames, now);
    if (why) return [400, { error: 'ticket', why: why }];
  }
  if (r.won) {
    var entry = { name: name.name, date: data.date, num: L.num, level: L.level, gold: r.gold, hits: r.hits, at: at, replay: 1 };
    if (r.continues) entry.continues = r.continues;        // carried on from checkpoints: its stone says how many times
    var got = await store.etch(entry);
    etched = got.etched; champion = got.champion;
    // etched as Unknown Soul (the player hadn't given a name): the same run sent again with a name puts the name there.
    // The presses have to be the ones kept for its replay, which only the browser that played it has.
    if (!etched && champion && champion.name === names.UNKNOWN && name.name !== names.UNKNOWN) {
      var rp = await store.replay(data.date);
      if (rp && JSON.stringify(rp.presses) === JSON.stringify(presses)) {
        var mine = Object.assign({}, champion, { name: name.name });
        if (await store.rename(data.date, champion, mine)) { etched = true; champion = mine; }
      }
    }
    // the champion's run, to watch once the day is over: the presses and the dungeon they were made on (kept for good,
    // unlike the day's own row). A failure here costs only the replay, never the etching.
    if (etched) {
      try { await store.putReplay(data.date, { presses: presses, level: L.level, salt: L.salt, look: parseLook(data.look) }); }
      catch (e) { console.error('replay not kept', e && e.stack || e); }
    }
    await store.markBeaten(data.date);              // a set: the same day twice is once (and mends a day etched but not marked)
  } else champion = await store.champion(data.date);
  // rank, board and size: for pages from before the board was taken out
  return [200, { date: data.date, name: name.name, run: { percent: r.percent, won: r.won, gold: r.gold, hits: r.hits, continues: r.continues || 0 },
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
    if (method === 'GET' && path === '/api/month') {
      // a month of The Book of Souls: one from the first dungeon's to today's
      var m = (query || {}).m, today = G.gameDate(now == null ? Date.now() : now);
      if (typeof m !== 'string' || !/^\d{4}-\d\d$/.test(m) || m < BOOK.firstMonth() || m > today.slice(0, 7)) return [400, { error: 'no such month' }];
      var book = await BOOK.month(store, m, today);
      // a month that's over doesn't change: the browser can keep it an hour
      return [200, { month: m, today: today, first: BOOK.FIRST, days: book }, m < today.slice(0, 7) ? 'public, max-age=3600' : 'no-store'];
    }
    if (method === 'GET' && path === '/api/replay') {
      var rd = (query || {}).date, now0 = G.gameDate(now == null ? Date.now() : now);
      if (typeof rd !== 'string' || !DATE.test(rd) || rd < BOOK.FIRST || rd >= now0) return [404, { error: 'no replay' }];
      var champ = await store.champion(rd), rp = champ && await store.replay(rd);
      if (!rp) return [404, { error: 'no replay' }];
      var dd = G.day(rd, { level: rp.level, salt: rp.salt });
      // an escape never changes: the browser can keep it a day
      return [200, { date: rd, name: champ.name, at: champ.at, num: dd.num, level: rp.level, gold: champ.gold, hits: champ.hits,
                     presses: rp.presses, look: rp.look || null, day: dd }, 'public, max-age=86400'];
    }
    if (method === 'GET' && path === '/api/report') {
      var pd = (query || {}).date, now1 = G.gameDate(now == null ? Date.now() : now);
      if (typeof pd !== 'string' || !DATE.test(pd) || pd < BOOK.FIRST || pd >= now1) return [404, { error: 'no report' }];
      // a day that's over changes little (a late run or two): the browser can keep it ten minutes
      return [200, await REPORT.report(store, pd), 'public, max-age=600'];
    }
    if (method === 'GET' && path === '/api/hall') {
      var hall = await store.hall(), beaten = await store.beaten();
      var today = new Date(now == null ? Date.now() : now).toISOString().slice(0, 10);
      return [200, { champions: hall.slice(-500).reverse(), total: hall.length, days: beaten.length,
                     level: levelFor(today + '~', beaten) }];
    }
    if (method === 'GET' && path === '/api/push') return [200, { key: (await store.vapid(PUSH.makeKeys)).pub }];
    if (method === 'POST' && path === '/api/push') {
      var ps = PUSH.parse(body);
      if (!ps) return [400, { error: 'not a subscription' }];
      if (ps.off) await store.unsubscribe(ps.id);
      else await store.subscribe({ id: ps.id, hour: ps.hour, sub: ps.sub, days: PUSH.KEEP_DAYS });
      return [200, { ok: true }];
    }
    return [404, { error: 'not found' }];
  } catch (e) {
    console.error(e && e.stack || e);
    return [500, { error: 'server' }];
  }
}

module.exports = { handle: handle, levelFor: levelFor, parseResult: parseResult, summary: summary, tough: tough, validDate: validDate };
