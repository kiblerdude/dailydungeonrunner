/*
 * Where the api keeps things. One DynamoDB table, a row each (key: day):
 *   YYYY-MM-DD        the day's totals: plays, sum, wins, and h0 to h100, the runs that got that far (for the
 *                     best, the worst and the median; older days have best and worst instead), and l0 to l100,
 *                     the hearts lost at that percent (for the toughest spots), and g0 up, the runs that got each
 *                     item (its index in the level's loot, src/rules.js) (kept 400 days)
 *   day#YYYY-MM-DD    the level and salt the daily job built the day's dungeon with, for replays (kept 400 days)
 *   book#YYYY-MM      The Book of Souls: the month's days once they're over, an attribute a day (dYYYY-MM-DD: JSON,
 *                     api/book.js), written by the daily job, a few KB (kept for good)
 *   meta              beaten: every day somebody escaped (the level is how many came before a day)
 *   secret            value: what run tickets are signed with, made the first time it's needed (kept for good)
 *   report#YYYY-MM-DD r: JSON, the dungeon's part of a day's report (api/report.js: where things are, and the room each
 *                     jump has), written by the daily job once the day is over, a few KB (kept for good)
 *   hall#YYYY-MM      the month's champions, an attribute a day (cYYYY-MM-DD: JSON): only the first to escape a
 *                     day's dungeon, so 31 at most, a few KB (kept for good). A conditional write puts them there, so
 *                     two escaping at once can't both be first
 *   vapid             value: the keys that say a notification is ours (api/push.js), made the first time they're needed
 *                     (kept for good: the browsers that asked to be told only take pushes signed with them)
 * And a table of its own for the browsers that asked to be told of each new dungeon (api/push.js), a row each: id (a hash
 * of the address), hour (UTC, with an index on it), sub (the address and its keys), at (when
 * it last asked), expires (90 days from the last visit).
 * Memory() is the same in memory, for the dev server and the tests.
 */
'use strict';
var KEEP_DAYS = 400;

function copy(row) { return Object.assign({}, row, { hist: Object.assign({}, row.hist), lost: Object.assign({}, row.lost), got: Object.assign({}, row.got) }); }
// a run's hearts lost, counted a percent at a time ([37, 37, 80] is 2 at 37 and 1 at 80)
function counts(lost) { var c = {}; (lost || []).forEach(function (p) { c[p] = (c[p] || 0) + 1; }); return c; }

function Memory() {
  var rows = {}, days = {}, beaten = {}, champs = {}, book = {}, replays = {}, reports = {}, subs = {}, vapid = null, key = require('crypto').randomBytes(32).toString('hex');
  return {
    secret: async function () { return key; },
    vapid: async function (make) { return (vapid = vapid || make()); },
    subscribe: async function (s) { subs[s.id] = { id: s.id, hour: s.hour, sub: s.sub, at: Date.now() }; },
    unsubscribe: async function (id) { delete subs[id]; },
    // everybody to tell at an hour (no hour: everybody, for the dev server)
    subscribers: async function (hour) { return Object.keys(subs).map(function (id) { return subs[id]; }).filter(function (s) { return hour == null || s.hour === hour; }); },
    add: async function (r) {
      var row = rows[r.date] = rows[r.date] || { plays: 0, sum: 0, wins: 0, hist: {}, lost: {}, got: {} };
      row.plays++; row.sum += r.percent; row.wins += r.won ? 1 : 0;
      row.hist[r.percent] = (row.hist[r.percent] || 0) + 1;
      var c = counts(r.lost);
      for (var p in c) row.lost[p] = (row.lost[p] || 0) + c[p];
      (r.got || []).forEach(function (i) { row.got[i] = (row.got[i] || 0) + 1; });
      return copy(row);
    },
    get: async function (date) { return rows[date] ? copy(rows[date]) : null; },
    getDay: async function (date) { return days[date] || null; },
    putDay: async function (date, d) { days[date] = { level: d.level, salt: d.salt }; },
    beaten: async function () { return Object.keys(beaten).sort(); },
    markBeaten: async function (date) { beaten[date] = true; },
    hall: async function () { return Object.keys(champs).sort().map(function (d) { return champs[d]; }); },
    champion: async function (date) { return champs[date] || null; },
    monthChampions: async function (month) {
      var out = {};
      Object.keys(champs).forEach(function (d) { if (d.slice(0, 7) === month) out[d] = champs[d]; });
      return out;
    },
    book: async function (month) { return Object.assign({}, book[month]); },
    putBook: async function (date, page) { (book[date.slice(0, 7)] = book[date.slice(0, 7)] || {})[date] = JSON.parse(JSON.stringify(page)); },
    many: async function (dates) {
      var out = {};
      dates.forEach(function (d) { out[d] = { row: rows[d] ? copy(rows[d]) : null, meta: days[d] || null }; });
      return out;
    },
    // the day's first escape is etched; after that, it says who was
    etch: async function (e) {
      if (champs[e.date]) return { etched: false, champion: champs[e.date] };
      champs[e.date] = e;
      return { etched: true, champion: e };
    },
    // the champion's name, put in place of the one etched, only if what's etched is still `was`
    rename: async function (date, was, now) {
      if (!champs[date] || JSON.stringify(champs[date]) !== JSON.stringify(was)) return false;
      champs[date] = now;
      return true;
    },
    putReplay: async function (date, r) { replays[date] = { presses: r.presses.slice(), level: r.level, salt: r.salt, look: r.look || null }; },
    putReport: async function (date, r) { reports[date] = JSON.stringify(r); },
    report: async function (date) { return reports[date] ? JSON.parse(reports[date]) : null; },
    reports: async function (dates) { var out = {}; dates.forEach(function (d) { if (reports[d]) out[d] = true; }); return out; },
    replay: async function (date) { return replays[date] ? JSON.parse(JSON.stringify(replays[date])) : null; }
  };
}

