/*
 * Daily Dungeon Runner: the server's side of a day. Never sent to the browser.
 *
 * build(date, salt) lays out the day's dungeon from the date: chunks of obstacles by tier, harder later, the second
 * minute tighter still. solve() searches every way through (a press every 4 frames) and proves it can be finished
 * without a hit; course() rebuilds with another salt until one can. palette(date) is the day's colors, and day(date)
 * is everything the page needs, ready to embed (src/render.js).
 */
'use strict';
var P = require('./physics');
var Z = require('./page/zones.js');
var W = P.W, H = P.H, GROUND = P.GROUND, PX = P.PX, SPEED = P.SPEED, G = P.G, JUMP = P.JUMP, DT = P.DT;
var END_X = P.END_X, DOOR_X = P.DOOR_X, advance = P.advance, xAt = P.xAt, tAt = P.tAt, speedAt = P.speedAt, RUN = P.RUN;
var BOSSES_FROM = '2026-12-06';      // the troll and the lich: in the dungeons from this day on
var BATS_FROM = '2026-12-07';        // flyers (bats, ghosts, flaming skulls) can be stomped from this day on (o.stomp)
var CRATES_FROM = '2026-12-09';      // crates and barrels can be smashed by landing on them from this day on (o.stomp)
var HITBOX_FROM = '2026-12-09';    // what hurts is a few pixels smaller than it looks, and what you pick up a little bigger (o.fit)
var LANCES_FROM = '2026-12-09';     // a knight's lance hurts, out in front of it (o.lance)
// each zone's own creature (zones.js: beast), and the day it comes in: before then that zone has none
var ZONE_BEASTS = { stalker: '2026-12-09', risen: '2026-12-09', thrall: '2026-12-09', lurker: '2026-12-09', vampire: '2026-12-09', wyrm: '2026-12-09', roller: '2026-12-09', golem: '2026-12-09', eel: '2026-12-09', mimic: '2026-12-09',
                   strangler: '2026-12-14', pendulum: '2026-12-14', puffcap: '2026-12-14', bolt: '2026-12-14', sandworm: '2026-12-14', sentry: '2026-12-14' };
// gold that lies (from this day on): now and then a coin trail leads you wrong, into a pit or an obstacle, and around the
// troll, the demon, the lich and the dragon the gold is a cloud with no way through in it: when to jump is up to you
var DECOYS_FROM = '2026-12-10';
var SWING_FROM = '2026-12-13';      // every dungeon has a crumbling bridge (with a goblin on it) and a rope over a pit from this day on
var PLANKS_FROM = '2026-12-07';      // the solver breaks planks as a run does (a plank holds one bounce): proven from this day on
var RISE_AT = 330, THAW_AT = 290, BURST_AT = 250, VINE_LATE = 0.1;   // ...and how close a sandworm is when it bursts up out of the sand    // how far in front of the hero a risen dead comes up, and a frozen thrall breaks out of its ice
var SIZE = { crate: [34, 30], barrel: [28, 42], spikes: [44, 130], planks: [120, 48], stairs: [70, 56], foe: [26, 62],
           arrow: [30, 26], flame: [26, 165], bat: [44, 26] };

/* ---------- the day's random numbers ---------- */
function hash(s) {
  var h = 2166136261;
  for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = (h * 16777619) >>> 0; h = (h ^ (h >>> 13)) >>> 0; }
  return h || 1;
}
function rng(seed) {
  var st = hash(seed);
  function r() { st ^= st << 13; st >>>= 0; st ^= st >>> 17; st ^= st << 5; st >>>= 0; return st / 4294967296; }
  for (var i = 0; i < 20; i++) r();
  return r;
}


/* ---------- the day: a new dungeon at 4 AM Eastern ---------- */
// the dungeon's date is the New York date four hours ago, so it turns over at 4 AM ET
function gameDate(now) {
  var d = new Date((now == null ? Date.now() : now) - 4 * 3600e3);
  var p = {};
  new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(d).forEach(function (x) { p[x.type] = x.value; });
  return p.year + '-' + p.month + '-' + p.day;
}
// milliseconds until the next dungeon
function untilNext(now) {
  now = now == null ? Date.now() : now;
  var today = gameDate(now), lo = now, hi = now + 26 * 3600e3;
  while (hi - lo > 1000) { var mid = Math.floor((lo + hi) / 2); if (gameDate(mid) === today) lo = mid; else hi = mid; }
  return hi - now;
}
var EPOCH = Date.UTC(2026, 11, 1);
function dungeonNumber(date) {
  var m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(date);
  return m ? Math.round((Date.UTC(+m[1], +m[2] - 1, +m[3]) - EPOCH) / 864e5) + 1 : 0;
}


/* ---------- building a day's dungeon ---------- */
/*
 * How hard a level is. The game only ever gets harder: the level goes up by one for every day somebody escaped (the
 * stats table keeps them), and a higher level runs faster, gets to the hard stuff sooner, leaves less room between
 * things and has fewer power-ups. Each knob tops out (level 10 or so) where the dungeon can still be finished.
 */
