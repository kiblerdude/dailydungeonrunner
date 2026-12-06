/*
 * Where the api keeps things. One DynamoDB table, a row each (key: day):
 *   YYYY-MM-DD        the day's totals: plays, sum, wins, best, worst (kept 400 days)
 *   day#YYYY-MM-DD    the level and salt the daily job built the day's dungeon with, for replays (kept 400 days)
 *   board#YYYY-MM-DD  the day's best runs, a name each (entries: JSON, version for safe updates; kept 400 days)
 *   meta              beaten: every day somebody escaped (the level is how many came before a day)
 *   hall#YYYY-MM      the month's champions, an attribute a day (cYYYY-MM-DD: JSON): only the first to escape a
 *                     day's dungeon, so 31 at most, a few KB (kept for good). A conditional write puts them there, so
 *                     two escaping at once can't both be first
 * Memory() is the same in memory, for the dev server and the tests.
 */
'use strict';
var KEEP_DAYS = 400;

function Memory() {
  var rows = {}, days = {}, boards = {}, beaten = {}, champs = {};
  return {
    add: async function (r) {
      var row = rows[r.date] = rows[r.date] || { plays: 0, sum: 0, wins: 0 };
      row.plays++; row.sum += r.percent; row.wins += r.won ? 1 : 0;
      row.best = Math.max(row.best == null ? r.percent : row.best, r.percent);
      row.worst = Math.min(row.worst == null ? r.percent : row.worst, r.percent);
      return Object.assign({}, row);
    },
    get: async function (date) { return rows[date] || null; },
    getDay: async function (date) { return days[date] || null; },
    putDay: async function (date, d) { days[date] = { level: d.level, salt: d.salt }; },
    beaten: async function () { return Object.keys(beaten).sort(); },
    markBeaten: async function (date) { beaten[date] = true; },
    board: async function (date) { var b = boards[date]; return b ? { entries: b.entries.slice(), version: b.version } : { entries: [], version: 0 }; },
    saveBoard: async function (date, entries, version) {
      var b = boards[date] || { entries: [], version: 0 };
      if (b.version !== version) return false;
      boards[date] = { entries: entries, version: version + 1 };
      return true;
    },
    hall: async function () { return Object.keys(champs).sort().map(function (d) { return champs[d]; }); },
    champion: async function (date) { return champs[date] || null; },
    // the day's first escape is etched; after that, it says who was
    etch: async function (e) {
      if (champs[e.date]) return { etched: false, champion: champs[e.date] };
      champs[e.date] = e;
      return { etched: true, champion: e };
    }
  };
}

function Dynamo(table) {
  var sdk = require('@aws-sdk/client-dynamodb');
  var ddb = new sdk.DynamoDBClient({});
  var send = function (cmd) { return ddb.send(cmd); };
  var expires = function () { return { N: String(Math.floor(Date.now() / 1000) + KEEP_DAYS * 86400) }; };
  var conditional = function (e) { return e && e.name === 'ConditionalCheckFailedException'; };
  var nums = function (item) { var o = {}; for (var k in item || {}) if (item[k].N != null) o[k] = +item[k].N; return o; };
  // a hall row's champions: its cYYYY-MM-DD attributes
  function champs(it) {
    return Object.keys(it).filter(function (k) { return /^c\d{4}-\d\d-\d\d$/.test(k); }).map(function (k) { return JSON.parse(it[k].S); });
  }
  async function getItem(key) {
    var out = await send(new sdk.GetItemCommand({ TableName: table, Key: { day: { S: key } }, ConsistentRead: true }));
    return out.Item || null;
  }
  return {
    add: async function (r) {
      var p = { N: String(r.percent) };
      var out = await send(new sdk.UpdateItemCommand({
        TableName: table, Key: { day: { S: r.date } },
        UpdateExpression: 'ADD plays :one, #s :p, wins :w SET expires = if_not_exists(expires, :e)',
        ExpressionAttributeNames: { '#s': 'sum' },
        ExpressionAttributeValues: { ':one': { N: '1' }, ':p': p, ':w': { N: r.won ? '1' : '0' }, ':e': expires() },
        ReturnValues: 'ALL_NEW'
      }));
      var row = nums(out.Attributes);
      // the best and the worst: set only if this run beats them (a failed condition just means it didn't)
      var pairs = [['best', 'attribute_not_exists(best) OR best < :p'], ['worst', 'attribute_not_exists(worst) OR worst > :p']];
      for (var i = 0; i < pairs.length; i++) {
        try {
          await send(new sdk.UpdateItemCommand({ TableName: table, Key: { day: { S: r.date } }, UpdateExpression: 'SET ' + pairs[i][0] + ' = :p',
                                                 ConditionExpression: pairs[i][1], ExpressionAttributeValues: { ':p': p } }));
        } catch (e) { if (!conditional(e)) throw e; }
      }
      row.best = Math.max(row.best == null ? r.percent : row.best, r.percent);
      row.worst = Math.min(row.worst == null ? r.percent : row.worst, r.percent);
      return row;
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
    board: async function (date) {
      var it = await getItem('board#' + date);
      return it ? { entries: JSON.parse(it.entries.S), version: +it.version.N } : { entries: [], version: 0 };
    },
    saveBoard: async function (date, entries, version) {
      try {
        await send(new sdk.PutItemCommand({
          TableName: table,
          Item: { day: { S: 'board#' + date }, entries: { S: JSON.stringify(entries) }, version: { N: String(version + 1) }, expires: expires() },
          ConditionExpression: version ? 'version = :v' : 'attribute_not_exists(#d)',
          ExpressionAttributeNames: version ? undefined : { '#d': 'day' },
          ExpressionAttributeValues: version ? { ':v': { N: String(version) } } : undefined
        }));
        return true;
      } catch (e) { if (conditional(e)) return false; throw e; }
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
    }
  };
}

module.exports = { Memory: Memory, Dynamo: Dynamo };