function Dynamo(table, pushTable) {
  var sdk = require('@aws-sdk/client-dynamodb');
  var ddb = new sdk.DynamoDBClient({});
  var send = function (cmd) { return ddb.send(cmd); };
  var expires = function () { return { N: String(Math.floor(Date.now() / 1000) + KEEP_DAYS * 86400) }; };
  var conditional = function (e) { return e && e.name === 'ConditionalCheckFailedException'; };
  // a day's row: its numbers, the hNN ones gathered into hist, the lNN ones into lost and the gNN ones into got
  var nums = function (item) {
    var o = { hist: {}, lost: {}, got: {} }, m;
    for (var k in item || {}) {
      if (item[k].N == null) continue;
      if ((m = /^h(\d+)$/.exec(k))) o.hist[+m[1]] = +item[k].N;
      else if ((m = /^l(\d+)$/.exec(k))) o.lost[+m[1]] = +item[k].N;
      else if ((m = /^g(\d+)$/.exec(k))) o.got[+m[1]] = +item[k].N;
      else o[k] = +item[k].N;
    }
    return o;
  };
  // a hall row's champions: its cYYYY-MM-DD attributes
  function champs(it) {
    return Object.keys(it).filter(function (k) { return /^c\d{4}-\d\d-\d\d$/.test(k); }).map(function (k) { return JSON.parse(it[k].S); });
  }
  async function getItem(key) {
    var out = await send(new sdk.GetItemCommand({ TableName: table, Key: { day: { S: key } }, ConsistentRead: true }));
    return out.Item || null;
  }
  // a value made once, by whichever request needs it first, then kept
  async function madeOnce(key, make) {
    var it = await getItem(key);
    if (!it) {
      try {
        await send(new sdk.PutItemCommand({ TableName: table, ConditionExpression: 'attribute_not_exists(#d)', ExpressionAttributeNames: { '#d': 'day' },
          Item: { day: { S: key }, value: { S: make() } } }));
      } catch (e) { if (!conditional(e)) throw e; }
      it = await getItem(key);
    }
    return it.value.S;
  }
  var secretKey = null, vapid = null;
  return {
    // what run tickets are signed with
    secret: async function () {
      return (secretKey = secretKey || await madeOnce('secret', function () { return require('crypto').randomBytes(32).toString('hex'); }));
    },
    // what notifications are signed with
    vapid: async function (make) {
      return (vapid = vapid || JSON.parse(await madeOnce('vapid', function () { return JSON.stringify(make()); })));
    },
    subscribe: async function (s) {
      await send(new sdk.PutItemCommand({ TableName: pushTable, Item: { id: { S: s.id }, hour: { N: String(s.hour) }, sub: { S: JSON.stringify(s.sub) }, at: { N: String(Date.now()) },
        expires: { N: String(Math.floor(Date.now() / 1000) + s.days * 86400) } } }));
    },
    unsubscribe: async function (id) { await send(new sdk.DeleteItemCommand({ TableName: pushTable, Key: { id: { S: id } } })); },
    subscribers: async function (hour) {
      var out = [], from;
      do {
        var res = await send(new sdk.QueryCommand({ TableName: pushTable, IndexName: 'hour', KeyConditionExpression: '#h = :h', ExclusiveStartKey: from,
          ExpressionAttributeNames: { '#h': 'hour' }, ExpressionAttributeValues: { ':h': { N: String(hour) } } }));
        (res.Items || []).forEach(function (it) { out.push({ id: it.id.S, hour: hour, sub: JSON.parse(it.sub.S), at: +it.at.N }); });
        from = res.LastEvaluatedKey;
      } while (from);
      return out;
    },
    add: async function (r) {
      var p = { N: String(r.percent) };
      var names = { '#s': 'sum', '#h': 'h' + r.percent }, values = { ':one': { N: '1' }, ':p': p, ':w': { N: r.won ? '1' : '0' }, ':e': expires() };
      // and where it lost its hearts (l0 to l100: the toughest spots)
      var c = counts(r.lost), adds = Object.keys(c).map(function (q, i) {
        names['#l' + i] = 'l' + q; values[':l' + i] = { N: String(c[q]) };
        return ', #l' + i + ' :l' + i;
      }).join('');
      // and the items it got (g0 up: how many runs got each)
      adds += (r.got || []).map(function (n, i) {
        names['#g' + i] = 'g' + n;
        return ', #g' + i + ' :one';
      }).join('');
      var out = await send(new sdk.UpdateItemCommand({
        TableName: table, Key: { day: { S: r.date } },
        // one write: the totals and this run's percent counted (h0 to h100: the best, the worst and the median)
        UpdateExpression: 'ADD plays :one, #s :p, wins :w, #h :one' + adds + ' SET expires = if_not_exists(expires, :e)',
        ExpressionAttributeNames: names,
        ExpressionAttributeValues: values,
        ReturnValues: 'ALL_NEW'
      }));
      return nums(out.Attributes);
    },
    get: async function (date) { var it = await getItem(date); return it ? nums(it) : null; },
    getDay: async function (date) {
      var it = await getItem('day#' + date);
      return it ? { level: +it.level.N, salt: +it.salt.N } : null;
    },
    putDay: async function (date, d) {
      await send(new sdk.PutItemCommand({ TableName: table, Item: { day: { S: 'day#' + date }, level: { N: String(d.level) },
                                                                    salt: { N: String(d.salt) }, expires: expires() } }));
    },
    beaten: async function () {
      var it = await getItem('meta');
      return it && it.beaten ? it.beaten.SS.slice().sort() : [];
    },
    markBeaten: async function (date) {
      await send(new sdk.UpdateItemCommand({ TableName: table, Key: { day: { S: 'meta' } }, UpdateExpression: 'ADD beaten :d',
                                             ExpressionAttributeValues: { ':d': { SS: [date] } } }));
    },
    hall: async function () {
      // every month since the first, a hundred at a time
      var months = [], d = new Date(Date.UTC(2026, 11, 1)), now = Date.now(), out = [];
      for (; d.getTime() <= now; d.setUTCMonth(d.getUTCMonth() + 1)) months.push('hall#' + d.toISOString().slice(0, 7));
      for (var i = 0; i < months.length; i += 100) {
        var keys = months.slice(i, i + 100).map(function (m) { return { day: { S: m } }; });
        var req = {}; req[table] = { Keys: keys, ConsistentRead: true };
        for (var tries = 0; tries < 5 && req; tries++) {
          var res = await send(new sdk.BatchGetItemCommand({ RequestItems: req }));
          ((res.Responses || {})[table] || []).forEach(function (it) { out = out.concat(champs(it)); });
          req = res.UnprocessedKeys && res.UnprocessedKeys[table] ? res.UnprocessedKeys : null;
        }
      }
      return out.sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    },
    champion: async function (date) {
      var it = await getItem('hall#' + date.slice(0, 7));
      return it && it['c' + date] ? JSON.parse(it['c' + date].S) : null;
    },
    // a month's champions, by day
    monthChampions: async function (month) {
      var it = await getItem('hall#' + month), out = {};
      if (it) champs(it).forEach(function (c) { out[c.date] = c; });
      return out;
    },
    // The Book of Souls: a month's days that are over, a page each (dYYYY-MM-DD: JSON), kept for good
    book: async function (month) {
      var it = await getItem('book#' + month), out = {};
      Object.keys(it || {}).forEach(function (k) { if (/^d\d{4}-\d\d-\d\d$/.test(k)) out[k.slice(1)] = JSON.parse(it[k].S); });
      return out;
    },
    putBook: async function (date, page) {
      await send(new sdk.UpdateItemCommand({
        TableName: table, Key: { day: { S: 'book#' + date.slice(0, 7) } }, UpdateExpression: 'SET #d = :p',
        ExpressionAttributeNames: { '#d': 'd' + date }, ExpressionAttributeValues: { ':p': { S: JSON.stringify(page) } }
      }));
    },
    // days' rows and the level they were built at, in one read (a month is 62 keys at most)
    many: async function (dates) {
      var keys = [], out = {};
      dates.forEach(function (d) { keys.push({ day: { S: d } }, { day: { S: 'day#' + d } }); out[d] = { row: null, meta: null }; });
      for (var i = 0; i < keys.length; i += 100) {
        var req = {}; req[table] = { Keys: keys.slice(i, i + 100), ConsistentRead: true };
        for (var tries = 0; tries < 5 && req; tries++) {
          var res = await send(new sdk.BatchGetItemCommand({ RequestItems: req }));
          ((res.Responses || {})[table] || []).forEach(function (it) {
            var k = it.day.S;
            if (k.indexOf('day#') === 0) { if (out[k.slice(4)]) out[k.slice(4)].meta = { level: +it.level.N, salt: +it.salt.N }; }
            else if (out[k]) out[k].row = nums(it);
          });
          req = res.UnprocessedKeys && res.UnprocessedKeys[table] ? res.UnprocessedKeys : null;
        }
      }
      return out;
    },
    // the day's first escape is etched (the write fails if the day has one); after that, it says who was
    etch: async function (e) {
      var attr = 'c' + e.date;
      try {
        await send(new sdk.UpdateItemCommand({
          TableName: table, Key: { day: { S: 'hall#' + e.date.slice(0, 7) } },
          UpdateExpression: 'SET #c = :e', ConditionExpression: 'attribute_not_exists(#c)',
          ExpressionAttributeNames: { '#c': attr }, ExpressionAttributeValues: { ':e': { S: JSON.stringify(e) } },
          ReturnValuesOnConditionCheckFailure: 'ALL_OLD'
        }));
        return { etched: true, champion: e };
      } catch (err) {
        if (!conditional(err)) throw err;
        var old = err.Item && err.Item[attr] ? JSON.parse(err.Item[attr].S) : null;
        return { etched: false, champion: old };
      }
    },
    // the champion's name, put in place of the one etched, only if what's etched is still `was` (it's kept as the JSON
    // it was written as, and a parse and stringify gives it back the same)
    rename: async function (date, was, now) {
      try {
        await send(new sdk.UpdateItemCommand({
          TableName: table, Key: { day: { S: 'hall#' + date.slice(0, 7) } },
          UpdateExpression: 'SET #c = :n', ConditionExpression: '#c = :w', ExpressionAttributeNames: { '#c': 'c' + date },
          ExpressionAttributeValues: { ':n': { S: JSON.stringify(now) }, ':w': { S: JSON.stringify(was) } }
        }));
        return true;
      } catch (err) {
        if (!conditional(err)) throw err;
        return false;
      }
    },
    // a champion's run, to watch: its presses and the dungeon's level and salt, kept for good (replay#YYYY-MM-DD)
    putReplay: async function (date, r) {
      var item = { day: { S: 'replay#' + date }, presses: { S: JSON.stringify(r.presses) }, level: { N: String(r.level) }, salt: { N: String(r.salt) } };
      if (r.look) item.look = { S: JSON.stringify(r.look) };       // what the hero wore (the Armory), when they had it
      await send(new sdk.PutItemCommand({ TableName: table, Item: item }));
    },
    // a day's report, the dungeon's part (api/report.js)
    putReport: async function (date, r) {
      await send(new sdk.PutItemCommand({ TableName: table, Item: { day: { S: 'report#' + date }, r: { S: JSON.stringify(r) } } }));
    },
    report: async function (date) { var it = await getItem('report#' + date); return it ? JSON.parse(it.r.S) : null; },
    // which of these days have it (only the keys read)
    reports: async function (dates) {
      var keys = dates.map(function (d) { return { day: { S: 'report#' + d } }; }), out = {};
      for (var i = 0; i < keys.length; i += 100) {
        var req = {}; req[table] = { Keys: keys.slice(i, i + 100), ProjectionExpression: '#d', ExpressionAttributeNames: { '#d': 'day' } };
        for (var tries = 0; tries < 5 && req; tries++) {
          var res = await send(new sdk.BatchGetItemCommand({ RequestItems: req }));
          ((res.Responses || {})[table] || []).forEach(function (it) { out[it.day.S.slice(7)] = true; });
          req = res.UnprocessedKeys && res.UnprocessedKeys[table] ? res.UnprocessedKeys : null;
        }
      }
      return out;
    },
    replay: async function (date) {
      var it = await getItem('replay#' + date);
      return it ? { presses: JSON.parse(it.presses.S), level: +it.level.N, salt: +it.salt.N, look: it.look ? JSON.parse(it.look.S) : null } : null;
    }
  };
}

module.exports = { Memory: Memory, Dynamo: Dynamo };
