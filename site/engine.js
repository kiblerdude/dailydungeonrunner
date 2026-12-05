/*
 * Daily Dungeon: the engine. A side scroller about two minutes long, the second minute harder than the first. The
 * hero runs on their own; a tap (or the space bar) jumps, a second tap in the air jumps again.
 *
 * The dungeon is a new obstacle course every day, the same for everyone, built from the date (build): crates,
 * barrels, spike posts, rotten planks (land on them and you crash through, bouncing), pits, low beams (a double jump
 * hits them), fire jets, bats, skeletons walking at you (land on their heads), goblin archers and charging knights.
 * Gold coins are the score; the power-ups are a shield (takes a hit for you), winged boots (a third jump), holy light
 * (nothing can touch you) and a treasure chest (25 gold).
 *
 * The physics run at a fixed step (DT) and everything in the dungeon moves with the clock, never with the player, so
 * a run is the same every time; solve() searches every way through and proves a day's dungeon can be finished
 * without a hit (course() rebuilds it with another salt if it can't). Plain ES5, loads in a browser (window.DD) or
 * in Node (module.exports).
 */
(function (root) {
  'use strict';

  /* ---------- the dungeon: sizes, physics ---------- */
  var W = 800, H = 450, GROUND = 360, PX = 210;            // PX: where the hero runs on the screen
  var SPEED = 290, G = 2300, JUMP = -780, AIR_JUMP = -700, BOUNCE = -470, STOMP = -620, DT = 1 / 60;
  var RUN_SECS = 120, END_X = PX + SPEED * RUN_SECS, DOOR_X = END_X + 330;
  var HALF = 12, TALL = 58;                                // the hero's box: half its width, its height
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
  function build(date, salt) {
    var rnd = rng('dungeon|' + date + (salt ? '|' + salt : ''));
    var L = { date: date, items: [], pits: [], end: END_X, door: DOOR_X };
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
        add({ k: 'coin', x: x + SPEED * t, y: GROUND - 26 - (-JUMP * t - G / 2 * t * t) });
      }
    }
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
      barrelknight: [3, function (x) { thing('barrel', x); foe(x + 770, 210, 'knight'); arc(x - 80, 5); return 800; }]
    };
    var names = Object.keys(CHUNKS), x = 900, last = '', lastPower = 900;
    var TIGHT = ['flame', 'flames', 'plankflame', 'spikes', 'plankspikes', 'spikecrate'];
    var POWERS = ['shield', 'boots', 'light', 'chest'], powerOrder = [];
    while (POWERS.length) powerOrder.push(POWERS.splice(Math.floor(rnd() * POWERS.length), 1)[0]);
    while (x < END_X - 700) {
      // the first minute works up through three tiers, the second minute is the fourth
      var tier = x < 5600 ? 1 : x < 11200 ? 2 : x < PX + SPEED * 60 ? 3 : 4;
      // the newest tier comes up most, the earlier ones now and then
      var pool = names.filter(function (n) { return CHUNKS[n][0] <= tier && (tier < 4 || CHUNKS[n][0] > 1) && n !== last; });
      var fresh = pool.filter(function (n) { return CHUNKS[n][0] === tier; });
      var pickFrom = rnd() < 0.65 ? fresh : pool, name = pickFrom[Math.floor(rnd() * pickFrom.length)];
      // fire jets and spike posts need room on either side: a jet's timing leaves no slack right after another tall thing
      if (tier === 4 && TIGHT.indexOf(name) >= 0 && TIGHT.indexOf(last) >= 0) x += 130;
      if (x - lastPower > 3800 && name !== 'beampit' && name !== 'beamcrates' && name !== 'beamplanks') {
        add({ k: 'power', x: x - 110, y: GROUND - 150, p: powerOrder[(L.items.filter(function (o) { return o.k === 'power'; }).length) % 4] });
        lastPower = x;
      }
      var w = CHUNKS[name][1](x);
      last = name;
      x += w + Math.round(tier === 1 ? between(270, 420) : tier === 2 ? between(230, 360) : tier === 3 ? between(190, 300) : between(150, 240));
    }
    // the last stretch: a line of coins to the exit
    line(END_X - 360, 8, GROUND - 30, 40);
    L.items.sort(function (a, b) { return a.x - b.x; });
    L.items.forEach(function (o, i) { o.id = i; });
    L.foes = L.items.filter(function (o) { return o.k === 'foe'; });
    L.arrows = [];
    L.foes.forEach(function (e) {
      e.tAct = (e.x - W - 40) / SPEED;
      if (e.kind !== 'archer') return;
      for (var i = 0; i < e.n; i++) {
        var ts = e.tAct + 0.35 + i * e.every;
        if (e.x - (PX + SPEED * ts) > 160) L.arrows.push({ k: 'arrow', from: e, ts: ts, x0: e.x - 24, w: SIZE.arrow[0], h: SIZE.arrow[1] });
      }
    });
    return L;
  }

  /* ---------- what's where, at a time ---------- */
  function groundAt(L, x) {
    for (var i = 0; i < L.pits.length; i++) {
      var p = L.pits[i];
      if (x - 6 > p[0] && x + 6 < p[1]) return false;      // a few pixels of edge to stand on
    }
    return true;
  }
  function foeX(e, t) { return e.x - e.v * Math.max(0, t - e.tAct); }
  function arrowX(c, t) { return c.x0 - 270 * (t - c.ts); }
  function batY(o, t) { return GROUND - 156 - 72 * Math.sin(t * 6.283 / o.period + o.phase); }
  function flameOn(o, t) { return ((t + o.phase) % o.cycle + o.cycle) % o.cycle < o.on; }
  function flameWarn(o, t) { var c = ((t + o.phase) % o.cycle + o.cycle) % o.cycle; return c > o.cycle - 0.4; }
  // the items from a to b (they're sorted by x; the widest reaches 600 back)
  function span(L, a, b) {
    var out = [], items = L.items;
    var lo = 0, hi = items.length;
    while (lo < hi) { var mid = (lo + hi) >> 1; if (items[mid].x < a - 700) lo = mid + 1; else hi = mid; }
    for (var i = lo; i < items.length && items[i].x < b; i++) out.push(items[i]);
    return out;
  }
  function near(L, x) { return span(L, x, x + 900); }
  function overlap(ax0, ax1, ay0, ay1, bx0, bx1, by0, by1) { return ax0 < bx1 && ax1 > bx0 && ay0 < by1 && ay1 > by0; }

  /*
   * One step of the run at time t. s is the hero: y (feet), vy, used (jumps used), grounded, maxJ, and in a game
   * inv (seconds nothing can touch them), net (the rune bridge over the pits), light, shield. hooks get what
   * happened: hit(item), fall(), stomp(foe), planks(item), pick(item), solid(item) for a side hit on something to
   * stand on. The solver's hooks mark the run dead instead.
   */
  function advance(L, s, jump, t, hooks) {
    var px = PX + SPEED * t, prev = s.y, ev = null;
    if (jump) {
      if (s.grounded) { s.vy = JUMP; s.used = 1; s.grounded = false; ev = 'jump'; }
      else if (s.used < s.maxJ) { s.vy = AIR_JUMP; s.used++; ev = 'air'; }
    }
    s.vy = Math.min(1500, s.vy + G * DT);
    s.y += s.vy * DT;
    var items = near(L, px), x0 = px - HALF, x1 = px + HALF, i, o, top;
    // landing: the highest surface the feet went through this step
    if (s.vy >= 0) {
      var best = null;
      if ((groundAt(L, px) || s.net) && prev <= GROUND + 0.5 && s.y >= GROUND) best = { y: GROUND };
      for (i = 0; i < items.length; i++) {
        o = items[i];
        if ((o.k !== 'stairs' && o.k !== 'ledge' && o.k !== 'planks') || o.broken) continue;
        top = GROUND - o.h;
        if (x1 > o.x && x0 < o.x + o.w && prev <= top + 0.5 && s.y >= top && (!best || top < best.y)) best = { y: top, o: o };
      }
      if (best) {
        s.y = best.y; s.vy = 0;
        if (best.o && best.o.k === 'planks') {
          s.vy = BOUNCE; s.used = 1; s.grounded = false;
          if (hooks.planks) hooks.planks(best.o);
        } else {
          if (!s.grounded) ev = ev || 'land';
          s.grounded = true; s.used = 0;
        }
      } else if (s.grounded) { s.grounded = false; s.used = Math.max(s.used, 1); }
    } else s.grounded = false;
    // what's in the way
    var y0 = s.y - TALL, y1 = s.y;
    for (i = 0; i < items.length; i++) {
      o = items[i];
      if (o.dead || o.broken) continue;
      switch (o.k) {
        case 'stairs': case 'ledge': case 'planks':
          top = GROUND - o.h;
          if (overlap(x0, x1, y0, y1, o.x, o.x + o.w, top + 7, GROUND)) hooks.solid(o, top, s);
          break;
        case 'crate': case 'barrel': case 'spikes':
          if (overlap(x0, x1, y0, y1, o.x + 3, o.x + o.w - 3, GROUND - o.h + 3, GROUND)) hooks.hit(o);
          break;
        case 'beam':
          if (overlap(x0, x1, y0, y1, o.x, o.x + o.w, -400, o.bottom)) hooks.hit(o);
          break;
        case 'flame':
          if (flameOn(o, t) && overlap(x0, x1, y0, y1, o.x + 2, o.x + o.w - 2, GROUND - o.h, GROUND)) hooks.hit(o);
          break;
        case 'bat':
          var cy = batY(o, t);
          if (overlap(x0, x1, y0, y1, o.x, o.x + o.w, cy, cy + o.h)) hooks.hit(o);
          break;
        case 'foe':
          var hx = foeX(o, t), htop = GROUND - o.h;
          if (overlap(x0, x1, y0, y1, hx - o.w / 2, hx + o.w / 2, htop, GROUND)) {
            if (s.vy > 0 && prev <= htop + 12) {
              s.vy = STOMP; s.used = 1; s.grounded = false; ev = 'stomp';
              if (hooks.stomp) hooks.stomp(o);
            } else hooks.hit(o);
          }
          break;
        case 'coin': case 'power':
          if (hooks.pick && Math.abs(o.x - px) < HALF + 12 && o.y > y0 - 12 && o.y < y1 + 12) hooks.pick(o);
          break;
      }
    }
    for (i = 0; i < L.arrows.length; i++) {
      var c = L.arrows[i];
      if (c.dead || t < c.ts || c.from.dead && c.from.deadAt < c.ts) continue;
      var cx = arrowX(c, t);
      if (cx < px - 200 || cx > px + 60) continue;
      if (!groundAt(L, cx)) continue;                        // it went down a pit
      if (overlap(x0, x1, y0, y1, cx - c.w / 2, cx + c.w / 2, GROUND - c.h, GROUND)) hooks.hit(c);
    }
    if (s.y > GROUND + 150) hooks.fall();
    return ev;
  }

  /*
   * Is there a way through without a hit? A search over every press, one every few frames (step: 4 is 15 a second,
   * well inside what a thumb does), merging runs that are in the same place. Returns { ok, x } (x: how far it got).
   */
  function solve(L, step, record) {
    step = step || 4;
    var frames = Math.ceil((L.end - PX) / SPEED / DT), states = [fresh()];
    var dead = false, hooks = {
      hit: function () { dead = true; }, fall: function () { dead = true; },
      solid: function () { dead = true; }
    };
    for (var f = 0; f < frames; f++) {
      var next = {}, t = f * DT, n = 0;
      for (var i = 0; i < states.length; i++) {
        var presses = f % step === 0 ? [false, true] : [false];
        for (var j = 0; j < presses.length; j++) {
          var s = states[i];
          if (presses[j] && !s.grounded && s.used >= s.maxJ) continue;
          var c = { y: s.y, vy: s.vy, used: s.used, grounded: s.grounded, maxJ: s.maxJ, p: s.p };
          if (record && presses[j]) c.p = { f: f, prev: s.p };
          dead = false;
          advance(L, c, presses[j], t, hooks);
          if (dead) continue;
          var key = Math.round(c.y) + '|' + Math.round(c.vy / 8) + '|' + c.used + '|' + (c.grounded ? 1 : 0);
          if (!next[key]) { next[key] = c; n++; }
        }
      }
      if (!n) return { ok: false, x: PX + SPEED * t, t: t };
      states = [];
      for (var k in next) states.push(next[k]);
      if (states.length > 2500) states = states.filter(function (s, i2) { return i2 % 2 === 0; });
    }
    var path = [];
    if (record) for (var q = states[0].p; q; q = q.prev) path.unshift(q.f);
    return { ok: true, x: L.end, path: path };
  }
  function fresh() { return { y: GROUND, vy: 0, used: 0, grounded: true, maxJ: 2 }; }
  // the day's dungeon, rebuilt with another salt until there's a way through
  function course(date) {
    for (var salt = 0; salt < 8; salt++) {
      var L = build(date, salt);
      L.salt = salt;
      if (solve(L).ok) return L;
    }
    return build(date, 0);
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

  var ENGINE = { W: W, H: H, GROUND: GROUND, PX: PX, SPEED: SPEED, DT: DT, END_X: END_X, DOOR_X: DOOR_X, HALF: HALF,
                 TALL: TALL, build: build, course: course, solve: solve, advance: advance, fresh: fresh, span: span,
                 near: near, groundAt: groundAt, foeX: foeX, arrowX: arrowX, batY: batY, flameOn: flameOn,
                 flameWarn: flameWarn, rng: rng, gameDate: gameDate, untilNext: untilNext, dungeonNumber: dungeonNumber,
                 palette: palette };
  if (typeof module === 'object' && module.exports) module.exports = ENGINE;
  else root.DD = ENGINE;
})(this);
