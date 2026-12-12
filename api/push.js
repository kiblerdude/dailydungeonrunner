/*
 * Daily Dungeon Runner's notifications: a browser that asked to be told is sent one when there's a new dungeon (Web
 * Push). What's kept is the address the browser's own push service gave it, the two keys that seal what's sent there,
 * and the hour (UTC) it wants telling: no name, and nothing that ties it to a run. It's gone when the player turns it
 * off, when the push service says the address is dead, or 90 days after the game was last opened there.
 * The sender puts everything the notification says in the push itself, so a thousand phones waking at once don't all
 * come asking the api. No library: the sealing is RFC 8291 (aes128gcm) and the signing RFC 8292 (VAPID), with Node's crypto.
 *
 *   parse(body)                what POST /api/push was given: {off, id} or {id, hour, sub}, or null if it won't do
 *   makeKeys()                 the pair that says a push is ours, made once (store.vapid)
 *   send(keys, sub, data)      one push; answers the push service's status
 *   tellNewDungeon(store, now) everybody whose hour this is (lambda/push/index.js runs it every hour)
 */
'use strict';
var crypto = require('crypto');
var G = require('../src/generate.js');

var KEEP_DAYS = 90, AT_ONCE = 40;
var SETTLE = 10 * 60e3;        // a push service can call an address dead for some seconds after giving it out: not believed this long
var SITE = process.env.SITE || 'https://dailydungeonrunner.com/';
// the browsers' push services, and nowhere else: the server posts to these addresses, so it can't be sent just anywhere
var SERVICES = /^(fcm\.googleapis\.com|([a-z0-9-]+\.)+push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)$/;

function b64(buf) { return Buffer.from(buf).toString('base64url'); }
function idOf(endpoint) { return crypto.createHash('sha256').update(endpoint).digest('base64url'); }

function parse(body) {
  var d, u;
  try { d = JSON.parse(body || ''); } catch (e) { return null; }
  var sub = d && (d.off ? { endpoint: d.endpoint } : d.sub);
  if (!sub || typeof sub.endpoint !== 'string' || sub.endpoint.length > 1000) return null;
  try { u = new URL(sub.endpoint); } catch (e) { return null; }
  if (u.protocol !== 'https:' || u.port || u.username || u.password || !SERVICES.test(u.hostname)) return null;
  if (d.off) return { off: true, id: idOf(sub.endpoint) };
  var k = sub.keys || {};
  if (typeof k.p256dh !== 'string' || typeof k.auth !== 'string' || k.p256dh.length > 100 || k.auth.length > 40) return null;
  var p = Buffer.from(k.p256dh, 'base64url');
  if (p.length !== 65 || p[0] !== 4 || Buffer.from(k.auth, 'base64url').length !== 16) return null;
  if (!Number.isInteger(d.hour) || d.hour < 0 || d.hour > 23) return null;
  return { id: idOf(sub.endpoint), hour: d.hour, sub: { endpoint: sub.endpoint, p256dh: k.p256dh, auth: k.auth } };
}