function hardness(level) {
  var n = Math.max(0, level || 0);
  return { level: n, pace: 1 + Math.min(0.12, 0.012 * n), tiers: 1 / (1 + 0.2 * n), gaps: Math.max(0.72, 1 - 0.035 * n),
           powers: 1 + 0.15 * n };
}
function build(date, salt, only, level, zones) {
  var rnd = rng('dungeon|' + date + (salt ? '|' + salt : ''));
  var HARD = hardness(level);
  var L = { date: date, items: [], pits: [], slopes: [], end: END_X, door: DOOR_X, level: HARD.level, pace: HARD.pace };
  function between(a, b) { return a + (b - a) * rnd(); }
  function add(o) { L.items.push(o); return o; }
  function pit(x, w) { L.pits.push([x, x + w]); return add({ k: 'pit', x: x, w: w }); }
  function thing(k, x, more) {
    var o = { k: k, x: x, w: SIZE[k][0], h: SIZE[k][1] };
    for (var m in more || {}) o[m] = more[m];
    return add(o);
  }
  // coins along a single jump that takes off at x
  function arc(x, n) {
    for (var i = 1; i <= (n || 6); i++) {
      var t = i * 0.6 / ((n || 6) + 1);
      add({ k: 'coin', x: x + speedAt(x) * t, y: GROUND - 26 - (-JUMP * t - G / 2 * t * t) });
    }
  }
  // coins along a double jump that takes off at x: the second jump at the top of the first
  function twice(x) {
    var v = speedAt(x), up = -JUMP / G, h1 = JUMP * JUMP / (2 * G);
    for (var i = 1; i <= 9; i++) {
      var t = i * 1.0 / 10, y;
      if (t < up) y = -JUMP * t - G / 2 * t * t;
      else { var u = t - up; y = h1 + 700 * u - G / 2 * u * u; }
      if (y > 20) add({ k: 'coin', x: x + v * t, y: GROUND - 26 - y });
    }
  }
  // the lies: what a chunk's coins are swapped for when they lead you wrong (each from where the chunk is, at x, w wide)
  var LIES = {
    // along the floor to the edge and down into the pit
    pit: function (x, w) {
      line(x - 170, 5, GROUND - 30);
      add({ k: 'coin', x: x + 26, y: GROUND - 14 }); add({ k: 'coin', x: x + 48, y: GROUND + 12 }); add({ k: 'coin', x: x + 64, y: GROUND + 40 });
    },
    // one jump's worth of gold over a pit that needs two: follow it and you come down in the middle
    widepit: function (x) { arc(x - 20, 6); },
    // along the floor right up to it: follow it and you run into it
    crate: function (x) { line(x - 180, 5, GROUND - 30, 36); },
    barrel: function (x) { line(x - 180, 5, GROUND - 30, 36); },
    // a single jump's arc, into a post or a jet that needs a double jump
    spikes: function (x) { arc(x - 82, 5); },
    flame: function (x) { arc(x - 82, 5); },
    rapid: function (x) { arc(x - 82, 5); },
    // along the floor into a low fire
    brazier: function (x) { line(x - 180, 5, GROUND - 30, 36); },
    // the chunks with more than one thing in them: the first one lies, the rest of the gold is as it was
    pits: function (x, w) { var a = w - 100 - pitW(x + 100); LIES.pit(x, a); arc(x + a + 100 - 38, 5); },
    pitskeleton: function (x, w) { LIES.pit(x, w - 330); },
    pitplanks: function (x, w) { LIES.pit(x, w - 230); line(x + w - 230 + 124, 3, GROUND - 96, 40); },
    widepitcrate: function (x, w) { var a = w - 294; arc(x - 20, 6); arc(x + a + 178, 4); }
  };
  // the width of the pit that starts at x
  function pitW(x0) { for (var i = L.pits.length - 1; i >= 0; i--) if (L.pits[i][0] >= x0) return L.pits[i][1] - L.pits[i][0]; return 0; }
  // gold all around a big monster, from x0 - 320 to 280 past it, from the floor up as high as a double jump reaches
  // (CLOUD_TOP), never in it or right by it, and never in a line you could follow: about 26 coins, at least 30 px apart
  var CLOUD_TOP = 215;
  function cloud(x0, w, h) {
    var got = [], tries = 0;
    while (got.length < 26 && tries++ < 2000) {
      var cx = x0 - 320 + lie() * (w + 600), cy = GROUND - 26 - lie() * CLOUD_TOP;
      if (cx > x0 - 50 && cx < x0 + w + 50 && cy > GROUND - h - 30) continue;     // its wings and horns too
      if (got.some(function (c) { return Math.abs(c[0] - cx) < 30 && Math.abs(c[1] - cy) < 30; })) continue;
      got.push([cx, cy]);
    }
    got.forEach(function (c) { add({ k: 'coin', x: Math.round(c[0]), y: Math.round(c[1]) }); });
  }
  var lies = date >= DECOYS_FROM, lie = rng('lie|' + date), lastLie = -1e9;
  // the gold over a big monster: a cloud from DECOYS_FROM, before then the double jump's arc
  function bossGold(x0, w, h) { if (lies) cloud(x0, w, h); else twice(x0 - 150); }
  function slope(x, w, d0, d1) { L.slopes.push([x, x + w, d0, d1]); }
  function line(x, n, y, gap) { for (var i = 0; i < n; i++) add({ k: 'coin', x: x + i * (gap || 34), y: y }); }
  function beam(x, w, bottom) { return add({ k: 'beam', x: x, w: w, bottom: bottom }); }
  function ledge(x, w, h) { return add({ k: 'ledge', x: x, w: w, h: h }); }
  function foe(x, v, kind, more) {
    var o = { k: 'foe', x: x, w: SIZE.foe[0], h: SIZE.foe[1], v: v, kind: kind || 'skeleton', who: Math.floor(rnd() * 97) };
    for (var m in more || {}) o[m] = more[m];
    return add(o);
  }

  // each chunk puts its obstacles at x and returns how much floor it takes; every one can be cleared without a hit
  var CHUNKS = {
    crate: [1, function (x) { thing('crate', x); arc(x - 82, 5); return 34; }],
    barrel: [1, function (x) { thing('barrel', x); arc(x - 80, 5); return 28; }],
    planks: [1, function (x) { thing('planks', x); line(x + 14, 3, GROUND - 96, 40); return 120; }],
    pit: [1, function (x) { var w = Math.round(between(100, 140)); pit(x, w); arc(x - 38, 6); return w; }],
    crates: [1, function (x) { thing('crate', x); thing('crate', x + 180); arc(x - 82, 4); arc(x + 98, 4); return 214; }],
    skeleton: [1, function (x) { foe(x + 260, 70); line(x + 330, 4, GROUND - 30); return 300; }],
    stairs: [1, function (x) {
      thing('stairs', x); ledge(x + 70, 250, 96); line(x + 110, 6, GROUND - 96 - 30, 36);
      return 320;
    }],
    spikes: [2, function (x) { thing('spikes', x); line(x - 10, 3, GROUND - 190, 32); return 44; }],
    beampit: [2, function (x) {
      var w = Math.round(between(115, 135));
      pit(x, w); beam(x - 90, w + 180, GROUND - 212); arc(x - 40, 6);
      return w;
    }],
    flame: [2, function (x) {
      thing('flame', x, { cycle: 1.7, on: 0.75, phase: rnd() * 1.7 });
      line(x - 30, 3, GROUND - 200, 40);
      return 26;
    }],
    archer: [2, function (x) { foe(x + 440, 0, 'archer', { every: 1.25, n: 2 }); line(x + 120, 5, GROUND - 30); return 470; }],
    knight: [2, function (x) { foe(x + 390, 210, 'knight'); line(x + 40, 4, GROUND - 120); return 420; }],
    bat: [2, function (x) {
      thing('bat', x, { period: 2.2, phase: rnd() * 6.283 });
      line(x - 20, 3, GROUND - 40, 40);
      return 44;
    }],
    pits: [2, function (x) {
      var a = Math.round(between(100, 120)), b = Math.round(between(100, 120));
      pit(x, a); pit(x + a + 100, b); arc(x - 38, 5); arc(x + a + 100 - 38, 5);
      return a + 100 + b;
    }],
    twoplanks: [1, function (x) { thing('planks', x); thing('planks', x + 200); line(x + 14, 3, GROUND - 96, 40); line(x + 214, 3, GROUND - 96, 40); return 320; }],
    bridge: [2, function (x) {
      thing('planks', x); thing('planks', x + 190); thing('planks', x + 380);
      line(x + 20, 12, GROUND - 110, 40);
      return 500;
    }],
    crateplanks: [2, function (x) { thing('crate', x); thing('planks', x + 170); arc(x - 82, 5); return 290; }],
    spikecrate: [3, function (x) { thing('spikes', x); thing('crate', x + 230); arc(x + 148, 5); return 264; }],
    pitskeleton: [3, function (x) {
      var w = Math.round(between(110, 130));
      pit(x, w); foe(x + w + 300, 70); arc(x - 38, 6);
      return w + 330;
    }],
    flames: [3, function (x) {
      var ph = rnd() * 1.7;
      thing('flame', x, { cycle: 1.7, on: 0.75, phase: ph });
      thing('flame', x + 300, { cycle: 1.7, on: 0.75, phase: ph + 0.85 });
      line(x + 110, 3, GROUND - 40, 40);
      return 326;
    }],
    beamcrates: [3, function (x) {
      beam(x - 60, 600, GROUND - 212);
      thing('crate', x + 60); thing('barrel', x + 300); thing('crate', x + 500);
      arc(x - 22, 4); arc(x + 220, 4); arc(x + 418, 4);
      return 534;
    }],
    hop: [3, function (x) {
      var a = Math.round(between(90, 105)), b = Math.round(between(95, 110));
      pit(x, a); ledge(x + a, 170, 70); pit(x + a + 170, b);
      line(x + a + 20, 4, GROUND - 70 - 32, 36);
      return a + 170 + b;
    }],
    // the skeleton far enough past the planks that clearing them doesn't land you in its arms
    plankskeleton: [3, function (x) { thing('planks', x); foe(x + 420, 70); line(x + 14, 3, GROUND - 96, 40); return 450; }],
    // the second minute: tighter, two or three things at once
    plankspikes: [4, function (x) { thing('planks', x); thing('spikes', x + 250); line(x + 150, 4, GROUND - 200, 34); return 294; }],
    plankflame: [4, function (x) {
      thing('planks', x); thing('flame', x + 260, { cycle: 1.7, on: 0.75, phase: rnd() * 1.7 });
      line(x + 14, 3, GROUND - 96, 40);
      return 286;
    }],
    gauntlet: [4, function (x) {
      thing('crate', x); thing('planks', x + 200); foe(x + 600, 70);
      arc(x - 82, 4); line(x + 214, 3, GROUND - 96, 40);
      return 630;
    }],
    pitplanks: [4, function (x) {
      var w = Math.round(between(100, 120));
      pit(x, w); thing('planks', x + w + 110); arc(x - 38, 5); line(x + w + 124, 3, GROUND - 96, 40);
      return w + 230;
    }],
    knightplanks: [4, function (x) { thing('planks', x); foe(x + 800, 210, 'knight'); line(x + 14, 3, GROUND - 96, 40); return 830; }],
    beamplanks: [4, function (x) {
      beam(x - 60, 420, GROUND - 212); thing('planks', x + 60); thing('barrel', x + 300);
      line(x + 74, 3, GROUND - 96, 40); arc(x + 220, 4);
      return 330;
    }],
    barrelplanks: [4, function (x) {
      thing('barrel', x); thing('planks', x + 210); thing('planks', x + 400); thing('crate', x + 640);
      arc(x - 80, 5); line(x + 224, 8, GROUND - 110, 40);
      return 674;
    }],
    barrelknight: [3, function (x) { thing('barrel', x); foe(x + 770, 210, 'knight'); arc(x - 80, 5); return 800; }],
    // a slime hops toward you: stomp it, or run under it while it's up
    slime: [2, function (x) { foe(x + 300, 55, 'slime', SLIME); line(x + 360, 4, GROUND - 30); return 330; }],
    // a spring slime: big hops, timed to sail right over a hero who keeps running; jump and you meet it in the air
    hopper: [3, function (x) { foe(x + 340, 60, 'slime', HOPPER); line(x + 250, 5, GROUND - 30, 34); return 380; }],
    slimes: [3, function (x) { foe(x + 300, 55, 'slime', SLIME); foe(x + 520, 55, 'slime', SLIME); line(x + 40, 4, GROUND - 120); return 550; }],
    // a brazier: a low fire, jumped any time
    brazier: [2, function (x) {
      thing('flame', x, { kind: 'low', w: 34, h: 70, cycle: 1.4, on: 0.7, phase: rnd() * 1.4 });
      arc(x - 70, 5);
      return 34;
    }],
    // a quick jet: short bursts, close together
    rapid: [3, function (x) {
      thing('flame', x, { kind: 'rapid', cycle: 1.0, on: 0.4, phase: rnd() * 1.0 });
      line(x - 30, 3, GROUND - 200, 40);
      return 26;
    }],
    // too long for one jump: a double jump (or a stomp) gets you across
    widepit: [2, function (x) {
      var w = Math.round(speedAt(x) * between(0.8, 0.9));          // one jump carries about 0.68 s of running
      pit(x, w); twice(x - 20);
      return w;
    }],
    // a pack of the same walker, too close together to land between
    pack: [2, function (x) {
      var who = Math.floor(rnd() * 97);
      foe(x + 300, 70, 'skeleton', { who: who }); foe(x + 380, 70, 'skeleton', { who: who }); foe(x + 460, 70, 'skeleton', { who: who });
      line(x + 40, 5, GROUND - 200, 36);
      return 490;
    }],
    // a woodpile: four crates with no room between them to land
    woodpile: [2, function (x) {
      for (var c = 0; c < 4; c++) thing('crate', x + c * 60);
      twice(x - 90);
      return 214;
    }],
    // a pit with a walker waiting on its far side, just where one jump would land
    pitfoe: [3, function (x) {
      var w = Math.round(between(110, 130)), want = x + w + 50, fx = want;
      // where it starts so it's at `want` when the hero gets to the pit (it starts walking once it's on screen)
      for (var k = 0; k < 4; k++) fx = want + 70 * Math.max(0, tAt(x) - tAt(fx - W + PX - 40));
      pit(x, w); foe(fx, 70); twice(x - 20);
      return w + 120;
    }],
    widepitcrate: [4, function (x) {
      var w = Math.round(speedAt(x) * between(0.8, 0.88));
      pit(x, w); twice(x - 20); thing('crate', x + w + 260); arc(x + w + 178, 4);
      return w + 294;
    }],
    // a hill: up a ramp, along the top, and a long slide down the far side (faster and faster)
    hill: [2, function (x) {
      var up = Math.round(between(190, 250)), top = Math.round(between(120, 260)), down = Math.round(between(260, 380));
      var h = Math.round(between(40, 72));
      slope(x, up, 0, -h); slope(x + up, top, -h, -h); slope(x + up + top, down, -h, 0);
      line(x + up + 10, Math.max(2, Math.floor(top / 40)), GROUND - h - 30, 40);
      return up + top + down;
    }],
    // a dip: a slide down into it, gold along the bottom, and back up the other side
    dip: [2, function (x) {
      var down = Math.round(between(240, 360)), bottom = Math.round(between(120, 240)), up = Math.round(between(190, 250));
      var d = Math.round(between(30, 48));
      slope(x, down, 0, d); slope(x + down, bottom, d, d); slope(x + down + bottom, up, d, 0);
      line(x + down + 10, Math.max(2, Math.floor(bottom / 40)), GROUND + d - 30, 40);
      return down + bottom + up;
    }],
    // the long slide: a long way down, then a short climb back up
    slide: [3, function (x) {
      var down = Math.round(between(520, 760)), up = Math.round(between(220, 260)), d = Math.round(between(44, 56));
      slope(x, down, 0, d); slope(x + down, up, d, 0);
      for (var c = 0; c < 6; c++) { var cx = x + 60 + c * (down - 120) / 5; add({ k: 'coin', x: cx, y: GROUND + d * (cx - x) / down - 30 }); }
      return down + up;
    }],
    // a dragon's head on the floor, breathing fire along it toward you
    dragon: [3, function (x) {
      thing('flame', x + 140, { kind: 'breath', w: 34, h: 46, len: 140, cycle: 2.0, on: 0.9, phase: rnd() * 2.0 });
      line(x + 20, 4, GROUND - 150, 36);
      return 174;
    }]
  };
  // the zones' own creatures, each put down only in its zone (see zoneBeast); like CHUNKS, each returns the floor it takes
  var BEAST_CHUNKS = {
    // the stalker (the Void): seen coming, then gone as it closes in; remember where it was and jump it, or land on it blind
    stalker: function (x) { foe(x + 300, 80, 'stalker'); line(x + 40, 4, GROUND - 120); return 330; },
    // the risen dead (the Crypt): a fresh grave that a corpse claws its way out of as you come (see rise below)
    // the frozen thrall (the Frostvault): frozen in a block of ice, standing still, until you come close; then it breaks out and walks
    thrall: function (x) { foe(x + 320, 90, 'thrall', { thaw: true }); line(x + 40, 4, GROUND - 120); return 350; },
    // the bog lurker (the Mire): wades at you, sinking into the bog and coming back up (sink: physics.js); over it while it's under
    lurker: function (x) { foe(x + 320, 40, 'lurker', { sink: 2.6, phase: rnd() * 2.6 }); line(x + 40, 4, GROUND - 120); return 350; },
    // the vampire (the Blood Court): stalks at you in long, slow leaps, cape spread, at the top of one as it meets you (high)
    vampire: function (x) { foe(x + 320, 60, 'vampire', { w: 30, h: 58, hop: 118, hopT: 1.15, high: 1 }); line(x + 40, 4, GROUND - 60); return 350; },
    // the ember wyrmling (the Furnace): stays in its pool of lava and leaps straight up out of it, over and over; time it
    wyrm: function (x) { foe(x + 300, 0, 'wyrm', { w: 34, h: 30, hop: 135, hopT: 1.5 }); line(x + 40, 4, GROUND - 60); return 330; },
    // the bone roller (the Bone Pit): a ball of bones and skulls bowling at you, fast and low
    roller: function (x) { foe(x + 340, 190, 'roller', { w: 38, h: 38 }); line(x + 40, 4, GROUND - 60); return 370; },
    // the ash golem (the Ashen Keep): a hulk of burnt stone, taller than you, plodding at you; over it, or onto its head
    golem: function (x) { foe(x + 320, 35, 'golem', { w: 40, h: 78 }); line(x + 40, 4, GROUND - 60); return 350; },
    // the grate eel (the Sunken Hall): lives under a grate in the floor and rears up out of it, then drops back (sink:
    // physics.js); it stays where it is, so it's over it while it's down
    eel: function (x) { foe(x + 300, 0, 'eel', { w: 30, h: 70, sink: 1.9, phase: rnd() * 1.9 }); line(x + 40, 4, GROUND - 120); return 330; },
    // the mimic (the Gilded Vault): a treasure chest that sits still until you're close (thaw, as a frozen thrall), then bites
    mimic: function (x) { foe(x + 320, 110, 'mimic', { w: 36, h: 32, thaw: true }); line(x + 40, 4, GROUND - 60); return 350; },
    risen: function (x) { foe(x + 320, 50, 'risen', { rise: true }); line(x + 60, 4, GROUND - 30); return 350; },
    // the strangler vine (the Overgrown Ruins): hangs out of reach, drops to just over your head and hangs there, then
    // pulls back up (low: physics.js). Run under it, but there's a crate under it too: jump that while the vine is up
    strangler: function (x) {
      add({ k: 'beam', kind: 'vine', x: x + 250, w: 46, bottom: GROUND - 310, low: GROUND - 74, cycle: 2.6, on: 0.9, phase: 0 });
      thing('crate', x + 262); line(x + 40, 4, GROUND - 30);
      return 340;
    },
    // the pendulum (the Clockwork Foundry): a blade swinging low through the hall; through while it's up, or over it
    pendulum: function (x) {
      thing('flame', x + 300, { kind: 'pendulum', w: 40, h: 90, cycle: 1.8, on: 0.55, phase: rnd() * 1.8 });
      line(x + 40, 4, GROUND - 30);
      return 360;
    },
    // the puffcap (the Glowcap Grotto): a giant mushroom; its side bursts a cloud of spores at you, its cap throws you high
    // (spring: physics.js), up to the gold over it
    puffcap: function (x) {
      foe(x + 300, 0, 'puffcap', { w: 42, h: 40, spring: 1 });
      line(x + 330, 4, GROUND - 250, 36);
      return 360;
    },
    // the lightning rod (the Storm Spire): lightning strikes the floor by it on a beat and the wet stone crackles for a
    // moment (the jet's box, low and wide): jump it while it's live
    bolt: function (x) {
      thing('flame', x + 300, { kind: 'bolt', w: 100, h: 30, cycle: 1.6, on: 0.5, phase: rnd() * 1.6 });
      line(x + 40, 4, GROUND - 30);
      return 420;
    },
    // the sandworm (the Sand Tomb): a hump of sand running at you, then it bursts up (burrow: see below) and comes on
    sandworm: function (x) { foe(x + 420, 170, 'sandworm', { w: 34, h: 66, burrow: true }); line(x + 40, 4, GROUND - 120); return 400; },
    // the crystal sentry (the Crystal Caverns): a crystal on the floor that glows, then fires a beam along the floor in
    // front of it (the dragon head's fire, physics.js): be in the air when it fires, and over the crystal too
    sentry: function (x) {
      thing('flame', x + 340, { kind: 'sentry', w: 30, h: 56, len: 220, cycle: 2.2, on: 0.45, phase: rnd() * 2.2 });
      line(x + 40, 4, GROUND - 150);
      return 400;
    }
  };
  // for the dev server's asset review: just the names of every chunk there is
  if (only === 'names') return Object.keys(CHUNKS).concat(Object.keys(BEAST_CHUNKS));
  // the beast whose zone x is in, well inside it (not where two zones blend, all the way to where its chunk ends), or null
  var plan = zones || Z.zonePlan(date);                     // zones: the dev server's demo, a run all in one zone
  function zoneBeast(x) {
    var a = Z.zoneAt(plan, x, PX, RUN), b = Z.zoneAt(plan, x + 700, PX, RUN), k = a.a.beast;
    return k && ZONE_BEASTS[k] && date >= ZONE_BEASTS[k] && a.k === 0 && b.k === 0 && b.a === a.a ? k : null;
  }
  var SLIME = { w: 34, h: 28, hop: 80, hopT: 0.8 };
  var HOPPER = { w: 40, h: 46, hop: 95, hopT: 0.9, high: 1 };
  // the high road: a line of one-way shelves up near the ceiling, gold along it and a chest in the middle, for
  // whoever double jumps up to it; everything below still has its way through on the floor
  var SHELF_TOP = GROUND - 170;
  // Up there it's no stroll: past the first shelf, every wide one but the chest's has something in the way, a crate,
  // a barrel or a skeleton on guard who walks to meet you and stops at the edge. They stand on the shelf (base), so
  // they never touch anyone down on the floor, and there's room to land before them and to take off over them.
  var ROAD_THINGS = ['crate', 'barrel', 'guard'];
  function highRoad(x0) {
    var end = x0 + between(900, 1600), sx = x0, segs = [];
    while (sx < end) {
      var w = Math.round(between(170, 340));
      add({ k: 'shelf', x: sx, w: w, top: SHELF_TOP });
      segs.push([sx, w]);
      sx += w + Math.round(between(60, 110));
    }
    var chest = Math.floor(segs.length / 2), mid = segs[chest];
    add({ k: 'power', x: mid[0] + mid[1] / 2, y: SHELF_TOP - 40, p: 'chest', road: true });
    segs.forEach(function (sg, i) {
      var a = sg[0], w = sg[1], at = -1e9;
      if (i > 0 && i !== chest && w >= 220) {
        var what = ROAD_THINGS[Math.floor(rnd() * ROAD_THINGS.length)];
        at = Math.round(a + w * between(0.5, 0.62));
        if (what === 'guard') foe(at + 40, 45, 'skeleton', { base: SHELF_TOP, min: a + 70 });
        else thing(what, at, { base: SHELF_TOP });
        for (var c = 0; c < 3; c++) add({ k: 'coin', x: at - 30 + c * 40, y: SHELF_TOP - 90 - (c === 1 ? 14 : 0) });
      }
      // gold along the shelf, but not where the thing in the way stands
      for (var cx = a + 20; cx < a + w - 10; cx += 36) if (cx < at - 70 || cx > at + 90) add({ k: 'coin', x: cx, y: SHELF_TOP - 26 });
    });
    return sx;
  }
  var BEAMS = ['beampit', 'beamcrates', 'beamplanks'];
  var names = Object.keys(CHUNKS), x = 900, last = '', lastPower = 900, roadEnd = -1e9;
  var TIGHT = ['flame', 'flames', 'plankflame', 'spikes', 'plankspikes', 'spikecrate', 'rapid'];
  var POWERS = ['shield', 'boots', 'light', 'chest'], powerOrder = [];
  while (POWERS.length) powerOrder.push(POWERS.splice(Math.floor(rnd() * POWERS.length), 1)[0]);
  // the dragon at the end, with room before it, and the demon halfway
  var BOSS_X = END_X - 560, DEMON_X = Math.round(PX + RUN / 2), demonAt = 0;
  // and from Dec 7, 2026, a troll a quarter of the way and a lich at three quarters (earlier days stay as they were)
  var MINIS = date >= BOSSES_FROM ? [{ k: 'troll', at: Math.round(PX + RUN / 4), w: P.TROLL_W, h: P.TROLL_H },
                                     { k: 'lich', at: Math.round(PX + RUN * 3 / 4), w: P.LICH_W, h: P.LICH_H }] : [];
  // and from SWING_FROM, a crumbling bridge between the troll and the demon, and a rope over a pit between the demon and
  // the lich: one of each in every dungeon
  var SWINGS = date >= SWING_FROM ? [{ k: 'crumble', at: Math.round(PX + RUN * 3 / 8) }, { k: 'rope', at: Math.round(PX + RUN * 5 / 8) }] : [];
  function nearDemon(at) {
    if (at > DEMON_X - 2600 && at < DEMON_X + 1300) return true;
    for (var m = 0; m < MINIS.length; m++) if (at > MINIS[m].at - 2600 && at < MINIS[m].at + 1300) return true;
    for (m = 0; m < SWINGS.length; m++) if (at > SWINGS[m].at - 2600 && at < SWINGS[m].at + 1600) return true;
    return false;
  }
  // The bridge: over a pit about two seconds' run wide (too wide to jump), it starts to go the moment it's stood on, and a
  // goblin walks across it at the hero: a stomp on its head is the bounce that gets you over. The rope: over a pit as
  // wide, swinging under the ceiling; catch it, ride the swing and let go before the spikes get to your hands.
  function swing(k, x0) {
    var v = speedAt(x0) * HARD.pace, w = Math.round(1.93 * v);
    if (k === 'crumble') {
      pit(x0, w).kind = 'crumble';
      add({ k: 'crumble', x: x0, w: w });
      foe(x0 + Math.round(330 * v / SPEED), 55, 'goblin', { cb: 1, min: x0 + 14 });
      line(x0 + Math.round(w * 0.5), 4, GROUND - 180, 36);
    } else {
      w = Math.round(2.0 * v);
      pit(x0, w).kind = 'rope';
      var ax = x0 + Math.round(0.7 * v);
      add({ k: 'rope', x: ax, len: 228, period: 2.4, phase: rnd() * 2.4 });
      // gold along the swing, where the feet go
      [-40, 30, 100, 160].forEach(function (dx) { add({ k: 'coin', x: ax + dx, y: Math.round(P.ROPE_Y + Math.sqrt(200 * 200 - dx * dx) + P.HANDS - 26) }); });
    }
    return w;
  }
  while (x < BOSS_X - 1150) {
    var sw = null;
    for (var si = 0; si < SWINGS.length; si++) if (!SWINGS[si].placed && x > SWINGS[si].at - 1100) { sw = SWINGS[si]; break; }
    if (sw) {
      var sAt = Math.max(x + 300, sw.at);
      sw.placed = true;
      x = sAt + swing(sw.k, sAt) + 720; last = '';
      continue;
    }
    // the troll and the lich: a clear run up to them (the troll's shockwaves roll back along it), gold over, room after
    var mini = null;
    for (var mm = 0; mm < MINIS.length; mm++) if (!MINIS[mm].placed && x > MINIS[mm].at - 1100) { mini = MINIS[mm]; break; }
    if (mini) {
      var mAt = Math.max(x + 440, mini.at);
      mini.placed = true;
      if (mini.k === 'troll') add({ k: 'troll', x: mAt, w: mini.w, h: mini.h, every: 2.0, style: hash('troll|' + date) % 3 });
      else add({ k: 'lich', x: mAt, w: mini.w, h: mini.h, period: 2.6, phase: rnd() * 2.6, style: hash('lich|' + date) % 3 });
      // (the lich floats up to 150 px off the floor: none of its gold anywhere it goes)
      bossGold(mAt, mini.w, mini.k === 'lich' ? 150 + mini.h : mini.h);
      x = mAt + mini.w + 720; last = '';
      continue;
    }
    // the demon: a clear run up to it, gold over the top of it, and room after
    if (!demonAt && x > DEMON_X - 1100) {
      demonAt = Math.max(x + 380, DEMON_X);
      add({ k: 'demon', x: demonAt, w: P.DEMON_W, h: P.DEMON_H, style: hash('demon|' + date) % 3 });
      bossGold(demonAt, P.DEMON_W, P.DEMON_H);
      x = demonAt + P.DEMON_W + 720; last = '';
      continue;
    }
    // the first minute works up through three tiers, the rest is the fourth
    var tier = x < 5600 * HARD.tiers ? 1 : x < 11200 * HARD.tiers ? 2 : x < xAt(60) * HARD.tiers ? 3 : 4;
    // the newest tier comes up most, the earlier ones now and then
    // a high road now and then from the second tier, never too close to the last one, the demon or the exit
    if (!only && tier >= 2 && x - roadEnd > 2400 && x < END_X - 4200 && !nearDemon(x) && !nearDemon(x + 1700) && rnd() < 0.4) roadEnd = highRoad(x + 60);
    var underRoad = x < roadEnd + 200;
    // in a zone with a beast of its own, it comes up about one time in three (its roll only there, so other days and
    // other zones build as they always did)
    var beast = only ? null : zoneBeast(x), name = null;
    if (beast && last !== beast && rnd() < 0.35) name = beast;
    var pool = names.filter(function (n) {
      if (only) return only.indexOf(n) >= 0;
      return CHUNKS[n][0] <= tier && (tier < 4 || CHUNKS[n][0] > 1) && n !== last && !(underRoad && BEAMS.indexOf(n) >= 0);
    });
    var fresh = pool.filter(function (n) { return CHUNKS[n][0] === tier; });
    if (!name) { var pickFrom = only || (rnd() < 0.65 && fresh.length ? fresh : pool); name = pickFrom[Math.floor(rnd() * pickFrom.length)]; }
    // fire jets and spike posts need room on either side: a jet's timing leaves no slack right after another tall thing
    if (tier === 4 && TIGHT.indexOf(name) >= 0 && TIGHT.indexOf(last) >= 0) x += 130;
    // no power-up near the dragon or the demon: holy light would walk you through them
    if (x - lastPower > 3800 * HARD.powers && BEAMS.indexOf(name) < 0 && x < BOSS_X - 2400 && !nearDemon(x)) {
      add({ k: 'power', x: x - 110, y: GROUND - 150, p: powerOrder[(L.items.filter(function (o) { return o.k === 'power' && !o.road; }).length) % 4] });
      lastPower = x;
    }
    var before = L.items.length, w = (BEAST_CHUNKS[name] || CHUNKS[name][1])(x);
    if (only) (L.starts = L.starts || []).push([x, w]);                        // the asset review: where each chunk is
    // now and then, from the second tier on, its gold lies (its own random numbers: the layout doesn't move); never
    // two lies close together, and never near a big monster, where the gold is a cloud anyway
    if (lies && LIES[name] && tier >= 2 && x - lastLie > 2000 && !nearDemon(x) && x < BOSS_X - 2400 && lie() < 0.45) {
      L.items = L.items.slice(0, before).concat(L.items.slice(before).filter(function (o) { return o.k !== 'coin'; }));
      LIES[name](x, w);
      lastLie = x;
    }
    last = name;
    // past the demon, the gaps close up a little more
    x += w + Math.round(HARD.gaps * (tier === 1 ? between(270, 420) : tier === 2 ? between(230, 360) : tier === 3 ? between(190, 300)
                        : demonAt ? between(140, 220) : between(150, 240)));
  }
  // the dragon: stomp its head or double jump right over it; a touch takes every heart. Its fire comes in bursts.
  add({ k: 'boss', x: BOSS_X, w: P.BOSS_W, h: P.BOSS_H, cycle: 1.6, on: 0.6, phase: rnd() * 1.6, style: hash('boss|' + date) % 4 });
  if (lies) cloud(BOSS_X, P.BOSS_W, P.BOSS_H);
  // the last stretch: a line of coins to the exit
  // (from DECOYS_FROM, the dragon's cloud of gold reaches most of the way there: the line starts past it)
  if (lies) line(END_X - 100, 3, GROUND - 30, 40); else line(END_X - 300, 7, GROUND - 30, 40);
  // five sacks of gold where grabbing one is a risk: just over a fire jet's tip, just over a spike post's tips, low in a
  // wide pit, in a bat's path, skimming a dragon's fire. Spread through the run, from their own random numbers so the
  // layout doesn't move; nothing about them blocks the way, so skipping one is always safe
  var lure = rng('lure|' + date), spots = [];
  L.items.forEach(function (o) {
    if (o.k === 'flame' && o.kind !== 'low' && o.kind !== 'breath') spots.push({ x: o.x + o.w / 2, y: GROUND - o.h - 34 });
    else if (o.k === 'flame' && o.kind === 'breath') spots.push({ x: o.x - o.len / 2, y: GROUND - 52 });
    else if (o.k === 'spikes') spots.push({ x: o.x + o.w / 2, y: GROUND - o.h - 34 });
    else if (o.k === 'pit' && o.w >= 180 && !o.kind) spots.push({ x: o.x + o.w / 2, y: GROUND - 14 });
    else if (o.k === 'bat') spots.push({ x: o.x + o.w / 2, y: GROUND - 150 });
  });
  spots = spots.filter(function (sp) { return sp.x > 1500 && sp.x < END_X - 1000; });
  for (var part = 0; part < 5 && spots.length >= 5; part++) {
    var sp = spots[Math.floor((part + lure()) * spots.length / 5)];       // one from each fifth of the spots, in order
    // no plain coin right on top of it
    L.items = L.items.filter(function (o) { return !(o.k === 'coin' && Math.abs(o.x - sp.x) < 30 && Math.abs(o.y - sp.y) < 30); });
    add({ k: 'bag', x: sp.x, y: sp.y });
  }
  // each fire and flyer's look, from where it is (not the random numbers, so the layout doesn't move with it)
  L.items.forEach(function (o) {
    if (o.k === 'flame') o.style = hash('flame|' + date + '|' + o.x) % 4;      // fire, blue, green, purple
    if (o.k === 'bat') o.style = hash('bat|' + date + '|' + o.x) % 3;          // a bat, a ghost, a flaming skull
    // the lance the black and crimson knights carry (the third look, a minotaur, has an axe: the page picks a look by who % 3)
    if (o.k === 'foe' && o.kind === 'knight' && o.who % 3 < 2 && date >= LANCES_FROM) o.lance = 83;
    if (date >= HITBOX_FROM) o.fit = 1;                                       // see FIT and REACH in physics.js
    if (o.k === 'bat' && date >= BATS_FROM) o.stomp = 1;                      // land on it and it's gone, like a foe
    if ((o.k === 'crate' || o.k === 'barrel') && date >= CRATES_FROM) o.stomp = 1;   // land on it and it's smashed
  });
  L.items.sort(function (a, b) { return a.x - b.x; });
  L.items.forEach(function (o, i) { o.id = i; });
  // the run's pace, now the slopes are down: when things come on screen and let fly goes by it
  L.slopes.sort(function (a, b) { return a[0] - b[0]; });
  P.track(L);
  L.items.forEach(function (o) { if (o.k === 'troll') o.t0 = P.tOf(L, o.x - 700); });
  // a strangler vine starts down just after the hero gets to it (VINE_LATE): jump its crate as you come and you're under
  // it while it's still up; jump late and it has you. Whatever its phase, the same for everyone (the hero can't slow down)
  L.items.forEach(function (o) { if (o.k === 'beam' && o.low != null) o.phase = o.cycle - ((P.tOf(L, o.x) + VINE_LATE) % o.cycle); });
  L.foes = L.items.filter(function (o) { return o.k === 'foe'; });
  L.arrows = [];
  L.foes.forEach(function (e) {
    e.tAct = P.tOf(L, e.x - W + PX - 40);                 // when it comes on screen
    // the frozen thrall: it starts walking (breaks out of its ice) when the hero's THAW_AT away, not when it comes on screen
    if (e.thaw) { e.tAct = P.tOf(L, e.x - THAW_AT); delete e.thaw; }
    // the risen dead: up out of its grave when the hero's RISE_AT away (on every screen, it's in sight long before), then it walks
    if (e.rise === true) { e.rise = P.tOf(L, e.x - RISE_AT); e.tAct = e.rise + P.RISE_T; }
    // the sandworm: on the move under the sand from when it comes on screen, up out of it when it's BURST_AT from the hero
    if (e.burrow) {
      var tb = e.tAct;
      while (tb < e.tAct + 12 && P.foeX(e, tb) - P.xOf(L, tb) > BURST_AT) tb += DT;
      e.rise = tb; delete e.burrow;
    }
    if (e.high) {
      // when it meets the hero, then the first hop held back so it's at the top of a hop right then
      var tm = e.tAct;
      while (tm < e.tAct + 8 && P.xOf(L, tm) < P.foeX(e, tm)) tm += DT;
      var k = Math.floor((tm - e.tAct) / e.hopT - 0.5);
      e.wait = Math.max(0, tm - (k + 0.5) * e.hopT - e.tAct);
    }
    if (e.kind !== 'archer') return;
    for (var i = 0; i < e.n; i++) {
      var ts = e.tAct + 0.35 + i * e.every;
      if (e.x - P.xOf(L, ts) > 160) L.arrows.push({ k: 'arrow', from: e, ts: ts, x0: e.x - 24, w: SIZE.arrow[0], h: SIZE.arrow[1] });
    }
  });
  return L;
}


