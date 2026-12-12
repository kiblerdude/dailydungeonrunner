/*
 * Daily Dungeon Runner's api Lambda (HTTP API, payload 2.0): api/core.js answers, its store is the DynamoDB table.
 * Nothing about the player is read or kept but the name they give a run (no ip, no id, and the event is never logged),
 * and, only if they ask to be told of new dungeons, their browser's push address (api/push.js), with no name on it.
 */
'use strict';
var core = require('./core.js');
var store = require('./store.js').Dynamo(process.env.TABLE || 'daily-dungeon-stats', process.env.PUSH_TABLE);

exports.handler = async function (event) {
  var http = (event.requestContext || {}).http || {};
  var body = event.body;
  if (body && event.isBase64Encoded) body = Buffer.from(body, 'base64').toString('utf8');
  var out = body && body.length > 40000 ? [400, { error: 'too big' }]
    : await core.handle(store, http.method, event.rawPath, body, event.queryStringParameters || {});
  return { statusCode: out[0], headers: { 'content-type': 'application/json', 'cache-control': out[2] || 'no-store' }, body: JSON.stringify(out[1]) };
};
