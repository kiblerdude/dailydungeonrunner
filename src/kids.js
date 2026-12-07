/*
 * Daily Dungeon Runner Kids: the kids' dungeon, served at /kids/. Never sent to the browser.
 *
 * A gentler copy of the day's dungeon for young players: two minutes instead of three (the kids' physics,
 * makePhysics(true)), run a little slower (PACE), four hearts instead of three (src/rules.js), roomier gaps, and the
 * obstacles in three stretches: the friendly ones first (crates, barrels, planks, small pits, slow skeletons and slimes,
 * low fires), from a fifth of the way bats, slow fire jets and pairs of them, and past halfway the ones that need a
 * double jump or good timing (spike posts, wide pits, a woodpile, a skeleton waiting past a pit, two fire jets). The
 * troll halfway (jump it and its shockwaves) and the dragon at the exit, as in the main game (double jump over it or
 * stomp its head: a touch takes every heart), both slower to strike. No demon or lich, no archers or knights, no level:
 * it never gets harder. Built from its own random numbers ('kids|' + date), so it never touches the main game's days,
 * and proven by the same solver (src/generate.js) before it's rendered (tools/check.mjs --kids checks it).
 */
'use strict';
var K = require('./physics').make(true);
var G = require('./generate');
var GROUND = K.GROUND, PX = K.PX, W = K.W, END_X = K.END_X, DOOR_X = K.DOOR_X, JUMP = K.JUMP, GRAVITY = K.G;
var PACE = 0.96;                       // the hero runs at 96% of the main game's speed: a little more time to see what's coming
var SIZE = { crate: [34, 30], barrel: [28, 42], spikes: [44, 130], planks: [120, 48], stairs: [70, 56], foe: [26, 62], flame: [26, 165], bat: [44, 26] };
function speedAt(x) { return K.speedAt(x) * PACE; }
function pickN(seed, n) { return Math.floor(G.rng(seed)() * n); }

