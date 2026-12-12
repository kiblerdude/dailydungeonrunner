/*
 * Daily Dungeon Runner's service worker: part of what lets the game install as an app, and it opens the last dungeon
 * it saw when there's no connection. The page is always fetched fresh (a new dungeon every day): the copy kept is only
 * for when the network fails. The script and stylesheet have hashed names and never change, so they're kept as
 * fetched, and the ones the latest page no longer uses are dropped. The api is never touched.
 * It also shows the notification when there's a new dungeon, for a player who asked to be told (api/push.js sends it,
 * with everything it says in it), and opens the game when it's tapped.
 * Served at /sw.js and never cached long (deploy.sh), so a new version takes over at the next visit.
 */
'use strict';
var CACHE = 'ddr-1';
var ASSET = /^\/[gs]\.[0-9a-f]+\.(js|css)$/;

self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

// keep the page, and drop the scripts and stylesheets it no longer names
function keepPage(res) {
  return Promise.all([caches.open(CACHE), res.clone().text()]).then(function (got) {
    var cache = got[0], html = got[1], used = {};
    (html.match(/\/[gs]\.[0-9a-f]+\.(js|css)/g) || []).forEach(function (p) { used[p] = true; });
    return cache.put('/', res).then(function () { return cache.keys(); }).then(function (reqs) {
      return Promise.all(reqs.map(function (r) {
        var p = new URL(r.url).pathname;
        return ASSET.test(p) && !used[p] ? cache.delete(r) : null;
      }));
    });
  });
}

self.addEventListener('push', function (e) {
  var d;
  try { d = e.data.json(); } catch (err) { d = {}; }
  // the same tag every day: yesterday's, if it's still there, gives way to today's
  e.waitUntil(self.registration.showNotification(d.title || 'A new dungeon is open', {
    body: d.body || 'It hungers. Try to get out with your soul.', tag: d.tag || 'dungeon', icon: '/icon-192.png'
  }));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  // the game if it's open already (a run started on an old day's page loads the new one), or else a new window
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (all) {
    var open = all.filter(function (c) { return new URL(c.url).pathname === '/'; })[0];
    return open ? open.focus() : self.clients.openWindow('/');
  }));
});

self.addEventListener('fetch', function (e) {
  var req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.indexOf('/api/') === 0) return;
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req.url, { cache: 'no-store', credentials: 'same-origin' }).then(function (res) {
      if (res.ok && url.pathname === '/') e.waitUntil(keepPage(res.clone()));
      return res;
    }, function () {
      // only the main game's page is kept: anywhere else (the kids' dungeon at /kids/) just fails offline
      return url.pathname === '/' ? caches.match('/').then(function (hit) { return hit || Response.error(); }) : Response.error();
    }));
    return;
  }
  if (ASSET.test(url.pathname)) {
    e.respondWith(caches.match(req).then(function (hit) {
      return hit || fetch(req).then(function (res) {
        if (res.ok) { var copy = res.clone(); e.waitUntil(caches.open(CACHE).then(function (c) { return c.put(req, copy); })); }
        return res;
      });
    }));
  }
});