function solve(L, step, record, maxJ) {
  step = step || 4;
  var frames = Math.ceil(P.tOf(L, L.end) / DT), states = [fresh(maxJ)];
  // each way through keeps the planks it has broken (their numbers, in order, as a string): a run breaks a plank the first
  // time it lands on it, so a route that bounces on one twice would lose a heart
  var planks = L.date >= PLANKS_FROM ? L.items.filter(function (o) { return o.k === 'planks'; }) : null, broke = -1;
  var dead = false, hooks = {
    hit: function () { dead = true; }, fall: function () { dead = true; }, boss: function () { dead = true; },
    solid: function () { dead = true; }
  };
  if (planks) hooks.planks = function (o) { broke = planks.indexOf(o); };
  for (var f = 0; f < frames; f++) {
    var next = {}, t = f * DT, n = 0;
    for (var i = 0; i < states.length; i++) {
      var presses = f % step === 0 ? [false, true] : [false];
      for (var j = 0; j < presses.length; j++) {
        var s = states[i];
        if (presses[j] && !s.grounded && s.used >= s.maxJ) continue;
        var c = { y: s.y, vy: s.vy, used: s.used, grounded: s.grounded, maxJ: s.maxJ, slain: s.slain, p: s.p, br: s.br,
                  rx: s.rx, rr: s.rr, rd0: s.rd0, rlast: s.rlast, cx: s.cx, ct: s.ct, cf: s.cf };
        if (record && presses[j]) c.p = { f: f, prev: s.p };
        var mine = planks && s.br ? s.br.split(',') : [];
        for (var m = 0; m < mine.length; m++) planks[+mine[m]].broken = true;
        dead = false; broke = -1;
        advance(L, c, presses[j], t, hooks);
        for (m = 0; m < mine.length; m++) planks[+mine[m]].broken = false;
        if (dead) continue;
        if (planks) {
          // a plank behind the hero never matters again, so it's forgotten (and the ways through it merge)
          var keep = broke >= 0 ? mine.concat(String(broke)) : mine, hx = P.xOf(L, t + DT) - P.HALF;
          c.br = keep.filter(function (b) { return planks[+b].x + planks[+b].w > hx; })
                     .sort(function (a, b) { return a - b; }).join(',');
        }
        // a bridge or a rope well behind never matters again: forgotten, so the ways past it merge
        var bx = P.xOf(L, t + DT);
        if (c.cx && bx > c.cx + 1400) c.cx = c.ct = c.cf = 0;
        if (c.rlast && !c.rx && bx > c.rlast + 1000) c.rlast = 0;
        var key = Math.round(c.y) + '|' + Math.round(c.vy / 8) + '|' + c.used + '|' + (c.grounded ? 1 : 0) + (c.slain ? 's' : '') + (c.br ? '|' + c.br : '') +
                  (c.rx ? '|r' + Math.round(c.rr) : '') + (c.rlast ? '|l' : '') + (c.cx ? '|c' + Math.round(c.ct / DT) + ':' + c.cf : '');
        if (!next[key]) { next[key] = c; n++; }
      }
    }
    if (!n) return { ok: false, x: P.xOf(L, t), t: t };
    states = [];
    for (var k in next) states.push(next[k]);
    if (states.length > 2500) states = states.filter(function (s, i2) { return i2 % 2 === 0; });
  }
  var path = [];
  if (record) for (var q = states[0].p; q; q = q.prev) path.unshift(q.f);
  return { ok: true, x: L.end, path: path };
}
function fresh(maxJ) { return { y: GROUND, vy: 0, used: 0, grounded: true, maxJ: maxJ || 2, slain: false, br: '', rx: 0, rr: 0, rd0: 0, rlast: 0, cx: 0, ct: 0, cf: 0 }; }
// the day's dungeon, rebuilt with another salt until there's a way through
function course(date, level) {
  for (var salt = 0; salt < 16; salt++) {
    var L = build(date, salt, null, level);
    L.salt = salt;
    if (solve(L).ok) return L;
  }
  var L0 = build(date, 0, null, level);
  L0.salt = 0;
  return L0;
}


