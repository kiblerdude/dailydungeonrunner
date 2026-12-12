/*
 * Daily Dungeon Runner: the rules of a run, shared by the page and the server. The physics (src/physics.js) move the
 * hero; these keep the score: hearts, gold, the power-ups, the demon and the dragon, and when a run is over. A run is
 * decided by nothing but the frames a jump was pressed on, so the server can replay one and know what it scored: a
 * saved best or a name in the Hall of Champions is a run that really happened.
 *
 * makeRules(E) with the physics; level(D) turns a day's data into the level both sides play; newRun(L) starts a run;
 * step(L, R, jump, on) is one frame (on(event, ...) is how the page hears about it, to draw and play it; the server
 * passes nothing); replay(L, presses) plays a run back and answers what it scored.
 */
function makeRules(E) {
  var COUNTS = E.KIDS ? 4 : 3, INV_HIT = 1.5, INV_FALL = 1.7, DT = E.DT, PX = E.PX, RUN = E.RUN, END_X = E.END_X;
  var MAX_FRAMES = Math.ceil((E.RUN_SECS + 20) / DT);

  // the level from the day's data (the page passes its own; the server a copy it keeps)
  function level(D) {
    var L = { items: D.items, pits: D.pits, slopes: D.slopes || [], pace: D.pace || 1 };
    E.track(L);
    L.foes = L.items.filter(function (o) { return o.k === 'foe'; });
    L.arrows = D.arrows.map(function (a) { a.from = L.foes[a.f]; a.k = 'arrow'; return a; });
    L.boss = L.items.filter(function (o) { return o.k === 'boss'; })[0] || null;
    L.demon = L.items.filter(function (o) { return o.k === 'demon'; })[0] || null;
    // the bosses on the way: the troll (a quarter), the demon (halfway), the lich (three quarters)
    L.minis = L.items.filter(function (o) { return o.k === 'troll' || o.k === 'demon' || o.k === 'lich'; });
    return L;
  }

  function newRun(L) {
    L.items.forEach(function (o) { o.dead = false; o.broken = false; o.got = false; o.deadAt = 0; o.fly = null; });
    L.arrows.forEach(function (c) { c.dead = false; });
    return { t: 0, f: 0, hits: 0, gold: 0, stomps: 0, planks: 0, over: null,
             s: { y: E.GROUND, vy: 0, used: 0, grounded: true, maxJ: 2, inv: 0, net: 0, light: 0, boots: 0, shield: false, slain: false } };
  }

  var R = null, L = null, on = null;
  function emit() { if (on) on.apply(null, arguments); }
  function hurt(o, fell) {
    var s = R.s;
    R.hits = Math.min(COUNTS, R.hits + (o && (o.k === 'demon' || o.k === 'lich') ? 2 : 1));     // the demon and the lich take two hearts
    if (o && o.k === 'demon') R.demonHit = true;
    if (o && (o.k === 'troll' || o.k === 'lich' || o.k === 'wave')) { R.hitBy = R.hitBy || {}; R.hitBy[o.k === 'wave' ? 'troll' : o.k] = true; }
    s.inv = INV_HIT;
    if (o && o.k === 'arrow') o.dead = true;
    if (R.hits >= COUNTS) R.over = 'down';
    emit('hurt', o, !!fell);
  }
  function smite(o) {
    if (o.k === 'foe') { o.dead = true; o.deadAt = R.t; o.fly = { t: 0 }; }
    else o.dead = true;
    R.gold += 2;
    emit('smite', o);
  }
  var hooks = {
    hit: function (o) {
      var s = R.s;
      if (s.inv > 0 || R.over) return;
      if (s.light > 0) {                                    // holy light: whatever it was is gone
        if (o.k === 'foe' || o.k === 'arrow' || o.k === 'crate' || o.k === 'barrel') smite(o);
        return;
      }
      if (s.shield) { s.shield = false; s.inv = 1.0; emit('block', o); return; }
      hurt(o);
    },
    solid: function (o, top, s) {
      if (s.inv > 0 || s.light > 0) { s.y = top; s.vy = 0; s.grounded = true; s.used = 0; return; }
      hooks.hit(o);
      s.y = top; s.vy = 0; s.grounded = true; s.used = 0;      // knocked up on top of it
    },
    fall: function () {
      var s = R.s;
      if (R.over) return;
      emit('fall');
      s.shield = false;
      hurt(null, true);
      if (R.over) return;                                    // the third: down the pit for good
      s.y = -120; s.vy = 0; s.used = 1; s.grounded = false; s.net = INV_FALL; s.inv = Math.max(s.inv, INV_FALL);
    },
    stomp: function (e) {
      e.dead = true; e.deadAt = R.t; e.fly = { t: 0 };
      R.stomps++; R.gold += 3;
      emit('stomp', e);
    },
    planks: function (o) { o.broken = true; R.planks++; R.gold += 2; emit('planks', o); },
    pick: function (o) {
      if (o.got) return;
      o.got = true;
      var s = R.s;
      if (o.k === 'coin') R.gold++;
      else if (o.k === 'bag') R.gold += 15;
      else if (o.p === 'shield') s.shield = true;
      else if (o.p === 'boots') { s.boots = 10; s.maxJ = 3; }
      else if (o.p === 'light') s.light = 5;
      else if (o.p === 'chest') R.gold += 25;
      emit('pick', o);
    },
    // the dragon: one touch, of it or its fire, and every heart is gone (no shield or blink saves you)
    boss: function (o) {
      if (R.over) return;
      var burnt = E.xOf(L, R.t) + E.HALF <= o.x + 6;
      R.hits = COUNTS; R.s.shield = false; R.over = 'down';
      emit('boss', o, burnt);
    },
    // a bounce off the demon's head (or the troll's, or the lich's): over it, and some gold for the nerve
    bounce: function (o) {
      if (o.k !== 'demon') {
        R.bouncedOn = R.bouncedOn || {};
        if (R.bouncedOn[o.k]) return;
        R.bouncedOn[o.k] = R.t; R.gold += 10;
        emit('bounce', o);
        return;
      }
      if (R.bounced) return;
      R.bounced = true; R.bouncedAt = R.t; R.gold += 10;
      emit('bounce', o);
    },
    // its head stomped: it's gone for this run (s.slain, set by the physics)
    slay: function (o) { o.dead = true; o.deadAt = R.t; R.slain = true; R.gold += 50; emit('slay', o); }
  };

  // one frame of a run; answers the physics' event (jump, air, land, stomp...)
  function step(level, run, jump, listen) {
    if (run.over) return null;
    R = run; L = level; on = listen || null;
    var s = R.s;
    R.t = R.f * DT;
    var ev = E.advance(L, s, jump, R.t, hooks);
    if (R.over) return ev;
    R.f++; R.t = R.f * DT;
    s.inv = Math.max(0, s.inv - DT); s.net = Math.max(0, s.net - DT); s.light = Math.max(0, s.light - DT);
    if (s.boots > 0) { s.boots = Math.max(0, s.boots - DT); if (!s.boots) s.maxJ = 2; }
    var hx = E.xOf(L, R.t);
    if (L.demon && !R.demonPast && hx - E.HALF > L.demon.x + L.demon.w) {
      R.demonPast = true;
      if (!R.demonHit) R.gold += 10;
      emit('demonPast', L.demon);
    }
    // past the troll or the lich untouched: some gold
    if (L.minis) for (var mi = 0; mi < L.minis.length; mi++) {
      var mo = L.minis[mi];
      if (mo.k === 'demon') continue;
      R.past = R.past || {};
      if (!R.past[mo.k] && hx - E.HALF > mo.x + mo.w) {
        R.past[mo.k] = true;
        if (!(R.hitBy && R.hitBy[mo.k])) R.gold += 10;
        emit('miniPast', mo);
      }
    }
    if (L.boss && !R.slain && !R.passed && hx - E.HALF > L.boss.x + L.boss.w) {
      R.passed = true; R.gold += 20;
      emit('bossPast', L.boss);
    }
    if (hx >= END_X) R.over = 'exit';
    return ev;
  }

  function progress(L, R) { return R.over === 'exit' ? 1 : Math.min(1, (E.xOf(L, R.t) - PX) / RUN); }

  // a run played back from its presses (the frames a jump was pressed on): what it scored
  function replay(L, presses) {
    var R = newRun(L), at = {}, i;
    for (i = 0; i < presses.length; i++) at[presses[i]] = true;
    for (i = 0; i < MAX_FRAMES && !R.over; i++) step(L, R, !!at[R.f]);
    var won = R.over === 'exit';
    return { won: won, percent: won ? 100 : Math.round(progress(L, R) * 100), gold: R.gold, hits: R.hits, frames: R.f, over: !!R.over };
  }

  // the things worth counting a run for getting (api: got): the power-ups, the chest and the gold bags, in the level's
  // order, an index each; and the ones this run has got so far
  function loot(L) { return L.items.filter(function (o) { return o.k === 'power' || o.k === 'bag'; }); }
  function gotLoot(L) { var out = []; loot(L).forEach(function (o, i) { if (o.got) out.push(i); }); return out; }

  return { COUNTS: COUNTS, INV_HIT: INV_HIT, INV_FALL: INV_FALL, level: level, newRun: newRun, step: step,
           progress: progress, replay: replay, loot: loot, gotLoot: gotLoot };
}
if (typeof module === 'object' && module.exports) module.exports = makeRules;
