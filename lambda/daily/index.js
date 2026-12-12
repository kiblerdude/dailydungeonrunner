/*
 * Daily Dungeon Runner: the daily job. EventBridge Scheduler runs it at 4 AM New York time: it builds the new day's
 * dungeon (proving it can be finished) at the game's level (one up for every earlier day somebody escaped: it only
 * ever gets harder), keeps the level and salt it was built with (the api replays runs on exactly that dungeon),
 * renders the page and uploads it as index.html, then has CloudFront drop its copy, and writes the days that are over
 * in The Book of Souls (api/book.js), and works out the dungeon's part of their reports (api/report.js: where
 * things are and the room each jump has, a minute or two a day here, as many as it has time for), and writes the
 * finished reports to the bucket as reports/YYYY-MM-DD.json for CloudFront to serve. Then it does the same for the kids' dungeon (src/kids.js, kids.html), uploaded as
 * kids/index.html, and as kids/ and kids so CloudFront serves it at /kids/ and /kids with no function in front of it.
 * The kids' dungeon has no level and keeps nothing in the table. Also run once by deploy.sh.
 * A manual run can pass {"date": "YYYY-MM-DD"} to render another day.
 * Built into dist/daily/ by tools/build.mjs alongside src/, api/store.js and the page template.
 */
'use strict';
var fs = require('fs');
var path = require('path');
var { S3Client, PutObjectCommand, HeadObjectCommand } = require('@aws-sdk/client-s3');
var { CloudFrontClient, CreateInvalidationCommand } = require('@aws-sdk/client-cloudfront');
var { render, gameDate } = require('./src/render');
var store = require('./api/store.js').Dynamo(process.env.TABLE);
var BOOK = require('./api/book.js');
var REPORT = require('./api/report.js');

var s3 = new S3Client({});
var cf = new CloudFrontClient({});
var TEMPLATE = fs.readFileSync(path.join(__dirname, 'page.html'), 'utf8');
var KIDS_TEMPLATE = fs.readFileSync(path.join(__dirname, 'kids.html'), 'utf8');
var KIDS_KEYS = ['kids/index.html', 'kids/', 'kids'];

exports.handler = async function (event, context) {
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
  // the kids' dungeon: a failure here never stops the main page
  var kids = null, paths = ['/', '/index.html'];
  try {
    var k = render(KIDS_TEMPLATE, date, { kids: true });
    for (var i = 0; i < KIDS_KEYS.length; i++) {
      await s3.send(new PutObjectCommand({
        Bucket: process.env.BUCKET, Key: KIDS_KEYS[i], Body: k.html, ContentType: 'text/html; charset=utf-8',
        CacheControl: 'public, max-age=' + secs + ', s-maxage=86400'
      }));
    }
    kids = { num: k.day.num, salt: k.day.salt };
    paths = paths.concat(KIDS_KEYS.map(function (key) { return '/' + key; }));
  } catch (e) { console.error('kids', e && e.stack || e); }
  await cf.send(new CreateInvalidationCommand({
    DistributionId: process.env.DISTRIBUTION_ID,
    InvalidationBatch: { CallerReference: 'daily-' + date + '-' + Date.now(), Paths: { Quantity: paths.length, Items: paths } }
  }));
  // the days that are over, written in The Book of Souls for good (a failure here never stops the page)
  var kept = [];
  try { kept = await BOOK.keep(store, gameDate(Date.now() + 5 * 60e3)); } catch (e) { console.error('book', e && e.stack || e); }
  // and the reports of the days that are over (a failure here never stops the page): a day started only if it will be
  // done well inside the timeout (the function's own, less half a minute)
  var reports = [], ends = Date.now() + (context && context.getRemainingTimeInMillis ? context.getRemainingTimeInMillis() : 300e3 - (Date.now() - t0)) - 30e3;
  try { reports = await REPORT.keep(store, gameDate(Date.now() + 5 * 60e3), ends); } catch (e) { console.error('report', e && e.stack || e); }
  // and the reports written as files for CloudFront to serve (api/report.js publish), the ones written dropped from its
  // copies (a failure here never stops the page)
  var files = [];
  try {
    files = await REPORT.publish(store, gameDate(Date.now() + 5 * 60e3), reports, {
      has: function (key) {
        return s3.send(new HeadObjectCommand({ Bucket: process.env.BUCKET, Key: key })).then(function () { return true; }, function () { return false; });
      },
      put: function (key, json) {
        // browsers keep it ten minutes; CloudFront until it's written again (and dropped then, below)
        return s3.send(new PutObjectCommand({ Bucket: process.env.BUCKET, Key: key, Body: json, ContentType: 'application/json; charset=utf-8',
                                              CacheControl: 'public, max-age=600, s-maxage=31536000' }));
      }
    });
    if (files.length) {
      var rpaths = files.map(function (f) { return '/' + REPORT.fileKey(f); });
      await cf.send(new CreateInvalidationCommand({
        DistributionId: process.env.DISTRIBUTION_ID,
        InvalidationBatch: { CallerReference: 'reports-' + date + '-' + Date.now(), Paths: { Quantity: rpaths.length, Items: rpaths } }
      }));
    }
  } catch (e) { console.error('report files', e && e.stack || e); }
  var result = { date: date, num: out.day.num, level: out.day.level, salt: out.day.salt, kids: kids, book: kept, reports: reports, files: files, ms: Date.now() - t0 };
  console.log(JSON.stringify(result));
  return result;
};
