/*
 * Daily Dungeon Runner: the daily job. EventBridge Scheduler runs it at 4 AM New York time: it builds the new day's
 * dungeon (proving it can be finished) at the game's level (one up for every earlier day somebody escaped: it only
 * ever gets harder), keeps the level and salt it was built with (the api replays runs on exactly that dungeon),
 * renders the page and uploads it as index.html, then has CloudFront drop its copy, and writes the days that are over
 * in The Book of Souls (api/book.js). Also run once by deploy.sh.
 * A manual run can pass {"date": "YYYY-MM-DD"} to render another day.
 * Built into dist/daily/ by tools/build.mjs alongside src/, api/store.js and the page template.
 */
'use strict';
var fs = require('fs');
var path = require('path');
var { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');
var { CloudFrontClient, CreateInvalidationCommand } = require('@aws-sdk/client-cloudfront');
var { render, gameDate } = require('./src/render');
var store = require('./api/store.js').Dynamo(process.env.TABLE);
var BOOK = require('./api/book.js');

var s3 = new S3Client({});
var cf = new CloudFrontClient({});
var TEMPLATE = fs.readFileSync(path.join(__dirname, 'page.html'), 'utf8');

exports.handler = async function (event) {
  // a few minutes ahead, so a run right on the hour can't build yesterday's
  var date = event && /^\d{4}-\d\d-\d\d$/.test(event.date || '') ? event.date : gameDate(Date.now() + 5 * 60e3);
  var t0 = Date.now();
  // the level: worked out once a day and kept, so a rebuild later that day (a deploy) is the same dungeon
  var kept = await store.getDay(date), level;
  if (kept) level = kept.level;
  else level = (await store.beaten()).filter(function (d) { return d < date; }).length;
  var out = render(TEMPLATE, date, { level: level });
  if (!kept || kept.salt !== out.day.salt) await store.putDay(date, { level: out.day.level, salt: out.day.salt });
  var secs = Math.max(60, Math.min(300, Math.floor((out.day.next - Date.now()) / 1000)));
  await s3.send(new PutObjectCommand({
    Bucket: process.env.BUCKET, Key: 'index.html', Body: out.html, ContentType: 'text/html; charset=utf-8',
    // browsers keep it a few minutes at most; CloudFront until it's told
    CacheControl: 'public, max-age=' + secs + ', s-maxage=86400'
  }));
  await cf.send(new CreateInvalidationCommand({
    DistributionId: process.env.DISTRIBUTION_ID,
    InvalidationBatch: { CallerReference: 'daily-' + date + '-' + Date.now(), Paths: { Quantity: 2, Items: ['/', '/index.html'] } }
  }));
  // the days that are over, written in The Book of Souls for good (a failure here never stops the page)
  var kept = [];
  try { kept = await BOOK.keep(store, gameDate(Date.now() + 5 * 60e3)); } catch (e) { console.error('book', e && e.stack || e); }
  var result = { date: date, num: out.day.num, level: out.day.level, salt: out.day.salt, book: kept, ms: Date.now() - t0 };
  console.log(JSON.stringify(result));
  return result;
};
