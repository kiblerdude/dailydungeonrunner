/*
 * Daily Dungeon Runner: renders the day's page from the built template (dist/daily/page.html, made by tools/build.mjs).
 * The day's dungeon goes into the page encoded (XOR with a per-render key, then base64): it isn't secret, since the
 * game needs it, but it isn't readable either.
 */
'use strict';
var crypto = require('crypto');
var generate = require('./generate');
var kids = require('./kids');

var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function longDate(date) {
  var m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(date);
  return MONTHS[+m[2] - 1] + ' ' + (+m[3]) + ', ' + m[1];
}
function shortDate(date) {
  var m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(date);
  return MONTHS[+m[2] - 1].slice(0, 3) + ' ' + (+m[3]);
}
function encode(obj, key) {
  var data = Buffer.from(JSON.stringify(obj), 'utf8'), k = Buffer.from(key, 'latin1');
  for (var i = 0; i < data.length; i++) data[i] ^= k[i % k.length] ^ (i * 31 & 255);
  return data.toString('base64');
}
function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

// the page for a day; opts.path puts the solver's way through in it (local testing only), opts.kids makes it the kids'
// dungeon (src/kids.js) for the kids' template
function render(template, date, opts) {
  var d = opts && opts.kids ? kids.day(date, opts) : generate.day(date, opts);
  var key = crypto.randomBytes(12).toString('hex');
  var vars = {
    DATE: esc(date), LONGDATE: esc(longDate(date)), SHORTDATE: esc(shortDate(date)), NUM: String(d.num), LEVEL: String((d.level || 0) + 1), KEY: key, DATA: encode(d, key),
    TORCH: esc(d.pal.torch.main), BANNER: esc(d.pal.banner)
  };
  return { html: template.replace(/\{\{(\w+)\}\}/g, function (m, k) { return k in vars ? vars[k] : m; }), day: d };
}

module.exports = { render: render, gameDate: generate.gameDate };