function build(date, salt) {
  var rnd = G.rng('kids|' + date + (salt ? '|' + salt : ''));
  var L = { date: date, items: [], pits: [], slopes: [], end: END_X, door: DOOR_X, level: 0, pace: PACE, kids: true };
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
      add({ k: 'coin', x: x + speedAt(x) * t, y: GROUND - 26 - (-JUMP * t - GRAVITY / 2 * t * t) });
    }
  }
  // coins along a double jump that takes off at x: the second jump at the top of the first
  function twice(x) {
    var v = speedAt(x), up = -JUMP / GRAVITY, h1 = JUMP * JUMP / (2 * GRAVITY);
    for (var i = 1; i <= 9; i++) {
      var t = i / 10, y;
      if (t < up) y = -JUMP * t - GRAVITY / 2 * t * t;
      else { var u = t - up; y = h1 + 700 * u - GRAVITY / 2 * u * u; }
      if (y > 20) add({ k: 'coin', x: x + v * t, y: GROUND - 26 - y });
    }
  }
  function line(x, n, y, gap) { for (var i = 0; i < n; i++) add({ k: 'coin', x: x + i * (gap || 34), y: y }); }
  function slope(x, w, d0, d1) { L.slopes.push([x, x + w, d0, d1]); }
  function foe(x, v, kind, more) {
    var o = { k: 'foe', x: x, w: SIZE.foe[0], h: SIZE.foe[1], v: v, kind: kind || 'skeleton', who: Math.floor(rnd() * 97) };
    for (var m in more || {}) o[m] = more[m];
    return add(o);
  }
  // each chunk puts its obstacles at x and returns how much floor it takes; [1] from the start, [2] from a fifth of the
  // way, [3] past halfway
  var CHUNKS = {
    crate: [1, function (x) { thing('crate', x); arc(x - 72, 5); return 34; }],
    barrel: [1, function (x) { thing('barrel', x); arc(x - 70, 5); return 28; }],
    planks: [1, function (x) { thing('planks', x); line(x + 14, 3, GROUND - 96, 40); return 120; }],
    pit: [1, function (x) { var w = Math.round(between(80, 105)); pit(x, w); arc(x - 34, 6); return w; }],
    skeleton: [1, function (x) { foe(x + 260, 45); line(x + 330, 4, GROUND - 30); return 300; }],
    slime: [1, function (x) { foe(x + 300, 40, 'slime', { w: 34, h: 28, hop: 70, hopT: 0.9 }); line(x + 360, 4, GROUND - 30); return 330; }],
    stairs: [1, function (x) { thing('stairs', x); add({ k: 'ledge', x: x + 70, w: 250, h: 96 }); line(x + 110, 6, GROUND - 126, 36); return 320; }],
    hill: [1, function (x) {
      var up = Math.round(between(200, 250)), top = Math.round(between(120, 220)), down = Math.round(between(260, 340)), h = Math.round(between(36, 56));
      slope(x, up, 0, -h); slope(x + up, top, -h, -h); slope(x + up + top, down, -h, 0);
      line(x + up + 10, Math.max(2, Math.floor(top / 40)), GROUND - h - 30, 40);
      return up + top + down;
    }],
    dip: [1, function (x) {
      var down = Math.round(between(240, 320)), bottom = Math.round(between(120, 200)), up = Math.round(between(200, 250)), d = Math.round(between(28, 40));
      slope(x, down, 0, d); slope(x + down, bottom, d, d); slope(x + down + bottom, up, d, 0);
      line(x + down + 10, Math.max(2, Math.floor(bottom / 40)), GROUND + d - 30, 40);
      return down + bottom + up;
    }],
    brazier: [1, function (x) {
      thing('flame', x, { kind: 'low', w: 34, h: 70, cycle: 1.8, on: 0.7, phase: rnd() * 1.8 });
      arc(x - 64, 5);
      return 34;
    }],
    twoplanks: [2, function (x) { thing('planks', x); thing('planks', x + 220); line(x + 14, 3, GROUND - 96, 40); line(x + 234, 3, GROUND - 96, 40); return 340; }],
    crates: [2, function (x) { thing('crate', x); thing('crate', x + 220); arc(x - 72, 4); arc(x + 148, 4); return 254; }],
    // a bat (or a ghost, or a flaming skull): slow, and stomped if you land on it
    bat: [2, function (x) { thing('bat', x, { period: 2.8, phase: rnd() * 6.283, stomp: 1 }); line(x - 20, 3, GROUND - 40, 40); return 44; }],
    // a fire jet with long rests between its bursts
    flame: [2, function (x) { thing('flame', x, { cycle: 2.4, on: 0.7, phase: rnd() * 2.4 }); line(x - 30, 3, GROUND - 200, 40); return 26; }],
    // two small pits with a step of floor between
    pits: [2, function (x) {
      var a = Math.round(between(80, 100)), b = Math.round(between(80, 100));
      pit(x, a); pit(x + a + 140, b); arc(x - 34, 5); arc(x + a + 140 - 34, 5);
      return a + 140 + b;
    }],
    // two slimes, one after the other
    slimes: [2, function (x) {
      foe(x + 300, 40, 'slime', { w: 34, h: 28, hop: 70, hopT: 0.9 }); foe(x + 560, 40, 'slime', { w: 34, h: 28, hop: 70, hopT: 0.9 });
      line(x + 40, 4, GROUND - 120); return 590;
    }],
    // a barrel with a crate on its far side: two jumps close together
    barrelcrate: [2, function (x) { thing('barrel', x); thing('crate', x + 190); arc(x - 70, 4); arc(x + 118, 4); return 224; }],
    // past halfway: a spike post, too tall for one jump
    spikes: [3, function (x) { thing('spikes', x); line(x - 10, 3, GROUND - 190, 32); return 44; }],
    // a pit too wide for one jump
    widepit: [3, function (x) { var w = Math.round(speedAt(x) * between(0.78, 0.86)); pit(x, w); twice(x - 20); return w; }],
    // a woodpile: four crates with no room between them to land
    woodpile: [3, function (x) { for (var c = 0; c < 4; c++) thing('crate', x + c * 60); twice(x - 90); return 214; }],
    // a pit, and a skeleton strolling up on the far side
    pitskeleton: [3, function (x) { var w = Math.round(between(90, 115)); pit(x, w); foe(x + w + 320, 45); arc(x - 34, 6); return w + 350; }],
    // two fire jets out of step
    flames: [3, function (x) {
      var ph = rnd() * 2.4;
      thing('flame', x, { cycle: 2.4, on: 0.7, phase: ph }); thing('flame', x + 320, { cycle: 2.4, on: 0.7, phase: ph + 1.2 });
      line(x + 120, 3, GROUND - 40, 40);
      return 346;
    }],
    // a spike post, then a crate to land before
    spikecrate: [3, function (x) { thing('spikes', x); thing('crate', x + 260); arc(x + 178, 5); return 294; }]
  };
  // the troll halfway, as in the main game: squat (one jump clears it) and every so often it slams its club down and
  // a shockwave rolls along the floor at you, to hop. A clear run up to it and room after; here it slams less often
  var TROLL_X = Math.round(PX + (END_X - PX) / 2), troll = null;
  // the dragon at the end, as in the main game: double jump over it or stomp its head, since a touch of it or its fire
  // takes every heart (src/rules.js). Here it breathes less often. Nothing in the last stretch before it, and no power-up
  // near it (holy light would walk you through)
  var BOSS_X = END_X - 560, names = Object.keys(CHUNKS), x = 900, last = '', lastPower = 600, LAST = BOSS_X - 1150;
  var POWERS = ['shield', 'boots', 'light', 'chest'], powerOrder = [], powers = 0;
  while (POWERS.length) powerOrder.push(POWERS.splice(Math.floor(rnd() * POWERS.length), 1)[0]);
  while (x < LAST) {
    if (!troll && x > TROLL_X - 1100) {
      var tx = Math.max(x + 440, TROLL_X);
      troll = add({ k: 'troll', x: tx, w: K.TROLL_W, h: K.TROLL_H, every: 2.6, style: pickN('kids-troll|' + date, 3) });
      twice(tx - 150);
      x = tx + K.TROLL_W + 720; last = '';
      continue;
    }
    var at = (x - PX) / (END_X - PX), tier = at < 0.2 ? 1 : at < 0.5 ? 2 : 3;
    // the newest stretch's obstacles come up most, the earlier ones now and then
    var pool = names.filter(function (n) { return CHUNKS[n][0] <= tier && n !== last; });
    var fresh = pool.filter(function (n) { return CHUNKS[n][0] === tier; });
    var from = tier > 1 && rnd() < 0.6 && fresh.length ? fresh : pool, name = from[Math.floor(rnd() * from.length)];
    // a power-up every so often, out in the open before a chunk
    if (x - lastPower > 3400 && x < BOSS_X - 2400 && Math.abs(x - TROLL_X) > 2400) {
      add({ k: 'power', x: x - 130, y: GROUND - 150, p: powerOrder[powers++ % 4] });
      lastPower = x;
    }
    x += CHUNKS[name][1](x);
    last = name;
    x += Math.round(tier === 1 ? between(360, 500) : tier === 2 ? between(290, 420) : between(240, 360));
  }
  add({ k: 'boss', x: BOSS_X, w: K.BOSS_W, h: K.BOSS_H, cycle: 2.4, on: 0.6, phase: rnd() * 2.4, style: pickN('kids-boss|' + date, 4) });
  // the last stretch: a line of coins to the exit
  line(END_X - 300, 7, GROUND - 30, 40);
  // each fire and flyer's look, from where it is; and everything's hit box a few pixels inside its picture (o.fit, as
  // the main game's from Dec 9)
  L.items.forEach(function (o) {
    o.fit = 1;
    if (o.k === 'flame') o.style = pickN('kids-flame|' + date + '|' + o.x, 4);
    if (o.k === 'bat') o.style = pickN('kids-bat|' + date + '|' + o.x, 3);
  });
  L.items.sort(function (a, b) { return a.x - b.x; });
  L.items.forEach(function (o, i) { o.id = i; });
  L.slopes.sort(function (a, b) { return a[0] - b[0]; });
  K.track(L);
  if (troll) troll.t0 = K.tOf(L, troll.x - 700);                  // when it starts slamming
  L.foes = L.items.filter(function (o) { return o.k === 'foe'; });
  L.foes.forEach(function (e) { e.tAct = K.tOf(L, e.x - W + PX - 40); });   // when it comes on screen
  L.arrows = [];
  return L;
}

