/*
 * Where the api keeps things. One DynamoDB table, a row each (key: day):
 *   YYYY-MM-DD        the day's totals: plays, sum, wins, best, worst (kept 400 days)
 *   day#YYYY-MM-DD    the level and salt the daily job built the day's dungeon with, for replays (kept 400 days)
 *   board#YYYY-MM-DD  the day's best runs, a name each (entries: JSON, version for safe updates; kept 400 days)
 *   meta              beaten: every day somebody escaped (the level is how many came before a day)
 *   hall#YYYY-MM      champions: everyone who escaped that month, in order (kept for good; a row a month keeps
 *                     each one well under DynamoDB's 400 KB)
 *   etched#DATE#NAME  marks a name already etched for a day, so it's etched once
 * Memory() is the same in memory, for the dev server and the tests.
 */
'use strict';
var KEEP_DAYS = 400;

function Memory() {
  var rows = {}, days = {}, boards = {}, beaten = {}, hall = [], etched = {};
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
    hall: async function () { return hall.slice(); },
    etch: async function (e) {
      var k = e.date + '#' + e.name.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (etched[k]) return false;
      etched[k] = true; hall.push(e);
      return true;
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
        var keys = months.slice(i, i + 100).map(function (m) { return { day: { S: m } }; }), got = [];
        var req = {}; req[table] = { Keys: keys, ConsistentRead: true };
        for (var tries = 0; tries < 5 && req; tries++) {
          var res = await send(new sdk.BatchGetItemCommand({ RequestItems: req }));
          got = got.concat((res.Responses || {})[table] || []);
          req = res.UnprocessedKeys && res.UnprocessedKeys[table] ? res.UnprocessedKeys : null;
        }
        got.sort(function (a, b) { return a.day.S < b.day.S ? -1 : 1; }).forEach(function (it) {
          (it.champions ? it.champions.L : []).forEach(function (v) { out.push(JSON.parse(v.S)); });
        });
      }
      return out;
    },
    etch: async function (e) {
      var k = 'etched#' + e.date + '#' + e.name.toLowerCase().replace(/[^a-z0-9]/g, '');
      try {
        await send(new sdk.PutItemCommand({ TableName: table, Item: { day: { S: k }, at: { S: e.at } }, ConditionExpression: 'attribute_not_exists(#d)',
                                            ExpressionAttributeNames: { '#d': 'day' } }));
      } catch (err) { if (conditional(err)) return false; throw err; }
      await send(new sdk.UpdateItemCommand({
        TableName: table, Key: { day: { S: 'hall#' + e.at.slice(0, 7) } },
        UpdateExpression: 'SET champions = list_append(if_not_exists(champions, :none), :e)',
        ExpressionAttributeValues: { ':none': { L: [] }, ':e': { L: [{ S: JSON.stringify(e) }] } }
      }));
      return true;
    }
  };
}

module.exports = { Memory: Memory, Dynamo: Dynamo };
