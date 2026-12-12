/*
 * Daily Dungeon Runner: the rules of a run, shared by the page and the server. The physics (src/physics.js) move the
 * hero; these keep the score: hearts, gold, the power-ups, the demon and the dragon, and when a run is over. A run is
 * decided by nothing but the frames a jump was pressed on, so the server can replay one and know what it scored: a
 * saved best or a name in the Hall of Champions is a run that really happened.
 *
 * makeRules(E) with the physics; level(D) turns a day's data into the level both sides play; newRun(L) starts a run;
 * step(L, R, jump, on) is one frame (on(event, ...) is how the page hears about it, to draw and play it; the server
 * passes nothing); replay(L, presses) plays a run back and answers what it scored.
 *
 * Checkpoints: past each of the big ones on the way (the troll, the demon, the lich) the run keeps a copy of itself as it
 * stands, hearts, power-ups, gold and all, and of the dungeon (who's dead, what's been picked up), in R.check. A run that
 * goes down can carry on from there (resume): a new try, its presses counted on from the checkpoint's frame. A run
 * carried on is its tries' presses one after another (chain), each from where the one before it went down; replay plays
 * them all back the same way, so a continued escape is as real as any.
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
             s: { y: E.GROUND, vy: 0, used: 0, grounded: true, maxJ: 2, inv: 0, net: 0, light: 0, boots: 0, shield: false, slain: false,
                  rx: 0, rr: 0, rd0: 0, rlast: 0, cx: 0, ct: 0, cf: 0 } };   // the rope held and the bridge stood on (physics.js)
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
      if (e.spring) { emit('spring', e); return; }           // a puffcap: bounced off, and it stays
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
      checkpoint();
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
        checkpoint();
      }
    }
    if (L.boss && !R.slain && !R.passed && hx - E.HALF > L.boss.x + L.boss.w) {
      R.passed = true; R.gold += 20;
      emit('bossPast', L.boss);
    }
    if (hx >= END_X) R.over = 'exit';
    return ev;
  }

  // the copy of a run a checkpoint keeps: everything but what the page keeps for itself on the side (its presses, the hearts'
  // spots, the replay's presses, its ticket) and the checkpoint before it; and of the dungeon what a run changes
  var OWN = { check: 1, presses: 1, lost: 1, auto: 1, ticket: 1 };
  function snap(L, R) {
    var run = {}, k;
    for (k in R) if (Object.prototype.hasOwnProperty.call(R, k) && !OWN[k]) run[k] = R[k];
    run = JSON.parse(JSON.stringify(run));
    return { f: R.f, run: run,
             items: L.items.map(function (o) { return [o.dead ? 1 : 0, o.broken ? 1 : 0, o.got ? 1 : 0, o.deadAt || 0, o.fly ? o.fly.t : -1]; }),
             arrows: L.arrows.map(function (c) { return c.dead ? 1 : 0; }) };
  }
  // a new try from a checkpoint: the run as it was there, the dungeon too, and the same checkpoint kept
  function resume(L, cp) {
    var R = newRun(L), k, run = JSON.parse(JSON.stringify(cp.run));
    for (k in run) R[k] = run[k];
    L.items.forEach(function (o, i) {
      var v = cp.items[i] || [0, 0, 0, 0, -1];
      o.dead = !!v[0]; o.broken = !!v[1]; o.got = !!v[2]; o.deadAt = v[3]; o.fly = v[4] >= 0 ? { t: v[4] } : null;
    });
    L.arrows.forEach(function (c, i) { c.dead = !!cp.arrows[i]; });
    R.check = cp;
    return R;
  }
  function checkpoint() { if (!R.over) { R.check = snap(L, R); emit('checkpoint', R.check); } }

  function progress(L, R) { return R.over === 'exit' ? 1 : Math.min(1, (E.xOf(L, R.t) - PX) / RUN); }

  // a run played back from its presses (the frames a jump was pressed on): what it scored. A run carried on from
  // checkpoints is a list of tries (chain: [[presses], [presses], ...]): every try but the last has to go down past a
  // checkpoint, and the next one goes on from it. frames is every try's frames together (how long it took to play).
  function replay(L, presses) {
    var tries = isChain(presses) ? presses : [presses], R = null, frames = 0, i, n;
    for (n = 0; n < tries.length; n++) {
      if (n === 0) R = newRun(L);
      else {
        if (R.over !== 'down' || !R.check) return { won: false, percent: 0, gold: 0, hits: 0, frames: frames, over: true, bad: 'no checkpoint' };
        R = resume(L, R.check);
      }
      var at = {}, from = R.f, list = tries[n];
      for (i = 0; i < list.length; i++) at[list[i]] = true;
      for (i = 0; R.f - from < MAX_FRAMES && !R.over; i++) step(L, R, !!at[R.f]);
      frames += R.f - from;
      if (n < tries.length - 1 && R.over === 'exit') return { won: false, percent: 0, gold: 0, hits: 0, frames: frames, over: true, bad: 'escaped early' };
    }
    var won = R.over === 'exit';
    return { won: won, percent: won ? 100 : Math.round(progress(L, R) * 100), gold: R.gold, hits: R.hits, frames: frames, over: !!R.over,
             continues: tries.length - 1, end: R.f };
  }
  function isChain(p) { return Array.isArray(p) && p.length > 0 && Array.isArray(p[0]); }

  // the things worth counting a run for getting (api: got): the power-ups, the chest and the gold bags, in the level's
  // order, an index each; and the ones this run has got so far
  function loot(L) { return L.items.filter(function (o) { return o.k === 'power' || o.k === 'bag'; }); }
  function gotLoot(L) { var out = []; loot(L).forEach(function (o, i) { if (o.got) out.push(i); }); return out; }

  // How much room each jump of a clean way through (no heart lost) has: each press is moved earlier and later a frame
  // at a time, the others left alone, until the run would lose a heart or not escape. A moved press is played from a
  // copy of the run made a little before it, and is good once the run is back in step with the way through (the same
  // run state, the same things hit and broken since): from there it plays out the same. Gold missed doesn't count
  // against a jump (a coin, a bag or the chest only adds to the gold). Returns a jump a press,
  // {f, at (0 to 1, where it is), early, late (frames it can move)}, or null if the way through isn't clean.
  function windows(L, presses, most) {
    most = most || 24;
    var set = {}, i, ref = [], ys = [], vys = [], evs = [], keep = {}, starts = {};
    presses.forEach(function (f) { set[f] = true; starts[Math.max(0, f - most - 1)] = true; });
    var cur = 0, mark = function (name, o) { if (!goldOnly(name, o)) evs.push([cur, name, o]); };
    var R0 = newRun(L), at = {};
    for (i = 0; i < MAX_FRAMES && !R0.over; i++) {
      if (starts[R0.f]) keep[R0.f] = copyRun(L, R0, evs.length);
      ref[R0.f] = key(R0); ys[R0.f] = R0.s.y; vys[R0.f] = R0.s.vy;
      if (set[R0.f]) at[R0.f] = progress(L, R0);
      cur = R0.f; step(L, R0, !!set[R0.f], mark);
    }
    ref[R0.f] = key(R0);
    if (R0.over !== 'exit' || R0.hits) return null;
    var refEvs = evs;
    function works(j, g) {
      var f = presses[j];
      if (g < 0 || (j && g <= presses[j - 1]) || (j < presses.length - 1 && g >= presses[j + 1])) return false;
      var from = Math.max(0, f - most - 1), k = keep[from], R = restore(L, k), mine = [], first = Math.min(f, g);
      var listen = function (name, o) { if (!goldOnly(name, o)) mine.push([name, o]); };
      for (var n = 0; n < MAX_FRAMES && !R.over; n++) {
        var fr = R.f;
        if (fr > Math.max(f, g) && R.s.y === ys[fr] && R.s.vy === vys[fr] && ref[fr] === key(R)) {
          // back in step: the same things happened since the copy
          // (a foe stomped or a crate broken in one and not the other is fine once it's behind the hero for good)
          var theirs = refEvs.slice(k.ev).filter(function (e) { return e[0] >= first && e[0] < fr; }).map(function (e) { return e[2]; });
          var mineO = mine.map(function (e) { return e[1]; }), hx = E.xOf(L, R.t) - E.HALF - 60;
          var odd = mineO.filter(function (o) { return theirs.indexOf(o) < 0; }).concat(theirs.filter(function (o) { return mineO.indexOf(o) < 0; }));
          if (odd.every(function (o) { return o && behind(o, R.t, hx); })) return true;
        }
        var press = fr === g || (fr !== f && !!set[fr]);
        step(L, R, press, fr >= first ? listen : null);
        if (R.hits) return false;
      }
      return R.over === 'exit' && !R.hits;
    }
    var out = presses.map(function (f, j) {
      var early = 0, late = 0;
      while (early < most && works(j, f - early - 1)) early++;
      while (late < most && works(j, f + late + 1)) late++;
      return { f: f, at: at[f] || 0, early: early, late: late };
    });
    newRun(L);
    return out;
  }
  // what decides how a run goes on from here: everything but the counts of gold, stomps and planks (for windows)
  // (and the bounces off heads, which only paid gold)
  // (and the checkpoint the run keeps, which is only for a continue)
  var GOLD_ONLY = { gold: 1, stomps: 1, planks: 1, t: 1, bounced: 1, bouncedAt: 1, bouncedOn: 1, check: 1 };
  function key(R) { return JSON.stringify(R, function (k, v) { return GOLD_ONLY[k] ? undefined : v; }); }
  // a thing the hero is past for good: its right edge behind them (a foe walks toward the hero, an arrow flies at them)
  function behind(o, t, hx) {
    var x = o.k === 'arrow' ? o.x0 : o.x;
    if (o.k === 'foe' && o.v < 0) x = o.x - o.v * Math.max(0, t - (o.tAct || 0));
    return x + (o.w || 0) < hx;
  }
  function goldOnly(name, o) { return name === 'checkpoint' || (name === 'pick' && o && (o.k === 'coin' || o.k === 'bag' || o.p === 'chest')); }
  // a run, and the things in the level it changes, copied and put back (for windows)
  function copyRun(L, R, ev) {
    return { R: JSON.stringify(R), ev: ev,
             items: L.items.map(function (o) { return [o.dead, o.broken, o.got, o.deadAt, !!o.fly]; }),
             arrows: L.arrows.map(function (c) { return c.dead; }) };
  }
  function restore(L, k) {
    L.items.forEach(function (o, i) { var v = k.items[i]; o.dead = v[0]; o.broken = v[1]; o.got = v[2]; o.deadAt = v[3]; o.fly = v[4] ? { t: 0 } : null; });
    L.arrows.forEach(function (c, i) { c.dead = k.arrows[i]; });
    return JSON.parse(k.R);
  }

  return { COUNTS: COUNTS, INV_HIT: INV_HIT, INV_FALL: INV_FALL, level: level, newRun: newRun, step: step,
           progress: progress, replay: replay, snap: snap, resume: resume, isChain: isChain, loot: loot, gotLoot: gotLoot,
           windows: windows };
}
if (typeof module === 'object' && module.exports) module.exports = makeRules;