// the day's kids' dungeon, rebuilt with another salt until the solver finds a way through without a hit
function course(date) {
  for (var salt = 0; salt < 16; salt++) {
    var L = build(date, salt);
    L.salt = salt;
    if (G.solve(L).ok) return L;
  }
  throw new Error('no kids dungeon for ' + date);
}

// everything the kids' page needs, as src/generate.js's day() gives the main game's (opts.path: the solver's way
// through, for testing)
function day(date, opts) {
  opts = opts || {};
  var L = course(date), pal = G.palette(date);
  var items = L.items.map(function (o) {
    var c = {};
    G.KEEP.forEach(function (k) { if (o[k] != null) c[k] = o[k]; });
    return c;
  });
  var out = {
    kids: true, date: date, num: G.dungeonNumber(date), next: G.nextStart(date), look: Math.floor(G.rng('kids-hero|' + date)() * 4),
    level: 0, pace: L.pace, salt: L.salt, pits: L.pits, slopes: L.slopes, items: items, arrows: [],
    pal: { banner: pal.banner, trim: pal.trim, sigil: pal.sigil, torch: { main: pal.torch.main, core: pal.torch.core },
           glow: pal.torch.glow, sky0: pal.sky0, sky1: pal.sky1, sky2: pal.sky2, stoneDark: pal.stoneDark, stone: pal.stone,
           stoneMid: pal.stoneMid, stoneLight: pal.stoneLight, mortar: pal.mortar, floorTop: pal.floorTop, floor: pal.floor,
           moss: pal.moss, mossLight: pal.mossLight }
  };
  if (opts.path) out.path = G.solve(L, 4, true).path;
  return out;
}

module.exports = { build: build, course: course, day: day, physics: K, PACE: PACE };
