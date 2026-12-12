/*
 * Daily Dungeon Runner: the notifications' job. EventBridge Scheduler runs it a quarter past every hour: it tells the
 * browsers that asked for that hour that there's a new dungeon (api/push.js). Only counts are logged, never an address.
 * Built into dist/push/ by tools/build.mjs.
 */
'use strict';
var store = require('./api/store.js').Dynamo(process.env.TABLE, process.env.PUSH_TABLE);
var PUSH = require('./api/push.js');

exports.handler = async function () {
  var out = await PUSH.tellNewDungeon(store, Date.now());
  console.log(JSON.stringify(out));
  return out;
};