function makeKeys() {
  var jwk = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' });
  return { pub: b64(Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')])), jwk: jwk };
}

// what's sent, sealed so only that browser can open it (made is for checking it against the RFC's own example)
function seal(sub, text, made) {
  var ecdh = crypto.createECDH('prime256v1'), salt = made ? made.salt : crypto.randomBytes(16);
  if (made) ecdh.setPrivateKey(made.key); else ecdh.generateKeys();
  var theirs = Buffer.from(sub.p256dh, 'base64url'), ours = ecdh.getPublicKey();
  var hkdf = function (salt, ikm, info, n) { return Buffer.from(crypto.hkdfSync('sha256', ikm, salt, info, n)); };
  var ikm = hkdf(Buffer.from(sub.auth, 'base64url'), ecdh.computeSecret(theirs), Buffer.concat([Buffer.from('WebPush: info\0'), theirs, ours]), 32);
  var key = hkdf(salt, ikm, Buffer.from('Content-Encoding: aes128gcm\0'), 16), nonce = hkdf(salt, ikm, Buffer.from('Content-Encoding: nonce\0'), 12);
  var c = crypto.createCipheriv('aes-128-gcm', key, nonce), size = Buffer.alloc(4);
  size.writeUInt32BE(4096);
  return Buffer.concat([salt, size, Buffer.from([ours.length]), ours, c.update(Buffer.concat([Buffer.from(text), Buffer.from([2])])), c.final(), c.getAuthTag()]);
}

// the signature that says it's from us, for one push service, good for twelve hours
function signed(keys, endpoint, now) {
  var head = b64(JSON.stringify({ typ: 'JWT', alg: 'ES256' })) + '.' +
             b64(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: SITE }));
  var key = crypto.createPrivateKey({ key: keys.jwk, format: 'jwk' });
  return 'vapid t=' + head + '.' + b64(crypto.sign('sha256', Buffer.from(head), { key: key, dsaEncoding: 'ieee-p1363' })) + ', k=' + keys.pub;
}

async function send(keys, sub, data) {
  var res = await fetch(sub.endpoint, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000), body: seal(sub, JSON.stringify(data)),
    // held twelve hours for a phone that's off; a newer one takes the place of one still waiting
    headers: { Authorization: signed(keys, sub.endpoint, Date.now()), 'Content-Type': 'application/octet-stream',
               'Content-Encoding': 'aes128gcm', TTL: '43200', Topic: 'dungeon', Urgency: 'normal' }
  });
  try { await res.arrayBuffer(); } catch (e) {}
  return res.status;
}

// what it says: the day's dungeon, and whether anybody has got out of it yet
function words(num, champion) {
  return { title: 'Dungeon #' + num + ' is open', tag: 'dungeon',
           body: champion ? champion.name + ' got out with their soul. Will you?' : 'Not one soul has escaped it yet. Be the first.' };
}

// Which hours to tell now. A dungeon opens at 4 AM New York time, 8 or 9 UTC by the season, and the hours kept are UTC:
// in the hour before it opens nobody is told (the dungeon is nearly over), and that hour's are told once it has.
function hoursNow(now) {
  var h = new Date(now).getUTCHours(), today = G.gameDate(now);
  if (G.gameDate(now + 3600e3) !== today) return [];
  return G.gameDate(now - 3600e3) !== today ? [h, (h + 23) % 24] : [h];
}

async function tell(store, subs, now) {
  var out = { sent: 0, gone: 0, failed: 0 }, date = G.gameDate(now), next = 0;
  if (!subs.length) return out;
  var keys = await store.vapid(makeKeys), data = words(G.dungeonNumber(date), await store.champion(date));
  async function worker() {
    while (next < subs.length) {
      var s = subs[next++];
      try {
        var status = await send(keys, s.sub, data);
        if ((status === 404 || status === 410) && now - s.at > SETTLE) { await store.unsubscribe(s.id); out.gone++; }
        else if (status >= 200 && status < 300) out.sent++;
        else out.failed++;
      } catch (e) { out.failed++; }
    }
  }
  var all = [];
  for (var i = 0; i < Math.min(AT_ONCE, subs.length); i++) all.push(worker());
  await Promise.all(all);
  return out;
}

async function tellNewDungeon(store, now) {
  var hours = hoursNow(now), subs = [];
  for (var i = 0; i < hours.length; i++) subs = subs.concat(await store.subscribers(hours[i]));
  return Object.assign({ hours: hours }, await tell(store, subs, now));
}

module.exports = { parse: parse, makeKeys: makeKeys, seal: seal, signed: signed, send: send, hoursNow: hoursNow, tell: tell,
                   tellNewDungeon: tellNewDungeon, KEEP_DAYS: KEEP_DAYS };
