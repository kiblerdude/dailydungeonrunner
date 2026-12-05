/*
 * Daily Dungeon Runner: the physics, shared by the page (bundled and obfuscated by tools/build.mjs) and the server's
 * generator (src/generate.js). Fixed step (DT); everything in the dungeon moves with the clock, so a run is
 * deterministic and the server's solver sees exactly what the player plays.
 */
function makePhysics() {
  'use strict';
  /* ---------- the dungeon: sizes, physics ---------- */
  var W = 800, H = 450, GROUND = 360, PX = 210;            // PX: where the hero runs on the screen
  var SPEED = 290, G = 2300, JUMP = -780, AIR_JUMP = -700, BOUNCE = -470, STOMP = -620, DT = 1 / 60;
  // The run speeds up a little as it goes: SPEED at the entrance, BOOST (15%) faster at the exit, the speed growing
  // with the distance covered (v = SPEED * (1 + BOOST * x / RUN)), so x(t) is an exponential. RUN is long enough that
  // the whole dungeon still takes RUN_SECS. Everything that turns a time into a place goes through xAt / tAt.
  var RUN_SECS = 120, BOOST = 0.15;
  var RUN = Math.round(SPEED * RUN_SECS * BOOST / Math.log(1 + BOOST)), END_X = PX + RUN, DOOR_X = END_X + 330;
  var RATE = SPEED * BOOST / RUN;
  function xAt(t) { return PX + RUN / BOOST * (Math.exp(RATE * t) - 1); }
  function tAt(x) { return Math.log(1 + BOOST * Math.max(0, x - PX) / RUN) / RATE; }
  function speedAt(x) { return SPEED * (1 + BOOST * Math.max(0, x - PX) / RUN); }
  var HALF = 12, TALL = 58;                                // the hero's box: half its width, its height

  /* ---------- what's where, at a time ---------- */
  function groundAt(L, x) {
    for (var i = 0; i < L.pits.length; i++) {
      var p = L.pits[i];
      if (x - 6 > p[0] && x + 6 < p[1]) return false;      // a few pixels of edge to stand on
    }
    return true;
  }
  function foeX(e, t) { return e.x - e.v * Math.max(0, t - e.tAct); }
  // how high a hopping foe (a slime) is off the floor: bounces of e.hop px, one every e.hopT s, once it's moving
  function foeLift(e, t) { return e.hop ? e.hop * Math.abs(Math.sin(Math.PI * Math.max(0, t - e.tAct) / e.hopT)) : 0; }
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
  // the dragon at the end: its head bobs over the floor (stomp it), its body and spiked back behind, and fire it breathes
  // down along the floor in front. Its parts at time t, in floor x and y.
  var BOSS_W = 160, BOSS_H = 106, BREATH = 130;
  function bossHead(o, t) { var top = GROUND - 100 - 10 * Math.sin(t * 2.4); return { x0: o.x, x1: o.x + 54, y0: top, y1: top + 40 }; }
  function bossBody(o) { return { x0: o.x + 48, x1: o.x + BOSS_W, y0: GROUND - BOSS_H, y1: GROUND }; }
  function overlap(ax0, ax1, ay0, ay1, bx0, bx1, by0, by1) { return ax0 < bx1 && ax1 > bx0 && ay0 < by1 && ay1 > by0; }

  /*
   * One step of the run at time t. s is the hero: y (feet), vy, used (jumps used), grounded, maxJ, and in a game
   * inv (seconds nothing can touch them), net (the rune bridge over the pits), light, shield. hooks get what
   * happened: hit(item), fall(), stomp(foe), planks(item), pick(item), solid(item) for a side hit on something to
   * stand on, boss(item) for the dragon (all the hearts at once), slay(item) for its head stomped (s.slain: it's gone
 * for this run). The solver's hooks mark the run dead instead.
   */
  function advance(L, s, jump, t, hooks) {
    var px = xAt(t), prev = s.y, ev = null;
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
        if ((o.k !== 'stairs' && o.k !== 'ledge' && o.k !== 'planks' && o.k !== 'shelf') || o.broken) continue;
        top = o.k === 'shelf' ? o.top : GROUND - o.h;               // a shelf: the upper walkway, landed on from above only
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
          if (o.kind === 'breath') {
            // a dragon's head on the floor, facing the hero: the head always in the way, its fire along the floor in front
            if (overlap(x0, x1, y0, y1, o.x + 3, o.x + o.w - 3, GROUND - o.h + 3, GROUND)) hooks.hit(o);
            else if (flameOn(o, t) && overlap(x0, x1, y0, y1, o.x - o.len, o.x, GROUND - 40, GROUND - 4)) hooks.hit(o);
          } else if (flameOn(o, t) && overlap(x0, x1, y0, y1, o.x + 2, o.x + o.w - 2, GROUND - o.h, GROUND)) hooks.hit(o);
          break;
        case 'bat':
          var cy = batY(o, t);
          if (overlap(x0, x1, y0, y1, o.x, o.x + o.w, cy, cy + o.h)) hooks.hit(o);
          break;
        case 'foe':
          var hx = foeX(o, t), lift = foeLift(o, t), htop = GROUND - o.h - lift;
          if (overlap(x0, x1, y0, y1, hx - o.w / 2, hx + o.w / 2, htop, GROUND - lift)) {
            if (s.vy > 0 && prev <= htop + 12) {
              s.vy = STOMP; s.used = 1; s.grounded = false; ev = 'stomp';
              if (hooks.stomp) hooks.stomp(o);
            } else hooks.hit(o);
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
        case 'coin': case 'power': case 'bag':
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

  return { W: W, H: H, GROUND: GROUND, PX: PX, SPEED: SPEED, G: G, JUMP: JUMP, DT: DT, RUN_SECS: RUN_SECS, RUN: RUN, END_X: END_X, xAt: xAt, tAt: tAt, speedAt: speedAt,
           DOOR_X: DOOR_X, HALF: HALF, TALL: TALL, advance: advance, span: span, near: near, groundAt: groundAt,
           BOSS_W: BOSS_W, BOSS_H: BOSS_H, BREATH: BREATH, bossHead: bossHead, bossBody: bossBody,
           foeX: foeX, foeLift: foeLift, arrowX: arrowX, batY: batY, flameOn: flameOn, flameWarn: flameWarn };
}
if (typeof module === 'object' && module.exports) module.exports = makePhysics();
