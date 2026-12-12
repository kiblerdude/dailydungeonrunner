/*
 * Daily Dungeon Runner: the physics, shared by the page (bundled and obfuscated by tools/build.mjs) and the server's
 * generator (src/generate.js). Fixed step (DT); everything in the dungeon moves with the clock, so a run is
 * deterministic and the server's solver sees exactly what the player plays.
 */
function makePhysics(kids) {
  'use strict';
  /* ---------- the dungeon: sizes, physics ---------- */
  var W = 800, H = 450, GROUND = 360, PX = 210;            // PX: where the hero runs on the screen
  var SPEED = 290, G = 2300, JUMP = -780, AIR_JUMP = -700, BOUNCE = -470, STOMP = -620, SPRING = -940, DT = 1 / 60;
  // The run speeds up a little as it goes: SPEED at the entrance, BOOST (15%) faster at the exit, the speed growing
  // with the distance covered (v = SPEED * (1 + BOOST * x / RUN)), so x(t) is an exponential. RUN is long enough that
  // the whole dungeon still takes RUN_SECS. Everything that turns a time into a place goes through xAt / tAt.
  // kids: the kids' dungeon at /kids/ (src/kids.js), a run of two minutes instead of three
  var RUN_SECS = kids ? 120 : 180, BOOST = 0.15;
  var RUN = Math.round(SPEED * RUN_SECS * BOOST / Math.log(1 + BOOST)), END_X = PX + RUN, DOOR_X = END_X + 330;
  var RATE = SPEED * BOOST / RUN;
  function xAt(t) { return PX + RUN / BOOST * (Math.exp(RATE * t) - 1); }
  function tAt(x) { return Math.log(1 + BOOST * Math.max(0, x - PX) / RUN) / RATE; }
  function speedAt(x) { return SPEED * (1 + BOOST * Math.max(0, x - PX) / RUN); }
  var HALF = 12, TALL = 58;                                // the hero's box: half its width, its height
  var LANCE_LOW = 44, LANCE_HIGH = 55;                      // a knight's lance, how far above its feet it is: the band it hurts in
  var FIT = 3, REACH = 2;                                  // from HITBOX_FROM (o.fit): what hurts is FIT px smaller than it looks on each side and on top; what you pick up, REACH px bigger
  var GIVE = 16;                                           // from HITBOX_FROM (o.fit): feet this far down a plank's side still break it, not a crash (when in doubt, the player's credit)

  /* ---------- what's where, at a time ---------- */
  function groundAt(L, x) {
    for (var i = 0; i < L.pits.length; i++) {
      var p = L.pits[i];
      if (x - 6 > p[0] && x + 6 < p[1]) return false;      // a few pixels of edge to stand on
    }
    return true;
  }
  function foeX(e, t) { var x = e.x - e.v * Math.max(0, t - e.tAct); return e.min != null && x < e.min ? e.min : x; }   // min: a guard on the high road stops at its shelf's edge
  // how high a hopping foe (a slime) is off the floor (or, under 0, how far down in it): bounces of e.hop px, one every e.hopT s, once it's moving
  // A zone's creature can come up out of the ground (e.rise: the time it starts up; it stands RISE_T later): until then
  // it's below the floor (a lift under 0 puts its box underground, where nothing running can touch it), then it rises.
  var RISE_T = 0.35;
  // ...or sink into it and come back up, over and over (e.sink: how long one round takes, e.phase where it starts): up for
  // 45% of it, going down for 10%, under for 35% (run over it then), coming up for 10%. Answers how far under, 0 to 1.
  function sunk(e, t) {
    var c = ((t + e.phase) % e.sink + e.sink) % e.sink / e.sink;
    return c < 0.45 ? 0 : c < 0.55 ? (c - 0.45) / 0.1 : c < 0.9 ? 1 : 1 - (c - 0.9) / 0.1;
  }
  function foeLift(e, t) {
    if (e.rise != null && t < e.rise + RISE_T) return t < e.rise ? -e.h - 2 : -e.h * (1 - (t - e.rise) / RISE_T);
    if (e.sink) return -(e.h + 2) * sunk(e, t);
    var u = t - e.tAct - (e.wait || 0);                     // wait: a spring slime holds its first hop so it's up as you pass
    return e.hop && u > 0 ? e.hop * Math.abs(Math.sin(Math.PI * u / e.hopT)) : 0;
  }
  function arrowX(c, t) { return c.x0 - 270 * (t - c.ts); }
  function batY(o, t) { return GROUND - 156 - 72 * Math.sin(t * 6.283 / o.period + o.phase); }
  function flameOn(o, t) { return ((t + o.phase) % o.cycle + o.cycle) % o.cycle < o.on; }
  // a strangler vine (a beam that drops, o.low): up out of reach (o.bottom), then it drops to o.low, hangs there for o.on,
  // and pulls back up, every o.cycle; DROP s each way. Answers where its bottom is at t.
  var DROP = 0.3;
  function vineBottom(o, t) {
    var c = ((t + o.phase) % o.cycle + o.cycle) % o.cycle;
    if (c < DROP) return o.bottom + (o.low - o.bottom) * c / DROP;
    if (c < DROP + o.on) return o.low;
    if (c < 2 * DROP + o.on) return o.low + (o.bottom - o.low) * (c - DROP - o.on) / DROP;
    return o.bottom;
  }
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

  /* ---------- slopes: the floor rises and falls (L.slopes: [x0, x1, d0, d1], d how far below GROUND, up negative) ---------- */
  // Nothing stands on a slope but the hero, coins and whatever walks onto one. Going downhill the hero slides faster
  // (SLIDE: how fast the extra speed builds, per unit of grade); on the flat it wears off slowly, uphill quickly.
  var SLIDE = 800, SLIDE_MAX = 0.6 * SPEED, EASE_FLAT = 1.1, EASE_UP = 0.3;
  function floorOff(L, x) {
    var sl = L.slopes;
    if (!sl || !sl.length) return 0;
    var lo = 0, hi = sl.length;
    while (lo < hi) { var mid = (lo + hi) >> 1; if (sl[mid][1] <= x) lo = mid + 1; else hi = mid; }
    var p = sl[lo];
    if (!p || x < p[0]) return 0;
    return p[2] + (p[3] - p[2]) * (x - p[0]) / (p[1] - p[0]);
  }
  function floorY(L, x) { return GROUND + floorOff(L, x); }
  function gradeAt(L, x) {
    var sl = L.slopes || [];
    for (var i = 0; i < sl.length; i++) if (x >= sl[i][0] && x < sl[i][1]) return (sl[i][3] - sl[i][2]) / (sl[i][1] - sl[i][0]);
    return 0;
  }
  // where the hero is, frame by frame (L.tx), the floor under them (L.tf) and their speed (L.tv): the run's speed is
  // still the hero's own (they run on their own), so it's worked out once for the dungeon, the same on the server and
  // the page (only + - * /, so every browser gets the same numbers)
  function track(L) {
    var n = Math.ceil((RUN_SECS + 20) / DT), tx = new Float64Array(n + 1), tf = new Float64Array(n + 1), tv = new Float64Array(n + 1);
    var x = PX, e = 0, sl = L.slopes || [], k = 0;
    for (var f = 0; f <= n; f++) {
      while (k < sl.length && sl[k][1] <= x) k++;
      var p = sl[k], on = p && x >= p[0], g = on ? (p[3] - p[2]) / (p[1] - p[0]) : 0;
      tx[f] = x; tf[f] = on ? p[2] + (p[3] - p[2]) * (x - p[0]) / (p[1] - p[0]) : 0;
      if (g > 0) e = Math.min(SLIDE_MAX, e + SLIDE * g * DT);
      else e -= e * DT / (g < 0 ? EASE_UP : EASE_FLAT);
      var v = SPEED * (L.pace || 1) * (1 + BOOST * Math.max(0, x - PX) / RUN) + e;   // pace: a harder level runs faster
      tv[f] = v;
      x += v * DT;
    }
    L.tx = tx; L.tf = tf; L.tv = tv;
    return L;
  }
  function frameOf(t) { return Math.round(t / DT); }
  // where the hero is at time t, and when they get to x
  function xOf(L, t) {
    var tx = L.tx, n = tx.length - 1, u = t / DT, f = Math.floor(u);
    if (f < 0) return PX;
    if (f >= n) return tx[n] + L.tv[n] * (t - n * DT);
    return tx[f] + (tx[f + 1] - tx[f]) * (u - f);
  }
  function tOf(L, x) {
    var tx = L.tx, lo = 0, hi = tx.length - 1;
    if (x <= tx[0]) return 0;
    if (x >= tx[hi]) return hi * DT + (x - tx[hi]) / L.tv[hi];
    while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (tx[mid] <= x) lo = mid; else hi = mid; }
    return (lo + (x - tx[lo]) / (tx[lo + 1] - tx[lo])) * DT;
  }
  function speedOf(L, t) { var f = Math.min(L.tv.length - 1, Math.max(0, frameOf(t))); return L.tv[f]; }
  // the dragon at the end: its head bobs over the floor (stomp it), its body and spiked back behind, and fire it breathes
  // down along the floor in front. Its parts at time t, in floor x and y.
  var BOSS_W = 160, BOSS_H = 106, BREATH = 130;
  function bossHead(o, t) { var top = GROUND - 100 - 10 * Math.sin(t * 2.4); return { x0: o.x, x1: o.x + 54, y0: top, y1: top + 40 }; }
  function bossBody(o) { return { x0: o.x + 48, x1: o.x + o.w, y0: GROUND - o.h, y1: GROUND }; }
  // the demon halfway through: too tall for one jump (a jump's feet top out about 132 up), so it's a double jump over it, or a bounce off its head
  var DEMON_W = 92, DEMON_H = 176;
  // these sizes are what the generator puts on each monster (o.w, o.h); the physics, the rules and the drawing read the item
  // the troll a quarter of the way: squat (a single jump clears it, just), and every so often it slams its club down
  // and a shockwave rolls along the floor at you, to hop. Its waves: the ones out at time t, their x
  var TROLL_W = 80, TROLL_H = 96, WAVE_V = 260, WAVE_W = 26, WAVE_H = 22, WAVE_RUN = 380;
  function trollWaves(o, t) {
    var out = [];
    if (t < o.t0) return out;
    for (var k = Math.max(0, Math.floor((t - o.t0 - WAVE_RUN / WAVE_V) / o.every)); o.t0 + k * o.every <= t; k++) {
      var d = (t - o.t0 - k * o.every) * WAVE_V;
      if (d <= WAVE_RUN) out.push(o.x - 6 - d);
    }
    return out;
  }
  // the lich three quarters of the way: it floats, bobbing: up high you run under it, down low you double jump it.
  // Its feet at time t
  var LICH_W = 70, LICH_H = 100, LICH_LOW = 26, LICH_HIGH = 150;
  function lichBottom(o, t) { return GROUND - LICH_LOW - (LICH_HIGH - LICH_LOW) * (0.5 - 0.5 * Math.cos(6.283 * (t + o.phase) / o.period)); }
  /* ---------- a rope over a wide pit, and a bridge that crumbles (dungeons from SWING_FROM in generate.js) ---------- */
  // The rope hangs from ROPE_Y at o.x, o.len long, swaying (o.period, o.phase). Jump into it and the hands catch it (each
  // rope once a run); the hero still runs on (their x is the clock's), so they hang on an arc under the anchor, down and
  // up the far side. A ball of spikes crawls down from the top as they go and reaches the hands as the swing tops out
  // (ROPE_END of the way up): a press lets go before then, flung up by the swing (the higher, the harder), with one air
  // jump left. The hero's s keeps it: rx (the anchor held, 0 none), rr (how far down the hands are), rd0 (where along
  // it was caught), rlast (the last rope caught). Only + - * / and a square root, so every browser agrees.
  var ROPE_Y = 40, HANDS = 52, ROPE_MIN = 100, ROPE_REACH = 14, ROPE_SWAY = 0.45, ROPE_END = 0.906;
  var ROPE_FLING = 600, ROPE_HOP = 220, ROPE_LIFT = 480;
  // where the rope's end is pointing, free (no one on it): a smooth sway, x across and y down, of length 1
  function ropeDir(o, t) {
    var u = ((t + o.phase) % o.period + o.period) % o.period / o.period, tri = u < 0.5 ? 4 * u - 1 : 3 - 4 * u;
    var ex = ROPE_SWAY * tri * (1.5 - 0.5 * tri * tri);
    return { x: ex, y: Math.sqrt(1 - ex * ex) };
  }
  // the hero's feet on the arc, and how fast they're going up or down (the run's speed along the arc's slope)
  function ropeY(s, px) { var dx = px - s.rx; return ROPE_Y + Math.sqrt(Math.max(0, s.rr * s.rr - dx * dx)) + HANDS; }
  function ropeVy(s, px, v) { var dx = px - s.rx, d = Math.sqrt(Math.max(1, s.rr * s.rr - dx * dx)); return -dx / d * v; }
  // where the spikes are, 0 at the top to 1 at the hands
  function ropeSpikes(s, px) { var end = s.rr * ROPE_END; return Math.min(1, Math.max(0, (px - s.rx - s.rd0) / (end - s.rd0))); }
  // The bridge: planks CR_W wide over a pit (o.x, o.w). The first step on it starts it shaking; CR_SHAKE later the plank
  // stepped on falls, and the rest go out from it, one every CR_WAVE. The hero's s keeps it: cx (the bridge, 0 none),
  // ct (when it was first stood on), cf (which plank).
  var CR_W = 28, CR_SHAKE = 0.55, CR_WAVE = 0.028;
  function plankOf(o, x) { return Math.max(0, Math.min(Math.ceil(o.w / CR_W) - 1, Math.floor((x - o.x) / CR_W))); }
  function plankFalls(o, k, s) { return s.cx === o.x ? s.ct + CR_SHAKE + Math.abs(k - s.cf) * CR_WAVE : 1e9; }
  function plankUp(o, k, s, t) { return t < plankFalls(o, k, s); }
  // is any plank under a..b still up?
  function bridgeUnder(o, a, b, s, t) {
    if (b <= o.x || a >= o.x + o.w) return false;
    for (var k = plankOf(o, Math.max(a, o.x)), k1 = plankOf(o, Math.min(b, o.x + o.w) - 0.01); k <= k1; k++) if (plankUp(o, k, s, t)) return true;
    return false;
  }
  var watcher = null;                                      // a dev build's panel sets this to see every box tested (see watch); nothing else does
  function overlap(ax0, ax1, ay0, ay1, bx0, bx1, by0, by1) {
    var hit = ax0 < bx1 && ax1 > bx0 && ay0 < by1 && ay1 > by0;
    if (watcher) watcher(ax0, ax1, ay0, ay1, bx0, bx1, by0, by1, hit);
    return hit;
  }
  function watch(f) { watcher = f; }
  // a foe on a crumbling bridge (o.cb): gone into the pit once the plank under it has fallen
  function foeFell(L, e, s, t) {
    var x = foeX(e, t), all = span(L, x - 10, x + 10);
    for (var i = 0; i < all.length; i++) {
      var o = all[i];
      if (o.k === 'crumble' && x >= o.x && x < o.x + o.w) return !plankUp(o, plankOf(o, x), s, t);
    }
    return false;
  }

  /*
   * One step of the run at time t. s is the hero: y (feet), vy, used (jumps used), grounded, maxJ, and in a game
   * inv (seconds nothing can touch them), net (the rune bridge over the pits), light, shield. hooks get what
   * happened: hit(item), fall(), stomp(foe), planks(item), pick(item), solid(item) for a side hit on something to
   * stand on, bounce(item) off the demon's head, boss(item) for the dragon (all the hearts at once), slay(item) for its head stomped (s.slain: it's gone
 * for this run). The solver's hooks mark the run dead instead.
   */
  function advance(L, s, jump, t, hooks) {
    var f = frameOf(t), px = L.tx[f], prev = s.y, ev = null;
    var fl = GROUND + L.tf[f], flp = GROUND + L.tf[f > 0 ? f - 1 : 0];
    var holding = false;
    if (s.rx) {
      // on a rope: a press lets go, flung up by the swing; the spikes at the hands, and it's let go of with a hit
      if (jump) {
        s.vy = Math.min(Math.max(ropeVy(s, px, L.tv[f]), -ROPE_FLING) - ROPE_HOP, -ROPE_LIFT);
        s.rx = 0; s.used = 1; s.grounded = false; jump = false; ev = 'let';
      } else if (px - s.rx >= s.rr * ROPE_END) {
        var rope = null, ri, all = near(L, px - 400);
        for (ri = 0; ri < all.length; ri++) if (all[ri].k === 'rope' && all[ri].x === s.rx) rope = all[ri];
        s.rx = 0; s.vy = 0; s.used = 1; s.grounded = false; ev = 'spiked';
        if (rope) hooks.hit(rope);
      } else {
        s.y = ropeY(s, px); s.vy = ropeVy(s, px, L.tv[f]); s.grounded = false; holding = true;
      }
    }
    if (jump) {
      if (s.grounded) { s.vy = JUMP; s.used = 1; s.grounded = false; ev = 'jump'; }
      else if (s.used < s.maxJ) { s.vy = AIR_JUMP; s.used++; ev = 'air'; }
    }
    if (!holding) { s.vy = Math.min(1500, s.vy + G * DT); s.y += s.vy * DT; }
    var items = near(L, px), x0 = px - HALF, x1 = px + HALF, i, o, top;
    // landing: the highest surface the feet went through this step
    if (holding) s.grounded = false;
    else if (s.vy >= 0) {
      var best = null;
      var solid = groundAt(L, px) || s.net;
      // the floor: landed on from above, or followed down a slope while running on it
      if (solid && s.y >= fl && prev <= Math.max(fl, flp) + 0.5) best = { y: fl };
      else if (solid && s.grounded && s.y < fl && fl - s.y < 12) best = { y: fl };
      for (i = 0; i < items.length; i++) {
        o = items[i];
        if ((o.k !== 'stairs' && o.k !== 'ledge' && o.k !== 'planks' && o.k !== 'shelf') || o.broken) continue;
        top = o.k === 'shelf' ? o.top : GROUND - o.h;               // a shelf: the upper walkway, landed on from above only
        var lip = o.k === 'planks' && o.fit ? GIVE : 0.5;           // planks: a landing a little late still counts
        if (x1 > o.x && x0 < o.x + o.w && prev <= top + lip && s.y >= top && (!best || top < best.y)) best = { y: top, o: o };
      }
      // a crumbling bridge: stood on where a plank's still up under the feet
      for (i = 0; i < items.length; i++) {
        o = items[i];
        if (o.k === 'crumble' && prev <= GROUND + 0.5 && s.y >= GROUND && bridgeUnder(o, x0, x1, s, t) && (!best || GROUND < best.y)) best = { y: GROUND, o: o };
      }
      if (best) {
        s.y = best.y; s.vy = 0;
        if (best.o && best.o.k === 'planks') {
          s.vy = BOUNCE; s.used = 1; s.grounded = false;
          if (hooks.planks) hooks.planks(best.o);
        } else {
          if (!s.grounded) ev = ev || 'land';
          s.grounded = true; s.used = 0;
          // the first step on a bridge: it starts to go, from the plank under the hero
          if (best.o && best.o.k === 'crumble' && s.cx !== best.o.x) { s.cx = best.o.x; s.ct = t; s.cf = plankOf(best.o, px); ev = 'creak'; }
        }
      } else if (s.grounded) { s.grounded = false; s.used = Math.max(s.used, 1); }
    } else s.grounded = false;
    // catching a rope: the hands (HANDS above the feet) on it, in the air, a rope not caught yet this run
    if (!s.rx && !s.grounded && !holding) for (i = 0; i < items.length; i++) {
      o = items[i];
      if (o.k !== 'rope' || o.x === s.rlast) continue;
      var dir = ropeDir(o, t), rx = px - o.x, ry = s.y - HANDS - ROPE_Y;
      var along = rx * dir.x + ry * dir.y, off = rx * dir.y - ry * dir.x;
      if (along >= ROPE_MIN && along <= o.len && off < ROPE_REACH && off > -ROPE_REACH && rx < along * ROPE_END - 20) {
        s.rx = o.x; s.rr = along; s.rd0 = rx; s.rlast = o.x; s.used = 1; s.y = ropeY(s, px); s.vy = ropeVy(s, px, L.tv[f]); ev = 'grab';
        break;
      }
    }
    // what's in the way
    var y0 = s.y - TALL, y1 = s.y;
    for (i = 0; i < items.length; i++) {
      o = items[i];
      if (o.dead || o.broken) continue;
      switch (o.k) {
        case 'stairs': case 'ledge': case 'planks':
          top = GROUND - o.h;
          if (o.k === 'planks' && o.fit && s.y <= top + GIVE && overlap(x0, x1, y0, y1, o.x, o.x + o.w, top, GROUND)) {
            // into the top of a plank's side, rising or falling: a break and its bounce, never a crash as well
            s.y = top; s.vy = Math.min(s.vy, BOUNCE); s.used = 1; s.grounded = false;     // going up faster already: keep it
            if (hooks.planks) hooks.planks(o);
            break;
          }
          if (overlap(x0, x1, y0, y1, o.x, o.x + o.w, top + 7, GROUND)) hooks.solid(o, top, s);
          break;
        case 'crate': case 'barrel': case 'spikes':
          var ob = o.base || GROUND;                                 // base: what it stands on (a high road's shelf)
          if (s.y > ob + 1) break;                                   // up there: no harm to whoever's under the shelf
          if (overlap(x0, x1, y0, y1, o.x + 3, o.x + o.w - 3, ob - o.h + 3, ob)) {
            // land on a crate or a barrel from above and it's smashed (o.stomp: dungeons from Dec 9 on), any other touch hurts
            if (o.stomp && s.vy > 0 && prev <= ob - o.h + 12) {
              s.vy = STOMP; s.used = 1; s.grounded = false; ev = 'stomp';
              if (hooks.stomp) hooks.stomp(o);
            } else hooks.hit(o);
          }
          break;
        case 'beam':
          var bf = o.fit ? FIT : 0;
          if (overlap(x0, x1, y0, y1, o.x + bf, o.x + o.w - bf, -400, (o.low != null ? vineBottom(o, t) : o.bottom) - bf)) hooks.hit(o);
          break;
        case 'flame':
          if (o.kind === 'breath' || o.kind === 'sentry') {          // sentry: a crystal sentry, its beam along the floor the same way
            // a dragon's head on the floor, facing the hero: the head always in the way, its fire along the floor in front
            if (overlap(x0, x1, y0, y1, o.x + 3, o.x + o.w - 3, GROUND - o.h + 3, GROUND)) hooks.hit(o);
            else if (flameOn(o, t) && overlap(x0, x1, y0, y1, o.x - o.len, o.x, GROUND - 40, GROUND - 4)) hooks.hit(o);
          } else if (flameOn(o, t) && overlap(x0, x1, y0, y1, o.x + 2, o.x + o.w - 2, GROUND - o.h, GROUND)) hooks.hit(o);
          break;
        case 'bat':
          // a flyer: land on it from above and it's stomped (o.stomp: dungeons from Dec 7 on), any other touch hurts
          var cy = batY(o, t), yf = o.fit ? FIT : 0;
          if (overlap(x0, x1, y0, y1, o.x + yf, o.x + o.w - yf, cy + yf, cy + o.h - yf)) {
            if (o.stomp && s.vy > 0 && prev <= cy + 12) {
              s.vy = STOMP; s.used = 1; s.grounded = false; ev = 'stomp';
              if (hooks.stomp) hooks.stomp(o);
            } else hooks.hit(o);
          }
          break;
        case 'foe':
          if (o.base && s.y > o.base + 1) break;
          if (o.cb && foeFell(L, o, s, t)) break;                     // on a bridge, and the plank under it fell
          var hx = foeX(o, t), lift = foeLift(o, t), fy = o.base || floorY(L, hx), htop = fy - o.h - lift;
          var ff = o.fit ? FIT : 0;
          if (overlap(x0, x1, y0, y1, hx - o.w / 2 + ff, hx + o.w / 2 - ff, htop + ff, fy - lift)) {
            if (s.vy > 0 && prev <= htop + 12) {
              s.vy = o.spring ? SPRING : STOMP; s.used = 1; s.grounded = false; ev = 'stomp';   // spring: a puffcap, a big bounce
              if (hooks.stomp) hooks.stomp(o);
            } else hooks.hit(o);
          } else if (o.lance) {
            // a knight's lance, out in front of it (o.lance: how far past its body): touch it from the side and it hurts; land on it
            // and nothing happens (no stomp, nothing to stand on), so jump over it, onto the knight or past it
            var ly1 = fy - lift - LANCE_LOW, ly0 = fy - lift - LANCE_HIGH;
            if (overlap(x0, x1, y0, y1, hx - o.w / 2 - o.lance + ff, hx - o.w / 2 - ff, ly0 + ff, ly1 - ff) && !(s.vy > 0 && prev <= ly0 + 12)) hooks.hit(o);
          }
          break;
        case 'boss':
          if (s.slain) break;
          var bh = bossHead(o, t), bb = bossBody(o);
          if (overlap(x0, x1, y0, y1, bh.x0, bh.x1, bh.y0, bh.y1) && s.vy > 0 && prev <= bh.y0 + 12) {
            s.slain = true; s.vy = STOMP; s.used = 1; s.grounded = false; ev = 'slay';
            if (hooks.slay) hooks.slay(o);
          } else if (overlap(x0, x1, y0, y1, bh.x0 + 4, bh.x1, bh.y0 + 4, bh.y1)
                  || overlap(x0, x1, y0, y1, bb.x0 + 4, bb.x1 - 6, bb.y0 + 6, bb.y1)
                  || flameOn(o, t) && overlap(x0, x1, y0, y1, o.x - BREATH, o.x, GROUND - 44, GROUND)) hooks.boss(o);
          break;
        case 'demon':
          var dt0 = GROUND - o.h;
          if (overlap(x0, x1, y0, y1, o.x, o.x + o.w, dt0, dt0 + 20) && s.vy > 0 && prev <= dt0 + 12) {
            s.vy = STOMP; s.used = 1; s.grounded = false; ev = 'stomp';
            if (hooks.bounce) hooks.bounce(o);
          } else if (overlap(x0, x1, y0, y1, o.x + 6, o.x + o.w - 6, dt0 + 10, GROUND)) hooks.hit(o);
          break;
        case 'troll':
          var tt0 = GROUND - o.h;
          if (overlap(x0, x1, y0, y1, o.x, o.x + o.w, tt0, tt0 + 18) && s.vy > 0 && prev <= tt0 + 12) {
            s.vy = STOMP; s.used = 1; s.grounded = false; ev = 'stomp';
            if (hooks.bounce) hooks.bounce(o);
          } else if (overlap(x0, x1, y0, y1, o.x + 6, o.x + o.w - 6, tt0 + 8, GROUND)) hooks.hit(o);
          else {
            var wv = trollWaves(o, t);
            for (var wi = 0; wi < wv.length; wi++) {
              if (overlap(x0, x1, y0, y1, wv[wi] - WAVE_W / 2 + (o.fit ? FIT : 0), wv[wi] + WAVE_W / 2 - (o.fit ? FIT : 0), GROUND - WAVE_H + (o.fit ? FIT : 0), GROUND)) { hooks.hit({ k: 'wave', from: o }); break; }
            }
          }
          break;
        case 'lich':
          var lb = lichBottom(o, t), lt = lb - o.h;
          if (overlap(x0, x1, y0, y1, o.x, o.x + o.w, lt, lt + 18) && s.vy > 0 && prev <= lt + 12) {
            s.vy = STOMP; s.used = 1; s.grounded = false; ev = 'stomp';
            if (hooks.bounce) hooks.bounce(o);
          } else if (overlap(x0, x1, y0, y1, o.x + 6, o.x + o.w - 6, lt + 8, lb)) hooks.hit(o);
          break;
        case 'coin': case 'power': case 'bag':
          var rc = o.fit ? REACH : 0;
          if (hooks.pick && Math.abs(o.x - px) < HALF + 12 + rc && o.y > y0 - 12 - rc && o.y < y1 + 12 + rc) hooks.pick(o);
          break;
      }
    }
    for (i = 0; i < L.arrows.length; i++) {
      var c = L.arrows[i];
      if (c.dead || t < c.ts || c.from.dead && c.from.deadAt < c.ts) continue;
      var cx = arrowX(c, t);
      if (cx < px - 200 || cx > px + 60) continue;
      if (!groundAt(L, cx)) continue;                        // it went down a pit
      var ay = floorY(L, cx);                                // it skims the floor, over a slope too
      var af = c.from.fit ? FIT : 0;
      if (overlap(x0, x1, y0, y1, cx - c.w / 2 + af, cx + c.w / 2 - af, ay - c.h + af, ay)) hooks.hit(c);
    }
    if (s.y > GROUND + 150) hooks.fall();
    return ev;
  }

  /*
   * Is there a way through without a hit? A search over every press, one every few frames (step: 4 is 15 a second,
   * well inside what a thumb does), merging runs that are in the same place. Returns { ok, x } (x: how far it got).
   */

  return { KIDS: !!kids, W: W, H: H, GROUND: GROUND, PX: PX, SPEED: SPEED, G: G, JUMP: JUMP, DT: DT, RUN_SECS: RUN_SECS, RUN: RUN, END_X: END_X, xAt: xAt, tAt: tAt, speedAt: speedAt,
           DOOR_X: DOOR_X, HALF: HALF, RISE_T: RISE_T, sunk: sunk, TALL: TALL, advance: advance, span: span, near: near, groundAt: groundAt,
           BOSS_W: BOSS_W, BOSS_H: BOSS_H, BREATH: BREATH, bossHead: bossHead, bossBody: bossBody, DEMON_W: DEMON_W, DEMON_H: DEMON_H,
           TROLL_W: TROLL_W, TROLL_H: TROLL_H, WAVE_W: WAVE_W, WAVE_H: WAVE_H, trollWaves: trollWaves,
           LICH_W: LICH_W, LICH_H: LICH_H, lichBottom: lichBottom,
           track: track, xOf: xOf, tOf: tOf, speedOf: speedOf, floorOff: floorOff, floorY: floorY, gradeAt: gradeAt, SLIDE_MAX: SLIDE_MAX,
           ROPE_Y: ROPE_Y, HANDS: HANDS, ROPE_END: ROPE_END, ropeDir: ropeDir, ropeY: ropeY, ropeSpikes: ropeSpikes,
           CR_W: CR_W, CR_SHAKE: CR_SHAKE, CR_WAVE: CR_WAVE, plankOf: plankOf, plankFalls: plankFalls, plankUp: plankUp, foeFell: foeFell,
           watch: watch, foeX: foeX, foeLift: foeLift, arrowX: arrowX, batY: batY, flameOn: flameOn, flameWarn: flameWarn, vineBottom: vineBottom };
}
if (typeof module === 'object' && module.exports) { module.exports = makePhysics(); module.exports.make = makePhysics; }