/* ---------- the day's colors ---------- */
// a core palette (dark stone, warm gold, red danger) that never changes, and a clearly different tint every day:
// the stone's hue, the torches' flame, the banners and their sigil, the moss
var TORCHES = [
  { name: 'amber', main: '#f59e0b', core: '#fde68a', glow: [245, 158, 11] },
  { name: 'emerald', main: '#22c55e', core: '#bbf7d0', glow: [34, 197, 94] },
  { name: 'azure', main: '#38bdf8', core: '#e0f2fe', glow: [56, 189, 248] },
  { name: 'violet', main: '#a855f7', core: '#f3e8ff', glow: [168, 85, 247] },
  { name: 'crimson', main: '#f43f5e', core: '#ffe4e6', glow: [244, 63, 94] },
  { name: 'white', main: '#e2e8f0', core: '#ffffff', glow: [226, 232, 240] },
  { name: 'teal', main: '#2dd4bf', core: '#ccfbf1', glow: [45, 212, 191] }
];
var BANNERS = ['#b91c1c', '#1d4ed8', '#15803d', '#7e22ce', '#c2410c', '#0f766e', '#be185d', '#a16207', '#334155'];
var SIGILS = ['tower', 'sword', 'crown', 'key', 'skull', 'moon', 'dragon'];
function palette(date) {
  var r = rng('palette|' + date);
  var hue = Math.floor(r() * 360), sat = 10 + Math.floor(r() * 16);
  var torch = TORCHES[Math.floor(r() * TORCHES.length)];
  var banner = BANNERS[Math.floor(r() * BANNERS.length)];
  var trim = ['#facc15', '#e5e7eb', '#fbbf24'][Math.floor(r() * 3)];
  var mossHue = [95, 120, 150, 170, 280, 35][Math.floor(r() * 6)];
  function hsl(l, s2) { return 'hsl(' + hue + ',' + (s2 == null ? sat : s2) + '%,' + l + '%)'; }
  return {
    hue: hue, sat: sat, torch: torch, banner: banner, trim: trim, sigil: SIGILS[Math.floor(r() * SIGILS.length)],
    sky0: hsl(4, sat + 10), sky1: hsl(9), sky2: hsl(15),
    stoneDark: hsl(12), stone: hsl(22), stoneMid: hsl(30), stoneLight: hsl(40), mortar: hsl(8),
    floorTop: hsl(46, sat + 4), floor: hsl(26), floorDeep: hsl(14),
    moss: 'hsl(' + mossHue + ',45%,32%)', mossLight: 'hsl(' + mossHue + ',55%,45%)',
    glow: function (a) { return 'rgba(' + torch.glow.join(',') + ',' + a + ')'; }
  };
}


