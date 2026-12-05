/*
 * Daily Dungeon Runner: the daily job. EventBridge Scheduler runs it at 4 AM New York time: it builds the new day's
 * dungeon (proving it can be finished), renders the page and uploads it as index.html, then has CloudFront drop its
 * copy. Also run once by deploy.sh. A manual run can pass {"date": "YYYY-MM-DD"} to render another day.
 * Built into dist/daily/ by tools/build.mjs alongside src/ and the page template.
 */
'use strict';
var fs = require('fs');
var path = require('path');
var { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');
var { CloudFrontClient, CreateInvalidationCommand } = require('@aws-sdk/client-cloudfront');
var { render, gameDate } = require('./src/render');

var s3 = new S3Client({});
var cf = new CloudFrontClient({});
var TEMPLATE = fs.readFileSync(path.join(__dirname, 'page.html'), 'utf8');

exports.handler = async function (event) {
  // a few minutes ahead, so a run right on the hour can't build yesterday's
  var date = event && /^\d{4}-\d\d-\d\d$/.test(event.date || '') ? event.date : gameDate(Date.now() + 5 * 60e3);
  var t0 = Date.now(), out = render(TEMPLATE, date);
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
  var result = { date: date, num: out.day.num, ms: Date.now() - t0 };
  console.log(JSON.stringify(result));
  return result;
};