/* ---------- the day, as the page gets it ---------- */
var LOOKS = 4;
// the moment the day after `date` starts (4 AM New York)
function nextStart(date) {
  var m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(date), lo = Date.UTC(+m[1], +m[2] - 1, +m[3], 6), hi = lo + 36 * 3600e3;
  while (hi - lo > 1000) { var mid = Math.floor((lo + hi) / 2); if (gameDate(mid) <= date) lo = mid; else hi = mid; }
  return hi;
}
var KEEP = ['k', 'x', 'y', 'w', 'h', 'p', 'v', 'kind', 'tAct', 'cycle', 'on', 'phase', 'period', 'bottom', 'stomp', 'fit', 'lance',
            'who', 'style', 'hop', 'hopT', 'len', 'top', 'base', 'min', 'wait', 'high', 't0', 'every', 'rise', 'sink', 'cb',
            'low', 'spring'];
// opts: level (how hard; the daily job counts the days escaped before), salt (rebuild exactly what the daily job built,
// without proving it again: the api does this to replay a run), path (the solver's way through, for testing)
function day(date, opts) {
  opts = opts || {};
  var L;
  if (opts.only) {
    // the dev server's asset review: a dungeon made of nothing but these chunks (never proven: not a day anyone plays),
    // and of the big monsters only the ones in opts.keep
    L = build(date, 0, opts.only, opts.level); L.salt = 0;
    var BIG = { troll: 1, demon: 1, lich: 1, boss: 1 }, keep = opts.keep || [];
    L.items = L.items.filter(function (o) { return !BIG[o.k] || keep.indexOf(o.k) >= 0; });
  }
  // the dev server's zone demo: a dungeon all in the zones given (never a day anyone plays)
  else if (opts.zones) { L = build(date, 0, null, opts.level, opts.zones); L.salt = 0; }
  else if (opts.salt != null) { L = build(date, opts.salt, null, opts.level); L.salt = opts.salt; }
  else L = course(date, opts.level);
  var pal = palette(date);
  var items = L.items.map(function (o) {
    var c = {};
    KEEP.forEach(function (k) { if (o[k] != null) c[k] = o[k]; });           // full precision: the solver proved these numbers
    return c;
  });
  var foes = L.items.filter(function (o) { return o.k === 'foe'; });
  var out = {
    date: date, num: dungeonNumber(date), next: nextStart(date), look: Math.floor(rng('hero|' + date)() * LOOKS),
    level: L.level, pace: L.pace, salt: L.salt,
    pits: L.pits, slopes: L.slopes, items: items,
    arrows: L.arrows.map(function (a) { return { f: foes.indexOf(a.from), ts: a.ts, x0: a.x0, w: a.w, h: a.h }; }),
    pal: { banner: pal.banner, trim: pal.trim, sigil: pal.sigil, torch: { main: pal.torch.main, core: pal.torch.core },
           glow: pal.torch.glow, sky0: pal.sky0, sky1: pal.sky1, sky2: pal.sky2, stoneDark: pal.stoneDark, stone: pal.stone,
           stoneMid: pal.stoneMid, stoneLight: pal.stoneLight, mortar: pal.mortar, floorTop: pal.floorTop, floor: pal.floor,
           moss: pal.moss, mossLight: pal.mossLight }
  };
  // for testing only (tools/render.mjs --dev): the solver's way through, for the page's autopilot
  if (opts.path) { var way = solve(L, 4, true); out.path = way.ok || !opts.only ? way.path : []; }
  return out;
}

function chunkNames() { return build('2026-12-09', 0, 'names'); }

module.exports = { build: build, chunkNames: chunkNames, course: course, solve: solve, palette: palette, gameDate: gameDate, nextStart: nextStart,
                   dungeonNumber: dungeonNumber, day: day, rng: rng, hardness: hardness, KEEP: KEEP };
