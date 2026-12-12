/*
 * Daily Dungeon Runner: the page. Draws the day's dungeon on a canvas that fills the window, runs the hero through it
 * with the shared physics (src/physics.js), and shows the end-of-run popup: share, play, and how everyone did
 * today (the stats api, /api/results and /api/stats). The dungeon itself comes from the server, built and proven
 * there each morning and embedded in the page (#dd-data). tools/build.mjs bundles this with the physics and
 * obfuscates it.
 */
(function () {
  'use strict';
  // the kids' dungeon (/kids/, its page has data-kids): two minutes long, four hearts, nothing sent to the api, nothing kept
  // under the main game's keys (KP: what this browser's keys start with)
  var KIDS = document.documentElement.hasAttribute('data-kids'), KP = KIDS ? 'ddrk' : 'ddr';
  var E = makePhysics(KIDS), RULES = makeRules(E);
  // the day, as the server rendered it: XOR with the key, base64
  function decode() {
    var el = document.getElementById('dd-data'), key = el.getAttribute('data-k'), bin = atob(el.textContent.trim());
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i) ^ key.charCodeAt(i % key.length) ^ (i * 31 & 255);
    el.parentNode.removeChild(el);
    return JSON.parse(new TextDecoder().decode(bytes));
  }
  // /?watch=YYYY-MM-DD: a champion's escape, played back on that day's dungeon (/api/replay, once the day is over)
  var wm = /[?&]watch=(\d{4}-\d\d-\d\d)(?:&|$)/.exec(location.search);
  if (wm && !KIDS) {
    var tag = document.getElementById('dd-data');
    if (tag) tag.parentNode.removeChild(tag);
    fetch('/api/replay?date=' + wm[1]).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (w) { main(w.day, w); }, function () { location.replace('/'); });
    return;
  }
  var D0;
  try { D0 = decode(); } catch (err) { return; }
  main(D0, null);

  // CHAMP: the champion's run being watched ({name, presses, gold, ...}), or null for today's dungeon
  function main(D, CHAMP) {
  var W = E.W, H = E.H, GROUND = E.GROUND, PX = E.PX, SPEED = E.SPEED, DT = E.DT, END_X = E.END_X, DOOR_X = E.DOOR_X;
  var speedAt = E.speedAt, RUN = E.RUN;
  function xAt(t) { return E.xOf(L, t); }                    // where the hero is: the run's pace, slopes and all
  var VH = 900, OFF = VH - H, COUNTS = RULES.COUNTS;
  var FONT = 'Georgia, "Palatino Linotype", "Book Antiqua", serif';

  var DAY = D.date, NUM = D.num, LEVEL = (D.level || 0) + 1, saving = true, STORAGE_KEY = KP;
  if (CHAMP) saving = false;                                 // watching: nothing about the run is kept or sent
  var canvas = document.getElementById('dd-canvas'), ctx = canvas.getContext('2d');
  // the painted look: generated pictures (the death box's banner and backdrop, the stat icons and skulls, two zones' walls)
  var ART = true;
  if (ART) document.documentElement.className += ' art';
  var ARTWALL = {};
  if (ART) [1, 4].forEach(function (z) { var im = new Image(); im.onload = function () { ARTWALL[z] = im; }; im.src = '/art/zone' + z + '.jpg'; });
  var $ = function (id) { return document.getElementById(id); };
  var L = RULES.level(D);                                    // the same level the server replays a run on
  var BOSS = L.boss, DEMON = L.demon;
  function floorAt(x) { return E.floorY(L, x); }
  var P = D.pal, glow = P.glow;
  var ZPLAN = KIDS ? null : zonePlan(D.date), ZN = null, ZT = null;     // the day's four zones (src/page/zones.js), and the one the screen is in
  P.glow = function (a) { return 'rgba(' + glow.join(',') + ',' + a + ')'; };

  /* ---------- who's in the dungeon today: a nameless hero, dressed differently by the day ---------- */
  var HEROES = [
    { look: 'knight', skin: '#e0ac69', body: '#9ca3af', tunic: P.banner, legs: '#6b7280', boots: '#374151',
      head: 'helmet', plume: P.banner, weapon: 'sword', cape: P.banner },
    { look: 'rogue', skin: '#c68642', body: '#3f3f46', tunic: '#27272a', legs: '#3f3f46', boots: '#1c1917',
      head: 'hood', hood: '#166534', weapon: 'dagger', cape: '#14532d' },
    { look: 'barbarian', skin: '#f1c27d', body: '#f1c27d', tunic: '#78350f', legs: '#92400e', boots: '#451a03',
      head: 'hair', hair: '#b45309', weapon: 'axe', strap: true },
    { look: 'fighter', skin: '#8d5524', body: '#7f1d1d', tunic: '#991b1b', legs: '#44403c', boots: '#292524',
      head: 'band', band: P.banner, hair: '#111', weapon: 'sword', cape: null }
  ];
  var HERO = HEROES[D.look % HEROES.length];
  var SKELETON = { bones: true, head: 'skull', weapon: 'club', body: '#e7e5e4' };
  var GOBLIN = { skin: '#65a30d', body: '#713f12', tunic: '#713f12', legs: '#57534e', boots: '#292524', head: 'goblin', weapon: 'bow' };
  var KNIGHT = { skin: '#9ca3af', body: '#6b7280', tunic: '#111827', legs: '#6b7280', boots: '#374151', head: 'greathelm',
                 plume: '#dc2626', weapon: 'lance', shield: '#111827' };
  // each kind comes in a few looks, picked by the server (o.who)
  var WALKERS = [SKELETON,
    { skin: '#8fa77a', body: '#4b5563', tunic: '#374151', legs: '#3f3f46', boots: '#27272a', head: 'zombie', hair: '#1c1917', shamble: true },
    { skin: '#4d7c0f', body: '#4d7c0f', tunic: '#57534e', legs: '#44403c', boots: '#1c1917', head: 'orc', weapon: 'axe', strap: true },
    { skin: '#e7dcc0', body: '#d6cfb4', tunic: '#c8bf9e', legs: '#d6cfb4', boots: '#a8a08a', head: 'mummy', shamble: true },
    // the zones' own (zones.js, foes): never where no zone is drawn. A drowned sailor (the Sunken Hall), weed in its hair and
    // a boat hook; a robed cultist (the Void), its face lost in its cowl; a charred skeleton (the Ashen Keep), embers in it
    { skin: '#86a89a', body: '#35525c', tunic: '#1f3a44', legs: '#2c4550', boots: '#18262b', head: 'drowned', hair: '#3f7a4a', weapon: 'hook', shamble: true },
    { skin: '#cfc6e0', body: '#241047', tunic: '#3b1670', legs: '#241047', boots: '#140a2a', head: 'cowl', hood: '#2a0f52', weapon: 'dagger', robe: '#2e1260' },
    { bones: true, head: 'charred', weapon: 'club', body: '#57534e', embers: true }];
  var BASE_LOOKS = { walker: 4, archer: 3, knight: 3, slime: 3 };   // the looks a monster can have where no zone is drawn
  var ARCHERS = [GOBLIN,
    { bones: true, head: 'skull', weapon: 'bow', body: '#e7e5e4' },
    { skin: '#8b7bb5', body: '#1e1b4b', tunic: '#4c1d95', legs: '#1e1b4b', boots: '#0f0f1a', head: 'elf', hair: '#e5e7eb', weapon: 'bow', cape: '#312e81' }];
  var KNIGHTS = [KNIGHT,
    { skin: '#9ca3af', body: '#991b1b', tunic: '#450a0a', legs: '#7f1d1d', boots: '#292524', head: 'greathelm', plume: '#facc15', weapon: 'lance', shield: '#7f1d1d' },
    { skin: '#78350f', body: '#78350f', tunic: '#44403c', legs: '#78350f', boots: '#1c1917', head: 'minotaur', weapon: 'axe', strap: true }];
  // the arrows each archer looks: shaft, head, fletching
  var ARROWS = [['#a16207', '#d4d4d8', '#dc2626'], ['#e7e5e4', '#a8a29e', '#16a34a'], ['#a78bfa', '#f5f3ff', '#7c3aed']];
  var SLIMES = [['#22c55e', '#86efac'], ['#3b82f6', '#93c5fd'], ['#a855f7', '#d8b4fe'], ['#ea580c', '#fde047', 'magma'], ['#b91c1c', '#fca5a5', 'blood']], SPRING = ['#f472b6', '#fbcfe8'];
  // the stalker: lean, ashen and hunched, with glowing eyes (pale, so it stands out on the Void's dark walls until it goes); it melts into the dark as you close in (see stalkerSeen)
  var STALKER = { skin: '#c4bddb', body: '#7a7299', tunic: '#575073', legs: '#7a7299', boots: '#3d3754', head: 'stalker' };
  // the risen dead (the Crypt): bones gone blue with grave-cold, in the rags of its shroud
  var RISEN = { bones: true, head: 'skull', weapon: 'club', body: '#c9d6e8', cape: '#4b5563' };
  // the zones' own creatures keep their own looks (a zone's glow or crown would give a stalker away)
  // the frozen thrall (the Frostvault): a warrior gone blue with cold, white with frost, axe still in hand
  var THRALL = { skin: '#b6d4e3', body: '#3f5f75', tunic: '#2a4658', legs: '#3f5f75', boots: '#1b2f3c', head: 'hair', hair: '#e8f6fd', weapon: 'axe', strap: true };
  // the bog lurker (the Mire): a hunched thing of mud and weed with lamp eyes
  var LURKER = { skin: '#b5c46a', body: '#6b7a34', tunic: '#4f5a24', legs: '#6b7a34', boots: '#2d3618', head: 'zombie', hair: '#65a30d', shamble: true };
  // the vampire (the Blood Court): deathly pale, in black and blood red
  var VAMPIRE = { skin: '#efe6ee', body: '#18080e', tunic: '#7f1d1d', legs: '#18080e', boots: '#050203', head: 'hair', hair: '#0a0a0a', cape: '#9f1239' };
  // the goblin on the crumbling bridge: the archer's kin, with a spiked club instead of a bow
  var CLUBGOBLIN = { skin: '#65a30d', body: '#713f12', tunic: '#713f12', legs: '#57534e', boots: '#292524', head: 'goblin', weapon: 'club' };
  var OWN = { stalker: STALKER, risen: RISEN, thrall: THRALL, lurker: LURKER, vampire: VAMPIRE, goblin: CLUBGOBLIN };
  function pick(list, e) { return list[lookOf(e) % list.length]; }
  // which look an everyday monster has: the server's pick (o.who), from among the looks its zone has (zones.js, foes),
  // so no mummy wades through the Sunken Hall. Drawing only: a knight that is a minotaur (who % 3 = 2) stays one, since
  // the others carry a lance (src/generate.js)
  var LOOK_KIND = { skeleton: 'walker', archer: 'archer', knight: 'knight', slime: 'slime' };
  function lookOf(e) {
    var w = e.who || 0, f = e.k === 'foe' && !e.bare && !e.mine && LOOK_KIND[e.kind], z = f && zoneOf(e.x), list = z && z.foes && z.foes[f];
    if (!list) return f ? w % BASE_LOOKS[f] : w;
    if (f === 'knight' && w % 3 === 2) return 2;
    return list[w % list.length];
  }
  function foeSpec(e) {
    var spec = OWN[e.kind] || (e.kind === 'knight' ? pick(KNIGHTS, e) : e.kind === 'archer' ? pick(ARCHERS, e) : pick(WALKERS, e));
    // a stalker keeps its own dark look in every zone (and a zone's glow or crown would show where it hides)
    var z = e.bare || OWN[e.kind] ? null : zoneOf(e.x);
    return z ? zoneSkin(spec, z) : spec;
  }
  // the zone something at world x is in (none in the kids' dungeon), and what flies and burns there: only how they look
  function zoneOf(x) { return ZPLAN ? zoneOne(zoneAt(ZPLAN, x, E.PX, E.RUN)) : null; }
  function flyStyle(o) { var z = o.bare ? null : zoneOf(o.x), f = z && z.fly; return f ? (f.kind === 'ghost' ? 1 : f.kind === 'skull' ? 2 : f.kind === 'wisp' ? 3 : f.kind === 'frostbat' ? 4 : 0) : (o.style || 0); }
  function flameLook(o) { var z = o.kind === 'breath' ? null : zoneOf(o.x); return z ? z.fire : (o.style || 0); }
  // fire in four colors: deep, middle, core
  var FIRES = [['#dc2626', '#f97316', '#fde047'], ['#1d4ed8', '#3b82f6', '#bfdbfe'], ['#15803d', '#22c55e', '#bbf7d0'], ['#7e22ce', '#a855f7', '#f5d0fe']];

  /* ---------- figures, drawn ---------- */
  // angles in radians from straight down, positive toward the way the figure faces; knees and elbows relative
  var POSE = {
    runA: { lean: 0.18, lt: 0.65, lk: -0.35, rt: -0.5, rk: -1.1, la: -0.7, le: 0.7, ra: 0.8, re: 1.3 },
    runB: { lean: 0.18, lt: -0.5, lk: -1.1, rt: 0.65, rk: -0.35, la: 0.8, le: 1.3, ra: -0.7, re: 0.7 },
    jump: { lean: 0.1, lt: 0.9, lk: -1.5, rt: 0.2, rk: -1.0, la: 2.5, le: 0.3, ra: 2.0, re: 0.6 },
    tuck: { lean: 0, lt: 1.7, lk: -2.6, rt: 1.5, rk: -2.5, la: 1.1, le: 1.5, ra: 0.9, re: 1.6 },
    ohno: { lean: -0.15, lt: 0.35, lk: -0.2, rt: -0.35, rk: -0.2, la: 2.4, le: 0.4, ra: -2.4, re: -0.4 },
    up: { lean: 0, lt: 0.15, lk: 0, rt: -0.15, rk: 0, la: 2.9, le: 0.1, ra: -2.9, re: -0.1 },
    idle: { lean: 0, lt: 0.12, lk: 0, rt: -0.12, rk: 0, la: 0.15, le: 0.3, ra: 0.5, re: 1.4 },
    walkA: { lean: 0.05, lt: 0.35, lk: -0.1, rt: -0.35, rk: -0.3, la: -0.35, le: 0.3, ra: 0.35, re: 0.4 },
    walkB: { lean: 0.05, lt: -0.35, lk: -0.3, rt: 0.35, rk: -0.1, la: 0.35, le: 0.3, ra: -0.35, re: 0.4 },
    shambleA: { lean: 0.12, lt: 0.3, lk: -0.1, rt: -0.25, rk: -0.4, la: 1.45, le: 0.15, ra: 1.6, re: 0.05 },
    shambleB: { lean: 0.12, lt: -0.25, lk: -0.4, rt: 0.3, rk: -0.1, la: 1.6, le: 0.05, ra: 1.45, re: 0.15 },
    aim: { lean: 0, lt: 0.25, lk: 0, rt: -0.25, rk: 0, la: 1.35, le: -1.25, ra: 1.57, re: 0 },
    charge: { lean: 0.32, lt: 0.75, lk: -0.4, rt: -0.55, rk: -1.0, la: 1.2, le: 0.3, ra: 1.1, re: 0.5 },
    chargeB: { lean: 0.32, lt: -0.55, lk: -1.0, rt: 0.75, rk: -0.4, la: 1.2, le: 0.3, ra: 1.1, re: 0.5 }
  };
  function shade(hex, k) {
    var m = /^#(..)(..)(..)$/.exec(hex);
    if (!m) return hex;
    return 'rgb(' + [m[1], m[2], m[3]].map(function (h) { return Math.round(parseInt(h, 16) * k); }).join(',') + ')';
  }
  function seg(x0, y0, x1, y1, w, col) {
    ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  }
  // a figure facing right with its feet at (x, feet); o: flip, scale, rot, alpha
  function figure(c, pose, x, feet, o) {
    o = o || {};
    var p = POSE[pose] || POSE.idle, sc = o.scale || 1;
    ctx.save(); ctx.translate(x, feet); ctx.scale(o.flip ? -sc : sc, sc);
    if (o.rot) { ctx.translate(0, -30); ctx.rotate(o.rot); ctx.translate(0, 30); }
    if (o.alpha != null) ctx.globalAlpha = o.alpha;
    var hipY = -30, shx = Math.sin(p.lean) * 18, shy = hipY - Math.cos(p.lean) * 18;
    var hx = shx + Math.sin(p.lean) * 8, hy = shy - 8;
    var bones = c.bones, lw = bones ? 2.4 : 5.5;
    function limb(ax, ay, a1, l1, a2, l2, w, c1, c2, end) {
      var bx = ax + Math.sin(a1) * l1, by = ay + Math.cos(a1) * l1;
      var cx = bx + Math.sin(a1 + a2) * l2, cy = by + Math.cos(a1 + a2) * l2;
      seg(ax, ay, bx, by, w, c1); seg(bx, by, cx, cy, w * 0.9, c2);
      if (bones) { ctx.fillStyle = c.body; ctx.beginPath(); ctx.arc(bx, by, 2, 0, 6.283); ctx.fill(); }
      if (end) { ctx.fillStyle = end; ctx.beginPath(); ctx.ellipse(cx + Math.sin(a1 + a2) * 2 + 2, cy + 1, 4, 2.6, 0, 0, 6.283); ctx.fill(); }
      return { x: cx, y: cy, a: a1 + a2 };
    }
    if (c.aura) {                                            // a zone's glow round the body
      var ag = ctx.createRadialGradient(0, -34, 4, 0, -34, 52);
      ag.addColorStop(0, c.aura); ag.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = ag; ctx.fillRect(-56, -90, 112, 112);
    }
    // the cape behind everything
    if (c.cape) {
      var flap = Math.sin(clock * 12) * 3;
      ctx.fillStyle = shade(c.cape, 0.8);
      ctx.beginPath(); ctx.moveTo(shx - 3, shy + 1); ctx.lineTo(shx + 3, shy + 1);
      ctx.lineTo(-12 - p.lean * 20, hipY + 8 + flap); ctx.lineTo(-20 - p.lean * 30, hipY + 2 - flap); ctx.closePath(); ctx.fill();
    }
    // a robe: down to the shins, swaying as it walks (its legs show under it)
    if (c.robe) {
      var sway = Math.sin(clock * 8) * 2;
      ctx.fillStyle = c.robe; ctx.beginPath(); ctx.moveTo(-6, hipY - 4); ctx.lineTo(6, hipY - 4);
      ctx.lineTo(10 + sway, hipY + 22); ctx.lineTo(-11 + sway, hipY + 22); ctx.closePath(); ctx.fill();
    }
    // the far arm and leg, in shadow
    var legC = bones ? c.body : c.legs, armC = bones ? c.body : c.skin;
    limb(0, hipY, p.rt, 15, p.rk, 15, lw + 0.5, bones ? legC : shade(legC, 0.7), bones ? legC : shade(legC, 0.7), bones ? null : shade(c.boots, 0.8));
    var back = limb(shx, shy + 2, p.la, 11, p.le, 11, lw - 1, bones ? armC : shade(c.body === c.skin ? c.skin : c.body, 0.7), bones ? armC : shade(c.skin, 0.75));
    if (c.weapon === 'bow') bow(back, pose === 'aim');
    // the body
    if (bones) {
      seg(0, hipY, shx, shy, 2.5, c.body);
      for (var rb = 0; rb < 4; rb++) {
        var ry = hipY - 6 - rb * 3.5, rx = shx * (6 + rb * 3.5) / 18;
        seg(rx - 5, ry, rx + 5, ry, 1.8, c.body);
      }
      seg(-5, hipY, 5, hipY, 2.5, c.body);
    } else {
      seg(0, hipY, shx, shy, 13, c.body);
      ctx.save(); ctx.globalAlpha *= 0.95;
      seg(Math.sin(p.lean) * 3, hipY - 3, shx * 0.75, shy + 5, 9, c.tunic);
      ctx.restore();
      seg(-6, hipY + 1, 6, hipY + 1, 3, '#422006');
      if (c.strap) seg(shx + 5, shy + 2, -4, hipY - 2, 2.5, '#78350f');
    }
    // embers glowing in its bones and drifting up off it (the charred skeleton)
    if (c.embers) {
      ctx.fillStyle = '#fb923c';
      [[0, hipY - 8], [shx * 0.6, hipY - 15], [-3, hipY + 1]].forEach(function (e) { ctx.globalAlpha = 0.6 + 0.4 * Math.sin(clock * 6 + e[1]); ctx.fillRect(e[0] - 1.5, e[1] - 1.5, 3, 3); });
      if (!CALM) for (var em = 0; em < 3; em++) { var eq = (clock * 0.7 + em * 0.33) % 1; ctx.globalAlpha = 1 - eq; ctx.fillRect(hx - 4 + em * 4 + Math.sin(eq * 8 + em) * 3, hy - 8 - eq * 26, 2, 2); }
      ctx.globalAlpha = o.alpha != null ? o.alpha : 1;
    }
    // the head
    head(c, hx, hy);
    if (c.crown) crown(c.crown, hx, hy);
    // the near leg and arm
    limb(0, hipY, p.lt, 15, p.lk, 15, lw + 0.5, legC, legC, bones ? null : c.boots);
    if (c.shield) {
      ctx.fillStyle = c.shield; ctx.strokeStyle = '#9ca3af'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(shx + 4, shy + 2); ctx.lineTo(shx + 16, shy + 2); ctx.lineTo(shx + 16, shy + 14);
      ctx.quadraticCurveTo(shx + 16, shy + 22, shx + 10, shy + 26); ctx.quadraticCurveTo(shx + 4, shy + 22, shx + 4, shy + 14);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#dc2626'; ctx.fillRect(shx + 9, shy + 5, 2, 16); ctx.fillRect(shx + 5.5, shy + 10, 9, 2);
    }
    var hand = limb(shx, shy + 2, p.ra, 11, p.re, 11, lw - 1, bones ? armC : (c.body === c.skin ? c.skin : c.body), armC);
    weapon(c, hand, pose);
    ctx.restore();
  }
  // what a zone puts on a walker's head: fire, ice, drips, a glint of gold
  function crown(kind, x, y) {
    var i, p;
    if (kind === 'flame') fire(x, y - 8, 12, 15, FIRES[0]);
    else if (kind === 'frost') {
      ctx.fillStyle = '#e0f2fe'; ctx.strokeStyle = '#7dd3fc'; ctx.lineWidth = 1;
      for (i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(x + i * 5 - 2, y - 8); ctx.lineTo(x + i * 5, y - 16 - (i === 0 ? 4 : 0)); ctx.lineTo(x + i * 5 + 2, y - 8); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    } else if (kind === 'drip') {
      ctx.fillStyle = 'rgba(163,230,53,.9)';
      for (i = 0; i < 2; i++) { p = (clock * 1.2 + i * 0.5) % 1; ctx.globalAlpha = 1 - p; ctx.beginPath(); ctx.ellipse(x - 2 + i * 6, y + 6 + p * 14, 1.7, 2.6, 0, 0, 6.283); ctx.fill(); }
      ctx.globalAlpha = 1;
    } else if (kind === 'glint') {
      p = Math.max(0, Math.sin(clock * 3 + x)); ctx.fillStyle = '#fef9c3';
      ctx.fillRect(x + 4 - 5 * p, y - 12, 10 * p, 1.5); ctx.fillRect(x + 8.2 - 0.75, y - 12 - 5 * p + 0.7, 1.5, 10 * p);
    }
  }
  function head(c, x, y) {
    var t = c.head;
    if (t === 'skull') {
      ctx.fillStyle = '#f5f5f4'; ctx.beginPath(); ctx.arc(x, y, 7, 0, 6.283); ctx.fill();
      ctx.fillRect(x - 3, y + 4, 8, 5);
      ctx.fillStyle = '#1c1917'; ctx.beginPath(); ctx.arc(x + 2.5, y - 1, 2, 0, 6.283); ctx.arc(x - 2.5, y - 1, 1.6, 0, 6.283); ctx.fill();
      ctx.fillRect(x - 1, y + 6, 1, 3); ctx.fillRect(x + 2, y + 6, 1, 3);
      ctx.fillStyle = '#ef4444'; ctx.fillRect(x + 2, y - 1.5, 1.2, 1.2);
      return;
    }
    if (t === 'greathelm') {
      ctx.fillStyle = '#9ca3af'; ctx.fillRect(x - 7.5, y - 8, 15, 17);
      ctx.fillStyle = '#d1d5db'; ctx.fillRect(x - 7.5, y - 8, 15, 3);
      ctx.fillStyle = '#111827'; ctx.fillRect(x - 1, y - 2, 9, 2.2);
      ctx.fillStyle = c.plume; ctx.beginPath(); ctx.moveTo(x - 2, y - 8); ctx.quadraticCurveTo(x - 6, y - 20, x - 16, y - 14);
      ctx.quadraticCurveTo(x - 8, y - 12, x + 2, y - 8); ctx.fill();
      return;
    }
    if (t === 'minotaur') {
      ctx.fillStyle = c.skin; ctx.beginPath(); ctx.ellipse(x + 1, y, 8, 7.5, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#a16207'; ctx.beginPath(); ctx.ellipse(x + 7, y + 3, 4.5, 3.5, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#111'; ctx.fillRect(x + 8, y + 2, 1.4, 1.4);
      ctx.fillStyle = '#ef4444'; ctx.fillRect(x + 3, y - 3, 2, 2);
      ctx.strokeStyle = '#f5f5f4'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x - 2, y - 6); ctx.quadraticCurveTo(x - 6, y - 16, x + 4, y - 18); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x - 6, y - 4); ctx.quadraticCurveTo(x - 14, y - 10, x - 12, y - 18); ctx.stroke();
      ctx.strokeStyle = '#facc15'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x + 7, y + 6.5, 2.2, 0, 6.283); ctx.stroke();
      return;
    }
    if (t === 'stalker') {
      // a long, low skull of a head, a ridge of spines down the back of it, two slits of pale light for eyes
      ctx.fillStyle = c.skin; ctx.beginPath(); ctx.ellipse(x + 2, y + 1, 9, 6, 0.25, 0, 6.283); ctx.fill();
      ctx.fillStyle = shade(c.skin, 0.7);
      for (var sp = 0; sp < 3; sp++) { ctx.beginPath(); ctx.moveTo(x - 5 - sp * 3, y - 3 + sp * 2); ctx.lineTo(x - 12 - sp * 3, y - 9 + sp * 3); ctx.lineTo(x - 3 - sp * 3, y + sp * 2); ctx.fill(); }
      ctx.fillStyle = '#d9f99d'; ctx.save(); ctx.translate(x + 6, y - 0.5); ctx.rotate(0.3); ctx.fillRect(-2.5, -0.8, 5, 1.6); ctx.fillRect(-7, -0.6, 3.5, 1.3); ctx.restore();
      ctx.fillStyle = '#0c0a12'; ctx.fillRect(x + 4, y + 4, 6, 1.2);
      return;
    }
    ctx.fillStyle = c.skin; ctx.beginPath(); ctx.arc(x, y, 7, 0, 6.283); ctx.fill();
    if (t === 'drowned') {
      // a sailor's knit cap, empty white eyes, a gaping mouth, weed hanging off it and swaying
      ctx.fillStyle = '#7f1d1d'; ctx.beginPath(); ctx.arc(x, y - 3, 7.6, Math.PI, 0); ctx.fill(); ctx.fillRect(x - 7.6, y - 4, 15.2, 2.5);
      ctx.fillStyle = '#e0f2f1'; ctx.beginPath(); ctx.arc(x + 3.2, y, 2, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#0f2a2e'; ctx.beginPath(); ctx.ellipse(x + 3.5, y + 4.5, 2, 2.6, 0, 0, 6.283); ctx.fill();
      ctx.strokeStyle = c.hair; ctx.lineWidth = 1.6;
      for (var wd = 0; wd < 3; wd++) { var sw = Math.sin(clock * 3 + wd) * 2; ctx.beginPath(); ctx.moveTo(x - 6 + wd * 3, y - 2); ctx.quadraticCurveTo(x - 8 + wd * 3 + sw, y + 6, x - 7 + wd * 3 - sw, y + 13 - wd * 2); ctx.stroke(); }
      return;
    }
    if (t === 'cowl') {
      // a deep cowl over all of the head, nothing in it but two violet eyes
      ctx.fillStyle = c.hood; ctx.beginPath(); ctx.moveTo(x - 9, y + 8); ctx.quadraticCurveTo(x - 11, y - 12, x + 1, y - 12);
      ctx.quadraticCurveTo(x + 10, y - 10, x + 9, y + 8); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#0a0414'; ctx.beginPath(); ctx.ellipse(x + 3, y + 1, 5, 6.5, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#c084fc'; ctx.shadowColor = '#c084fc'; ctx.shadowBlur = 6;
      ctx.fillRect(x + 1, y - 0.5, 1.8, 1.5); ctx.fillRect(x + 4.6, y - 0.5, 1.8, 1.5); ctx.shadowBlur = 0;
      return;
    }
    if (t === 'charred') {
      // a blackened skull, cracked, the fire still in its eyes and cracks
      ctx.fillStyle = '#44403c'; ctx.beginPath(); ctx.arc(x, y, 7, 0, 6.283); ctx.fill(); ctx.fillRect(x - 3, y + 4, 8, 5);
      ctx.fillStyle = '#f97316'; ctx.shadowColor = '#f97316'; ctx.shadowBlur = 6;
      ctx.beginPath(); ctx.arc(x + 2.5, y - 1, 2, 0, 6.283); ctx.arc(x - 2.5, y - 1, 1.6, 0, 6.283); ctx.fill(); ctx.shadowBlur = 0;
      ctx.strokeStyle = '#fb923c'; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.moveTo(x - 4, y - 6); ctx.lineTo(x - 1, y - 3); ctx.lineTo(x - 2, y - 1); ctx.stroke();
      ctx.fillStyle = '#1c1917'; ctx.fillRect(x - 1, y + 6, 1, 3); ctx.fillRect(x + 2, y + 6, 1, 3);
      return;
    }
    if (t === 'zombie') {
      ctx.fillStyle = '#1c1917'; ctx.beginPath(); ctx.arc(x + 3, y - 1, 2.2, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#fef08a'; ctx.fillRect(x + 2.6, y - 1.6, 1.2, 1.2);
      ctx.fillStyle = '#3f2a14'; ctx.fillRect(x + 1, y + 3.5, 6, 2);
      ctx.strokeStyle = c.hair; ctx.lineWidth = 1.2;
      for (var zh = 0; zh < 4; zh++) { ctx.beginPath(); ctx.moveTo(x - 5 + zh * 2.5, y - 6); ctx.lineTo(x - 8 + zh * 2, y - 11 + zh); ctx.stroke(); }
      ctx.fillStyle = '#65803f'; ctx.beginPath(); ctx.arc(x - 3, y + 2, 2, 0, 6.283); ctx.fill();
      return;
    }
    if (t === 'orc') {
      ctx.fillStyle = '#365314'; ctx.fillRect(x - 6, y - 4.5, 13, 3);
      ctx.fillStyle = '#ef4444'; ctx.fillRect(x + 2.5, y - 1.5, 2.2, 1.8);
      ctx.fillStyle = '#fafaf9'; ctx.beginPath(); ctx.moveTo(x + 2, y + 5); ctx.lineTo(x + 3, y + 1); ctx.lineTo(x + 4, y + 5); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x + 5.5, y + 5); ctx.lineTo(x + 6.5, y + 1.5); ctx.lineTo(x + 7.2, y + 4.5); ctx.fill();
      ctx.fillStyle = '#1c1917'; ctx.beginPath(); ctx.moveTo(x - 7, y - 4); ctx.lineTo(x - 3, y - 11); ctx.lineTo(x + 1, y - 6); ctx.fill();
      return;
    }
    if (t === 'mummy') {
      ctx.strokeStyle = '#a8a08a'; ctx.lineWidth = 1;
      for (var mw = -5; mw <= 5; mw += 2.5) { ctx.beginPath(); ctx.moveTo(x - 7, y + mw - 1); ctx.lineTo(x + 7, y + mw + 1); ctx.stroke(); }
      ctx.fillStyle = '#1c1917'; ctx.fillRect(x + 1, y - 2.5, 6, 2.6);
      ctx.fillStyle = '#4ade80'; ctx.fillRect(x + 3.5, y - 2, 1.8, 1.6);
      ctx.strokeStyle = '#d6cfb4'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x - 6, y + 2);
      ctx.quadraticCurveTo(x - 12, y + 4 + Math.sin(clock * 6) * 3, x - 17, y + 2); ctx.stroke();
      return;
    }
    if (t === 'elf') {
      ctx.fillStyle = c.hair; ctx.beginPath(); ctx.arc(x - 1, y - 1.5, 7.6, Math.PI * 0.8, Math.PI * 2.02); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x - 6, y - 2); ctx.lineTo(x - 13, y + 10); ctx.lineTo(x - 4, y + 4); ctx.fill();
      ctx.fillStyle = c.skin; ctx.beginPath(); ctx.moveTo(x - 2, y - 1); ctx.lineTo(x - 9, y - 9); ctx.lineTo(x - 1, y + 2); ctx.fill();
      ctx.fillStyle = '#f472b6'; ctx.fillRect(x + 2.6, y - 1.5, 2.4, 1.6);
      return;
    }
    if (t === 'goblin') {
      ctx.beginPath(); ctx.moveTo(x - 5, y - 2); ctx.lineTo(x - 14, y - 7); ctx.lineTo(x - 5, y + 2); ctx.fill();
      ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.arc(x + 3, y - 1, 1.8, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#111'; ctx.fillRect(x + 3, y - 1.6, 1, 1.2);
      ctx.fillStyle = '#3f2a14'; ctx.beginPath(); ctx.arc(x, y - 2, 7.4, Math.PI, 0); ctx.fill();
      return;
    }
    ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(x + 3.5, y - 1, 1.1, 0, 6.283); ctx.fill();
    if (t === 'helmet') {
      ctx.fillStyle = '#cbd5e1'; ctx.beginPath(); ctx.arc(x, y - 1, 8, Math.PI, 0); ctx.fill();
      ctx.fillRect(x - 8, y - 1.5, 16, 2.5); ctx.fillRect(x + 3.5, y - 1, 1.8, 6);
      ctx.fillStyle = c.plume; ctx.beginPath(); ctx.moveTo(x - 1, y - 8); ctx.quadraticCurveTo(x - 6, y - 17, x - 15, y - 10);
      ctx.quadraticCurveTo(x - 7, y - 10, x + 1, y - 7); ctx.fill();
    } else if (t === 'hood') {
      ctx.fillStyle = c.hood; ctx.beginPath(); ctx.arc(x - 1, y - 1, 9, Math.PI * 0.6, Math.PI * 2.15); ctx.lineTo(x - 2, y + 7); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x - 8, y - 3); ctx.lineTo(x - 15, y + 2); ctx.lineTo(x - 7, y + 4); ctx.fill();
      ctx.fillStyle = '#1c1917'; ctx.fillRect(x - 1, y + 2.5, 8, 3);
    } else if (t === 'hair') {
      ctx.fillStyle = c.hair; ctx.beginPath(); ctx.arc(x - 1, y - 2, 8, Math.PI * 0.75, Math.PI * 1.95); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x - 7, y - 3); ctx.lineTo(x - 16, y + 6); ctx.lineTo(x - 6, y + 4); ctx.fill();
      ctx.fillRect(x + 1, y + 3, 6, 4);
      ctx.fillStyle = '#e5e7eb'; ctx.beginPath(); ctx.moveTo(x - 6, y - 6); ctx.quadraticCurveTo(x - 13, y - 10, x - 11, y - 16);
      ctx.quadraticCurveTo(x - 8, y - 10, x - 3, y - 8); ctx.fill();
    } else if (t === 'plain') {
      ctx.fillStyle = c.hair; ctx.beginPath(); ctx.arc(x - 0.5, y - 1.5, 7.6, Math.PI * 0.85, Math.PI * 2.02); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x - 7, y - 2); ctx.lineTo(x - 10, y + 5); ctx.lineTo(x - 5, y + 3); ctx.fill();
    } else if (t === 'band') {
      ctx.fillStyle = c.hair; ctx.beginPath(); ctx.arc(x, y - 2, 7.3, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
      ctx.fillStyle = c.band; ctx.fillRect(x - 7.3, y - 4, 14.6, 2.6);
      ctx.beginPath(); ctx.moveTo(x - 7, y - 3); ctx.lineTo(x - 15, y - 1 + Math.sin(clock * 14) * 2); ctx.lineTo(x - 7, y - 1); ctx.fill();
    }
  }
  function weapon(c, h, pose) {
    var a = h.a, dx = Math.sin(a), dy = Math.cos(a);
    if (c.weapon === 'sword') {
      seg(h.x - dy * 4, h.y + dx * 4, h.x + dy * 4, h.y - dx * 4, 2.5, '#a16207');
      seg(h.x, h.y, h.x + dx * 22, h.y + dy * 22, 2.6, c.metal || '#e5e7eb');
    } else if (c.weapon === 'dagger') {
      seg(h.x, h.y, h.x + dx * 11, h.y + dy * 11, 2.4, c.metal || '#e5e7eb');
    } else if (c.weapon === 'axe') {
      seg(h.x - dx * 3, h.y - dy * 3, h.x + dx * 18, h.y + dy * 18, 2.6, '#78350f');
      var ex = h.x + dx * 15, ey = h.y + dy * 15;
      ctx.fillStyle = c.metal || '#cbd5e1'; ctx.beginPath(); ctx.moveTo(ex, ey);
      ctx.lineTo(ex + dy * 8 - dx * 4, ey - dx * 8 - dy * 4); ctx.lineTo(ex + dy * 9 + dx * 6, ey - dx * 9 + dy * 6); ctx.closePath(); ctx.fill();
    } else if (c.weapon === 'hook') {
      seg(h.x - dx * 4, h.y - dy * 4, h.x + dx * 20, h.y + dy * 20, 2.4, '#6b4f2a');
      ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 2.2; ctx.beginPath();
      var kx = h.x + dx * 20, ky = h.y + dy * 20; ctx.moveTo(kx, ky); ctx.lineTo(kx + dx * 5, ky + dy * 5);
      ctx.quadraticCurveTo(kx + dx * 9 + dy * 6, ky + dy * 9 - dx * 6, kx + dx * 4 + dy * 7, ky + dy * 4 - dx * 7); ctx.stroke();
    } else if (c.weapon === 'club') {
      seg(h.x, h.y, h.x + dx * 15, h.y + dy * 15, 3, '#d6d3d1');
      ctx.fillStyle = '#d6d3d1'; ctx.beginPath(); ctx.arc(h.x + dx * 16, h.y + dy * 16, 3.5, 0, 6.283); ctx.fill();
    } else if (c.weapon === 'lance') {
      seg(h.x - 12, h.y, h.x + 40, h.y - 3, 3.5, '#78350f');
      ctx.fillStyle = '#e5e7eb'; ctx.beginPath(); ctx.moveTo(h.x + 38, h.y - 6); ctx.lineTo(h.x + 52, h.y - 3.4); ctx.lineTo(h.x + 38, h.y); ctx.fill();
      ctx.fillStyle = c.plume; ctx.beginPath(); ctx.moveTo(h.x + 28, h.y - 3); ctx.lineTo(h.x + 34, h.y - 3); ctx.lineTo(h.x + 30, h.y + 7); ctx.fill();
    }
  }
  // a slime: a blob that squashes as it lands and stretches as it springs
  function slime(o, x, lift, t, alpha) {
    var col = o.high ? SPRING : pick(SLIMES, o), ph = o.hop ? (Math.max(0, t - o.tAct) / o.hopT) % 1 : 0;
    var low = lift < 8 ? 1 - lift / 8 : 0, w = o.w * (1 + 0.25 * low), h = o.h * (1 - 0.25 * low) * (lift > 8 ? 1.12 : 1);
    var feet = GROUND - lift;
    ctx.save(); if (alpha != null) ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(x, GROUND - 1, o.w / 2 * (1 - lift / 160), 3, 0, 0, 6.283); ctx.fill();
    if (o.high) {
      // a spring slime: a coil under it, stretched as it flies
      var coil = 6 + Math.min(lift, 40) * 0.35;
      ctx.strokeStyle = '#d4d4d8'; ctx.lineWidth = 2; ctx.beginPath();
      for (var cz = 0; cz <= 6; cz++) ctx.lineTo(x + (cz % 2 ? 7 : -7), feet + coil * cz / 6);
      ctx.stroke();
      ctx.fillStyle = '#a1a1aa'; ctx.fillRect(x - 9, feet + coil - 2, 18, 3);
    }
    ctx.fillStyle = col[0]; ctx.strokeStyle = shade(col[0].length === 7 ? col[0] : '#22c55e', 0.55); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x - w / 2, feet);
    ctx.bezierCurveTo(x - w / 2, feet - h * 1.05, x + w / 2, feet - h * 1.05, x + w / 2, feet);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    if (col[2] === 'magma') {
      // a magma slime: a black crust cracking over the glow, sparks coming off it
      ctx.fillStyle = '#292524';
      [[-0.28, 0.35, 0.16], [0.18, 0.55, 0.13], [0.02, 0.25, 0.1], [0.3, 0.3, 0.09]].forEach(function (c) { ctx.beginPath(); ctx.ellipse(x + w * c[0], feet - h * c[1], w * c[2], h * c[2] * 0.8, 0.3, 0, 6.283); ctx.fill(); });
      if (!CALM) { ctx.fillStyle = '#fde047'; for (var sp = 0; sp < 3; sp++) { var sq = (clock * 0.9 + sp * 0.33 + o.x * 0.001) % 1; ctx.globalAlpha = (alpha == null ? 1 : alpha) * (1 - sq); ctx.fillRect(x - 6 + sp * 6 + Math.sin(sq * 9 + sp) * 3, feet - h - sq * 24, 2, 2); } ctx.globalAlpha = alpha == null ? 1 : alpha; }
    } else if (col[2] === 'blood') {
      // a blood slime: dark clots in it, drops running off its sides
      ctx.fillStyle = '#7f1d1d'; ctx.beginPath(); ctx.ellipse(x + w * 0.18, feet - h * 0.3, w * 0.1, h * 0.09, 0, 0, 6.283); ctx.ellipse(x - w * 0.25, feet - h * 0.22, w * 0.07, h * 0.07, 0, 0, 6.283); ctx.fill();
      if (!CALM) { ctx.fillStyle = '#dc2626'; for (var bd = 0; bd < 2; bd++) { var bq = (clock * 1.1 + bd * 0.5 + o.x * 0.001) % 1; ctx.beginPath(); ctx.ellipse(x + (bd ? 1 : -1) * w * 0.42, feet - h * 0.35 + bq * h * 0.35, 1.8, 2.6, 0, 0, 6.283); ctx.fill(); } }
    }
    ctx.fillStyle = col[1]; ctx.beginPath(); ctx.ellipse(x - w * 0.15, feet - h * 0.62, w * 0.12, h * 0.12, -0.5, 0, 6.283); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x - 7, feet - h * 0.45, 4, 0, 6.283); ctx.arc(x + 3, feet - h * 0.45, 4, 0, 6.283); ctx.fill();
    ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(x - 8.5, feet - h * 0.43, 2, 0, 6.283); ctx.arc(x + 1.5, feet - h * 0.43, 2, 0, 6.283); ctx.fill();
    ctx.restore();
    return ph;
  }
  // what flies: a bat, a ghost or a flaming skull (o.style), each lit up so it shows against the dark wall
  function flyer(o, x, y, t) {
    var cx = x + o.w / 2, cy = y + o.h / 2, style = flyStyle(o), zf = ((o.bare ? null : zoneOf(o.x)) || {}).fly || {};
    var halo = ctx.createRadialGradient(cx, cy, 2, cx, cy, 34);
    halo.addColorStop(0, style === 1 ? 'rgba(224,242,254,.45)' : style === 2 ? 'rgba(251,146,60,.5)' : style === 3 ? 'rgba(168,85,247,.55)' : (zf.halo || (style === 4 ? 'rgba(125,211,252,.45)' : 'rgba(216,180,254,.45)')));
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    if (!SOLO) { ctx.fillStyle = halo; ctx.fillRect(cx - 36, cy - 36, 72, 72); }
    if (style === 1) {
      var wob = Math.sin(clock * 5 + o.x) * 2;
      ctx.save(); ctx.globalAlpha = 0.9;
      ctx.fillStyle = '#f1f5f9'; ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(cx - 13, cy + 12);
      ctx.bezierCurveTo(cx - 15, cy - 20, cx + 15, cy - 20, cx + 13, cy + 12);
      for (var gw = 0; gw < 4; gw++) ctx.quadraticCurveTo(cx + 13 - gw * 6.5 - 3.25, cy + 18 + (gw % 2 ? -wob : wob), cx + 13 - (gw + 1) * 6.5, cy + 12);
      ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
      ctx.fillStyle = '#0f172a'; ctx.beginPath(); ctx.ellipse(cx - 5, cy - 3, 2.6, 4, 0, 0, 6.283); ctx.ellipse(cx + 3, cy - 3, 2.6, 4, 0, 0, 6.283); ctx.fill();
      ctx.beginPath(); ctx.ellipse(cx - 1, cy + 5, 2.5, 3, 0, 0, 6.283); ctx.fill();
      return;
    }
    if (style === 2) {
      var fc = FIRES[zf.fire || 0];
      for (var sk = 0; sk < 3; sk++) {
        ctx.fillStyle = fc[sk]; var fh = (22 - sk * 6) * (0.85 + Math.random() * 0.3);
        ctx.beginPath(); ctx.moveTo(cx - 11 + sk * 3, cy); ctx.quadraticCurveTo(cx - 8, cy - fh, cx + 2, cy - fh - 4);
        ctx.quadraticCurveTo(cx + 6, cy - fh * 0.5, cx + 11 - sk * 3, cy); ctx.fill();
      }
      ctx.fillStyle = '#f5f5f4'; ctx.strokeStyle = '#57534e'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(cx, cy, 10, 0, 6.283); ctx.fill(); ctx.stroke();
      ctx.fillRect(cx - 5, cy + 6, 10, 6); ctx.strokeRect(cx - 5, cy + 6, 10, 6);
      ctx.fillStyle = '#1c1917'; ctx.beginPath(); ctx.arc(cx - 4, cy - 1, 3, 0, 6.283); ctx.arc(cx + 4, cy - 1, 3, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#fde047'; ctx.fillRect(cx - 5, cy - 2, 2, 2); ctx.fillRect(cx + 3, cy - 2, 2, 2);
      ctx.fillStyle = '#1c1917'; ctx.fillRect(cx - 2, cy + 7, 1.4, 4); ctx.fillRect(cx + 1, cy + 7, 1.4, 4);
      return;
    }
    if (style === 3) {
      // a void wisp: a dark eye in a ball of violet light, ribbons of it trailing out to both sides, motes going round it
      var rw = Math.sin(clock * 4 + o.x) * 3;
      ctx.fillStyle = 'rgba(192,132,252,.55)';
      [-1, 1].forEach(function (d) {
        ctx.beginPath(); ctx.moveTo(cx + d * 6, cy - 5); ctx.quadraticCurveTo(cx + d * 16, cy - 10 + rw, cx + d * 24, cy - 2 + rw);
        ctx.quadraticCurveTo(cx + d * 15, cy + 2 - rw, cx + d * 6, cy + 6); ctx.closePath(); ctx.fill();
      });
      var orb = ctx.createRadialGradient(cx, cy, 1, cx, cy, 12);
      orb.addColorStop(0, '#f5f3ff'); orb.addColorStop(0.45, '#c084fc'); orb.addColorStop(1, 'rgba(88,28,135,.9)');
      ctx.fillStyle = orb; ctx.beginPath(); ctx.arc(cx, cy, 12, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#1e0a3c'; ctx.beginPath(); ctx.ellipse(cx + 1, cy, 4.5, 3, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#f0abfc'; ctx.beginPath(); ctx.arc(cx + 2, cy, 1.6, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#e9d5ff';
      for (var mo = 0; mo < 3; mo++) { var ma = clock * 2.5 + mo * 2.09; ctx.fillRect(cx + Math.cos(ma) * 17 - 1, cy + Math.sin(ma) * 8 - 1, 2, 2); }
      return;
    }
    var flap = Math.sin(clock * 22 + o.x) * 9;
    if (style === 4 && !zf.wing) zf = { wing: '#7dd3fc', edge: '#f0f9ff', body: '#0e7490' };   // a frost bat's own colours, out of its zone
    ctx.fillStyle = zf.wing || '#7c6a96'; ctx.strokeStyle = zf.edge || '#ede9fe'; ctx.lineWidth = 1.5; ctx.lineJoin = 'round';
    [-1, 1].forEach(function (d) {
      ctx.beginPath(); ctx.moveTo(cx + d * 4, cy); ctx.quadraticCurveTo(cx + d * 14, cy - 10 - flap, cx + d * 24, cy - 4 - flap);
      ctx.lineTo(cx + d * 17, cy + 2); ctx.lineTo(cx + d * 12, cy - 1); ctx.lineTo(cx + d * 6, cy + 6); ctx.closePath(); ctx.fill(); ctx.stroke();
    });
    ctx.fillStyle = zf.body || '#5b4a75';
    ctx.beginPath(); ctx.ellipse(cx, cy + 1, 7, 9, 0, 0, 6.283); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx - 5, cy - 6); ctx.lineTo(cx - 4, cy - 13); ctx.lineTo(cx - 1, cy - 7); ctx.lineTo(cx + 1, cy - 7); ctx.lineTo(cx + 4, cy - 13); ctx.lineTo(cx + 5, cy - 6); ctx.fill();
    ctx.fillStyle = '#fde047'; ctx.shadowColor = '#fde047'; ctx.shadowBlur = 6;
    ctx.beginPath(); ctx.arc(cx - 2.8, cy - 2, 2, 0, 6.283); ctx.arc(cx + 2.8, cy - 2, 2, 0, 6.283); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#fff'; ctx.fillRect(cx - 2.5, cy + 4, 1.4, 2.4); ctx.fillRect(cx + 1.1, cy + 4, 1.4, 2.4);
    if (style === 4) {
      // a frost bat: icicles hanging off its wings and frost sifting off it
      ctx.fillStyle = '#e0f2fe';
      [-1, 1].forEach(function (d) {
        [[17, 2], [12, -1], [7, 5]].forEach(function (ic, k) { var ix = cx + d * ic[0], iy = cy + ic[1] - (k === 0 ? flap * 0.4 : 0); ctx.beginPath(); ctx.moveTo(ix - 1.6, iy); ctx.lineTo(ix + 1.6, iy); ctx.lineTo(ix, iy + 6); ctx.fill(); });
      });
      if (!CALM) { ctx.fillStyle = '#f0f9ff'; for (var fs2 = 0; fs2 < 3; fs2++) { var fq = (clock * 0.8 + fs2 * 0.33 + o.x * 0.001) % 1; ctx.globalAlpha = 1 - fq; ctx.fillRect(cx - 8 + fs2 * 8, cy + 8 + fq * 22, 2, 2); } ctx.globalAlpha = 1; }
    }
    if (zf.drip) {                                           // a drip off the belly (the mire, the sunken hall, the blood court)
      ctx.fillStyle = zf.drip;
      for (var dr = 0; dr < 2; dr++) { var dp = (clock * 1.3 + dr * 0.5 + o.x * 0.01) % 1; ctx.globalAlpha = 1 - dp; ctx.beginPath(); ctx.ellipse(cx - 3 + dr * 6, cy + 10 + dp * 16, 1.6, 2.4, 0, 0, 6.283); ctx.fill(); }
      ctx.globalAlpha = 1;
    }
  }
  // a smashed crate or barrel (o.dead): its boards fly apart and fall, for a moment after
  function splinters(o, x, t) {
    var u = t - o.deadAt, by = o.base || GROUND;
    if (u > 0.8 || CALM) return;
    ctx.fillStyle = o.k === 'barrel' ? '#9a3412' : '#a16207';
    for (var i = 0; i < 7; i++) {
      var a = -Math.PI * (0.1 + 0.8 * i / 6), sp = 90 + (i * 37) % 70;
      ctx.save(); ctx.translate(x + o.w / 2 + Math.cos(a) * sp * u, by - o.h / 2 + Math.sin(a) * sp * u + 400 * u * u);
      ctx.rotate(u * (6 + i)); ctx.globalAlpha = 1 - u / 0.8; ctx.fillRect(-7, -2, 14, 4); ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  // a tongue of fire from (x0, base) up to h tall and fw wide, in a color set
  function fire(cx, base, fw, h, col, sideways) {
    for (var fl = 0; fl < 3; fl++) {
      var w = fw * (1 - fl * 0.28), fh = h * (1 - fl * 0.18) * (0.92 + Math.random() * 0.12);
      ctx.fillStyle = col[fl];
      ctx.beginPath();
      if (sideways) {      // along the floor toward the left: base is the mouth's x, cx the floor line
        ctx.moveTo(base, cx - w / 2); ctx.quadraticCurveTo(base - fh * 0.5, cx - w, base - fh, cx);
        ctx.quadraticCurveTo(base - fh * 0.5, cx + w * 0.4, base, cx + w / 2);
      } else {
        ctx.moveTo(cx - w / 2, base); ctx.quadraticCurveTo(cx - w, base - fh * 0.5, cx, base - fh);
        ctx.quadraticCurveTo(cx + w, base - fh * 0.5, cx + w / 2, base);
      }
      ctx.fill();
    }
  }
  // the Frostvault's jet: a spire of ice. A crack in the floor glows and short ice teeth push up through it (they don't
  // hurt, and stay under your knees), then the spire bursts up, ice spikes jutting from both its sides, and stands there
  // for as long as the jet is on (the jet's box); then it sinks back into the floor in a blink. It is all there only
  // while it hurts, and a few pixels wider than the box all the way up, its spikes and point a little past it.
  var SPIRE_SPIKES = [[0.16, -1], [0.3, 1], [0.45, -1], [0.58, 1], [0.72, -1], [0.86, 1]];    // up its height, which side
  function spire(cx, base, hh, t, a) {
    var top = base - hh, half = 16;
    ctx.save(); if (a < 1) ctx.globalAlpha = a;
    var gr = ctx.createLinearGradient(cx - half, 0, cx + half, 0);
    gr.addColorStop(0, '#38bdf8'); gr.addColorStop(0.3, '#bae6fd'); gr.addColorStop(0.55, '#f0f9ff'); gr.addColorStop(1, '#60a5fa');
    // the spikes, left and right, each leaning up a little (they breathe in and out while it stands)
    ctx.fillStyle = '#bae6fd'; ctx.strokeStyle = '#0ea5e9'; ctx.lineWidth = 1.2;
    SPIRE_SPIKES.forEach(function (s, i) {
      var y = base - hh * s[0], len = 16 + (CALM ? 0 : 3 * Math.sin(t * 7 + i * 1.9)), d = s[1];
      if (y < top + 8) return;
      ctx.beginPath(); ctx.moveTo(cx + d * (half - 2), y + 9); ctx.lineTo(cx + d * (half + len), y - 8); ctx.lineTo(cx + d * (half - 2), y - 7);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    });
    // the body: straight-sided, a jagged edge, a point on top above the box
    ctx.fillStyle = gr; ctx.strokeStyle = '#0284c7'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(cx - half - 2, base);
    for (var j = 1; j <= 6; j++) ctx.lineTo(cx - half + (j % 2 ? 1.5 : -1), base - hh * j / 6);
    ctx.lineTo(cx - 6, top - 10); ctx.lineTo(cx, top - 22); ctx.lineTo(cx + 5, top - 12);
    for (var k = 6; k >= 1; k--) ctx.lineTo(cx + half + (k % 2 ? -1 : 1.5), base - hh * (k - 1) / 6);
    ctx.lineTo(cx + half + 2, base); ctx.closePath(); ctx.fill(); ctx.stroke();
    // facets, and a glint running up it
    ctx.strokeStyle = 'rgba(14,116,144,.4)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(cx - 4, base); ctx.lineTo(cx - 7, base - hh * 0.5); ctx.lineTo(cx - 2, top - 8);
    ctx.moveTo(cx + 7, base); ctx.lineTo(cx + 4, base - hh * 0.6); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.fillRect(cx - 11, top + 4, 2.5, hh - 10);
    if (!CALM) { var gy = base - ((t * 140) % (hh + 40)); if (gy > top) { ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fillRect(cx - half + 1, gy, 2 * half - 2, 4); } }
    ctx.restore();
  }
  function iceSpire(o, x, t) {
    var c = ((t + o.phase) % o.cycle + o.cycle) % o.cycle, cx = x + o.w / 2, h = o.h, SINK = 0.12;
    var toGo = o.cycle - c, near = toGo < 0.4 ? 1 - toGo / 0.4 : 0;
    // the crack in the floor where it comes up, cold blue, brighter as it comes
    ctx.fillStyle = 'rgba(186,230,253,.45)'; ctx.fillRect(x - 8, GROUND - 3, o.w + 16, 3);
    ctx.strokeStyle = near ? 'rgba(125,211,252,' + (0.5 + near * 0.5) + ')' : 'rgba(56,189,248,.5)'; ctx.lineWidth = near ? 2 : 1;
    ctx.beginPath(); ctx.moveTo(cx - 20, GROUND - 1); ctx.lineTo(cx - 9, GROUND - 2); ctx.lineTo(cx - 3, GROUND); ctx.lineTo(cx + 6, GROUND - 2); ctx.lineTo(cx + 20, GROUND - 1); ctx.stroke();
    if (c < o.on) {
      // up: it bursts out of the floor (all there within a few frames) and stands
      var up = CALM ? 1 : Math.min(1, c / 0.05);
      spire(cx, GROUND + 2, (h + 2) * up, t, 1);
      // the burst: chips of floor and powder thrown out round its foot
      if (c < 0.25 && !CALM) {
        var u = c / 0.25;
        ctx.fillStyle = 'rgba(240,249,255,' + (0.7 * (1 - u)) + ')';
        ctx.beginPath(); ctx.ellipse(cx, GROUND - 4, 18 + u * 36, 5 + u * 8, 0, 0, 6.283); ctx.fill();
        ctx.fillStyle = '#e0f2fe';
        for (var ch = 0; ch < 8; ch++) {
          var dir = ch % 2 ? 1 : -1, vx = dir * (50 + ch * 16), vy = -(140 + (ch * 37) % 80);
          ctx.fillRect(cx + vx * c - 2, GROUND - 4 + vy * c + 600 * c * c, 4, 4);
        }
      }
      return;
    }
    if (c < o.on + SINK) {
      // down: back into the floor, fast, going clear as it goes (it doesn't hurt now)
      var k = (c - o.on) / SINK;
      spire(cx, GROUND + 2, (h + 2) * (1 - k), t, 1 - k);
    }
    if (near) {
      // ice teeth pushing up through the crack, never higher than your knees, and frost coming off it
      var th = 4 + near * 10, sh = CALM ? 0 : Math.sin(clock * 50) * near;
      ctx.fillStyle = '#e0f2fe'; ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 1;
      [[-10, 0.7], [-3, 1], [5, 0.8], [11, 0.6]].forEach(function (tt) {
        ctx.beginPath(); ctx.moveTo(cx + tt[0] - 3 + sh, GROUND); ctx.lineTo(cx + tt[0] + sh, GROUND - th * tt[1]); ctx.lineTo(cx + tt[0] + 3 + sh, GROUND);
        ctx.closePath(); ctx.fill(); ctx.stroke();
      });
      if (!CALM) { ctx.fillStyle = 'rgba(240,249,255,.8)'; for (var fd = 0; fd < 4; fd++) { var fp = (clock * 1.6 + fd * 0.25) % 1; ctx.fillRect(cx - 12 + fd * 8, GROUND - 4 - fp * 26, 2, 2); } }
    }
  }
  /* ---------- the six beasts from Dec 14, 2026 ---------- */
  // where a flame's cycle is at t: 0 when it goes on
  function cyc(o, t) { return ((t + o.phase) % o.cycle + o.cycle) % o.cycle; }
  // the strangler vine (the Overgrown Ruins), a beam that drops (E.vineBottom): thick stems down from the dark, thorns
  // and leaves, a knot of coils at the end; it shivers just before it drops
  function vine(o, x, t) {
    var bot = E.vineBottom(o, t), c = cyc(o, t), shiver = !CALM && c > o.cycle - 0.45 ? Math.sin(clock * 60) * 2 : 0;
    var top = -OFF - TOPX - 10;
    for (var s = 0; s < 3; s++) {
      var sx = x + 8 + s * 15 + shiver, sw = CALM ? 0 : Math.sin(clock * 1.5 + s * 2 + o.x) * 3;
      ctx.strokeStyle = s === 1 ? '#3f6212' : '#365314'; ctx.lineWidth = s === 1 ? 9 : 7; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(sx, top); ctx.bezierCurveTo(sx + 8 + sw, (top + bot) / 2, sx - 8 - sw, bot - 40, sx + sw * 0.5, bot - 8); ctx.stroke();
      ctx.strokeStyle = '#65a30d'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(sx - 2, top); ctx.bezierCurveTo(sx + 6 + sw, (top + bot) / 2, sx - 10 - sw, bot - 40, sx - 2 + sw * 0.5, bot - 8); ctx.stroke();
      // thorns and leaves up it
      for (var ty = bot - 22; ty > Math.max(top, bot - 320); ty -= 19) {
        var side = ((ty + s * 7) | 0) % 2 ? 1 : -1;
        ctx.fillStyle = '#d6d3d1'; ctx.beginPath(); ctx.moveTo(sx + side * 3, ty); ctx.lineTo(sx + side * 10, ty - 3); ctx.lineTo(sx + side * 3, ty - 5); ctx.fill();
        if ((ty | 0) % 3 === 0) { ctx.fillStyle = '#84cc16'; ctx.beginPath(); ctx.ellipse(sx - side * 8, ty - 8, 7, 3, side * 0.7, 0, 6.283); ctx.fill(); }
      }
    }
    // the coils it strangles with, knotted at its end
    ctx.strokeStyle = '#4d7c0f'; ctx.lineWidth = 6;
    for (var k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(x + o.w / 2 + shiver + (k - 1) * 12, bot - 10, 9, 0.3 + k, 5.4 + k); ctx.stroke(); }
    ctx.fillStyle = '#bef264'; ctx.beginPath(); ctx.arc(x + o.w / 2 - 6 + shiver, bot - 14, 2, 0, 6.283); ctx.arc(x + o.w / 2 + 6 + shiver, bot - 14, 2, 0, 6.283); ctx.fill();
  }
  // the pendulum (the Clockwork Foundry): a crescent blade on a long rod, swinging through the bottom of its arc while
  // it's on (the jet's box), out and up to one side while it's off, back the other way the next time
  function pendulum(o, x, t) {
    var c = cyc(o, t), k = Math.floor((t + o.phase) / o.cycle), s = k % 2 ? 1 : -1, low = 0.1, high = 0.95, a;
    if (c < o.on) a = s * low * (1 - 2 * c / o.on);
    else a = -s * (low + (high - low) * Math.sqrt(Math.sin(Math.PI * (c - o.on) / (o.cycle - o.on))));
    if (CALM) a = c < o.on ? 0 : -s * high;
    var px = x + o.w / 2, py = -60, R = GROUND - 20 - py;
    ctx.fillStyle = '#44403c'; ctx.fillRect(px - 4, -OFF - TOPX - 10, 8, py + OFF + TOPX + 10);
    ctx.fillStyle = '#b45309'; ctx.beginPath(); ctx.arc(px, py, 12, 0, 6.283); ctx.fill();
    // the pivot: a brass gear up in the dark
    ctx.save(); ctx.translate(px, py); ctx.rotate(a);
    ctx.fillStyle = '#78716c'; ctx.fillRect(-3, 0, 6, R - 26);
    ctx.fillStyle = '#b45309'; for (var r = 60; r < R - 30; r += 70) ctx.fillRect(-5, r, 10, 6);
    // the blade: a crescent, its edge shining
    ctx.fillStyle = '#a8a29e'; ctx.beginPath(); ctx.moveTo(-44, R - 34); ctx.quadraticCurveTo(0, R + 22, 44, R - 34); ctx.quadraticCurveTo(0, R - 6, -44, R - 34); ctx.fill();
    ctx.strokeStyle = '#f5f5f4'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-40, R - 30); ctx.quadraticCurveTo(0, R + 18, 40, R - 30); ctx.stroke();
    ctx.fillStyle = '#92400e'; ctx.beginPath(); ctx.arc(0, R - 24, 7, 0, 6.283); ctx.fill();
    ctx.fillStyle = '#fbbf24'; ctx.beginPath(); ctx.arc(0, R - 24, 3, 0, 6.283); ctx.fill();
    ctx.restore();
    // a slot in the floor it sweeps over, sparks when it's through
    ctx.fillStyle = '#1c1917'; ctx.fillRect(x - 10, GROUND - 3, o.w + 20, 3);
    if (c < o.on && !CALM) { ctx.fillStyle = '#fde047'; for (var sp = 0; sp < 4; sp++) ctx.fillRect(px + (Math.random() - 0.5) * 30, GROUND - 6 - Math.random() * 14, 2, 2); }
  }
  // the lightning rod (the Storm Spire): a copper spike hanging from the dark over a copper plate in the floor; it
  // crackles, then the lightning strikes and the plate is live (the jet's box: low and wide) for a moment
  function boltRod(o, x, t) {
    var on = E.flameOn(o, t), warn = E.flameWarn(o, t), c = cyc(o, t), cx = x + o.w / 2, rodY = 40;
    // the plate
    ctx.fillStyle = '#7c2d12'; ctx.fillRect(x, GROUND - 4, o.w, 4);
    ctx.fillStyle = on ? '#e0f2fe' : '#c2410c'; for (var r = 0; r < o.w; r += 14) ctx.fillRect(x + r + 2, GROUND - 4, 8, 2);
    // the rod
    ctx.fillStyle = '#292524'; ctx.fillRect(cx - 3, -OFF - TOPX - 10, 6, rodY + OFF + TOPX + 10);
    ctx.fillStyle = on || warn ? '#fde68a' : '#b45309'; ctx.beginPath(); ctx.moveTo(cx - 7, rodY); ctx.lineTo(cx + 7, rodY); ctx.lineTo(cx, rodY + 26); ctx.fill();
    function zig(x0, y0, x1, y1, n, jit) {
      ctx.beginPath(); ctx.moveTo(x0, y0);
      for (var i = 1; i < n; i++) ctx.lineTo(x0 + (x1 - x0) * i / n + (Math.random() - 0.5) * jit, y0 + (y1 - y0) * i / n + (Math.random() - 0.5) * jit * 0.4);
      ctx.lineTo(x1, y1); ctx.stroke();
    }
    if (warn && !on) {
      // the rod gathers it: sparks crawling down it and over the plate
      ctx.strokeStyle = 'rgba(186,230,253,.9)'; ctx.lineWidth = 1.5;
      if (!CALM) { zig(cx, rodY + 20, cx + (Math.random() - 0.5) * 30, rodY + 50, 4, 10); zig(x + Math.random() * o.w, GROUND - 2, x + Math.random() * o.w, GROUND - 10, 3, 8); }
    }
    if (on) {
      if (c < 0.1) {
        // the strike, from the rod to the plate, and the flash of it
        ctx.fillStyle = 'rgba(224,242,254,' + (0.35 * (1 - c / 0.1)) + ')'; ctx.fillRect(x - 200, -OFF - TOPX, o.w + 400, GROUND + OFF + TOPX);
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 4; zig(cx, rodY + 26, cx, GROUND - 4, 9, 40);
        ctx.strokeStyle = '#7dd3fc'; ctx.lineWidth = 9; ctx.globalAlpha = 0.4; zig(cx, rodY + 26, cx, GROUND - 4, 9, 40); ctx.globalAlpha = 1;
      }
      // the plate live: arcs dancing over it as high as it hurts
      ctx.strokeStyle = '#e0f2fe'; ctx.lineWidth = 2;
      for (var a = 0; a < (CALM ? 3 : 6); a++) { var ax = x + 4 + (CALM ? a * 30 : Math.random() * (o.w - 8)); zig(ax, GROUND - 3, ax + (CALM ? 10 : (Math.random() - 0.5) * 30), GROUND - o.h + (CALM ? 4 : Math.random() * 10), 4, 10); }
      ctx.fillStyle = 'rgba(125,211,252,.25)'; ctx.fillRect(x, GROUND - o.h, o.w, o.h);
    }
  }
  // the crystal sentry (the Crystal Caverns): a cluster of crystal with an eye of light in it, facing the hero; the eye
  // brightens, then it fires a beam along the floor in front of it (the dragon head's fire, E.advance)
  function sentry(o, x, t) {
    var on = E.flameOn(o, t), warn = E.flameWarn(o, t), top = GROUND - o.h, cx = x + o.w / 2;
    var pulse = CALM ? 0.6 : 0.5 + 0.5 * Math.sin(clock * 3 + o.x);
    if (on) {
      // the beam: a white core in a prism's colours, a glow round it
      var y0 = GROUND - 40, y1 = GROUND - 4, b0 = x - o.len;
      var gr = ctx.createLinearGradient(0, y0, 0, y1);
      gr.addColorStop(0, 'rgba(244,114,182,.75)'); gr.addColorStop(0.3, 'rgba(165,180,252,.9)'); gr.addColorStop(0.5, '#ffffff'); gr.addColorStop(0.7, 'rgba(103,232,249,.9)'); gr.addColorStop(1, 'rgba(190,242,100,.75)');
      ctx.fillStyle = gr; ctx.fillRect(b0, y0 + 3, o.len + 4, y1 - y0 - 6);
      ctx.fillStyle = 'rgba(199,210,254,.3)'; ctx.fillRect(b0, y0 - 4, o.len + 4, y1 - y0 + 8);
      if (!CALM) { ctx.fillStyle = '#ffffff'; for (var sp = 0; sp < 8; sp++) ctx.fillRect(b0 + Math.random() * o.len, y0 + Math.random() * (y1 - y0), 3, 1.5); }
    }
    // the crystals: a tall one in the middle, two leaning out
    [[-11, 0.62, -0.3, 230], [11, 0.7, 0.25, 200], [0, 1, 0, 245]].forEach(function (q) {
      var h = o.h * q[1], w = 14;
      ctx.save(); ctx.translate(cx + q[0], GROUND); ctx.rotate(q[2]);
      ctx.fillStyle = 'hsl(' + q[3] + ',70%,' + (on ? 82 : 62) + '%)'; ctx.strokeStyle = 'hsl(' + q[3] + ',60%,35%)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(-w / 2, 0); ctx.lineTo(-w / 2, -h * 0.78); ctx.lineTo(0, -h); ctx.lineTo(w / 2, -h * 0.78); ctx.lineTo(w / 2, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.fillRect(-w / 2 + 2, -h * 0.75, 3, h * 0.65);
      ctx.restore();
    });
    // the eye, looking down the floor at you
    var eyeY = top + 26, glow = on ? 1 : warn ? 0.8 : 0.25 + 0.2 * pulse;
    ctx.fillStyle = 'rgba(255,255,255,' + (glow * 0.4) + ')'; ctx.beginPath(); ctx.arc(cx - 2, eyeY, 10 + glow * 6, 0, 6.283); ctx.fill();
    ctx.fillStyle = '#1e1b4b'; ctx.beginPath(); ctx.ellipse(cx - 2, eyeY, 6, 4, 0, 0, 6.283); ctx.fill();
    ctx.fillStyle = on || warn ? '#ffffff' : '#a5b4fc'; ctx.beginPath(); ctx.arc(cx - 4, eyeY, 2.4, 0, 6.283); ctx.fill();
    if (warn && !on && !CALM) {
      // light drawn into it from all round
      ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 1;
      for (var l = 0; l < 6; l++) { var an = l * 1.05 + clock * 4, r0 = 30 - (clock * 60 % 18); ctx.beginPath(); ctx.moveTo(cx - 2 + Math.cos(an) * r0, eyeY + Math.sin(an) * r0); ctx.lineTo(cx - 2 + Math.cos(an) * (r0 - 8), eyeY + Math.sin(an) * (r0 - 8)); ctx.stroke(); }
    }
  }
  // the puffcap (the Glowcap Grotto) at fx: a giant mushroom; squashed for a moment when you bounce off it (o.boing),
  // breathing spores the rest of the time
  function puffcap(o, fx, t) {
    var since = o.boing != null ? t - o.boing : 9, sq = since < 0.35 && !CALM ? Math.sin(since / 0.35 * Math.PI) * 0.35 : 0;
    var breathe = CALM ? 0 : Math.sin(clock * 2 + o.x) * 0.04, cw = o.w / 2 + 6, ch = (o.h - 14) * (1 - sq + breathe);
    // the stem
    ctx.fillStyle = '#e9d5ff'; ctx.beginPath(); ctx.moveTo(fx - 9, GROUND); ctx.quadraticCurveTo(fx - 6, GROUND - 10, fx - 7, GROUND - 16); ctx.lineTo(fx + 7, GROUND - 16); ctx.quadraticCurveTo(fx + 6, GROUND - 10, fx + 9, GROUND); ctx.fill();
    ctx.fillStyle = '#7e22ce'; ctx.fillRect(fx - 4, GROUND - 12, 2, 3); ctx.fillRect(fx + 2, GROUND - 12, 2, 3);          // two little eyes
    // the cap: wider as it squashes, its glow, its spots
    var capY = GROUND - 14, w2 = cw * (1 + sq * 0.6);
    ctx.fillStyle = 'rgba(240,171,252,' + (0.25 + 0.15 * Math.sin(clock * 2)) + ')'; ctx.beginPath(); ctx.ellipse(fx, capY - ch * 0.5, w2 + 10, ch * 0.5 + 10, 0, 0, 6.283); ctx.fill();
    ctx.fillStyle = '#c026d3'; ctx.beginPath(); ctx.moveTo(fx - w2, capY); ctx.bezierCurveTo(fx - w2, capY - ch * 1.3, fx + w2, capY - ch * 1.3, fx + w2, capY); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#86198f'; ctx.fillRect(fx - w2, capY - 3, w2 * 2, 3);
    ctx.fillStyle = '#67e8f9';
    [[-0.5, 0.45, 4], [0.1, 0.75, 5], [0.55, 0.4, 3.5], [-0.15, 0.25, 3]].forEach(function (s) { ctx.beginPath(); ctx.arc(fx + s[0] * w2, capY - s[1] * ch, s[2], 0, 6.283); ctx.fill(); });
    if (since < 0.6 && !CALM) {
      // a puff of spores off it
      ctx.fillStyle = 'rgba(165,243,252,' + (0.8 * (1 - since / 0.6)) + ')';
      for (var p = 0; p < 10; p++) { var an = Math.PI + p * Math.PI / 9, r = 10 + since * 90; ctx.beginPath(); ctx.arc(fx + Math.cos(an) * r * 1.2, capY - ch + Math.sin(an) * r * 0.6, 2.5, 0, 6.283); ctx.fill(); }
    } else if (!CALM) {
      ctx.fillStyle = 'rgba(165,243,252,.7)';
      for (var m = 0; m < 3; m++) { var mp = (clock * 0.5 + m * 0.33 + o.x * 0.001) % 1; ctx.fillRect(fx - 10 + m * 10 + Math.sin(mp * 6) * 4, capY - ch - mp * 40, 2, 2); }
    }
  }
  // the sandworm (the Sand Tomb) at fx: a hump of sand running at you while it's under (until o.rise), then it bursts up
  // and comes on, a ring of teeth facing you, its body out of a wake of sand
  function sandworm(o, fx, t) {
    var lift = E.foeLift(o, t), up = o.h + lift, sw = CALM ? 0 : Math.sin(clock * 7 + o.x) * 3;
    if (t < o.rise) {
      // under: a mound moving, bigger and shaking as it comes up
      var near = Math.max(0, 1 - (o.rise - t) / 0.6), sh = CALM ? 0 : Math.sin(clock * 40) * near * 2;
      ctx.fillStyle = '#ca8a04'; ctx.beginPath(); ctx.ellipse(fx + sh, GROUND, 22 + near * 10, 7 + near * 7, 0, Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#fde68a'; ctx.beginPath(); ctx.ellipse(fx + sh - 4, GROUND - 3 - near * 3, 10 + near * 4, 2.5, 0, 0, 6.283); ctx.fill();
      if (!CALM) { ctx.fillStyle = 'rgba(253,230,138,.8)'; for (var d = 0; d < 4; d++) { var dp = (clock * 2 + d * 0.25) % 1; ctx.fillRect(fx + 18 + dp * 30, GROUND - 4 - dp * 12 + dp * dp * 14, 2, 2); } }
      return;
    }
    if (up > 1) {
      ctx.save(); ctx.beginPath(); ctx.rect(fx - 80, GROUND - 220, 160, 220); ctx.clip();
      var top = GROUND - up;
      // the body, ringed, swaying
      for (var s = 0; s < 6; s++) {
        var sy = GROUND + 6 - s * (up + 6) / 6, sx = fx + sw * (s / 5) * (s % 2 ? 1 : -1) * 0.6, r = 17 - s * 0.6;
        ctx.fillStyle = s % 2 ? '#a16207' : '#b45309'; ctx.beginPath(); ctx.ellipse(sx, sy, r, 9, 0, 0, 6.283); ctx.fill();
        ctx.fillStyle = '#78350f'; ctx.fillRect(sx - r + 2, sy - 1, r * 2 - 4, 2);
      }
      // the head: a round mouth, teeth all round it, facing you
      var hx = fx - 4 + sw, hy = top + 14;
      ctx.fillStyle = '#d97706'; ctx.beginPath(); ctx.ellipse(hx, hy, 16, 15, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#450a0a'; ctx.beginPath(); ctx.ellipse(hx - 7, hy, 8, 10, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#fef3c7';
      for (var tt = 0; tt < 8; tt++) { var an = tt * 0.785; ctx.beginPath(); ctx.moveTo(hx - 7 + Math.cos(an) * 8, hy + Math.sin(an) * 10); ctx.lineTo(hx - 7 + Math.cos(an) * 4, hy + Math.sin(an) * 5); ctx.lineTo(hx - 7 + Math.cos(an + 0.3) * 8, hy + Math.sin(an + 0.3) * 10); ctx.fill(); }
      ctx.restore();
    }
    // the wake of sand round it, and the burst as it came up
    ctx.fillStyle = '#ca8a04'; ctx.beginPath(); ctx.ellipse(fx, GROUND, 26, 8, 0, Math.PI, 0); ctx.fill();
    var u = t - o.rise;
    if (u < 0.7 && !CALM) {
      ctx.fillStyle = 'rgba(253,230,138,' + (1 - u / 0.7) + ')';
      for (var b = 0; b < 12; b++) { var a2 = b * 0.27 + 0.2, r2 = u * (90 + b * 12); ctx.fillRect(fx + Math.cos(a2) * r2 * (b % 2 ? 1 : -1), GROUND - Math.sin(a2) * r2 * 1.4 + u * u * 300, 3, 3); }
    }
  }
  function flame(o, x, t) {
    if (o.kind === 'pendulum') { pendulum(o, x, t); return; }
    if (o.kind === 'bolt') { boltRod(o, x, t); return; }
    if (o.kind === 'sentry') { sentry(o, x, t); return; }
    var col = FIRES[flameLook(o)], on = E.flameOn(o, t), warn = E.flameWarn(o, t);
    if (o.kind === 'breath') {
      // a dragon's head in the floor, facing the way the hero comes
      var hx = x, top = GROUND - o.h, open = on ? 1 : warn ? 0.5 : 0;
      if (on) fire(GROUND - 20, hx + 4, 34, o.len + 6, col, true);
      ctx.fillStyle = '#14532d'; ctx.strokeStyle = '#052e16'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(hx + o.w + 6, GROUND); ctx.lineTo(hx + o.w + 4, top + 4); ctx.quadraticCurveTo(hx + 18, top - 6, hx + 6, top + 10);
      ctx.lineTo(hx - 4, top + 14 - open * 2); ctx.lineTo(hx + 2, top + 22); ctx.lineTo(hx + 10, top + 22); ctx.lineTo(hx + 10, top + 24 + open * 8);
      ctx.lineTo(hx - 2, top + 28 + open * 8); ctx.lineTo(hx + 2, GROUND); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#166534'; for (var sc2 = 0; sc2 < 3; sc2++) ctx.fillRect(hx + 16 + sc2 * 6, top + 26 + (sc2 % 2) * 6, 4, 3);
      ctx.fillStyle = '#d6d3d1'; ctx.beginPath(); ctx.moveTo(hx + 24, top + 2); ctx.lineTo(hx + 34, top - 12); ctx.lineTo(hx + 30, top + 4); ctx.fill();
      ctx.fillStyle = on || warn ? '#fde047' : '#ef4444'; ctx.beginPath(); ctx.arc(hx + 14, top + 9, 2.6, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#f5f5f4'; ctx.beginPath(); ctx.moveTo(hx + 1, top + 22); ctx.lineTo(hx + 3, top + 26); ctx.lineTo(hx + 5, top + 22); ctx.fill();
      if (warn && !on) for (var sm = 0; sm < 3; sm++) {
        ctx.fillStyle = 'rgba(214,211,209,' + (0.5 - sm * 0.12) + ')';
        ctx.beginPath(); ctx.arc(hx - 4 - sm * 8, top + 14 - sm * 7 - Math.random() * 3, 4 + sm * 2, 0, 6.283); ctx.fill();
      }
      return;
    }
    if (o.kind === 'low') {
      // a fire pit: coals in a grate that flare up
      ctx.fillStyle = '#1c1917'; ctx.fillRect(x - 4, GROUND - 6, o.w + 8, 6);
      for (var co = 0; co < 5; co++) { ctx.fillStyle = co % 2 ? col[1] : col[0]; ctx.beginPath(); ctx.arc(x + 3 + co * 7, GROUND - 6, 3.5, Math.PI, 0); ctx.fill(); }
      ctx.fillStyle = '#52525b'; ctx.fillRect(x - 6, GROUND - 9, 4, 9); ctx.fillRect(x + o.w + 2, GROUND - 9, 4, 9);
      if (on) fire(x + o.w / 2, GROUND - 5, o.w + 6, o.h, col);
      else fire(x + o.w / 2, GROUND - 5, o.w * 0.6, 14 + (warn ? 16 : 0), col);
      return;
    }
    if (lookAt(o.x, 'jet') === 'steam') {
      // the Sunken Hall: a cracked pipe in the floor, hissing, then blasting a column of scalding steam (the jet's box, while it blows)
      var pcx = x + o.w / 2;
      ctx.fillStyle = '#44403c'; ctx.fillRect(pcx - 10, GROUND - 12, 20, 12); ctx.fillStyle = '#78716c'; ctx.fillRect(pcx - 12, GROUND - 14, 24, 4);
      ctx.fillStyle = '#b45309'; ctx.fillRect(pcx - 10, GROUND - 7, 20, 2);
      if (on) {
        for (var pf = 0; pf < 9; pf++) {
          var py = GROUND - 14 - pf * (o.h - 14) / 9, pr = 8 + pf * 1.4 + (CALM ? 0 : Math.random() * 3);
          ctx.fillStyle = 'rgba(240,253,250,' + (0.85 - pf * 0.05) + ')'; ctx.beginPath(); ctx.arc(pcx + (pf % 2 ? 3 : -3), py, pr, 0, 6.283); ctx.fill();
        }
      } else if (warn) {
        ctx.fillStyle = 'rgba(240,253,250,.55)'; for (var pw = 0; pw < 3; pw++) { var pp = (clock * 2 + pw * 0.33) % 1; ctx.beginPath(); ctx.arc(pcx - 3 + pw * 3, GROUND - 16 - pp * 22, 3 + pp * 4, 0, 6.283); ctx.fill(); }
      }
      return;
    }
    if (lookAt(o.x, 'jet') === 'flower') {
      // the Mire: a zombie flower, its bud shut, opening, then spitting a column of green bile (the jet's box, while it spits)
      var fcx = x + o.w / 2, open = on ? 1 : warn ? 0.5 : 0;
      ctx.strokeStyle = '#3f6212'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(fcx, GROUND); ctx.quadraticCurveTo(fcx - 6, GROUND - 12, fcx, GROUND - 22); ctx.stroke();
      ctx.fillStyle = '#4d7c0f'; ctx.beginPath(); ctx.ellipse(fcx - 9, GROUND - 6, 8, 3, -0.4, 0, 6.283); ctx.ellipse(fcx + 9, GROUND - 9, 8, 3, 0.4, 0, 6.283); ctx.fill();
      if (on) fire(fcx, GROUND - 28, o.w, o.h - 26, ['#3f6212', '#84cc15', '#d9f99d']);
      for (var pe = 0; pe < 5; pe++) {
        var pa = -Math.PI / 2 + (pe - 2) * (0.25 + open * 0.3);
        ctx.fillStyle = pe % 2 ? '#7f1d1d' : '#9f1239';
        ctx.save(); ctx.translate(fcx, GROUND - 24); ctx.rotate(pa + Math.PI / 2); ctx.beginPath(); ctx.ellipse(0, -9 - open * 3, 4.5, 10, 0, 0, 6.283); ctx.fill(); ctx.restore();
      }
      ctx.fillStyle = open ? '#1a2e05' : '#7f1d1d'; ctx.beginPath(); ctx.arc(fcx, GROUND - 26, 4 + open * 3, 0, 6.283); ctx.fill();
      if (open) { ctx.fillStyle = '#f5f5f4'; for (var tt = 0; tt < 4; tt++) ctx.fillRect(fcx - 5 + tt * 3, GROUND - 30, 1.5, 3); }
      return;
    }
    if (lookAt(o.x, 'jet') === 'spire') { iceSpire(o, x, t); return; }
    // a jet: a grate in the floor (the quick one ringed in warning red)
    var rapid = o.kind === 'rapid';
    ctx.fillStyle = '#27272a'; ctx.fillRect(x - 3, GROUND - 10, o.w + 6, 10);
    ctx.fillStyle = rapid ? '#991b1b' : '#52525b'; for (var gr = 0; gr < 4; gr++) ctx.fillRect(x - 1 + gr * 8, GROUND - 10, 3, 10);
    if (rapid) { ctx.fillStyle = warn || on ? col[2] : '#7f1d1d'; ctx.fillRect(x - 6, GROUND - 13, 4, 4); ctx.fillRect(x + o.w + 2, GROUND - 13, 4, 4); }
    if (on) fire(x + o.w / 2, GROUND - 10, rapid ? o.w * 0.8 : o.w, o.h, col);
    else if (warn) {
      for (var em = 0; em < 5; em++) {
        ctx.fillStyle = em % 2 ? col[2] : col[1];
        ctx.fillRect(x + Math.random() * o.w, GROUND - 14 - Math.random() * 34, 3, 3);
      }
    }
  }
  // the dragon at the end, facing the hero: a head that bobs (stomp it), a long neck, a body with a spiked back (deadly),
  // folded wings, a tail, and fire breathed down along the floor in front. Its colors are the day's (o.style).
  var DRAGONS = [
    { body: '#b91c1c', dark: '#450a0a', belly: '#fca5a5', wing: '#7f1d1d', horn: '#e7e5e4', eye: '#fde047', fire: 0 },
    { body: '#15803d', dark: '#052e16', belly: '#bbf7d0', wing: '#166534', horn: '#fef3c7', eye: '#f97316', fire: 2 },
    { body: '#27272a', dark: '#09090b', belly: '#71717a', wing: '#3f3f46', horn: '#d6d3d1', eye: '#c084fc', fire: 3 },
    { body: '#b45309', dark: '#451a03', belly: '#fde68a', wing: '#92400e', horn: '#fafaf9', eye: '#38bdf8', fire: 1 }];
  function dragon(o, x, t) {
    var d = DRAGONS[(o.style || 0) % DRAGONS.length], col = FIRES[d.fire];
    var gone = o.dead ? t - o.deadAt : 0;
    if (o.dead && gone > 1.4) {                                  // a pile of bones where it fell
      ctx.fillStyle = '#e7e5e4';
      for (var b = 0; b < 7; b++) { ctx.save(); ctx.translate(x + 40 + b * 18, GROUND - 4 - (b % 3) * 3); ctx.rotate(b * 0.9); ctx.fillRect(-9, -2, 18, 4); ctx.restore(); }
      ctx.beginPath(); ctx.ellipse(x + 30, GROUND - 9, 13, 9, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#1c1917'; ctx.beginPath(); ctx.arc(x + 26, GROUND - 10, 2.5, 0, 6.283); ctx.fill();
      return;
    }
    var on = !o.dead && E.flameOn(o, t), warn = !o.dead && E.flameWarn(o, t);
    var head = E.bossHead(o, t), hy = head.y0, sink = 0, tilt = 0;
    ctx.save();
    if (o.dead) { sink = gone * gone * 60; tilt = Math.min(0.5, gone * 0.6); ctx.globalAlpha = Math.max(0, 1 - gone / 1.4); hy += gone * 120; }
    ctx.translate(0, sink);
    var bx = x + 48, bw = o.w - 48, top = GROUND - o.h, flap = Math.sin(clock * 3) * 0.12;
    // the tail, curling up behind
    ctx.strokeStyle = d.body; ctx.lineCap = 'round'; ctx.lineWidth = 16;
    ctx.beginPath(); ctx.moveTo(bx + bw - 20, GROUND - 26); ctx.quadraticCurveTo(bx + bw + 60, GROUND - 6, bx + bw + 70, GROUND - 50); ctx.stroke();
    ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(bx + bw + 70, GROUND - 50); ctx.quadraticCurveTo(bx + bw + 74, GROUND - 80, bx + bw + 52, GROUND - 84); ctx.stroke();
    ctx.fillStyle = d.dark; ctx.beginPath(); ctx.moveTo(bx + bw + 52, GROUND - 92); ctx.lineTo(bx + bw + 38, GROUND - 82); ctx.lineTo(bx + bw + 54, GROUND - 76); ctx.fill();
    // the far wing, folded back
    ctx.save(); ctx.translate(bx + 40, top + 18); ctx.rotate(-0.25 + flap);
    ctx.fillStyle = d.dark; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(70, -70); ctx.lineTo(110, -40); ctx.quadraticCurveTo(80, -20, 95, 5); ctx.quadraticCurveTo(60, -5, 50, 14); ctx.closePath(); ctx.fill();
    ctx.restore();
    // legs and claws
    ctx.fillStyle = d.dark;
    [bx + 18, bx + bw - 30].forEach(function (lx, i) {
      ctx.fillRect(lx, GROUND - 30, 18, 30);
      ctx.fillStyle = d.horn; for (var c = 0; c < 3; c++) { ctx.beginPath(); ctx.moveTo(lx - 4 + c * 7, GROUND); ctx.lineTo(lx - 8 + c * 7, GROUND - 1); ctx.lineTo(lx - 1 + c * 7, GROUND - 6); ctx.fill(); }
      ctx.fillStyle = d.dark;
    });
    // the body, and its belly plates
    ctx.fillStyle = d.body; ctx.strokeStyle = d.dark; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(bx + bw / 2, GROUND - o.h / 2 + 4, bw / 2 + 6, o.h / 2 - 4, tilt, 0, 6.283); ctx.fill(); ctx.stroke();
    ctx.fillStyle = d.belly;
    for (var p2 = 0; p2 < 5; p2++) { ctx.beginPath(); ctx.ellipse(bx + 18 + p2 * 15, GROUND - 22 - Math.sin(p2 / 4 * Math.PI) * 6, 7, 11, 0, 0, 6.283); ctx.fill(); }
    // spikes along the back: no landing there
    ctx.fillStyle = d.horn;
    for (var sp = 0; sp < 6; sp++) {
      var sx = bx + 8 + sp * (bw - 10) / 5, sy = top + 6 + Math.pow((sp - 2.6) / 2.6, 2) * 22;
      ctx.beginPath(); ctx.moveTo(sx - 7, sy + 6); ctx.lineTo(sx + 2, sy - 14); ctx.lineTo(sx + 7, sy + 6); ctx.fill();
    }
    // the near wing
    ctx.save(); ctx.translate(bx + 50, top + 26); ctx.rotate(-0.15 - flap);
    ctx.fillStyle = d.wing; ctx.strokeStyle = d.dark; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(62, -58); ctx.lineTo(98, -30); ctx.quadraticCurveTo(72, -14, 84, 10); ctx.quadraticCurveTo(52, 0, 40, 18); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(8, -6); ctx.lineTo(62, -58); ctx.moveTo(30, -10); ctx.lineTo(80, -18); ctx.stroke();
    ctx.restore();
    // the neck, from the chest up to the head
    var mx = x + 30, my = hy + 22;
    ctx.strokeStyle = d.body; ctx.lineWidth = 26; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(bx + 16, GROUND - 60); ctx.quadraticCurveTo(x + 56, hy + 50, mx + 8, my); ctx.stroke();
    ctx.strokeStyle = d.belly; ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(bx + 8, GROUND - 48); ctx.quadraticCurveTo(x + 46, hy + 56, mx, my + 10); ctx.stroke();
    // the head: a flat top (that's where to land), horns swept back, a jaw that drops to breathe
    var open = on ? 1 : warn ? 0.45 : 0.1;
    ctx.fillStyle = d.body; ctx.strokeStyle = d.dark; ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x + 54, hy + 4); ctx.lineTo(x + 10, hy + 2); ctx.quadraticCurveTo(x - 4, hy + 4, x - 6, hy + 14);
    ctx.lineTo(x - 4, hy + 22); ctx.lineTo(x + 50, hy + 26); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.save(); ctx.translate(x + 48, hy + 24); ctx.rotate(-open * 0.45);                    // the lower jaw
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-50, -2); ctx.lineTo(-48, 8); ctx.lineTo(0, 14); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fafaf9'; for (var tt = 0; tt < 4; tt++) { ctx.beginPath(); ctx.moveTo(-44 + tt * 9, -2); ctx.lineTo(-41 + tt * 9, -8); ctx.lineTo(-38 + tt * 9, -2); ctx.fill(); }
    ctx.restore();
    ctx.fillStyle = '#fafaf9'; for (var tu = 0; tu < 4; tu++) { ctx.beginPath(); ctx.moveTo(x - 2 + tu * 9, hy + 22); ctx.lineTo(x + 1 + tu * 9, hy + 28); ctx.lineTo(x + 4 + tu * 9, hy + 22); ctx.fill(); }
    ctx.fillStyle = d.horn;
    ctx.beginPath(); ctx.moveTo(x + 36, hy + 4); ctx.quadraticCurveTo(x + 62, hy - 10, x + 78, hy - 4); ctx.lineTo(x + 44, hy + 8); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x + 46, hy + 8); ctx.quadraticCurveTo(x + 66, hy + 2, x + 80, hy + 10); ctx.lineTo(x + 50, hy + 13); ctx.fill();
    ctx.fillStyle = d.dark; ctx.beginPath(); ctx.arc(x + 2, hy + 9, 2, 0, 6.283); ctx.fill();       // a nostril
    ctx.fillStyle = on || warn ? '#fff' : d.eye; ctx.shadowColor = d.eye; ctx.shadowBlur = 10;
    ctx.beginPath(); ctx.ellipse(x + 26, hy + 10, 5, 3.4, -0.2, 0, 6.283); ctx.fill(); ctx.shadowBlur = 0;
    ctx.fillStyle = '#0c0a09'; ctx.fillRect(x + 25, hy + 7, 2, 6);
    if (warn && !on) for (var sm = 0; sm < 3; sm++) {                                      // smoke before the fire
      ctx.fillStyle = 'rgba(214,211,209,' + (0.55 - sm * 0.14) + ')';
      ctx.beginPath(); ctx.arc(x - 6 - sm * 9, hy + 6 - sm * 8 - Math.random() * 3, 5 + sm * 2.5, 0, 6.283); ctx.fill();
    }
    if (on) {
      // from the mouth down to the floor, then rolling along it toward the hero
      for (var fl = 0; fl < 3; fl++) {
        ctx.fillStyle = col[fl]; ctx.beginPath();
        var spread = 16 - fl * 5;
        ctx.moveTo(x - 2, hy + 18 - spread / 2); ctx.quadraticCurveTo(x - 50, hy + 30, x - 60 + fl * 6, GROUND - 30 + fl * 6);
        ctx.lineTo(x - 30 + fl * 6, GROUND - 6); ctx.quadraticCurveTo(x - 10, hy + 50, x - 2, hy + 18 + spread);
        ctx.fill();
      }
      fire(GROUND - 22, x - 20, 40, E.BREATH - 14, col, true);
      ctx.fillStyle = 'rgba(255,170,60,.12)'; ctx.fillRect(x - E.BREATH - 10, GROUND - 70, E.BREATH + 20, 70);
    }
    ctx.restore();
  }
  // the demon halfway through: tall (no single jump clears it), wings spread, claws up, standing its ground. Its box is
  // the physics' (x to x + o.w, o.h tall); the wings and horns reach past it, but only the box counts
  var DEMONS = [
    { skin: '#b91c1c', dark: '#450a0a', belly: '#7f1d1d', wing: '#3f0d0d', horn: '#e7e5e4', eye: '#fde047', fire: 0 },
    { skin: '#6d28d9', dark: '#1e0b3a', belly: '#4c1d95', wing: '#1e1b4b', horn: '#f5d0fe', eye: '#4ade80', fire: 3 },
    { skin: '#27272a', dark: '#09090b', belly: '#3f3f46', wing: '#18181b', horn: '#fca5a5', eye: '#f97316', fire: 2 }];
  function demon(o, x, t) {
    var d = DEMONS[(o.style || 0) % DEMONS.length], col = FIRES[d.fire], w = o.w, top = GROUND - o.h;
    var br = Math.sin(clock * 2.2) * 2, flap = Math.sin(clock * 2.6) * 0.1, cx = x + w / 2;
    var dazed = R && R.bounced && R.t - (R.bouncedAt || 0) < 3;
    // the fire at its feet
    for (var fl = 0; fl < 7; fl++) {
      var fx = x - 14 + fl * (w + 28) / 6, fh = 22 + 14 * Math.abs(Math.sin(clock * 9 + fl * 1.7));
      ctx.fillStyle = col[fl % 2]; ctx.globalAlpha = 0.85;
      ctx.beginPath(); ctx.moveTo(fx - 9, GROUND); ctx.quadraticCurveTo(fx - 6, GROUND - fh * 0.6, fx, GROUND - fh); ctx.quadraticCurveTo(fx + 6, GROUND - fh * 0.6, fx + 9, GROUND); ctx.fill();
    }
    ctx.globalAlpha = 1;
    var gl = ctx.createRadialGradient(cx, GROUND - 60, 10, cx, GROUND - 60, 170);
    gl.addColorStop(0, 'rgba(239,68,68,.25)'); gl.addColorStop(1, 'rgba(239,68,68,0)');
    if (!SOLO) { ctx.fillStyle = gl; ctx.fillRect(cx - 170, GROUND - 230, 340, 240); }      // not round its picture on the start screen
    // the wings, spread behind
    [-1, 1].forEach(function (side) {
      ctx.save(); ctx.translate(cx + side * 22, top + 46 + br); ctx.scale(side, 1); ctx.rotate(-0.2 - flap);
      ctx.fillStyle = d.wing; ctx.strokeStyle = d.dark; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(40, -62); ctx.lineTo(96, -48); ctx.quadraticCurveTo(82, -20, 98, 6);
      ctx.quadraticCurveTo(72, -2, 66, 22); ctx.quadraticCurveTo(46, 8, 34, 34); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(4, -4); ctx.lineTo(40, -62); ctx.moveTo(30, -26); ctx.lineTo(96, -48); ctx.moveTo(30, -12); ctx.lineTo(98, 6); ctx.stroke();
      ctx.restore();
    });
    ctx.save(); ctx.translate(0, br);
    // legs, goat-like, and hooves
    ctx.fillStyle = d.dark;
    [x + 16, x + w - 38].forEach(function (lx) {
      ctx.beginPath(); ctx.moveTo(lx, GROUND - 66); ctx.lineTo(lx + 22, GROUND - 66); ctx.lineTo(lx + 18, GROUND - 30); ctx.lineTo(lx + 22, GROUND - br); ctx.lineTo(lx + 2, GROUND - br); ctx.lineTo(lx + 6, GROUND - 30); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#0c0a09'; ctx.fillRect(lx, GROUND - br - 8, 24, 8); ctx.fillStyle = d.dark;
    });
    // the body: broad shoulders down to the waist, a loincloth
    ctx.fillStyle = d.skin; ctx.strokeStyle = d.dark; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x - 4, top + 44); ctx.quadraticCurveTo(cx, top + 30, x + w + 4, top + 44);
    ctx.lineTo(x + w - 12, GROUND - 62); ctx.lineTo(x + 12, GROUND - 62); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = d.belly;
    for (var ab = 0; ab < 3; ab++) { ctx.fillRect(cx - 14, top + 78 + ab * 16, 12, 12); ctx.fillRect(cx + 2, top + 78 + ab * 16, 12, 12); }
    ctx.fillStyle = '#292524'; ctx.beginPath(); ctx.moveTo(x + 10, GROUND - 66); ctx.lineTo(x + w - 10, GROUND - 66); ctx.lineTo(cx + 16, GROUND - 38); ctx.lineTo(cx - 16, GROUND - 38); ctx.closePath(); ctx.fill();
    // arms up, claws out (the near one reaching for the hero)
    var reach = Math.sin(clock * 3) * 0.25;
    [[x + 2, -1, 0.5 + reach], [x + w - 2, 1, 0.35 - reach]].forEach(function (a) {
      ctx.save(); ctx.translate(a[0], top + 52); ctx.rotate(a[1] * a[2]);
      ctx.fillStyle = d.skin; ctx.strokeStyle = d.dark; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(a[1] * 8, -22, 11, 28, 0, 0, 6.283); ctx.fill(); ctx.stroke();
      ctx.fillStyle = d.horn;
      for (var c = 0; c < 3; c++) { ctx.beginPath(); ctx.moveTo(a[1] * 8 - 8 + c * 8, -46); ctx.lineTo(a[1] * 8 - 6 + c * 8 + a[1] * 3, -60); ctx.lineTo(a[1] * 8 - 2 + c * 8, -46); ctx.fill(); }
      ctx.restore();
    });
    // the head, horns curling up and out
    var hy = top + 22;
    ctx.fillStyle = d.horn;
    [-1, 1].forEach(function (side) {
      ctx.beginPath(); ctx.moveTo(cx + side * 10, hy - 10); ctx.quadraticCurveTo(cx + side * 36, hy - 18, cx + side * 34, hy - 44);
      ctx.quadraticCurveTo(cx + side * 26, hy - 24, cx + side * 6, hy - 2); ctx.closePath(); ctx.fill();
    });
    ctx.fillStyle = d.skin; ctx.strokeStyle = d.dark; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(cx - 18, hy - 12); ctx.lineTo(cx + 18, hy - 12); ctx.lineTo(cx + 16, hy + 10); ctx.lineTo(cx, hy + 22); ctx.lineTo(cx - 16, hy + 10); ctx.closePath(); ctx.fill(); ctx.stroke();
    if (dazed) {
      ctx.fillStyle = '#fde047'; ctx.font = '700 16px ' + FONT; ctx.textAlign = 'center';
      for (var st = 0; st < 3; st++) { var an = clock * 5 + st * 2.1; ctx.fillText('*', cx + Math.cos(an) * 26, hy - 20 + Math.sin(an) * 7); }
      ctx.strokeStyle = d.dark; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(cx - 12, hy - 3); ctx.lineTo(cx - 4, hy + 3); ctx.moveTo(cx - 12, hy + 3); ctx.lineTo(cx - 4, hy - 3);
      ctx.moveTo(cx + 4, hy - 3); ctx.lineTo(cx + 12, hy + 3); ctx.moveTo(cx + 4, hy + 3); ctx.lineTo(cx + 12, hy - 3); ctx.stroke();
    } else {
      ctx.fillStyle = d.eye; ctx.shadowColor = d.eye; ctx.shadowBlur = 12;
      ctx.beginPath(); ctx.moveTo(cx - 13, hy - 4); ctx.lineTo(cx - 3, hy); ctx.lineTo(cx - 12, hy + 2); ctx.fill();
      ctx.beginPath(); ctx.moveTo(cx + 13, hy - 4); ctx.lineTo(cx + 3, hy); ctx.lineTo(cx + 12, hy + 2); ctx.fill();
      ctx.shadowBlur = 0;
    }
    ctx.fillStyle = '#0c0a09'; ctx.fillRect(cx - 9, hy + 8, 18, 6);
    ctx.fillStyle = '#fafaf9';
    ctx.beginPath(); ctx.moveTo(cx - 8, hy + 8); ctx.lineTo(cx - 5, hy + 15); ctx.lineTo(cx - 3, hy + 8); ctx.moveTo(cx + 3, hy + 8); ctx.lineTo(cx + 5, hy + 15); ctx.lineTo(cx + 8, hy + 8); ctx.fill();
    ctx.restore();
  }
  // a sack of gold, glinting: worth 15, and always somewhere it's a risk to grab
  function bag(x, y) {
    y += Math.sin(clock * 3 + x) * 2;
    var g = ctx.createRadialGradient(x, y, 2, x, y, 30);
    g.addColorStop(0, 'rgba(250,204,21,.45)'); g.addColorStop(1, 'rgba(250,204,21,0)');
    ctx.fillStyle = g; ctx.fillRect(x - 30, y - 30, 60, 60);
    ctx.fillStyle = '#a16207'; ctx.strokeStyle = '#422006'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x - 5, y - 8); ctx.quadraticCurveTo(x - 15, y - 2, x - 12, y + 8); ctx.quadraticCurveTo(x, y + 14, x + 12, y + 8);
    ctx.quadraticCurveTo(x + 15, y - 2, x + 5, y - 8); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.ellipse(x, y - 10, 7, 3, 0, 0, 6.283); ctx.fill();
    ctx.fillStyle = '#422006'; ctx.fillRect(x - 6, y - 8, 12, 2);
    ctx.fillStyle = '#fde68a'; ctx.font = '700 9px ' + FONT; ctx.textAlign = 'center'; ctx.fillText('15', x, y + 6);
    var tw = (Math.sin(clock * 5 + x) + 1) / 2;
    ctx.fillStyle = 'rgba(255,255,255,' + tw + ')';
    ctx.beginPath(); ctx.moveTo(x + 9, y - 16); ctx.lineTo(x + 10.5, y - 12.5); ctx.lineTo(x + 14, y - 11); ctx.lineTo(x + 10.5, y - 9.5);
    ctx.lineTo(x + 9, y - 6); ctx.lineTo(x + 7.5, y - 9.5); ctx.lineTo(x + 4, y - 11); ctx.lineTo(x + 7.5, y - 12.5); ctx.closePath(); ctx.fill();
  }
  // the high road: a stone walkway hung on chains from the vault
  function shelf(o, x) {
    var y = o.top;
    ctx.strokeStyle = '#71717a'; ctx.lineWidth = 2;
    [x + 14, x + o.w - 14].forEach(function (chx) {
      for (var ly = y - 6; ly > -OFF - TOPX - 10; ly -= 9) { ctx.beginPath(); ctx.ellipse(chx, ly, 2.5, 4.5, 0, 0, 6.283); ctx.stroke(); }
    });
    ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(x + 4, y + 14, o.w - 8, 6);
    ctx.fillStyle = P.stone; ctx.fillRect(x, y, o.w, 14);
    ctx.fillStyle = P.stoneLight; ctx.fillRect(x, y, o.w, 4);
    ctx.fillStyle = P.mortar; for (var sx = x + 36; sx < x + o.w - 6; sx += 42) ctx.fillRect(sx, y + 4, 2, 10);
    ctx.fillStyle = P.moss; ctx.fillRect(x + 10, y, 18, 2); ctx.fillRect(x + o.w - 40, y, 12, 2);
    ctx.fillStyle = '#3f3f46'; ctx.fillRect(x + 8, y + 14, 12, 4); ctx.fillRect(x + o.w - 20, y + 14, 12, 4);
  }
  function bow(h, drawn) {
    // the bow in the forward hand: a curve, its string pulled back when aiming
    var bx = drawn ? h.x + 18 : h.x + 3, by = drawn ? h.y - 2 : h.y;
    ctx.strokeStyle = '#a16207'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(bx - 2, by - 14); ctx.quadraticCurveTo(bx + 9, by, bx - 2, by + 14); ctx.stroke();
    ctx.strokeStyle = '#e7e5e4'; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(bx - 2, by - 14); ctx.lineTo(drawn ? h.x : bx - 2, drawn ? h.y : by); ctx.lineTo(bx - 2, by + 14); ctx.stroke();
    if (drawn) seg(h.x, h.y, bx + 8, by, 1.5, '#d6d3d1');
  }

  // the troll a quarter of the way: squat and broad, tusks, a club it brings down every few seconds, and the shockwave
  // that rolls along the floor from it. Its box is the physics' (x to x + o.w, o.h tall)
  var TROLLS = [{ skin: '#6b8e4e', dark: '#2f4a1f', belly: '#8fae6a', cloth: '#5b3a1d', club: '#6b4423' },
                { skin: '#8a8f96', dark: '#3f444b', belly: '#a8adb3', cloth: '#3f3a36', club: '#57534e' },
                { skin: '#8a6a45', dark: '#3d2a16', belly: '#a8875a', cloth: '#7f1d1d', club: '#44291a' }];
  function troll(o, x, t) {
    var d = TROLLS[(o.style || 0) % TROLLS.length], w = o.w, top = GROUND - o.h, cx = x + w / 2;
    // the club: up and back, then down (a slam every o.every from o.t0, when a wave leaves)
    var u = t < o.t0 ? 0.5 : ((t - o.t0) % o.every) / o.every, swing = u < 0.12 ? 1 - u / 0.12 : Math.min(1, (u - 0.12) / 0.7);
    var br = Math.sin(clock * 2) * 1.5;
    // the waves it sent, rolling at the hero: a hump of earth and stones
    E.trollWaves(o, t).forEach(function (wx) {
      var sx = x + (wx - o.x);
      ctx.fillStyle = 'rgba(120,98,70,.9)';
      ctx.beginPath(); ctx.moveTo(sx - 20, GROUND); ctx.quadraticCurveTo(sx - 8, GROUND - 26, sx, GROUND - 22); ctx.quadraticCurveTo(sx + 10, GROUND - 18, sx + 20, GROUND); ctx.fill();
      ctx.fillStyle = '#57534e';
      for (var r = 0; r < 4; r++) { ctx.fillRect(sx - 14 + r * 8, GROUND - 26 - 10 * Math.abs(Math.sin(clock * 14 + r * 2 + wx)), 4, 4); }
      ctx.fillStyle = 'rgba(214,211,209,.25)'; ctx.beginPath(); ctx.ellipse(sx + 12, GROUND - 6, 20, 6, 0, 0, 6.283); ctx.fill();
    });
    ctx.save(); ctx.translate(0, br);
    // legs, stumpy, and big feet
    ctx.fillStyle = d.dark;
    ctx.fillRect(x + 8, GROUND - 30, 22, 30 - br); ctx.fillRect(x + w - 30, GROUND - 30, 22, 30 - br);
    ctx.fillStyle = d.skin; ctx.fillRect(x + 2, GROUND - 10 - br, 32, 10); ctx.fillRect(x + w - 34, GROUND - 10 - br, 32, 10);
    // the body: a great round belly, a loincloth
    ctx.fillStyle = d.skin; ctx.strokeStyle = d.dark; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(cx, GROUND - 52, w / 2 + 6, 40, 0, 0, 6.283); ctx.fill(); ctx.stroke();
    ctx.fillStyle = d.belly; ctx.beginPath(); ctx.ellipse(cx - 4, GROUND - 46, w / 2 - 12, 26, 0, 0, 6.283); ctx.fill();
    ctx.fillStyle = d.cloth; ctx.beginPath(); ctx.moveTo(x + 4, GROUND - 30); ctx.lineTo(x + w - 4, GROUND - 30); ctx.lineTo(cx + 14, GROUND - 12); ctx.lineTo(cx - 6, GROUND - 18); ctx.lineTo(cx - 18, GROUND - 10); ctx.closePath(); ctx.fill();
    // the head, sunk between the shoulders: a heavy brow, small red eyes, tusks
    var hy = top + 18;
    ctx.fillStyle = d.skin; ctx.beginPath(); ctx.ellipse(cx - 6, hy, 22, 18, 0, 0, 6.283); ctx.fill(); ctx.stroke();
    ctx.fillStyle = d.dark; ctx.fillRect(cx - 26, hy - 10, 36, 7);
    ctx.fillStyle = '#ef4444'; ctx.fillRect(cx - 20, hy - 3, 5, 4); ctx.fillRect(cx - 8, hy - 3, 5, 4);
    ctx.fillStyle = '#fef3c7';
    ctx.beginPath(); ctx.moveTo(cx - 20, hy + 8); ctx.lineTo(cx - 17, hy - 2); ctx.lineTo(cx - 14, hy + 8); ctx.fill();
    ctx.beginPath(); ctx.moveTo(cx - 4, hy + 8); ctx.lineTo(cx - 1, hy - 2); ctx.lineTo(cx + 2, hy + 8); ctx.fill();
    ctx.fillStyle = d.dark; ctx.fillRect(cx - 18, hy + 6, 20, 3);
    // the arm with the club: raised up and back (swing 1), brought down in front (swing 0)
    var ang = -2.4 * swing + 0.25;
    ctx.save(); ctx.translate(x + 10, GROUND - 74); ctx.rotate(ang);
    ctx.fillStyle = d.skin; ctx.fillRect(-7, 0, 14, 34);
    ctx.fillStyle = d.club; ctx.beginPath(); ctx.moveTo(-5, 30); ctx.lineTo(5, 30); ctx.lineTo(12, 78); ctx.quadraticCurveTo(0, 90, -12, 78); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#a8a29e'; [[-8, 62], [8, 60], [0, 74]].forEach(function (p) { ctx.beginPath(); ctx.moveTo(p[0] - 3, p[1]); ctx.lineTo(p[0] + (p[0] < 0 ? -6 : p[0] > 0 ? 6 : 0), p[1] + 2); ctx.lineTo(p[0] + 3, p[1] + 4); ctx.fill(); });
    ctx.restore();
    // the other arm, hanging, knuckles to the floor
    ctx.fillStyle = d.skin; ctx.save(); ctx.translate(x + w - 6, GROUND - 76); ctx.rotate(-0.35); ctx.fillRect(-7, 0, 14, 44); ctx.beginPath(); ctx.arc(0, 46, 9, 0, 6.283); ctx.fill(); ctx.restore();
    ctx.restore();
    // dust where the club came down, just after a slam
    if (t >= o.t0 && u < 0.18) {
      ctx.fillStyle = 'rgba(214,211,209,' + (0.5 * (1 - u / 0.18)) + ')';
      ctx.beginPath(); ctx.ellipse(x - 30, GROUND - 8, 34 + 60 * u, 10, 0, 0, 6.283); ctx.fill();
    }
  }
  // the lich three quarters of the way: a crowned skeleton in a tattered robe, floating and bobbing, a staff with a
  // glowing orb, its shadow on the floor. Its box is the physics' (x to x + o.w, o.h tall, its feet at lichBottom)
  var LICHES = [{ robe: '#1e1b4b', trim: '#4c1d95', fire: 2 }, { robe: '#111827', trim: '#065f46', fire: 2 }, { robe: '#3b0764', trim: '#86198f', fire: 3 }];
  function lich(o, x, t) {
    var d = LICHES[(o.style || 0) % LICHES.length], col = FIRES[d.fire], w = o.w, bot = E.lichBottom(o, t), top = bot - o.h, cx = x + w / 2;
    var hgt = (GROUND - bot) / 150;
    // its shadow, smaller the higher it floats
    ctx.fillStyle = 'rgba(0,0,0,' + (0.45 - 0.25 * hgt) + ')'; ctx.beginPath(); ctx.ellipse(cx, GROUND - 2, 40 - 16 * hgt, 7, 0, 0, 6.283); ctx.fill();
    // a glow around it
    var gl = ctx.createRadialGradient(cx, top + 40, 6, cx, top + 40, 120);
    gl.addColorStop(0, 'rgba(74,222,128,.22)'); gl.addColorStop(1, 'rgba(74,222,128,0)');
    ctx.fillStyle = gl; ctx.fillRect(cx - 120, top - 80, 240, 240);
    // the robe, tattered at the hem, waving
    ctx.fillStyle = d.robe; ctx.strokeStyle = d.trim; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(cx - 16, top + 26);
    ctx.quadraticCurveTo(x - 6, top + 50, x - 4, bot - 6);
    for (var tt = 0; tt <= 6; tt++) { var tx = x - 4 + tt * (w + 8) / 6; ctx.lineTo(tx, bot + (tt % 2 ? -10 : 8) + 4 * Math.sin(clock * 6 + tt)); }
    ctx.quadraticCurveTo(x + w + 6, top + 50, cx + 16, top + 26); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = d.trim; ctx.fillRect(cx - 3, top + 34, 6, bot - top - 44);
    // the hood and the skull in it, eyes burning, a crown
    ctx.fillStyle = d.robe; ctx.beginPath(); ctx.arc(cx, top + 18, 22, Math.PI, 0); ctx.lineTo(cx + 20, top + 34); ctx.lineTo(cx - 20, top + 34); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#e7e5e4'; ctx.beginPath(); ctx.arc(cx - 2, top + 20, 12, 0, 6.283); ctx.fill(); ctx.fillRect(cx - 9, top + 26, 14, 8);
    ctx.save(); ctx.shadowColor = col[1]; ctx.shadowBlur = 10; ctx.fillStyle = col[2];
    ctx.beginPath(); ctx.arc(cx - 7, top + 19, 3, 0, 6.283); ctx.arc(cx + 3, top + 19, 3, 0, 6.283); ctx.fill(); ctx.restore();
    ctx.fillStyle = '#0c0a09'; for (var tooth = 0; tooth < 4; tooth++) ctx.fillRect(cx - 8 + tooth * 3.5, top + 30, 1.5, 4);
    ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.moveTo(cx - 13, top + 6); ctx.lineTo(cx - 13, top - 6); ctx.lineTo(cx - 7, top); ctx.lineTo(cx - 2, top - 9); ctx.lineTo(cx + 3, top); ctx.lineTo(cx + 9, top - 6); ctx.lineTo(cx + 9, top + 6); ctx.closePath(); ctx.fill();
    // the bony hand out front with the staff, its orb aglow
    var sx = x - 10, sy = top + 46;
    ctx.strokeStyle = '#44403c'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(sx, sy - 34); ctx.lineTo(sx + 4, bot + 6); ctx.stroke();
    ctx.fillStyle = '#e7e5e4'; ctx.fillRect(sx - 4, sy - 4, 10, 8);
    ctx.save(); ctx.shadowColor = col[1]; ctx.shadowBlur = 18;
    ctx.fillStyle = col[1]; ctx.beginPath(); ctx.arc(sx, sy - 40, 8 + Math.sin(clock * 5), 0, 6.283); ctx.fill();
    ctx.fillStyle = col[2]; ctx.beginPath(); ctx.arc(sx - 2, sy - 42, 3.5, 0, 6.283); ctx.fill();
    ctx.restore();
    // wisps rising off it
    for (var wp = 0; wp < 4; wp++) {
      var ph = (clock * 0.8 + wp / 4) % 1;
      ctx.fillStyle = 'rgba(134,239,172,' + (0.5 * (1 - ph)) + ')';
      ctx.beginPath(); ctx.arc(x + 8 + wp * 18 + 6 * Math.sin(clock * 3 + wp), bot - ph * (o.h + 30), 3, 0, 6.283); ctx.fill();
    }
  }

  /* ---------- sound: made on the spot with Web Audio (no files), a volume and a mute kept in localStorage ---------- */
  var SND = (function () {
    var ac = null, master = null, noiseBuf = null, KEY = KP + '-sound', vol = 0.7, muted = false;
    try { var st = JSON.parse(localStorage.getItem(KEY)); if (st) { vol = Math.min(1, Math.max(0, +st.vol || 0)); muted = !!st.muted; } } catch (err) {}
    function keep() { try { localStorage.setItem(KEY, JSON.stringify({ vol: vol, muted: muted })); } catch (err) {} }
    function level() { return muted ? 0 : vol * vol * 0.9; }                   // squared: the slider feels even to the ear
    // the browser lets sound start only after a tap or a key: the first one wakes it
    function wake() {
      if (!ac) {
        var A = window.AudioContext || window.webkitAudioContext;
        if (!A) return null;
        try { ac = new A(); } catch (err) { return null; }
        master = ac.createGain(); master.gain.value = level();
        var comp = ac.createDynamicsCompressor(); master.connect(comp); comp.connect(ac.destination);
        noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
        var d = noiseBuf.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        // a hum far too low and quiet to hear, always on: a phone puts its sound to sleep between sounds, and waking it
        // for every jump stalls the picture for a moment
        try {
          var hum = ac.createOscillator(), hg = ac.createGain();
          hum.frequency.value = 30; hg.gain.value = 0.00005; hum.connect(hg); hg.connect(ac.destination); hum.start();
        } catch (err) {}
      }
      if (ac.state === 'suspended') ac.resume();
      return ac;
    }
    function env(g, t, v, a, dur) {
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + a);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    }
    // a note: type, from f0 to f1 (Hz) over dur, at v, starting `at` seconds from now
    function tone(type, f0, f1, dur, v, at, attack, wob) {
      var t = ac.currentTime + (at || 0), o = ac.createOscillator(), g = ac.createGain();
      o.type = type; o.frequency.setValueAtTime(f0, t);
      if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
      if (wob) {                                                     // a wobble: a slow vibrato, wob Hz deep
        var lfo = ac.createOscillator(), lg = ac.createGain();
        lfo.frequency.value = 5.5; lg.gain.value = wob; lfo.connect(lg); lg.connect(o.frequency); lfo.start(t); lfo.stop(t + dur + 0.02);
      }
      env(g, t, v, attack || 0.008, dur); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
    }
    // a hiss through a filter swept from q0 to q1 (Hz)
    function hiss(kind, q0, q1, dur, v, at, attack) {
      var t = ac.currentTime + (at || 0), n = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
      n.buffer = noiseBuf; n.loop = true; f.type = kind; f.frequency.setValueAtTime(q0, t);
      if (q1 && q1 !== q0) f.frequency.exponentialRampToValueAtTime(q1, t + dur);
      env(g, t, v, attack || 0.005, dur); n.connect(f); f.connect(g); g.connect(master); n.start(t); n.stop(t + dur + 0.02);
    }
    function notes(type, list, gap, dur, v) { list.forEach(function (f, i) { tone(type, f, f, dur, v, i * gap); }); }
    var SOUNDS = {
      jump: function () { tone('square', 280, 520, 0.12, 0.08); },
      air: function () { tone('triangle', 520, 1040, 0.16, 0.12); hiss('bandpass', 1200, 3000, 0.16, 0.05); },
      land: function () { hiss('lowpass', 500, 200, 0.07, 0.07); },
      coin: function () { tone('square', 988, 988, 0.05, 0.05); tone('square', 1319, 1319, 0.14, 0.05, 0.05); },
      bag: function () { notes('triangle', [784, 988, 1175, 1568, 1976], 0.055, 0.14, 0.13); hiss('highpass', 6000, 9000, 0.4, 0.04, 0.05); },
      power: function () { notes('square', [523, 659, 784, 1047, 1319], 0.06, 0.12, 0.06); },
      chest: function () { notes('triangle', [523, 659, 784, 1047], 0.07, 0.2, 0.13); hiss('highpass', 5000, 9000, 0.5, 0.04, 0.2); },
      stomp: function () { tone('square', 220, 70, 0.14, 0.12); hiss('lowpass', 900, 200, 0.1, 0.12); },
      crash: function () { hiss('lowpass', 2400, 300, 0.4, 0.25); tone('sine', 120, 50, 0.25, 0.2); },
      hit: function () { tone('sawtooth', 240, 80, 0.28, 0.14); hiss('lowpass', 1500, 300, 0.2, 0.15); },
      block: function () { tone('square', 1250, 1150, 0.3, 0.05); tone('triangle', 1870, 1800, 0.35, 0.08); hiss('highpass', 4000, 4000, 0.08, 0.08); },
      smite: function () { notes('triangle', [1047, 1319, 1568], 0.04, 0.25, 0.08); },
      fall: function () { tone('triangle', 700, 90, 0.7, 0.14); },
      mile: function () { tone('sine', 880, 880, 0.25, 0.1); tone('sine', 1320, 1320, 0.4, 0.1, 0.12); },
      down: function () { notes('triangle', [392, 330, 262, 196], 0.2, 0.3, 0.14); },
      devour: function () { tone('sawtooth', 70, 32, 2.2, 0.14, 0, 0.6); tone('sine', 220, 45, 0.5, 0.18, 0.15); hiss('lowpass', 500, 90, 2.2, 0.16, 0, 0.8); },
      win: function () { notes('square', [523, 659, 784], 0.12, 0.14, 0.07); notes('triangle', [1047, 1047], 0.2, 0.6, 0.12); tone('triangle', 784, 784, 0.7, 0.08, 0.36); tone('triangle', 659, 659, 0.7, 0.08, 0.36); },
      arrow: function () { tone('triangle', 900, 300, 0.09, 0.08); hiss('bandpass', 2500, 1200, 0.12, 0.04); },
      roar: function () { tone('sawtooth', 95, 50, 1.1, 0.16); tone('sawtooth', 101, 56, 1.1, 0.12); hiss('lowpass', 700, 150, 1.1, 0.22, 0, 0.12); },
      breath: function () { hiss('bandpass', 400, 900, 0.65, 0.22, 0, 0.06); hiss('lowpass', 300, 200, 0.65, 0.12, 0, 0.06); },
      slay: function () { tone('sawtooth', 160, 40, 0.9, 0.16); hiss('lowpass', 1600, 100, 0.9, 0.25); notes('triangle', [523, 659, 784, 1047, 1319, 1568], 0.07, 0.22, 0.1); },
      far: function () { tone('sawtooth', 82, 44, 1.4, 0.05); tone('sawtooth', 87, 47, 1.4, 0.04); hiss('lowpass', 500, 120, 1.4, 0.07, 0, 0.2); },
      squeak: function () { tone('triangle', 3200, 2500, 0.06, 0.02); tone('triangle', 3500, 2900, 0.05, 0.015, 0.09); },
      growl: function () { tone('sawtooth', 70, 38, 1.4, 0.18); tone('square', 74, 41, 1.4, 0.08); hiss('lowpass', 500, 120, 1.4, 0.2, 0, 0.2); },
      // each monster's voice, the first time it's on the screen in a run (spot())
      rattle: function () { [0, 0.05, 0.11, 0.15, 0.22, 0.27].forEach(function (a, i) { hiss('bandpass', 2600 + 500 * (i % 3), 2000, 0.035, 0.12, a); tone('square', 900 + 140 * (i % 2), 700, 0.03, 0.025, a); }); },
      groan: function () { tone('sawtooth', 118, 82, 1.1, 0.09, 0, 0.25, 4); tone('sawtooth', 123, 85, 1.1, 0.06, 0, 0.3, 5); hiss('lowpass', 420, 180, 1.1, 0.07, 0, 0.3); },
      grunt: function () { tone('sawtooth', 170, 95, 0.32, 0.12, 0, 0.03); tone('square', 85, 50, 0.32, 0.06, 0, 0.03); hiss('lowpass', 900, 300, 0.25, 0.1, 0, 0.02);
                           tone('sawtooth', 150, 90, 0.22, 0.09, 0.4, 0.02); hiss('lowpass', 800, 250, 0.2, 0.08, 0.4); },
      moan: function () { hiss('bandpass', 700, 260, 1.3, 0.2, 0, 0.4); tone('sine', 190, 140, 1.3, 0.06, 0, 0.4, 3); },
      cackle: function () { [0, 0.09, 0.18, 0.27, 0.38].forEach(function (a, i) { tone('square', 1050 - 60 * i, 640 - 40 * i, 0.07, 0.035, a); hiss('bandpass', 2400, 1500, 0.06, 0.04, a); }); },
      rattlebow: function () { [0, 0.06, 0.13, 0.18].forEach(function (a, i) { hiss('bandpass', 2800 + 400 * (i % 2), 2100, 0.035, 0.11, a); }); tone('triangle', 260, 330, 0.35, 0.05, 0.28, 0.1); },
      whisper: function () { hiss('highpass', 3500, 6500, 0.9, 0.08, 0, 0.3); tone('sine', 1320, 1240, 0.9, 0.025, 0.1, 0.3, 12); tone('sine', 1980, 1860, 0.8, 0.015, 0.2, 0.3, 14); },
      clank: function () { [0, 0.16].forEach(function (a) { tone('square', 1250, 1150, 0.22, 0.04, a); tone('triangle', 1870, 1800, 0.25, 0.06, a); hiss('highpass', 4000, 4000, 0.06, 0.08, a); });
                           hiss('lowpass', 300, 120, 0.5, 0.12, 0.05, 0.05); },
      warcry: function () { tone('sawtooth', 210, 300, 0.45, 0.1, 0, 0.05, 6); tone('sawtooth', 215, 305, 0.45, 0.06, 0, 0.05, 7); tone('square', 1250, 1150, 0.2, 0.035, 0.5); tone('triangle', 1870, 1800, 0.22, 0.05, 0.5); },
      bellow: function () { hiss('bandpass', 900, 700, 0.14, 0.14, 0, 0.01); hiss('bandpass', 900, 700, 0.14, 0.14, 0.18, 0.01);
                            tone('sawtooth', 95, 62, 1.0, 0.15, 0.35, 0.08, 3); tone('square', 48, 36, 1.0, 0.08, 0.35, 0.08); hiss('lowpass', 500, 140, 1.0, 0.16, 0.35, 0.1); },
      squelch: function () { tone('sine', 320, 110, 0.16, 0.12); hiss('lowpass', 900, 250, 0.14, 0.1); tone('sine', 260, 90, 0.14, 0.09, 0.2); hiss('lowpass', 700, 200, 0.12, 0.08, 0.2); },
      boing: function () { tone('sine', 180, 620, 0.22, 0.12, 0, 0.01, 30); tone('triangle', 360, 1240, 0.22, 0.04, 0, 0.01, 60); },
      screech: function () { [0, 0.1, 0.2].forEach(function (a) { tone('triangle', 4300, 3500, 0.06, 0.03, a); tone('sine', 6200, 5400, 0.05, 0.012, a); }); hiss('highpass', 7000, 9000, 0.3, 0.02); },
      ghost: function () { tone('sine', 420, 300, 1.3, 0.08, 0, 0.35, 9); tone('sine', 426, 306, 1.3, 0.05, 0.05, 0.35, 11); hiss('bandpass', 500, 300, 1.3, 0.05, 0, 0.4); },
      skull: function () { hiss('bandpass', 500, 1600, 0.45, 0.16, 0, 0.08); [0.25, 0.33, 0.41].forEach(function (a, i) { tone('square', 820 - 70 * i, 520, 0.06, 0.03, a); }); },
      trollroar: function () { hiss('lowpass', 300, 90, 0.25, 0.3, 0, 0.01); tone('sine', 70, 40, 0.3, 0.2);
                               tone('sawtooth', 88, 52, 1.2, 0.14, 0.25, 0.1, 4); tone('square', 44, 30, 1.2, 0.07, 0.25, 0.1); hiss('lowpass', 600, 150, 1.2, 0.16, 0.25, 0.15); },
      slam: function () { tone('sine', 95, 38, 0.35, 0.22); hiss('lowpass', 700, 90, 0.4, 0.28, 0, 0.004); hiss('bandpass', 2400, 900, 0.12, 0.08, 0.02); },
      lich: function () { [330, 392, 466].forEach(function (fq, i) { tone('sine', fq, fq * 0.94, 1.6, 0.04, i * 0.08, 0.5, 6); });
                          hiss('highpass', 3000, 6000, 1.4, 0.06, 0, 0.5);
                          [0.9, 1.0, 1.1, 1.22].forEach(function (a, i) { tone('square', 620 - 50 * i, 400, 0.08, 0.025, a); }); },
      over: function () { notes('square', [659, 784, 988, 1319], 0.06, 0.14, 0.06); },
      start: function () { tone('triangle', 440, 440, 0.08, 0.08); tone('triangle', 660, 660, 0.14, 0.08, 0.08); }
    };
    var lastAt = {};
    function play(name) {
      if (muted || !vol || !ac || ac.state !== 'running' || !SOUNDS[name]) return;
      var now = ac.currentTime;
      if (lastAt[name] && now - lastAt[name] < 0.035) return;               // two of the same at once just get louder
      lastAt[name] = now;
      try { SOUNDS[name](); } catch (err) {}
    }
    function set(v, m) {
      if (v != null) vol = Math.min(1, Math.max(0, v));
      if (m != null) muted = m;
      if (master) master.gain.setTargetAtTime(level(), ac.currentTime, 0.02);
      keep();
    }
    return { wake: wake, play: play, set: set, vol: function () { return vol; }, muted: function () { return muted || !vol; } };
  })();
  function sfx(name) { if (!seeking) SND.play(name); }

  /* ---------- the player's day ---------- */
  var day = { date: DAY, tries: 0, best: 0, won: false, wonTry: 0, gold: 0, hits: 0, mostGold: 0, runs: [] };
  try {
    var saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saving && saved && saved.date === DAY) day = saved;
  } catch (err) {}
  function save() { if (saving) try { localStorage.setItem(STORAGE_KEY, JSON.stringify(day)); } catch (err) {} }
  // where you went down today (died) and lost a heart and lived (hurt), each percent once, for your marks on the map;
  // a day kept before there were marks has its deaths in its runs
  if (!day.died) day.died = day.runs.filter(function (r, i, a) { return r < 100 && a.indexOf(r) === i; });
  if (!day.hurt) day.hurt = [];
  // each run's own hearts: the percent each one was lost at, in step with day.runs (a day kept before this has fewer)
  function keepLost() { (day.lost = day.lost || []).push(R.lost.slice()); }
  function markAt(list, p) { if (!REPLAY && list.indexOf(p) < 0) { list.push(p); save(); } }

  /* ---------- a run ---------- */
  var R = null, mode = 'ready', clock = 0, flashes = [], parts = [], shake = 0, modeAt = 0;
  // CHAIN: a run carried on from checkpoints is its tries, one after another: the presses of each try before this one
  // (src/rules.js plays them back the same way). Empty for a run from the start.
  var CHAIN = [], deadRun = null;                          // deadRun: the run that just went down (a replay watched after doesn't change it)
  function reset() {
    R = RULES.newRun(L);
    R.seen = 0; R.queued = false; R.auto = null; R.spin = 0; R.downT = 0; R.fin = null;
    R.presses = [];                                         // the frames a jump was pressed on: the run, for the server
    R.lost = [];                                            // the percent each heart was lost at (the toughest spots)
    flashes = []; parts = [];
  }
  reset();

  // a progress callout (mile) that arrives while another is still showing goes below it, so two never print over each other
  function say(text, x, y, kind) {
    if (kind === 'mile') flashes.forEach(function (f) { if (f.kind === 'mile') y += 58; });
    flashes.push({ text: text, x: x, y: y, t: 0, kind: kind || '' });
  }
  function burst(x, y, colors, n, power) {
    for (var i = 0; i < (n || 14); i++) {
      var a = Math.random() * 6.283, v = (power || 180) * (0.4 + Math.random());
      parts.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 80, t: 0, life: 0.5 + Math.random() * 0.5,
                   c: colors[i % colors.length], r: 2 + Math.random() * 2.5 });
    }
  }
  var STOMPS = ['BONK!', 'CRUNCH!', 'STOMP!', 'SMASH!', 'CLANK!'];
  // what the rules (src/rules.js) tell the page as a run goes: the words, the sounds, the sparks
  function listen(what, o, b) {
    var s = R.s;
    switch (what) {
      case 'hurt': hurt(o, b); break;
      case 'smite': smite(o); break;
      case 'block':
        sfx('block');
        say('BLOCKED!', PX, s.y - 80, 'gold');
        burst(PX, s.y - 50, ['#60a5fa', '#fff'], 16);
        break;
      case 'fall':
        sfx('fall');
        say('INTO THE PIT!', PX, GROUND - 60, 'red');
        break;
      case 'spring':
        sfx('boing'); o.boing = R.t;
        say('BOING!', PX + 30, s.y - 70, 'gold');
        break;
      case 'stomp':
        sfx('stomp');
        say(STOMPS[R.stomps % STOMPS.length], PX + 30, s.y - 70, 'gold');
        burst(PX, s.y, ['#facc15', '#fff', '#f97316'], 12);
        break;
      case 'planks':
        sfx('crash');
        say('CRASH!', o.x + o.w / 2 - L.scroll, GROUND - 90, 'gold');
        shake = 0.25;
        burst(o.x + o.w / 2 - L.scroll, GROUND - 48, ['#78350f', '#a16207', '#d6d3d1'], 18, 220);
        break;
      case 'pick':
        if (o.k === 'coin') { sfx('coin'); burst(o.x - L.scroll, o.y, ['#facc15', '#fff7cc'], 5, 90); break; }
        if (o.k === 'bag') { sfx('bag'); say('+15 GOLD!', PX, s.y - 80, 'gold'); burst(PX, s.y - 30, ['#facc15', '#fff', '#fde68a'], 26, 220); break; }
        sfx(o.p === 'chest' ? 'chest' : 'power');
        if (o.p === 'shield') { say('SHIELD!', PX, s.y - 80, 'gold'); }
        if (o.p === 'boots') { say('WINGED BOOTS!', PX, s.y - 80, 'gold'); }
        if (o.p === 'light') { say('HOLY LIGHT!', PX, s.y - 80, 'gold'); }
        if (o.p === 'chest') { say('+25 GOLD!', PX, s.y - 80, 'gold'); }
        burst(PX, s.y - 30, ['#facc15', '#fff', P.torch.main], 20, 200);
        break;
      case 'boss':
        R.boss = b ? 'burnt' : 'eaten';
        R.lastHit = b ? 'the dragon\'s fire' : 'the dragon'; R.fell = false;
        R.downT = 0.45; shake = 0.6;
        sfx('roar'); sfx('hit');
        say(b ? 'ROASTED!' : 'CHOMPED!', PX, -12, 'big red');
        burst(PX, s.y - 30, b ? ['#f97316', '#fde047', '#dc2626'] : ['#dc2626', '#fff'], 30, 240);
        break;
      case 'bounce':
        sfx('stomp'); shake = 0.3;
        say('OFF ITS HEAD!', PX + 30, s.y - 80, 'gold');
        burst(PX, s.y, ['#facc15', '#fff', '#dc2626'], 20, 220);
        break;
      case 'slay':
        shake = 0.5;
        sfx('slay');
        say('DRAGON SLAIN!', 0, -14, 'mile');
        say('+50 GOLD!', PX + 30, s.y - 80, 'gold');
        burst(PX, s.y, ['#facc15', '#fff', '#f97316', P.torch.main], 40, 300);
        break;
      case 'demonPast':
        sfx('over');
        say('HALFWAY! PAST THE DEMON!', 0, -14, 'mile');
        if (!R.demonHit) say('+10 GOLD!', PX, s.y - 80, 'gold');
        break;
      case 'miniPast':
        sfx('over');
        say(o.k === 'troll' ? 'PAST THE TROLL!' : 'PAST THE LICH!', 0, -14, 'mile');
        if (!(R.hitBy && R.hitBy[o.k])) say('+10 GOLD!', PX, s.y - 80, 'gold');
        break;
      case 'checkpoint':
        say('CHECKPOINT!', 0, -14, 'mile');
        break;
      case 'bossPast':
        sfx('over');
        say('OVER THE DRAGON!', 0, -14, 'mile'); say('+20 GOLD!', PX, s.y - 80, 'gold');
        break;
    }
  }
  function smite(o) {
    sfx('smite');
    say('SMITED!', PX + 30, R.s.y - 70, 'gold');
    burst(PX + 20, R.s.y - 30, ['#fff', '#fef9c3', '#facc15'], 14);
  }
  var WORDS = ['OUCH!', 'ARGH!', 'DEVOURED!'], KID_WORDS = ['OOF!', 'OUCH!', 'YIKES!'];
  /* ---------- the hero talks: a curse (in symbols) flies up from their head at every hit but the last ---------- */
  // Like a Boo! on Wrazzlin: it pops out a bit too big, settles, floats up and back (never ahead, where the next thing
  // comes from) and is gone after TALK_SECS. The kids' hero only says Ouch! and Oof!. Picked by the day and the frame of
  // the hit, so runs differ but a replay says just what the run did.
  var TALK = {
    hit: ['#@$%!', 'Son of a #&%@!', '@#$%&*!!', 'Holy $#!%!', 'Ffff\u2014!', 'Mother of @#%$!', 'Oh, for #$%&\'s sake!', 'Ouch!', 'Oof!'],
    kidhit: ['Ouch!', 'Oof!']
  };
  var TALK_SECS = 1.6;
  function talkPick(kind, n) {
    var list = TALK[kind], x = 2166136261, s = DAY + '|' + kind + '|' + n;
    for (var i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619) >>> 0;
    x ^= x >>> 16; x = Math.imul(x, 0x45d9f3b) >>> 0; x = (x ^ (x >>> 16)) >>> 0;     // stirred, so near dates don't pick alike
    return list[x % list.length];
  }
  function talk(kind, n) { if (R) R.talk = { kind: kind, text: talkPick(kind, n || 0), at: R.t }; }
  // the curse, drawn with the hero (world coordinates): it pops in big, settles, floats up and back, and fades
  var TALK_FONT = 'Impact, Haettenschweiler, "Arial Narrow Bold", "Arial Black", sans-serif';
  function talkPop() {
    if (!R || mode !== 'run') return;
    var tk = R.talk, age = tk ? R.t - tk.at : 99;
    if (!tk || age > TALK_SECS || age < 0) return;
    var k = age / TALK_SECS, size = 22;
    // pop: from small to a bit too big in the first 15%, then settle
    var sc = k < 0.15 ? 0.3 + 0.95 * (k / 0.15) : 1.25 - 0.25 * Math.min(1, (k - 0.15) / 0.2);
    var alpha = Math.min(1, k / 0.1) * Math.min(1, (1 - k) / 0.3);
    // a tilt and a drift back, the same every time for a line
    var h = 0; for (var i = 0; i < tk.text.length; i++) h = (h * 31 + tk.text.charCodeAt(i)) >>> 0;
    var tilt = ((h % 2) ? 1 : -1) * (4 + (h >>> 3) % 5) * Math.PI / 180, dx = -(8 + (h >>> 7) % 22) * k;
    ctx.save();
    ctx.font = '400 ' + size + 'px ' + TALK_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    // two lines at most, 180 wide
    var words = tk.text.split(' '), rows = [''];
    for (i = 0; i < words.length; i++) {
      var tryRow = rows[rows.length - 1] ? rows[rows.length - 1] + ' ' + words[i] : words[i];
      if (ctx.measureText(tryRow).width > 180 && rows[rows.length - 1] && rows.length < 2) rows.push(words[i]); else rows[rows.length - 1] = tryRow;
    }
    var w = 0; rows.forEach(function (r) { w = Math.max(w, ctx.measureText(r).width); });
    var lh = size + 2, th = rows.length * lh;
    // from just above the head, a little behind it, up about 70; kept on the screen
    var headX = PX - 2, headY = R.s.y - 74;
    var cx = Math.max(6 - SHIFT + w * 0.65, headX - 14) + dx;
    var cy = Math.max(th * 0.65 + 6 - OFF - TOPX, headY - 10 - th / 2 - 70 * Math.min(1, k * 1.4));
    ctx.globalAlpha = alpha;
    ctx.translate(cx, cy); ctx.rotate(tilt * (1 - k / 2)); ctx.scale(sc, sc);
    ctx.lineWidth = 4; ctx.strokeStyle = '#111827'; ctx.fillStyle = '#ef4444';
    rows.forEach(function (r, j) {
      var y = (j - (rows.length - 1) / 2) * lh;
      ctx.strokeText(r, 0, y); ctx.fillText(r, 0, y);
    });
    ctx.restore();
  }
  // called out as the map marker passes them (halfway is the demon)
  var MILES = [[0.25, 'A QUARTER OF THE WAY!'], [0.75, 'THE EXIT IS NEAR!'], [0.9, 'ALMOST OUT!']];
  if (L.items.some(function (o) { return o.k === 'troll'; })) MILES = [[0.9, 'ALMOST OUT!']];      // the troll and the lich mark those
  if (KIDS) MILES = [[0.25, 'A QUARTER OF THE WAY!'], [0.75, 'THE EXIT IS NEAR!'], [0.9, 'ALMOST OUT!']];   // the kids' troll is halfway
  // what got you, for the words on the screen and the popup
  var CULPRITS = { crate: 'a crate', barrel: 'a barrel', spikes: 'a spike post', beam: 'a low beam', flame: 'a fire jet',
                   bat: 'a bat', arrow: 'an arrow', planks: 'the planks', stairs: 'the stairs', ledge: 'a ledge', rope: 'the spikes on the rope' };
  // a zone that draws one of them as something else calls it that (the looks in src/page/zones.js)
  var LOOK_NAMES = {
    pit: { grave: 'an open grave', lava: 'a pool of lava', goo: 'a pit of ooze', crevasse: 'a crevasse', flooded: 'a flooded shaft',
           skulls: 'a pit of bones', ashpit: 'an ash pit', hoard: 'a pit of gold', blood: 'a pool of blood' },
    jet: { flower: 'a bile flower', spire: 'an ice spire', steam: 'a steam vent' },
    spikes: { railing: 'a grave railing', ribs: 'a giant ribcage', stalagmite: 'the ice spikes', roses: 'a thorn hedge' },
    planks: { web: 'the web', grate: 'the hot grating', log: 'a rotten log', iceslab: 'the ice slab', charred: 'the burnt boards',
              gilt: 'the gilded board' },
    rope: { chain: 'the ember on the chain', sooty: 'the ember on the chain', gold: 'the gold spikes', vine: 'a thorn pod',
            web: 'the spider on the web', frozen: 'the ice on the rope', kelp: 'a sea urchin', spine: 'the skull on the spine',
            briar: 'the briar', ivy: 'a biting bloom', brass: 'the cog on the chain', mycel: 'a spore pod', cable: 'the spark on the chain',
            wrap: 'a scarab', prism: 'a geode' }
  };
  function lookName(x, part) { var l = lookAt(x, part); return l && LOOK_NAMES[part][l] || null; }
  function culprit(o, fell) {
    if (fell) {
      // named by the pit's middle, as it's drawn
      var hx = E.xOf(L, R.t), pit = L.pits.filter(function (p) { return hx >= p[0] - 40 && hx <= p[1] + 40; })[0];
      return lookName(pit ? (pit[0] + pit[1]) / 2 : hx, 'pit') || 'a pit';
    }
    if (!o) return 'something';
    if (o.k === 'arrow') o = o.from ? { k: 'arrow', who: lookOf(o.from) } : o;
    if (o.k === 'foe') return o.kind === 'goblin' ? 'a goblin' : o.kind === 'stalker' ? 'a stalker' : o.kind === 'risen' ? 'the risen dead' : o.kind === 'thrall' ? 'a frozen thrall' : o.kind === 'lurker' ? 'a bog lurker' : o.kind === 'vampire' ? 'a vampire' : o.kind === 'wyrm' ? 'an ember wyrmling' : o.kind === 'roller' ? 'a bone roller' : o.kind === 'golem' ? 'an ash golem' : o.kind === 'eel' ? 'a grate eel' : o.kind === 'mimic' ? 'a mimic' : o.kind === 'puffcap' ? 'a puffcap' : o.kind === 'sandworm' ? 'a sandworm' : o.kind === 'slime' ? (o.high ? 'a spring slime' : pick(['a slime', 'a slime', 'a slime', 'a magma slime', 'a blood slime'], o)) : o.kind === 'knight' ? pick(['a black knight', 'a crimson knight', 'a minotaur'], o)
      : o.kind === 'archer' ? pick(['a goblin archer', 'a skeleton archer', 'a dark elf'], o)
      : pick(['a skeleton', 'a zombie', 'an orc', 'a mummy', 'a drowned sailor', 'a cultist', 'a charred skeleton'], o);
    if (o.k === 'arrow') return pick(["a goblin's arrow", "a skeleton's arrow", "a dark elf's arrow"], o);
    if (o.k === 'boss') return 'the dragon';
    if (o.k === 'demon') return 'the demon';
    if (o.k === 'troll') return 'the troll';
    if (o.k === 'wave') return "the troll's shockwave";
    if (o.k === 'lich') return 'the lich';
    if (o.k === 'bat') return pick(['a bat', 'a ghost', 'a flaming skull', 'a void wisp', 'a frost bat'], { who: flyStyle(o) });
    if (o.k === 'flame' && BEAST_FLAMES[o.kind]) return BEAST_FLAMES[o.kind];
    if (o.k === 'beam' && o.low != null) return 'a strangler vine';
    if (o.k === 'flame') return o.kind === 'breath' ? 'dragon fire' : o.kind === 'low' ? 'a fire pit' : lookName(o.x, 'jet') || 'a fire jet';
    if (o.k === 'spikes' || o.k === 'planks') return lookName(o.x, o.k) || CULPRITS[o.k];
    if (o.k === 'rope') return lookName(o.x, 'rope') || CULPRITS.rope;
    return CULPRITS[o.k] || 'something';
  }
  var BEAST_FLAMES = { pendulum: 'a pendulum', bolt: 'a lightning rod', sentry: 'a crystal sentry' };
  // each kind of monster's voice: a slime squelches, a zombie groans, a minotaur bellows
  var VOICES = { walker: ['rattle', 'groan', 'grunt', 'moan', 'groan', 'whisper', 'rattle'], archer: ['cackle', 'rattlebow', 'whisper'],
                 knight: ['clank', 'warcry', 'bellow'], bat: ['screech', 'ghost', 'skull', 'ghost', 'screech'] };
  function voice(o) {
    if (o.k === 'bat') return pick(VOICES.bat, { who: flyStyle(o) });
    if (o.kind === 'slime') return o.high ? 'boing' : 'squelch';
    if (o.kind === 'stalker') return 'whisper';
    if (o.kind === 'risen') return 'groan';
    if (o.kind === 'thrall') return 'grunt';
    if (o.kind === 'lurker') return 'squelch';
    if (o.kind === 'vampire') return 'hiss';
    if (o.kind === 'wyrm') return 'hiss';
    if (o.kind === 'roller') return 'crunch';
    if (o.kind === 'golem') return 'grunt';
    if (o.kind === 'eel') return 'hiss';
    if (o.kind === 'mimic') return 'crunch';
    if (o.kind === 'puffcap') return 'boing';
    if (o.kind === 'sandworm') return 'hiss';
    return pick(VOICES[o.kind] || VOICES.walker, o);
  }
  // a monster is heard the first time it's on the screen in a run (the demon and the dragon have their own), one
  // at a time: a crowd takes turns, a little apart
  function spot(hx) {
    var heard = R.heard = R.heard || [], edge = hx + VW - SHIFT - PX - 30;
    if (R.t - (R.heardAt || -9) < 0.55) return;
    for (var i = 0; i < L.items.length; i++) {
      var o = L.items[i];
      if ((o.k !== 'foe' && o.k !== 'bat') || o.dead || heard[i]) continue;
      var ox = o.k === 'foe' ? E.foeX(o, R.t) : o.x;
      if (ox > edge || ox < hx - 40) continue;
      heard[i] = true; R.heardAt = R.t; sfx(voice(o));
      return;
    }
  }
  // a percent for every heart gone (the demon and the lich take two at once, the dragon all that are left)
  function lostTo(n) { var p = Math.round(progress() * 100); while (R.lost.length < Math.min(n, COUNTS)) R.lost.push(p); }
  function hurt(o, fell) {
    var s = R.s, who = culprit(o, fell);
    R.lastHit = who; R.fell = !!fell;
    lostTo(R.hits);
    if (R.hits < COUNTS) markAt(day.hurt, Math.round(progress() * 100));   // the last heart's a skull, when you go down
    if (!fell) sfx('hit');
    R.downT = 0.45; shake = 0.3;
    say(KIDS ? (R.hits >= COUNTS ? 'OH NO!' : KID_WORDS[(R.hits - 1) % KID_WORDS.length]) : WORDS[Math.min(R.hits, 3) - 1], PX, -12, R.hits >= COUNTS ? 'big red' : 'big');
    if (!fell) say(who.replace(/^(a|an|the) /, '').toUpperCase() + '!', PX + 80, s.y - 90, 'red');   // right of the hero: the words go up on the left
    if (R.hits < COUNTS) talk(KIDS ? 'kidhit' : 'hit', R.f);
  }
  function progress() { return RULES.progress(L, R); }
  // When you go down your soul leaves you, the screen goes black and the dungeon has its say (DEVOURED); the popup
  // comes after, or sooner with a tap.
  var DEVOURED = ['ANOTHER SOUL DEVOURED...', 'THE DUNGEON EATS WELL TONIGHT...', 'THE DUNGEON HUNGERS STILL...',
                  'YOUR SOUL FEEDS THE DARK...', 'SWALLOWED BY THE DARK...', 'ONE MORE FOR THE DEPTHS...',
                  'THE WALLS GROW FAT ON YOUR SOUL...', 'YOUR BONES JOIN THE OTHERS...'];
  var devoured = '', devouredLast = -1, downP = 0, downShown = false, DOWN_SECS = 3.4;
  var KID_DOWN = ['THE DUNGEON GOT YOU! TRY AGAIN!', 'SO CLOSE! ONE MORE GO?', 'BACK TO THE GATE YOU GO!', 'THE DUNGEON WINS THIS TIME!'];
  function devourLine() {
    if (KIDS) return R.fell ? 'DOWN THE HOLE YOU GO!' : R.boss ? 'THE DRAGON GOT YOU! JUMP OVER IT!' : KID_DOWN[Math.floor(Math.random() * KID_DOWN.length)];
    if (R.boss) return R.boss === 'burnt' ? 'THE DRAGON ROASTS ANOTHER SOUL...' : 'THE DRAGON FEASTS...';
    if (R.fell) return 'THE ABYSS SWALLOWS YOU WHOLE...';
    var i = Math.floor(Math.random() * DEVOURED.length);
    if (i === devouredLast) i = (i + 1) % DEVOURED.length;
    devouredLast = i;
    return DEVOURED[i];
  }
  function showDown() {
    if (mode !== 'down' || popOpen) return;
    if (REPLAY) { showControls(); return; }
    downShown = true;
    popup(false, downP);
  }
  function down() {
    mode = 'down'; modeAt = clock;
    setTimeout(function () { sfx('down'); }, 350);
    setTimeout(function () { if (mode === 'down') sfx('devour'); }, 800);
    devoured = devourLine(); downShown = false;
    var p = Math.round(progress() * 100);
    if (!REPLAY) {
      lostTo(COUNTS);
      markAt(day.died, p);
      day.runs.push(p); keepLost(); day.tries++;
      earn(R.gold - (R.banked || 0));
      day.seen = Math.max(day.seen || 0, R.seen || 0);
      if (p > day.best) day.best = p;
      save();
      report(p, false);
      keepRun(p, false);
      lastRun = { presses: runPresses(), won: false, percent: p, look: myLook(), continues: CHAIN.length };
      deadRun = R;
    }
    downP = p;
    var at = R;
    setTimeout(function () { if (R === at && !downShown) showDown(); }, DOWN_SECS * 1000);
  }

  /* ---------- checkpoints: Continue ---------- */
  // the run's presses as the server and a replay take them: this try's, or every try's when it was carried on
  function runPresses() { return CHAIN.length ? CHAIN.concat([R.presses.slice()]) : R.presses.slice(); }
  // a new try from the run's last checkpoint (src/rules.js resume): the hearts, power-ups and gold it had there. The page's
  // own bits go on: the ticket (it's still the one run), the hearts lost before the checkpoint, and the gold already
  // counted into the purse (banked: the gold it had there, so the purse gets each piece once)
  function carryOn(was) {
    var cp = was.check;
    R = RULES.resume(L, cp);
    R.presses = []; R.auto = null; R.queued = false; R.downT = 0; R.fin = null; R.talk = null;
    R.lost = (was.lost || []).slice(0, R.hits);
    R.ticket = was.ticket; R.banked = cp.run.gold;
    flashes = []; parts = []; shake = 0;
    say('CONTINUE!', 0, -14, 'mile');
    burst(PX, R.s.y - 40, ['#facc15', '#fff', P.torch.main], 26, 220);
  }
  function continueRun() {
    if (!canContinue()) return;
    close();
    CHAIN.push(deadRun.presses.slice());
    carryOn(deadRun);
    deadRun = null;
    mode = 'run'; modeAt = clock;
    sfx('start');
  }

  /* ---------- replays ---------- */
  // REPLAY: the run being played back ({presses, won, percent}), else null. Nothing is counted or kept: the run already
  // was. lastRun: this browser's last run today, to watch from the end-game box.
  var REPLAY = null, lastRun = null, watched = false;
  // the controls: the speed (RATES), paused, the run's length in frames (replayEnd), and seeking: a replay wound to a
  // moment is played from the start up to it without drawing or sound (a whole run takes milliseconds)
  var RATES = [0.25, 0.5, 1, 2, 4], rateAt = 2, paused = false, seeking = false, replayEnd = 0, scrubbing = false, rcKey = '';
  var SKIP = Math.round(5 / DT), LIFT = 0;
  // where the controls would cover the floor (a short screen), the picture goes up that much (css pixels)
  function replayLift() {
    LIFT = 0;
    if (!REPLAY) return;
    var feet = (TOPX + OFF + GROUND) * k, top = $('dd-rc').getBoundingClientRect().top;
    LIFT = Math.max(0, Math.ceil(feet + 8 - top));
  }
  // the game's today: the page's own day, or on a watch page about where the server's is (4 AM New York, 9 AM UTC)
  function today() { return CHAMP ? new Date(Date.now() - 9 * 3600e3).toISOString().slice(0, 10) : DAY; }
  // A run carried on from checkpoints is played try by try: where one goes down, the next carries on from its checkpoint.
  // The replay's clock (rtick) counts every try's frames, the way the run was played.
  function replayFrom() {
    reset();
    REPLAY.tries = RULES.isChain(REPLAY.presses) ? REPLAY.presses : [REPLAY.presses];
    REPLAY.at = 0; REPLAY.base = 0; REPLAY.from = 0;
    replayAuto();
  }
  function replayAuto() { R.auto = {}; REPLAY.tries[REPLAY.at].forEach(function (f) { R.auto[f] = true; }); }
  function replayOn() {
    REPLAY.base += R.f - REPLAY.from; REPLAY.at++;
    carryOn(R);
    REPLAY.from = R.f;
    replayAuto();
  }
  function rtick() { return REPLAY && REPLAY.tries ? REPLAY.base + R.f - REPLAY.from : R ? R.f : 0; }
  function watch(run) {
    SND.wake();
    close();
    reset();
    var end = RULES.replay(L, run.presses);                    // how long it is and how far it got (the next reset puts the dungeon back)
    replayEnd = end.frames;
    REPLAY = run;
    replayFrom();
    downShown = false; paused = false; rateAt = 2;
    HERO = run.look ? dress(run.look) : BARE;                 // dressed as they were for it (a run from before the shop: the day's hero)
    mode = 'run'; modeAt = clock;
    sfx('start');
    showWatchBar();
    $('dd-rcs').max = replayEnd;
    $('dd-rcd').textContent = clockText(replayEnd);
    $('dd-rcpe').textContent = end.percent + '%';
    showControls();
    replayLift();
  }
  // wind the replay to frame f: from the start if it's behind (or the run is over), else on from here
  function seekTo(f) {
    if (!REPLAY) return;
    f = Math.max(0, Math.min(replayEnd - 1, Math.round(f)));
    if (f < rtick() || (mode !== 'run')) { replayFrom(); mode = 'run'; modeAt = clock; downShown = false; }
    seeking = true;
    try { while (rtick() < f && mode === 'run') tick(); } finally { seeking = false; }
    flashes = []; parts = []; rockets = []; shake = 0; acc = 0;
    showControls();
  }
  function clockText(f) { var s = Math.floor(f * DT); return Math.floor(s / 60) + ':' + (s % 60 < 10 ? '0' : '') + s % 60; }
  function replayOver() { return mode !== 'run' && mode !== 'finale'; }
  function togglePause() {
    if (!REPLAY) return;
    if (replayOver()) { paused = false; seekTo(0); } else paused = !paused;
    showControls();
  }
  function setRate(by) { rateAt = Math.max(0, Math.min(RATES.length - 1, rateAt + by)); showControls(); }
  // the controls as the replay stands (only what changed is written)
  function showControls() {
    var rc = $('dd-rc');
    rc.hidden = !REPLAY;
    if (!REPLAY) { rcKey = ''; return; }
    if (!scrubbing) $('dd-rcs').value = Math.min(rtick(), replayEnd);
    $('dd-rct').textContent = clockText(Math.min(rtick(), replayEnd));
    $('dd-rcp').textContent = Math.round((mode === 'finale' || mode === 'won' ? 1 : progress()) * 100) + '%';   // how far through the dungeon
    var over = replayOver(), key = (over ? 'e' : paused ? 'p' : 'r') + rateAt;
    if (key === rcKey) return;
    rcKey = key;
    var play = $('dd-rcplay'), r = RATES[rateAt];
    play.className = 'main' + (over ? ' ended' : paused ? ' paused' : '');
    var what = over ? 'Watch again from the start' : paused ? 'Play' : 'Pause';
    play.setAttribute('aria-label', what); play.title = what + (over ? '' : ' (space)');
    $('dd-rcrate').textContent = (r < 1 ? String(r).replace(/^0/, '') : r) + '×';
    $('dd-rcslow').disabled = rateAt === 0; $('dd-rcquick').disabled = rateAt === RATES.length - 1;
  }
  $('dd-rcplay').addEventListener('click', togglePause);
  $('dd-rcback').addEventListener('click', function () { seekTo(rtick() - SKIP); });
  $('dd-rcfwd').addEventListener('click', function () { seekTo(rtick() + SKIP); });
  $('dd-rcslow').addEventListener('click', function () { setRate(-1); });
  $('dd-rcquick').addEventListener('click', function () { setRate(1); });
  $('dd-rcdone').addEventListener('click', function () { replayDone(); });
  var rcs = $('dd-rcs');
  rcs.addEventListener('pointerdown', function () { scrubbing = true; });
  ['pointerup', 'pointercancel', 'change'].forEach(function (n) { rcs.addEventListener(n, function () { scrubbing = false; }); });
  rcs.addEventListener('input', function () { seekTo(+rcs.value); });
  // the replay's over (or stopped): back to the end-game box, or on a watch page to the start, to watch again
  function replayDone() {
    var run = REPLAY;
    if (!run) return;
    REPLAY = null; watched = true; paused = false; scrubbing = false;
    HERO = homeHero();
    showControls(); replayLift();
    if (CHAMP) { reset(); mode = 'ready'; modeAt = clock; showWatchBar(); return; }
    if (mode === 'run' || mode === 'finale') { mode = run.won ? 'won' : 'down'; modeAt = clock - 5; }
    downShown = true;
    popOpen = true; $('dd-pop').hidden = false; fitPop();     // the box as it was: it's about the same run
    nextIn();
    setTimeout(function () { $('dd-again').focus(); }, 50);
  }
  function showWatchBar() {
    var bar = $('dd-watch');
    if (!CHAMP) return;
    bar.hidden = mode !== 'ready';
  }
  // a watch page's words: whose escape, which day (run once the page's helpers are set up)
  function watchSetup() {
    if (!CHAMP) return;
    $('dd-wtext').textContent = CHAMP.name + ' escaped Dungeon #' + NUM + ', ' + nice(DAY) + ', first of anyone.';
    $('dd-day').textContent = 'Replay · #' + NUM + ' · ' + nice(DAY) + ' · Level ' + LEVEL;
    fitTop();
    document.title = 'Watch ' + CHAMP.name + ' escape Dungeon #' + NUM + ' · Daily Dungeon Runner';
    $('dd-wplay').addEventListener('click', function () { watch(CHAMP); });
    showWatchBar();
  }
  $('dd-watchme').addEventListener('click', function () { if (lastRun) watch(lastRun); });

  /* ---------- the exit ---------- */
  var DOOR_W = 260;
  function doorScreen() { return DOOR_X - (END_X - PX); }
  function finish() {
    mode = 'finale'; modeAt = clock;
    R.fin = { t: 0, x: PX, y: R.s.y };
  }
  function win() {
    mode = 'won'; modeAt = clock;
    sfx('win');
    if (!REPLAY) {
      var first = !day.won;
      day.tries++; day.runs.push(100); keepLost(); day.best = 100;
      earn(R.gold - (R.banked || 0));
      if (R.gold > day.mostGold) day.mostGold = R.gold;
      if (first) { day.won = true; day.wonTry = day.tries; day.gold = R.gold; day.hits = R.hits; }
      save();
      report(100, true);
      keepRun(100, true);
      lastRun = { presses: runPresses(), won: true, percent: 100, look: myLook(), continues: CHAIN.length };
    }
    fireworks(2.4);
    var at = R;
    setTimeout(function () { if (mode === 'won' && R === at && !REPLAY) popup(true, 100); }, 1500);
  }
  var rockets = [];
  function fireworks(secs) { for (var i = 0; i < secs * 4; i++) rockets.push({ at: clock + i * 0.25 + Math.random() * 0.2 }); }
  function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }

  /* ---------- the stats: how everyone did today ---------- */
  var stats = null, statsFor = null;
  // a request that gives up after 8 s (a request that never answers would leave the popup loading forever)
  function api(path, body) {
    if (KIDS) return Promise.reject(new Error('kids'));     // the kids' dungeon sends nothing and asks nothing
    var ctl = window.AbortController ? new AbortController() : null, timer = ctl && setTimeout(function () { ctl.abort(); }, 8000);
    var opts = body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store' }
                    : { cache: 'no-store' };
    if (ctl) opts.signal = ctl.signal;
    return fetch(path, opts)
      .then(function (r) {
        clearTimeout(timer);
        if (!r.ok) return r.json().then(null, function () { return {}; }).then(function (b) { var e = new Error(r.status); e.status = r.status; e.body = b; throw e; });
        return r.json();
      },
            function (e) { clearTimeout(timer); throw e; });
  }
  // runs that couldn't be sent (no connection, a request blocked or timed out) wait here and go with the next one
  var OUTBOX = KP + '-out';
  function outbox(list) {
    try {
      if (list) { if (list.length) localStorage.setItem(OUTBOX, JSON.stringify(list.slice(-20))); else localStorage.removeItem(OUTBOX); return list; }
      var got = JSON.parse(localStorage.getItem(OUTBOX) || '[]');
      return Array.isArray(got) ? got : [];
    } catch (err) { return []; }
  }
  function send(r) {
    return api('/api/results', r).then(null, function (e) {
      if (!e || !e.status) { var q = outbox(); q.push(r); outbox(q); }   // a 400 is a run the server won't count: don't keep it
      throw e;
    });
  }
  // what's waiting from earlier, sent one at a time (a day the server no longer takes is dropped)
  function flush() {
    var q = outbox();
    if (!q.length) return;
    outbox([]);
    q.reduce(function (p, r) { return p.then(function () { return send(r).then(null, function () {}); }); }, Promise.resolve());
  }
  function report(percent, won) {
    dropLive();
    if (KIDS) return;
    if (!saving) { loadStats(); return; }
    statsFor = null;
    flush();
    send({ date: DAY, percent: percent, won: won, lost: R.lost.slice(), got: RULES.gotLoot(L) })
      .then(function (s) { stats = s; statsFor = DAY; showStats(); }, function () { loadStats(); });
  }
  // a run under way is kept as it goes (LIVE: its day, how far, the hearts lost and the items got), so a run cut short by a reload or a
  // closed tab is counted as lost to the dungeon the next time the page opens, and then forgotten
  var LIVE = KP + '-live';
  function keepLive() {
    if (!saving || KIDS || REPLAY || mode !== 'run' || !R) return;
    try { localStorage.setItem(LIVE, JSON.stringify({ date: DAY, percent: Math.round(progress() * 100), lost: R.lost.slice(), got: RULES.gotLoot(L) })); } catch (err) {}
  }
  function dropLive() { try { localStorage.removeItem(LIVE); } catch (err) {} }
  function cutShort() {
    var r = null;
    try { r = JSON.parse(localStorage.getItem(LIVE)); } catch (err) {}
    dropLive();
    if (!saving || KIDS || !r || !r.date || typeof r.percent !== 'number') return Promise.resolve();
    var p = Math.max(0, Math.min(99, Math.round(r.percent))), lost = Array.isArray(r.lost) ? r.lost.slice(0, COUNTS) : [];
    while (lost.length < COUNTS) lost.push(p);              // it ends as a run that went down there
    if (r.date === DAY) {                                   // today's: one more try, as if the dungeon had got them
      day.runs.push(p); (day.lost = day.lost || []).push(lost); day.tries++;
      if (p > day.best) day.best = p;
      save();
    }
    return send({ date: r.date, percent: p, won: false, lost: lost, got: Array.isArray(r.got) ? r.got : [] }).then(null, function () {});
  }
  setInterval(keepLive, 1000);
  window.addEventListener('pagehide', keepLive);
  function loadStats() {
    api('/api/stats?date=' + DAY).then(function (s) { stats = s; statsFor = DAY; showStats(); }, function () { stats = null; statsFor = null; showStats(true); });
  }
  // one line under the percent: your best today and everyone's average (only the art box shows it)
  function resultLine() {
    var best = day.runs.length ? Math.max.apply(null, day.runs) : null, avg = $('dd-savg').textContent;
    var line = $('dd-line'), num = function (v) { var b = document.createElement('b'); b.textContent = v; line.appendChild(b); };
    line.textContent = '';
    if (best != null) { line.appendChild(document.createTextNode('Your Best: ')); num(best + '%'); }
    if (avg !== '-') { line.appendChild(document.createTextNode(best != null ? ' (Avg: ' : 'Avg: ')); num(avg); if (best != null) line.appendChild(document.createTextNode(')')); }
  }
  function showStats(failed) {
    var ok = stats && statsFor === DAY && stats.plays > 0, none = stats && statsFor === DAY && !stats.plays;
    $('dd-plays').textContent = ok ? stats.plays.toLocaleString() : '-';
    $('dd-sbest').textContent = ok ? stats.best + '%' : '-';
    $('dd-savg').textContent = ok ? stats.average + '%' : '-';
    $('dd-smed').textContent = ok && stats.median != null ? stats.median + '%' : '-';
    showMine(ok);
    $('dd-souls').textContent = ok ? (stats.plays - stats.escaped).toLocaleString() : '-';
    $('dd-snote').textContent = ok ? (stats.escaped ? plural(stats.escaped, 'soul') + ' escaped today.' : 'No soul has escaped yet today.')
      : none ? 'No runs yet today.' : failed ? 'Stats are unavailable right now.' : 'Loading...';
    showTough(ok ? stats.tough : null);
    // everyone's average and median, marked on the run's bar
    mark('dd-mavg', ok ? stats.average : null);
    mark('dd-mmed', ok ? stats.median : null);
    resultLine();
    statRow(ok);
  }
  // the art box's one row of everyone's numbers, each with its sign (the table says the same for screen readers)
  var STAT_ICONS = {
    runs: '<path fill="#7dd3fc" d="M19 3l2 2-9.5 9.5-2-2z"/><path fill="#cbd5e1" d="M8 13l3 3-1.5 1.5L8 16l-3.5 3.5-1-1L7 15l-1.5-1.5z"/>',
    avg: '<path fill="#fbbf24" d="M6 3h12v3h3v2a5 5 0 0 1-5 5h-.3A5 5 0 0 1 13 15.9V18h3v3H8v-3h3v-2.1A5 5 0 0 1 8.3 13H8a5 5 0 0 1-5-5V6h3zm0 5V6H5v2a3 3 0 0 0 1 2.2zm12 0v2.2A3 3 0 0 0 19 8V6h-1z"/>',
    med: '<path fill="#fbbf24" d="M12 2l3 6.5 7 .8-5.2 4.8 1.4 7L12 17.6 5.8 21l1.4-7L2 9.3l7-.8z"/>',
    best: '<path fill="#facc15" d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z"/>'
  };
  function statRow(ok) {
    var cells = [['runs', 'Runs', 'dd-plays', ''], ['avg', 'Avg', 'dd-savg', 'g'], ['med', 'Median', 'dd-smed', ''], ['best', 'Best', 'dd-sbest', 'g']];
    $('dd-srow').innerHTML = cells.map(function (c) {
      return '<div>' + (ART ? '<img alt="" src="/art/i_' + c[0] + '.png">' : '<svg viewBox="0 0 24 24">' + STAT_ICONS[c[0]] + '</svg>') + '<span>' + c[1] + '</span><b class="' + c[3] + '">' + $(c[2]).textContent + '</b></div>';
    }).join('');
  }
  // where the most hearts are lost today (api: tough, once 10 have been): a skull each along the way, the worst the
  // biggest; a label that would run into a closer one's goes above
  var SKULL = '<svg viewBox="0 0 24 26" aria-hidden="true"><path fill="#fff1f2" d="M12 1.5c-5.5 0-9.5 3.9-9.5 9.2 0 3.3 1.5 5.6 3.5 7v3.6c0 1 .8 1.7 1.7 1.7h8.6c.9 0 1.7-.7 1.7-1.7v-3.6c2-1.4 3.5-3.7 3.5-7 0-5.3-4-9.2-9.5-9.2z"/>' +
              '<circle cx="8.3" cy="11.5" r="2.6" fill="#7f1d1d"/><circle cx="15.7" cy="11.5" r="2.6" fill="#7f1d1d"/><path fill="#7f1d1d" d="M12 14.5l-1.6 3h3.2z"/>' +
              '<path stroke="#7f1d1d" stroke-width="1.2" d="M9.5 20v2.6M12 20v2.6M14.5 20v2.6"/></svg>';
  function showTough(spots) {
    var box = $('dd-tough'), track = $('dd-ttrack');
    box.hidden = !spots || !spots.length;
    track.textContent = '';
    if (box.hidden) return;
    spots.forEach(function (sp, i) {
      var el = document.createElement('span');
      el.className = 'dd-tskull r' + i;
      el.dataset.at = sp.at;
      el.title = sp.at + '%: ' + plural(sp.lost, 'heart') + ' lost';
      el.innerHTML = (ART ? '<img alt="" src="/art/skull' + (i ? '' : '_red') + '.png">' : SKULL) + '<b>' + sp.at + '%</b>';
      track.appendChild(el);
    });
    placeSkulls();
    $('dd-ttext').textContent = 'The toughest spots today: ' + spots.map(function (sp) { return sp.at + '% (' + plural(sp.lost, 'heart') + ' lost)'; }).join(', ') + '.';
  }
  // skulls close together are spread apart along the strip, in order, so no two skulls or percents overlap (each shows
  // its own percent); laid out again when the strip changes width (the box opening, a turned phone)
  function placeSkulls() {
    var track = $('dd-ttrack'), w = track.clientWidth, GAP = ART ? 42 : 30, els = [].slice.call(track.children);
    if (!w) { els.forEach(function (el) { el.style.left = Math.max(2, Math.min(98, +el.dataset.at)) + '%'; }); return; }
    var lo = Math.min(ART ? 20 : 13, w / 2), hi = Math.max(w - (ART ? 20 : 13), w / 2);
    els.sort(function (a, b) { return a.dataset.at - b.dataset.at; });
    var px = els.map(function (el) { return Math.max(lo, Math.min(hi, el.dataset.at / 100 * w)); });
    for (var i = 1; i < px.length; i++) px[i] = Math.max(px[i], px[i - 1] + GAP);
    for (i = px.length - 1; i >= 0; i--) { if (px[i] > hi) px[i] = hi; if (i < px.length - 1 && px[i] > px[i + 1] - GAP) px[i] = px[i + 1] - GAP; }
    els.forEach(function (el, j) { el.style.left = (px[j] / w * 100) + '%'; });
  }
  if (window.ResizeObserver) new ResizeObserver(placeSkulls).observe($('dd-ttrack'));
  function mark(id, at) {
    var m = $(id);
    m.hidden = at == null;
    if (!m.hidden) { m.style.left = Math.max(0, Math.min(100, at)) + '%'; m.classList.toggle('endr', at > 85); m.classList.toggle('endl', at < 15); m.title = (id === 'dd-mavg' ? 'Average: ' : id === 'dd-mmed' ? 'Median: ' : 'Your best today: ') + at + '%'; }
    if (id !== 'dd-mbest') placeBest();
  }
  // your line: today's runs in this browser, counted the way the server counts everyone's
  function showMine(ok) {
    var runs = day.runs, n = runs.length, set = function (id, v) { $(id).textContent = n ? v + '%' : '-'; };
    $('dd-yruns').textContent = n || '-';
    if (!n) { ['dd-yavg', 'dd-ymed', 'dd-ybest'].forEach(function (id) { $(id).textContent = '-'; }); return; }
    var sorted = runs.slice().sort(function (a, b) { return a - b; }), sum = runs.reduce(function (a, b) { return a + b; }, 0);
    var med = n % 2 ? sorted[(n - 1) / 2] : Math.round((sorted[n / 2 - 1] + sorted[n / 2]) / 2);
    set('dd-yavg', Math.round(sum / n)); set('dd-ymed', med); set('dd-ybest', sorted[n - 1]);
    // your numbers against everyone's: better green, worse red
    [['dd-yavg', Math.round(sum / n), ok && stats.average], ['dd-ymed', med, ok && stats.median],
     ['dd-ybest', sorted[n - 1], ok && stats.best]].forEach(function (c) {
      var el = $(c[0]);
      el.className = c[1] >= 100 ? 'win' : c[2] == null || c[2] === false ? '' : c[1] > c[2] ? 'up' : c[1] < c[2] ? 'down' : '';
    });
  }
  // your best today on the bar, its label above or below, wherever the average's and the median's leave room
  function placeBest() {
    var m = $('dd-mbest');
    if (m.hidden) return;
    var at = parseFloat(m.style.left), near = function (id) { var o = $(id); return !o.hidden && Math.abs(parseFloat(o.style.left) - at) < 12; };
    m.className = 'dd-mark best' + (!near('dd-mavg') ? '' : !near('dd-mmed') ? ' low' : ' t2') + (at > 85 ? ' endr' : at < 15 ? ' endl' : '');
  }

  /* ---------- the popup ---------- */
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function nice(date) { var m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(date); return m ? MONTHS[+m[2] - 1] + ' ' + (+m[3]) : date; }
  var popOpen = false;
  function popup(won, p) {
    popOpen = true;
    $('dd-watchme').hidden = !lastRun || KIDS;
    var pop = $('dd-pop');
    pop.className = won ? 'won' : 'lost';
    if (!won && !KIDS && !R.boss) pop.className += ' devoured';      // the art box has this one painted, word and all
    $('dd-ptitle').textContent = won ? 'You escaped!' : KIDS ? 'So close!' : R.boss ? 'The dragon feasted!' : 'Devoured!';
    // how a run ended goes in the share, not here: only an escape gets a line
    var pt = $('dd-ptext');
    pt.textContent = won ? (KIDS ? (R.slain ? 'You beat the dragon and ran out the door!' : 'You jumped over the dragon and ran out the door!') : R.slain ? 'You slew the dragon and made it out with your soul!' : 'You got past the dragon and made it out with your soul!') : '';
    pt.hidden = !won;
    if (!won && KIDS) { day.lastDeath = R.fell ? 'Fell into ' + R.lastHit : R.boss ? 'Caught by the dragon' : 'Bumped by ' + R.lastHit; save(); }
    else if (!won) { day.lastDeath = R.fell ? 'Swallowed by ' + R.lastHit : R.boss === 'burnt' ? 'Burnt to a crisp by the dragon' : R.boss ? 'Devoured by the dragon' : 'Devoured by ' + R.lastHit; save(); }
    score(won, p);
    $('dd-share').hidden = false;
    showContinue(won);
    showHearts();
    $('dd-share').querySelector('span').textContent = 'Share';
    showStats();
    resultLine();
    showName(); showEtched(won);
    loadChampion();
    showOffer(won);
    pop.hidden = false;
    fitPop();
    // an escape with no name saved: straight to the name, or it can't be etched
    setTimeout(function () { (won && !KIDS && !myName() && !(champFor === DAY && champ) ? $('dd-nameinput') : canContinue() ? $('dd-cont') : $('dd-again')).focus(); }, 50);
    nextIn();
  }
  // Continue, on a death: from the last checkpoint, greyed out until the run has reached one
  function canContinue() { return mode === 'down' && !REPLAY && !!(deadRun && deadRun.check); }
  function showContinue(won) {
    var b = $('dd-cont'), on = canContinue();
    $('dd-sure').hidden = true; $('dd-pop').classList.remove('sure');
    b.hidden = won;
    b.disabled = !on;
    b.title = on ? 'Carry on from the checkpoint, with the hearts, power-ups and gold you had there' : 'Get past the first boss to reach a checkpoint';
    $('dd-pop').classList.toggle('cont', !won);
  }
  // The start screen is the same box, before a run: the day, how to play, today's numbers and Play (and Share once
  // there's been a run today). Nothing but its buttons closes it, so the way in is always a button.
  function startBox() {
    if (CHAMP || popOpen) return;
    popOpen = true; downShown = false;
    var pop = $('dd-pop');
    pop.className = 'start';
    $('dd-ptitle').textContent = 'Can you escape?';
    var pt = $('dd-ptext');
    pt.textContent = '';
    var day1 = document.createElement('b'); day1.textContent = 'Dungeon #' + NUM + ' \u00b7 ' + nice(DAY);
    pt.appendChild(day1);
    pt.appendChild(document.createTextNode('Tap or press space to jump, and again in the air to double jump. ' +
      (KIDS ? 'Four hearts. Jump the troll, then the dragon at the exit!' : 'Three hits and the dungeon devours your soul. Find the exit!')));
    pt.hidden = false;
    $('dd-watchme').hidden = true;
    $('dd-share').hidden = !day.tries;
    showContinue(true);
    $('dd-hearts').hidden = true;
    showStats();
    showName(); showEtched(false);
    loadChampion();
    hideOffer();
    pop.hidden = false;
    fitPop();
    setTimeout(function () { $('dd-again').focus(); }, 50);
    nextIn();
  }
  // this run's score, big: how far, on a bar with your best today (tries are in the box score)
  function score(won, p) {
    var before = day.runs.slice(0, -1), prev = before.length ? Math.max.apply(null, before) : -1;
    $('dd-pct').textContent = p + '%';
    $('dd-plabel').textContent = won ? 'All the way!' : '';
    $('dd-fill').style.width = p + '%';
    // your best today (this run too), marked on the bar once there's more than one run to be best of
    mark('dd-mbest', won || prev < 0 ? null : Math.max(prev, p));
  }
  function close() { popOpen = false; $('dd-pop').hidden = true; $('dd-sure').hidden = true; $('dd-pop').classList.remove('sure'); canvas.focus(); }
  // the end-game box shrunk to fit the screen when it's taller than it (a short window, a phone on its side), so it never
  // scrolls; again whenever it or the screen changes size
  var popCard = document.querySelector('#dd-pop .dd-card'), fitting = false;
  function fitPop() {
    var pop = $('dd-pop');
    if (pop.hidden || fitting) return;
    fitting = true;
    var cs = getComputedStyle(pop), room = pop.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    popCard.style.zoom = '';
    var z = Math.min(1, (room - 8) / popCard.scrollHeight);          // a little to spare: zoom rounds
    if (z < 1) popCard.style.zoom = Math.max(0.45, Math.floor(z * 1000) / 1000);
    fitting = false;
  }
  window.addEventListener('resize', fitPop);
  if (window.ResizeObserver) new ResizeObserver(function () { window.requestAnimationFrame(fitPop); }).observe(popCard);
  // the next dungeon: hours, minutes and seconds on tiles, and the hourglass's sand (the top holds what's left of the
  // day), ticking every second while the box is open
  var nextT = 0;
  function nextIn() {
    var ms = Math.max(0, D.next - Date.now()), s = Math.floor(ms / 1000), two = function (n) { return (n < 10 ? '0' : '') + n; };
    var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60);
    $('dd-ckh').textContent = two(h); $('dd-ckm').textContent = two(m); $('dd-cks').textContent = two(s % 60);
    $('dd-next').setAttribute('aria-label', 'The next dungeon opens in ' + (h ? plural(h, 'hour') + ' ' : '') + plural(m, 'minute'));
    var left = Math.min(1, ms / 864e5), top = 24 * left, bot = 24 * (1 - left);
    var st = $('dd-gsandt'), sb = $('dd-gsandb');
    st.setAttribute('y', 32 - top); st.setAttribute('height', top);
    sb.setAttribute('y', 56 - bot); sb.setAttribute('height', bot);
    clearTimeout(nextT);
    if (popOpen && ms > 0) nextT = setTimeout(nextIn, 1000 - Date.now() % 1000 + 5);
  }

  // the last run's hearts along the way, a box at every 15% (green all there, yellow one or more gone, red the last, a
  // skull once it's over), for the end box and the share; null for a run from before each run's hearts were kept
  var CHECKS = [15, 30, 45, 60, 75, 90, 100];
  function heartBoxes() {
    var cp = String.fromCodePoint, n = day.runs.length, p = day.runs[n - 1], lost = day.lost && day.lost.length === n ? day.lost[n - 1] : null;
    if (!n || !lost) return null;
    return CHECKS.map(function (c) {
      var left = COUNTS - lost.filter(function (q) { return q <= c; }).length;
      return p < c || left <= 0 ? cp(0x2620, 0xFE0F) : left === COUNTS ? cp(0x1F7E9) : left === 1 ? cp(0x1F7E5) : cp(0x1F7E8);
    });
  }
  function showHearts() {
    var el = $('dd-hearts'), boxes = heartBoxes();
    el.hidden = !boxes;
    if (!boxes) return;
    el.innerHTML = '';
    boxes.forEach(function (b, i) {
      var s = document.createElement('span');
      s.textContent = b; s.title = CHECKS[i] + '%';
      el.appendChild(s);
    });
    var lost = day.lost[day.lost.length - 1];
    el.setAttribute('aria-label', lost.length ? 'Hearts lost at ' + lost.map(function (q) { return q + '%'; }).join(', ') : 'No hearts lost');
  }

  /* ---------- share: a phone's share sheet, else the clipboard ---------- */
  function shareText() {
    // the run just played (the day's last): its hearts along the way, a box at every 15% (green all there, yellow one
    // or more gone, red the last one, a skull once it's over), and how it ended
    var cp = String.fromCodePoint, n = day.runs.length, p = day.runs[n - 1], boxes = heartBoxes();
    var lines = [KIDS ? 'Daily Dungeon Runner Kids #' + NUM + ' (' + nice(DAY) + ') ' + cp(0x2694)
                      : 'Daily Dungeon Runner #' + NUM + ' (' + nice(DAY) + ') ' + cp(0x2694) + ' Level ' + LEVEL], name = myName();
    if (name) lines.push(cp(0x1F9D9) + ' ' + name);
    if (boxes) lines.push(boxes.join(''));
    if (n && p >= 100) {
      var won = R && R.over === 'exit' && !REPLAY, gold = won ? R.gold : day.gold, hits = won ? R.hits : day.hits;
      lines.push(cp(0x1F5DD) + ' Escaped on try ' + n);
      lines.push(cp(0x1FA99) + ' ' + gold + ' gold' + (hits ? ' ' + cp(0x2764) + ' ' + plural(hits, 'hit') : ''));
    } else if (n) {
      lines.push(cp(0x1F480) + ' ' + p + '% of the way (try ' + n + ')');
      if (day.lastDeath) lines.push(cp(0x2620) + ' ' + day.lastDeath);
    }
    if (name && day.etched === name) lines.push(cp(0x1FAA8) + ' Etched in stone among the Escaped Souls');
    lines.push((location.protocol === 'https:' ? location.origin : 'https://dailydungeonrunner.com') + (KIDS ? '/kids/' : '/'));
    return lines.join('\n');
  }
  function copyOld(text) {
    var t = document.createElement('textarea'), ok = false;
    t.value = text; t.setAttribute('readonly', ''); t.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.appendChild(t); t.select();
    try { ok = document.execCommand('copy'); } catch (e) {}
    t.remove();
    return ok;
  }
  function said(words) {
    var span = $('dd-share').querySelector('span');
    span.textContent = words;
    setTimeout(function () { span.textContent = 'Share'; }, 2200);
  }
  function copy(text) {
    if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(function () { said('Copied!'); }, function () { said(copyOld(text) ? 'Copied!' : 'Couldn\'t copy'); });
    } else said(copyOld(text) ? 'Copied!' : 'Couldn\'t copy');
  }
  function share() {
    var text = shareText();
    var phone = window.matchMedia && matchMedia('(pointer: coarse)').matches;
    if (phone && navigator.share) {
      try {
        navigator.share({ text: text }).catch(function (e) { if (!e || e.name !== 'AbortError') copy(text); });
        return;
      } catch (e) {}
    }
    copy(text);
  }

  /* ---------- your name and the Escaped Souls (the Hall of Champions, in the api) ---------- */
  // A run is the frames a jump was pressed on (R.presses). The day's first escape is etched in the Hall of Champions for
  // good (and makes every dungeon after today harder): an escape goes to the server with your name, which plays it
  // again to see that it really escaped (src/rules.js). Only the first is etched, so after that the popup says who was.
  // Nothing but an escape is sent with a name.
  var NAME_KEY = KP + '-name', champ = null, champFor = null, hallOpen = false;
  // An escape with no name saved goes at once under this one, so it keeps its place as the day's first; typing a name
  // after sends the same run again, and the api puts the name in its place (api/core.js)
  var UNKNOWN = 'Unknown Soul';
  function myName() { try { return localStorage.getItem(NAME_KEY) || ''; } catch (e) { return ''; } }
  function setName(n) { try { if (n) localStorage.setItem(NAME_KEY, n); else localStorage.removeItem(NAME_KEY); } catch (e) {} }
  // the day's first escape (or, kept by a page from before, a best run that escaped)
  function escape() { return day.winRun || (day.bestRun && day.bestRun.won ? day.bestRun : null); }
  function keepRun(percent, won) {
    if (!R || !R.presses || !won || escape()) return;
    day.winRun = { presses: runPresses(), percent: percent, gold: R.gold, hits: R.hits, won: true, ticket: R.ticket || '', look: myLook(),
                   continues: CHAIN.length };
    day.winSent = ''; save();
    keepPending({ date: DAY, num: NUM, presses: day.winRun.presses, ticket: day.winRun.ticket, look: day.winRun.look });
    sendWin();
  }
  // An escape that hasn't gone yet (no name saved, or no connection) is also kept apart from the day (ddr-escape), so
  // the next day's dungeon doesn't wipe it: it goes as soon as there's a name, for as long as the api takes that day
  // (about two days). Before this, a day's escape was lost the moment the next day's first run was saved.
  var PEND_KEY = KP + '-escape', pendBusy = false;
  function pending() { try { return JSON.parse(localStorage.getItem(PEND_KEY)) || null; } catch (e) { return null; } }
  function keepPending(p) { if (saving && !KIDS) try { localStorage.setItem(PEND_KEY, JSON.stringify(p)); } catch (e) {} }
  function markPending(date) { var p = pending(); if (p && p.date === date && !p.unknown) { p.unknown = 1; keepPending(p); } }
  function dropPending(date) { var p = pending(); if (p && p.date === date) try { localStorage.removeItem(PEND_KEY); } catch (e) {} }
  // an earlier day's escape still to send, or null
  function pendingPast() { var p = pending(); return p && p.date !== DAY && Array.isArray(p.presses) ? p : null; }
  function nameRefused(name, why) {
    setName('');
    $('dd-nameinput').value = name;
    showName();
    var msg = $('dd-namemsg'); msg.className = ''; msg.textContent = why || 'Pick another name.';
  }
  function sendWin() {
    sendPending();
    var name = myName() || UNKNOWN, run = escape();
    if (!saving || !name || !run || day.winSent === name || day.bestSent === name) return;
    var msg = $('dd-namemsg');
    api('/api/runs', { date: DAY, name: name, presses: run.presses, ticket: run.ticket || '', look: run.look || null }).then(function (r) {
      day.winSent = name;
      if (r.etched) day.etched = name;
      save();
      if (name === UNKNOWN) markPending(DAY); else dropPending(DAY);     // kept to claim, if it isn't claimed today
      if (r.champion) { champ = r.champion; champFor = DAY; }
      showName(); showEtched(mode === 'won');
    }, function (e) {
      if (e && e.status === 400 && e.body && e.body.error === 'ticket') {     // it'll never do: don't send it again
        day.winSent = name; save(); dropPending(DAY);
        if (popOpen) { msg.className = ''; msg.textContent = 'That escape couldn\'t be checked, so it can\'t be etched.'; }
      } else if (e && e.status === 400 && e.body && e.body.error === 'name') nameRefused(name, e.body.why);
      else if (popOpen) { msg.className = ''; msg.textContent = 'Couldn\'t send it just now. It\'ll go with your next run.'; }
    });
  }
  // an earlier day's escape: sent once there's a name; what came of it is said under the name in the end-of-run box
  function sendPending() {
    var p = pendingPast(), name = myName() || UNKNOWN;
    if (!saving || KIDS || !p || pendBusy || (name === UNKNOWN && p.unknown)) return;
    pendBusy = true;
    api('/api/runs', { date: p.date, name: name, presses: p.presses, ticket: p.ticket || '', look: p.look || null }).then(function (r) {
      pendBusy = false;
      if (name === UNKNOWN && r.etched) { markPending(p.date); showName(); return; }     // etched: still the player's to claim
      dropPending(p.date);
      showName();
      pendNote(r.etched ? 'Your escape from Dungeon #' + p.num + ' is etched in stone among the Escaped Souls.'
        : r.champion ? 'Your escape from Dungeon #' + p.num + ' went in, but ' + r.champion.name + ' escaped first that day.'
        : 'Your escape from Dungeon #' + p.num + ' couldn\'t be checked, so it can\'t be etched.');
    }, function (e) {
      pendBusy = false;
      if (e && e.status === 400 && e.body && e.body.error === 'name') nameRefused(name, e.body.why);
      else if (e && e.status === 400) {                                      // too long ago, or it couldn't be checked: it'll never do
        dropPending(p.date);
        pendNote('Your escape from Dungeon #' + p.num + ' came too late to be etched, or couldn\'t be checked.');
      }
    });
  }
  function pendNote(text) { var el = $('dd-pend'); el.textContent = text; el.hidden = !text; }
  var NAME_LABEL = $('dd-namelabel').textContent;
  function showName() {
    var name = myName(), form = $('dd-nameform'), as = $('dd-as'), p = pendingPast();
    form.hidden = !!name; as.hidden = !name;
    if (name) $('dd-asname').textContent = name;
    $('dd-namelabel').textContent = !p || name ? NAME_LABEL
      : p.unknown ? 'Your escape from Dungeon #' + p.num + ' is etched as ' + UNKNOWN + ': type your name to put yours there'
      : 'Your escape from Dungeon #' + p.num + ' isn\'t etched yet: type your name to send it';
  }
  function showEtched(won) {
    var el = $('dd-etched'), name = myName(), c = champFor === DAY && champ;
    el.className = ''; el.textContent = '';
    if (won && name && day.etched === name) {
      el.textContent = name + ' is etched in stone among the Escaped Souls. Every dungeon from tomorrow on is a level harder.';
    } else if (won && !name && day.etched === UNKNOWN) {
      el.className = 'late';
      el.textContent = 'You\'re etched in stone as ' + UNKNOWN + '. Type your name below to put yours there instead.';
    } else if (won && c) {
      el.className = 'late';
      el.textContent = c.name + ' escaped first today, at ' + timeOfDay(c.at) + ', and is etched in stone. Only the first escape is. Be quicker tomorrow!';
    } else if (won && !name) {
      // whether or not we've heard back who was first: without a name an escape can't be etched, so say so plainly
      el.className = 'late';
      el.textContent = (champFor === DAY ? 'Nobody escaped before you today. ' : 'You escaped! ') + 'Type your name below to be etched in stone among the Escaped Souls.';
    }
    el.hidden = !won || !el.textContent;
  }
  function timeOfDay(at) {
    try { return new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); } catch (e) { return String(at).slice(11, 16); }
  }
  $('dd-nameform').addEventListener('submit', function (e) {
    e.preventDefault();
    var input = $('dd-nameinput'), msg = $('dd-namemsg'), name = input.value.replace(/\s+/g, ' ').trim();
    var why = name.length < 2 ? 'At least 2 letters.' : name.length > 16 ? '16 letters at most.'
      : !/^[A-Za-z0-9 ._'-]+$/.test(name) ? 'Letters, numbers, spaces and . _ - \' only.' : !/[A-Za-z]/.test(name) ? 'At least one letter.' : '';
    if (why) { msg.className = ''; msg.textContent = why; input.focus(); return; }
    setName(name);
    msg.className = 'ok'; msg.textContent = '';
    day.winSent = ''; day.bestSent = ''; save();
    showName();
    sendWin();
    $('dd-rename').focus();                                  // not Play again: the Enter that saved it would press it too
  });
  $('dd-rename').addEventListener('click', function () {
    $('dd-nameinput').value = myName();
    setName('');
    showName();
    $('dd-nameinput').focus();
  });
  // who escaped first today, if anybody has
  function loadChampion() {
    api('/api/champion?date=' + DAY).then(function (r) {
      champ = r.champion; champFor = DAY;
      if (popOpen) { showName(); showEtched(mode === 'won'); }
    }, function () {});
  }
  function openHall() {
    hallOpen = true;
    var hall = $('dd-hall'), list = $('dd-hlist'), note = $('dd-hnote');
    list.textContent = ''; note.textContent = 'Reading the stones...';
    hall.hidden = false;
    setTimeout(function () { $('dd-hclose').focus(); }, 50);
    api('/api/hall').then(function (r) {
      var name = myName().toLowerCase().replace(/[^a-z0-9]/g, '');
      note.textContent = !r.total ? 'No name has been carved in stone yet. Escape the dungeon and yours will be the first.'
        : plural(r.total, 'escaped soul') + ' so far.' + (r.total > r.champions.length ? ' The latest ' + r.champions.length + ' are shown.' : '');
      r.champions.forEach(function (c) {
        var li = document.createElement('li'), hn = document.createElement('div'), b = document.createElement('b'),
            span = document.createElement('span'), act = document.createElement('div');
        var mine = name && c.name.toLowerCase().replace(/[^a-z0-9]/g, '') === name;
        if (mine) li.className = 'me';
        li.style.setProperty('--w', wear(c.date).toFixed(2));
        hn.className = 'dd-hn'; act.className = 'dd-hact';
        b.textContent = c.name;
        if (mine) { var you = document.createElement('i'); you.className = 'dd-hyou'; you.textContent = 'YOU'; span.appendChild(you); }
        span.appendChild(document.createTextNode('#' + c.num + ' \u00b7 ' + nice(c.date) +
          (c.date.slice(0, 4) !== today().slice(0, 4) ? ', ' + c.date.slice(0, 4) : '') + ' \u00b7 Level ' + ((c.level || 0) + 1) +
          (c.gold != null ? ' \u00b7 ' + c.gold + ' gold' : '')));        // an escape etched by hand has no run, so no gold
        // carried on from checkpoints: how many times, in a chip of its own
        if (c.continues) { var ct = document.createElement('i'); ct.className = 'dd-hcont'; ct.textContent = plural(c.continues, 'continue'); ct.title = 'Carried on from a checkpoint ' + plural(c.continues, 'time'); span.appendChild(ct); }
        hn.appendChild(b); hn.appendChild(span); li.appendChild(hn); li.appendChild(act);
        if (c.replay && c.date < today()) {
          var a = document.createElement('a');
          a.className = 'dd-hwatch'; a.href = '/?watch=' + c.date; a.textContent = 'Watch';
          a.setAttribute('aria-label', 'Watch ' + c.name + '\'s escape, ' + nice(c.date));
          act.appendChild(a);
        } else {
          // today's escape (its replay opens tomorrow), or one with no replay: a Watch that can't be pressed, the same size as the others
          var soon = document.createElement('span'), why = c.replay ? 'the replay opens tomorrow' : 'no replay was kept';
          soon.className = 'dd-hwatch off'; soon.textContent = 'Watch'; soon.title = why.charAt(0).toUpperCase() + why.slice(1);
          soon.setAttribute('role', 'link'); soon.setAttribute('aria-disabled', 'true');
          soon.setAttribute('aria-label', 'Watch ' + c.name + '\'s escape: ' + why);
          act.appendChild(soon);
        }
        list.appendChild(li);
      });
      fitNames();
    }, function () { note.textContent = 'The stones can\'t be read right now. Try again in a moment.'; });
  }
  // how worn a name's block is, 0 to 1: quickly at first, then slower, all the way at four months
  function wear(date) {
    var days = Math.max(0, (Date.parse(today()) - Date.parse(date)) / 864e5);
    return days > 0 ? Math.min(1, Math.log(1 + days) / Math.log(121)) : 0;
  }
  // a name fills its block's line: a long one is carved smaller (16 W's fit a phone 320 wide), and only if it still can't fit, on two lines
  function fitNames() {
    var bs = $('dd-hlist').querySelectorAll('b');
    for (var i = 0; i < bs.length; i++) {
      var b = bs[i], size = 19.2;
      b.classList.remove('dd-wrap'); b.style.fontSize = '';
      while (b.scrollWidth > b.clientWidth + 1 && size > 13.6) { size -= 0.8; b.style.fontSize = size + 'px'; }
      if (b.scrollWidth > b.clientWidth + 1) b.classList.add('dd-wrap');
    }
  }
  addEventListener('resize', function () { if (hallOpen) fitNames(); });
  function closeHall() { hallOpen = false; $('dd-hall').hidden = true; if (popOpen) $('dd-again').focus(); else canvas.focus(); }
  $('dd-hallbtn').addEventListener('click', function (e) { e.stopPropagation(); openHall(); });
  $('dd-hall2').addEventListener('click', openHall);
  $('dd-hclose').addEventListener('click', closeHall);
  $('dd-hall').addEventListener('click', function (e) { if (e.target === this) closeHall(); });
  sendWin();                                                 // an escape from before a name was typed, or before a lost connection
  watchSetup();
  if (!CHAMP && !KIDS) cutShort().then(function () { loadStats(); if (mode === 'ready' && $('dd-pop').className === 'start') { popOpen = false; startBox(); } });   // a run a reload cut short counted, then the day's toughest spots
  startBox();

  /* ---------- The Book of Souls: every day's dungeon, a month at a time ---------- */
  // /api/month gives a month's days (api/book.js). A month that's over is kept here once it's read; this one is read
  // again each time the Book opens. A day is shaded by how far everybody got: the darker, the deeper they fell.
  var bookOpen = false, bookMonth = DAY.slice(0, 7), bookSel = null, bookCache = {}, bookFirst = '2026-12';
  var LONG_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  function shiftMonth(m, by) { var d = new Date(m + '-01T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() + by); return d.toISOString().slice(0, 7); }
  function openBook() {
    bookOpen = true;
    $('dd-book').hidden = false;
    bookMonth = DAY.slice(0, 7); bookSel = DAY;
    delete bookCache[bookMonth];
    showMonth();
    setTimeout(function () { $('dd-bclose').focus(); }, 50);
  }
  function closeBook() { bookOpen = false; $('dd-book').hidden = true; if (popOpen) $('dd-again').focus(); else canvas.focus(); }
  function showMonth() {
    var m = bookMonth, y = +m.slice(0, 4), mo = +m.slice(5, 7);
    $('dd-bmonth').textContent = LONG_MONTHS[mo - 1] + ' ' + y;
    $('dd-bprev').disabled = m <= bookFirst;
    $('dd-bnext').disabled = m >= DAY.slice(0, 7);
    var got = bookCache[m];
    drawMonth(m, got ? got.days : null);
    if (got) return;
    $('dd-bnote').textContent = 'Turning the pages...';
    api('/api/month?m=' + m).then(function (r) {
      bookFirst = (r.first || '2026-12-01').slice(0, 7);
      bookCache[m] = r;
      if (bookOpen && bookMonth === m) { $('dd-bprev').disabled = m <= bookFirst; drawMonth(m, r.days); }
    }, function () { if (bookMonth === m) $('dd-bnote').textContent = 'The Book is sealed right now. Try again in a moment.'; });
  }
  function drawMonth(m, days) {
    var grid = $('dd-bgrid'), start = new Date(m + '-01T12:00:00Z'), lead = start.getUTCDay(), n = 0, souls = 0, freed = 0, i;
    grid.textContent = '';
    for (i = 0; i < lead; i++) grid.appendChild(document.createElement('i'));
    for (var d = new Date(start); d.toISOString().slice(0, 7) === m; d.setUTCDate(d.getUTCDate() + 1)) {
      var date = d.toISOString().slice(0, 10), p = days && days[date], b = document.createElement('button');
      b.type = 'button';
      b.innerHTML = '<span class="n">' + d.getUTCDate() + '</span>';
      if (p) {
        var gone = p.plays - p.escaped;
        souls += gone; freed += p.escaped; n++;
        b.innerHTML += '<span class="s">' + gone + '<small>' + (gone === 1 ? 'soul' : 'souls') + '</small></span>' +
          (p.champion ? '<svg class="c" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8l4 4 4-7 4 7 4-4-2 11H6z"/></svg>' : '');
        // the darker the day, the shorter everybody got
        if (p.plays) {
          var dark = (100 - p.average) / 100;
          b.style.setProperty('--shade', 'rgba(' + Math.round(120 - 60 * dark) + ',' + Math.round(20 + 10 * (1 - dark)) + ',12,' + (0.15 + 0.75 * dark).toFixed(2) + ')');
          if (dark > 0.45) b.className = 'dark';
        }
        if (p.today) b.className += ' today';
        b.setAttribute('aria-label', nice(date) + ': ' + gone + (gone === 1 ? ' soul' : ' souls') + ' devoured' + (p.champion ? ', escaped by ' + p.champion.name : ''));
        b.addEventListener('click', (function (dt) { return function () { bookSel = dt; drawMonth(m, days); }; })(date));
      } else {
        b.disabled = true;
        b.setAttribute('aria-label', nice(date) + (date > DAY ? ': not yet' : ''));
      }
      grid.appendChild(b);
    }
    while (grid.children.length < 42) grid.appendChild(document.createElement('i'));   // always six weeks, so the Book stays one size
    if (!days) { if (!$('dd-bday').firstChild) showDay(null, { plays: 0, blank: true }); return; }   // its rows held open while the page turns
    $('dd-bnote').textContent = n ? plural(souls, 'soul') + ' devoured this month' + (freed ? ', ' + plural(freed, 'escape') : ', not one escape') + '.' : 'No dungeon this month.';
    // the day shown: the one picked, else today, else the month's last
    var keys = Object.keys(days).sort();
    if (!days[bookSel]) bookSel = keys[keys.length - 1];
    if (bookSel) { var sel = grid.querySelectorAll('button')[+bookSel.slice(8) - 1]; if (sel) sel.className += ' sel'; showDay(bookSel, days[bookSel]); }
    else showDay(null, { plays: 0 });
  }
  function showDay(date, p) {
    var el = $('dd-bday'), d = date && new Date(date + 'T12:00:00Z'), gone = p.plays - p.escaped;
    el.textContent = '';
    var h = document.createElement('h3'), sub = document.createElement('p');
    h.textContent = d ? WEEKDAYS[d.getUTCDay()] + ', ' + LONG_MONTHS[d.getUTCMonth()] + ' ' + d.getUTCDate() : (p.blank ? '\u00a0' : 'No dungeon this month');
    sub.className = 'sub';
    sub.textContent = d ? 'Dungeon #' + p.num + ' · ' + (p.level != null ? 'Level ' + (p.level + 1) + ' · ' : '') + (p.today ? 'still being played' : plural(p.plays, 'run')) : '\u00a0';
    el.appendChild(h); el.appendChild(sub);
    // every day has the same rows, empty or not, so the Book stays one size whatever happened that day
    var none = !p.plays, cols = [['Souls', none ? '-' : gone], ['Escaped', none ? '-' : p.escaped], ['Avg', none ? '-' : p.average + '%'],
      ['Median', none || p.median == null ? '-' : p.median + '%'], ['Best', none ? '-' : p.best + '%'], ['Worst', none ? '-' : p.worst + '%']];
    var t = document.createElement('table');
    t.innerHTML = '<thead><tr>' + cols.map(function (c) { return '<th scope="col">' + c[0] + '</th>'; }).join('') + '</tr></thead><tbody><tr>' +
      cols.map(function (c) { return '<td>' + c[1] + '</td>'; }).join('') + '</tr></tbody>';
    el.appendChild(t);
    var who = document.createElement('p');
    who.className = 'who';
    if (!d) who.textContent = '\u00a0';
    else if (none) who.textContent = p.today ? 'Nobody has entered yet today.' : 'Nobody entered.';
    else if (p.champion) {
      // the name on a line of its own, so the longest one still fits
      who.appendChild(document.createTextNode('Escaped first, at ' + timeOfDay(p.champion.at) + ', by'));
      var c = document.createElement('span'); c.className = 'champ'; c.textContent = p.champion.name; who.appendChild(c);
      if (p.champion.replay && !p.today && date < today()) {
        var wa = document.createElement('a');
        wa.className = 'dd-bwatch'; wa.href = '/?watch=' + date; wa.textContent = 'Watch the escape';
        who.appendChild(wa);
      }
    } else who.textContent = p.today ? 'No soul has escaped yet.' : 'No soul escaped.';
    el.appendChild(who);
    // the day's report, once the day is over
    var rp = document.createElement('p');
    rp.className = 'rep';
    if (d) {
      var rb = document.createElement('button');
      rb.type = 'button'; rb.className = 'dd-breport';
      if (p.today || date >= today()) { rb.disabled = true; rb.textContent = 'Report tomorrow'; rb.title = 'The report opens once the day is over'; }
      else { rb.textContent = 'Read the report'; rb.addEventListener('click', function () { openReport(date, rb); }); }
      rp.appendChild(rb);
    } else rp.textContent = '\u00a0';
    el.appendChild(rp);
    var tp = document.createElement('p');
    tp.className = 'fed';
    tp.textContent = p.tough && p.tough.length ? 'Where it fed best: ' + p.tough.map(function (s) { return s.at + '%'; }).join(', ') + '.' : '\u00a0';
    el.appendChild(tp);
  }
  $('dd-bookbtn').addEventListener('click', function (e) { e.stopPropagation(); openBook(); });
  $('dd-book2').addEventListener('click', openBook);
  $('dd-bclose').addEventListener('click', closeBook);
  $('dd-book').addEventListener('click', function (e) { if (e.target === this) closeBook(); });
  $('dd-bprev').addEventListener('click', function () { if (bookMonth > bookFirst) { bookMonth = shiftMonth(bookMonth, -1); showMonth(); } });
  $('dd-bnext').addEventListener('click', function () { if (bookMonth < DAY.slice(0, 7)) { bookMonth = shiftMonth(bookMonth, 1); showMonth(); } });

  /* ---------- A day's report, once it's over: how far its runs got, where they lost their hearts, its bosses, its
     items and how much room its jumps have ---------- */
  // reports/YYYY-MM-DD.json, written by the daily job (else /api/report; api/report.js): the day's counts, and the
  // dungeon's part (where things are, the room each jump has) once the daily job has worked it out. Opened from the Book, or at /?report=YYYY-MM-DD.
  var reportOpen = false, reportDate = null, reportCache = {}, reportFrom = null;
  var LOOT_NAMES = { light: 'Holy Light', shield: 'Shield', boots: 'Winged Boots', chest: 'Treasure chest', bag: 'Bag of gold' };
  var BOSS_NAMES = { troll: 'The troll', demon: 'The demon', lich: 'The lich', boss: 'The dragon' };
  // what a heart can be lost to (api/report.js), as one and as many: a walker or a flyer looks different in every zone
  var THING_NAMES = { pit: ['a pit', 'pits'], crate: ['a crate', 'crates'], barrel: ['a barrel', 'barrels'], planks: ['planks', 'planks'],
    spikes: ['spikes', 'spikes'], flame: ['a fire jet', 'fire jets'], bat: ['a flyer', 'flyers'], beam: ['a low beam', 'low beams'],
    arrow: ['an arrow', 'arrows'], skeleton: ['a walker', 'walkers'], archer: ['an archer', 'archers'], knight: ['a knight', 'knights'],
    stalker: ['a stalker', 'stalkers'], risen: ['the risen dead', 'the risen dead'], thrall: ['a frozen thrall', 'frozen thralls'],
    lurker: ['a bog lurker', 'bog lurkers'], mimic: ['a mimic', 'mimics'], eel: ['a grate eel', 'grate eels'],
    puffcap: ['a puffcap', 'puffcaps'], sandworm: ['a sandworm', 'sandworms'], vine: ['a strangler vine', 'strangler vines'],
    pendulum: ['a pendulum', 'pendulums'], bolt: ['a lightning rod', 'lightning rods'], sentry: ['a crystal sentry', 'crystal sentries'], golem: ['an ash golem', 'ash golems'],
    roller: ['a bone roller', 'bone rollers'], wyrm: ['an ember wyrmling', 'ember wyrmlings'], vampire: ['a vampire', 'vampires'],
    slime: ['a slime', 'slimes'], troll: ['the troll', 'the troll'], demon: ['the demon', 'the demon'], lich: ['the lich', 'the lich'],
    boss: ['the dragon', 'the dragon'] };
  function pct(a, b) { return b ? Math.round(100 * a / b) : 0; }
  function titleCase(s) { return s.toLowerCase().replace(/\b\w/g, function (c) { return c.toUpperCase(); }); }
  function openReport(date, from) {
    reportOpen = true; reportDate = date; reportFrom = from || null;
    $('dd-report').hidden = false;
    var d = new Date(date + 'T12:00:00Z');
    $('dd-rsub').textContent = WEEKDAYS[d.getUTCDay()] + ', ' + LONG_MONTHS[d.getUTCMonth()] + ' ' + d.getUTCDate() + ', ' + d.getUTCFullYear();
    $('dd-rbody').textContent = '';
    if (reportCache[date]) drawReport(reportCache[date]);
    else {
      $('dd-rbody').innerHTML = '<p class="dd-rnote">Reading the bones...</p>';
      // the daily job's file (CloudFront serves it, no api call), else the api, for a day that has no file yet
      fetchReport(date).then(function (r) {
        reportCache[date] = r;
        if (reportOpen && reportDate === date) drawReport(r);
      }, function () { if (reportDate === date) $('dd-rbody').innerHTML = '<p class="dd-rnote">The report is sealed right now. Try again in a moment.</p>'; });
    }
    setTimeout(function () { $('dd-rclose').focus(); }, 50);
  }
  function fetchReport(date) {
    return fetch('/reports/' + date + '.json').then(function (res) {
      if (!res.ok) throw new Error(res.status);
      return res.json();
    }).then(null, function () { return api('/api/report?date=' + date); });
  }
  function closeReport() {
    reportOpen = false; $('dd-report').hidden = true;
    var back = reportFrom; reportFrom = null;
    if (back && document.body.contains(back)) back.focus(); else if (bookOpen) $('dd-bclose').focus(); else canvas.focus();
  }
  function section(title, intro) {
    var s = document.createElement('section'), h = document.createElement('h3');
    h.textContent = title; s.appendChild(h);
    if (intro) { var p = document.createElement('p'); p.className = 'dd-rintro'; p.textContent = intro; s.appendChild(p); }
    $('dd-rbody').appendChild(s);
    return s;
  }
  function drawReport(r) {
    var body = $('dd-rbody'), dg = r.dungeon, i, p;
    body.textContent = '';
    $('dd-rtitle').textContent = 'Dungeon #' + r.num + ' Report';
    // the runs that got at least as far as each percent (a run's end is counted at the percent it ended at)
    var hist = r.hist || {}, n = 0, reach = [];
    for (p = 100; p >= 0; p--) { n += +hist[p] || 0; reach[p] = n; }
    var lost = r.lost || {}, lostAll = 0;
    for (p = 0; p <= 100; p++) lostAll += +lost[p] || 0;
    var zones = zonePlan(r.date).map(function (z) { return titleCase(ZONES[z].name); });

    // the numbers
    var top = section(r.level != null ? 'Level ' + (r.level + 1) : 'The day');
    var none = !r.plays, cols = [['Runs', none ? '-' : r.plays], ['Escaped', none ? '-' : r.escaped + (r.plays ? ' (' + pct(r.escaped, r.plays) + '%)' : '')],
      ['Median', none || r.median == null ? '-' : r.median + '%'], ['Avg', none ? '-' : r.average + '%'], ['Best', none ? '-' : r.best + '%']];
    var t = document.createElement('table');
    t.className = 'dd-rnums';
    t.innerHTML = '<thead><tr>' + cols.map(function (c) { return '<th scope="col">' + c[0] + '</th>'; }).join('') + '</tr></thead><tbody><tr>' +
      cols.map(function (c) { return '<td>' + c[1] + '</td>'; }).join('') + '</tr></tbody>';
    top.appendChild(t);
    var who = document.createElement('p');
    who.className = 'dd-rwho';
    if (r.champion) {
      who.appendChild(document.createTextNode('Escaped first at ' + timeOfDay(r.champion.at) + ' by '));
      var c = document.createElement('b'); c.textContent = r.champion.name; who.appendChild(c);
      who.appendChild(document.createTextNode(r.champion.hits ? ', ' + plural(r.champion.hits, 'heart') + ' lost.' : ', not a heart lost.'));
      if (r.champion.replay) { var wa = document.createElement('a'); wa.className = 'dd-bwatch'; wa.href = '/?watch=' + r.date; wa.textContent = 'Watch'; who.appendChild(wa); }
    } else who.textContent = none ? 'Nobody entered.' : 'No soul escaped.';
    top.appendChild(who);
    if (none && !dg) return;

    // the run, drawn: how many were still going at each percent, the hearts lost there, and the room each jump has
    var map = section('How far they got', none ? 'Nobody entered, but the dungeon is still here.' :
      'The share of runs still going at each point, and below it the hearts lost there. Touch or hover for what\'s there.' +
      // the first days kept less: how far each run got from partway through the first day, the hearts lost from the next
      (reach[0] < r.plays ? ' How far each run got was only kept for ' + reach[0] + ' of the day\'s ' + r.plays + ' runs: the shares here are of those.' : '') +
      (!lostAll ? ' Where hearts were lost wasn\'t kept yet on this day.' : ''));
    // drawn at the size it's shown (within reason), so its words stay the same size on a phone
    var W = Math.max(300, Math.min(520, $('dd-rbody').clientWidth || 440)), X0 = 34, XW = W - X0 - 8, x = function (q) { return X0 + XW * q / 100; };
    var svg = '<svg class="dd-rchart" viewBox="0 0 ' + W + ' 250" role="img" aria-label="How far the runs got, the hearts lost and the room for each jump">';
    // the zones, banded, named along the top
    for (i = 0; i < 4; i++) {
      // each zone's name kept inside its band (a long one is cut short on a phone)
      svg += '<clipPath id="dd-rz' + i + '"><rect x="' + x(i * 25) + '" y="0" width="' + (XW / 4 - 3) + '" height="20"/></clipPath>' +
        '<rect x="' + x(i * 25) + '" y="0" width="' + XW / 4 + '" height="250" class="z' + (i % 2) + '"/>' +
        '<text x="' + (x(i * 25) + 3) + '" y="11" class="zn' + (XW / 4 < 100 ? ' sm' : '') + '" clip-path="url(#dd-rz' + i + ')">' +
        (XW / 4 < 100 ? zones[i].replace(/^The /, '') : zones[i]) + '</text>';
    }
    // still going: a step line, 100% at the top
    var Y0 = 18, YH = 82, y = function (s) { return Y0 + YH * (1 - s); };
    if (!none) {
      var d = 'M' + x(0) + ',' + y(1);
      for (p = 1; p <= 100; p++) d += 'L' + x(p) + ',' + y(reach[p - 1] ? reach[p] / reach[0] : 0) ;
      svg += '<path d="' + d + 'L' + x(100) + ',' + y(0) + 'L' + x(0) + ',' + y(0) + 'Z" class="go"/>' +
             '<path d="' + d + '" class="gol"/>';
    }
    svg += '<text x="' + (X0 - 3) + '" y="' + (Y0 + 4) + '" class="ax">100%</text><text x="' + (X0 - 3) + '" y="' + (Y0 + YH) + '" class="ax">0</text>' +
           '<line x1="' + X0 + '" x2="' + (X0 + XW) + '" y1="' + (Y0 + YH) + '" y2="' + (Y0 + YH) + '" class="base"/>';
    // the hearts lost at each percent
    var H0 = 112, HH = 52, most = 1;
    for (p = 0; p <= 100; p++) most = Math.max(most, +lost[p] || 0);
    if (!lostAll && !none) svg += '<text x="' + X0 + '" y="' + (H0 + 30) + '" class="lb">Not kept yet on this day.</text>';
    for (p = 0; p <= 100; p++) if (+lost[p]) {
      var h = Math.max(1.5, HH * lost[p] / most);
      svg += '<rect x="' + (x(p) - 1.6) + '" y="' + (H0 + HH - h) + '" width="3.2" height="' + h + '" rx="1" class="lost"/>';
    }
    svg += '<text x="' + (X0 - 3) + '" y="' + (H0 + 8) + '" class="ax">' + most + '</text><text x="' + (X0 - 3) + '" y="' + (H0 + HH) + '" class="ax">0</text>' +
           '<line x1="' + X0 + '" x2="' + (X0 + XW) + '" y1="' + (H0 + HH) + '" y2="' + (H0 + HH) + '" class="base"/>' +
           '<text x="' + X0 + '" y="' + (H0 - 3) + '" class="lb">Hearts lost</text>';
    // each jump: how much room it has (the taller, the easier), the tight ones darker
    var J0 = 186, JH = 46, CAP = 1000, jumps = dg && dg.jumps, ms = dg ? dg.ms : 1000 / 60;
    var room = function (j) { return Math.round((j[1] + j[2] + 1) * ms); };
    if (jumps) {
      jumps.forEach(function (j) {
        var v = Math.min(CAP, room(j));
        svg += '<circle cx="' + x(j[0] / 10) + '" cy="' + (J0 + JH - JH * v / CAP) + '" r="2.6" class="' + (v < 100 ? 'jt' : 'j') + '"/>';
      });
      svg += '<text x="' + (X0 - 3) + '" y="' + (J0 + 4) + '" class="ax">1s+</text><text x="' + (X0 - 3) + '" y="' + (J0 + JH) + '" class="ax">0</text>' +
             '<line x1="' + X0 + '" x2="' + (X0 + XW) + '" y1="' + (J0 + JH) + '" y2="' + (J0 + JH) + '" class="base"/>' +
             '<text x="' + X0 + '" y="' + (J0 - 4) + '" class="lb">Room for each jump (lower is tighter, red under 0.1s)</text>';
    } else svg += '<text x="' + X0 + '" y="' + (J0 + 20) + '" class="lb">The jumps haven\'t been timed yet: check back tomorrow.</text>';
    // the bosses: a line down through everything, named at the bottom
    (dg ? dg.bosses : []).forEach(function (b) {
      svg += '<line x1="' + x(b.at / 10) + '" x2="' + x(b.at / 10) + '" y1="14" y2="240" class="bl"/>' +
             '<text x="' + Math.min(x(b.at / 10), X0 + XW - 14) + '" y="248" class="bn">' + titleCase(BOSS_NAMES[b.k].slice(4)) + '</text>';
    });
    svg += '<line class="cross" x1="0" x2="0" y1="14" y2="240" visibility="hidden"/></svg>';
    var box = document.createElement('div');
    box.className = 'dd-rmap';
    box.innerHTML = svg + '<div class="dd-rtip" hidden></div>';
    map.appendChild(box);
    hoverMap(box, r, reach, x, X0, XW, W);

    // the toughest spots, and what's there
    if (r.tough && r.tough.length) {
      var ts = section('Where it fed best', 'The stretches where the most hearts were lost (' + lostAll + ' in all).');
      var ul = document.createElement('ul'); ul.className = 'dd-rlist';
      r.tough.forEach(function (sp) {
        var li = document.createElement('li'), here = thingsNear(dg, sp.at, 15);
        li.innerHTML = '<b>' + sp.at + '%</b><span>' + plural(sp.lost, 'heart') + ' lost (' + pct(sp.lost, lostAll) + '%)' +
          (here.length ? ': ' + here.join(', ') : '') + '</span>';
        ul.appendChild(li);
      });
      ts.appendChild(ul);
    }

    // the bosses: how many got to each, and how many of those got past
    if (dg && dg.bosses.length && !none) {
      var bs = section('The bosses', 'How many runs reached each one, and how many of those got past.');
      var bt = document.createElement('table'); bt.className = 'dd-rtab';
      bt.innerHTML = '<thead><tr><th scope="col">Boss</th><th scope="col">At</th><th scope="col">Reached</th><th scope="col">Got past</th></tr></thead>';
      var tb = document.createElement('tbody');
      dg.bosses.forEach(function (b) {
        var at = Math.floor(b.at / 10), came = reach[at] || 0, past = b.k === 'boss' ? r.escaped : reach[Math.min(100, at + 2)] || 0;
        var tr = document.createElement('tr');
        tr.innerHTML = '<th scope="row">' + BOSS_NAMES[b.k] + '</th><td>' + at + '%</td><td>' + came + ' (' + pct(came, reach[0]) + '%)</td><td>' +
          past + (came ? ' (' + pct(past, came) + '%)' : '') + '</td>';
        tb.appendChild(tr);
      });
      bt.appendChild(tb); bs.appendChild(bt);
    }

    // the items: how many runs that reached each one took it
    if (dg && dg.loot.length && !none) {
      var got = r.got || {}, counted = Object.keys(got).length > 0;
      var is = section('The items', counted ? 'How many of the runs that reached each one picked it up.' :
        'Items weren\'t counted yet on this day: only where they were.');
      var it = document.createElement('table'); it.className = 'dd-rtab dd-ritems';
      it.innerHTML = '<thead><tr><th scope="col">Item</th><th scope="col">At</th><th scope="col">Reached</th><th scope="col">Took it</th></tr></thead>';
      var ib = document.createElement('tbody');
      dg.loot.forEach(function (o, k) {
        var at = Math.ceil(o.at / 10), came = reach[at] || 0, g = +got[k] || 0, tr = document.createElement('tr');
        tr.innerHTML = '<th scope="row"><i class="dd-ri ' + o.p + '"></i>' + LOOT_NAMES[o.p] + '</th><td>' + at + '%</td><td>' + came + '</td><td>' +
          (counted ? (came ? '<span class="dd-rbar"><i style="width:' + Math.min(100, pct(g, came)) + '%"></i></span>' : '') + g + (came ? ' (' + pct(g, came) + '%)' : '') : '-') + '</td>';
        ib.appendChild(tr);
      });
      it.appendChild(ib); is.appendChild(it);
    }

    // the jumps: zone by zone, and the tightest
    if (jumps && jumps.length) {
      var js = section('The jumps', 'How much room each jump of a clean way through has: how far early or late it can come and still get through without losing a heart.');
      var zt = document.createElement('table'); zt.className = 'dd-rtab';
      zt.innerHTML = '<thead><tr><th scope="col">Zone</th><th scope="col">Jumps</th><th scope="col">Typical</th><th scope="col">Tightest</th></tr></thead>';
      var zb = document.createElement('tbody');
      for (i = 0; i < 4; i++) {
        var zj = jumps.filter(function (j) { return Math.min(3, Math.floor(j[0] / 250)) === i; }).map(room).sort(function (a, b) { return a - b; });
        var tr2 = document.createElement('tr');
        tr2.innerHTML = '<th scope="row">' + zones[i] + '</th><td>' + zj.length + '</td><td>' + (zj.length ? secs(zj[zj.length >> 1]) : '-') + '</td><td>' +
          (zj.length ? secs(zj[0]) : '-') + '</td>';
        zb.appendChild(tr2);
      }
      zt.appendChild(zb); js.appendChild(zt);
      var tight = jumps.slice().sort(function (a, b) { return room(a) - room(b); }).slice(0, 5);
      var tl = document.createElement('ul'); tl.className = 'dd-rlist';
      var hd = document.createElement('p'); hd.className = 'dd-rintro'; hd.textContent = 'The five tightest, and the hearts lost near each:';
      js.appendChild(hd);
      tight.forEach(function (j) {
        var at = Math.round(j[0] / 10), near = 0, here = thingsNear(dg, at, 8);
        for (var q = at - 1; q <= at + 1; q++) near += +lost[q] || 0;
        var li = document.createElement('li');
        li.innerHTML = '<b>' + at + '%</b><span>' + secs(room(j)) + ' of room' + (here.length ? ', ' + here.join(', ') : '') +
          (none ? '' : ' (' + plural(near, 'heart') + ' lost there)') + '</span>';
        tl.appendChild(li);
      });
      js.appendChild(tl);
    }
  }
  function secs(v) { return v >= 1000 ? (v / 1000).toFixed(1) + 's' : v + ' ms'; }
  // what's within reach of a percent (in tenths of a percent either side), the most of a kind first, three at most
  function thingsNear(dg, at, span) {
    if (!dg) return [];
    var out = [];
    Object.keys(dg.things).forEach(function (k) {
      var c = dg.things[k].filter(function (v) { return Math.abs(v - at * 10) <= span; }).length;
      if (c && THING_NAMES[k]) out.push([c, c > 1 && THING_NAMES[k][1] !== THING_NAMES[k][0] ? (c > 2 ? c + ' ' : 'two ') + THING_NAMES[k][1] : THING_NAMES[k][0]]);
    });
    return out.sort(function (a, b) { return b[0] - a[0]; }).slice(0, 3).map(function (o) { return o[1]; });
  }
  // the map's hover: a line through the charts at the percent under the pointer, and what happened there
  function hoverMap(box, r, reach, x, X0, XW, W) {
    var svgEl = box.querySelector('svg'), tip = box.querySelector('.dd-rtip'), cross = svgEl.querySelector('.cross'), dg = r.dungeon;
    function show(e) {
      var rc = svgEl.getBoundingClientRect(), vx = (e.clientX - rc.left) / rc.width * W, q = Math.round((vx - X0) / XW * 100);
      if (q < 0 || q > 100) { hide(); return; }
      cross.setAttribute('x1', x(q)); cross.setAttribute('x2', x(q)); cross.setAttribute('visibility', 'visible');
      var lines = ['<b>' + q + '%</b>'];
      if (r.plays) lines.push(pct(reach[q] || 0, reach[0]) + '% of runs still going (' + (reach[q] || 0) + ')', plural(+r.lost[q] || 0, 'heart') + ' lost here');
      var here = thingsNear(dg, q, 6);
      if (here.length) lines.push('Here: ' + here.join(', '));
      if (dg && dg.jumps) {
        var j = dg.jumps.filter(function (v) { return Math.abs(v[0] - q * 10) <= 5; });
        if (j.length) lines.push('A jump: ' + secs(Math.min.apply(null, j.map(function (v) { return Math.round((v[1] + v[2] + 1) * dg.ms); }))) + ' of room');
      }
      tip.innerHTML = lines.join('<br>');
      tip.hidden = false;
      var left = (x(q) / W) * rc.width, w = tip.offsetWidth;
      tip.style.left = Math.max(0, Math.min(rc.width - w, left - w / 2)) + 'px';
    }
    function hide() { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); }
    svgEl.addEventListener('pointermove', show);
    svgEl.addEventListener('pointerdown', show);
    svgEl.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') hide(); });
  }
  // /?report=YYYY-MM-DD: a day's report, opened with the page (only once the day is over)
  var rq = /[?&]report=(\d{4}-\d\d-\d\d)(?:&|$)/.exec(location.search);
  if (rq && !KIDS && rq[1] < DAY && rq[1] >= '2026-12-01') setTimeout(function () { openReport(rq[1]); }, 0);
  $('dd-rclose').addEventListener('click', closeReport);
  $('dd-report').addEventListener('click', function (e) { if (e.target === this) closeReport(); });

  /* ---------- About: how it works ---------- */
  var aboutOpen = false;
  function openAbout() { aboutOpen = true; $('dd-about').hidden = false; setTimeout(function () { $('dd-aok').focus(); }, 50); }
  function closeAbout() { aboutOpen = false; $('dd-about').hidden = true; if (popOpen) $('dd-again').focus(); else canvas.focus(); }
  $('dd-aboutbtn').addEventListener('click', function (e) { e.stopPropagation(); openAbout(); });
  $('dd-about2').addEventListener('click', openAbout);       // the same panel, from the end-of-run popup
  $('dd-aclose').addEventListener('click', closeAbout);
  $('dd-aok').addEventListener('click', closeAbout);
  $('dd-about').addEventListener('click', function (e) { if (e.target === this) closeAbout(); });
  // Credits: who made it, from the end-of-run popup
  var creditsOpen = false;
  function openCredits() { creditsOpen = true; $('dd-credits').hidden = false; setTimeout(function () { $('dd-cok').focus(); }, 50); }
  function closeCredits() { creditsOpen = false; $('dd-credits').hidden = true; if (popOpen) $('dd-again').focus(); else canvas.focus(); }
  $('dd-credits2').addEventListener('click', openCredits);
  $('dd-cclose').addEventListener('click', closeCredits);
  $('dd-cok').addEventListener('click', closeCredits);
  $('dd-credits').addEventListener('click', function (e) { if (e.target === this) closeCredits(); });

  /* ---------- The Armory: the day's gold buys the hero's clothes (a demo for now: ?shop turns it on, ?shop=off off) ---------- */
  // Every run's gold goes in the purse, won or lost. The purse, what's bought and what's worn are this browser's and
  // this dungeon's only (localStorage ddr-shop): the next dungeon starts the hero over in rags with an empty purse.
  // Prices: a run that gets about halfway collects 100 to 200 gold (tools/measure_winrate/gold.mjs: the solver's way
  // through has about 200 by halfway and 540 at the exit), so the plainest things cost about a run and the best two.
  var SHOP = false;
  try {
    var shopQ = /[?&]shop(?:=([^&]*))?/.exec(location.search);
    if (shopQ) { if (shopQ[1] === 'off') localStorage.removeItem(KP + '-shopdemo'); else localStorage.setItem(KP + '-shopdemo', '1'); }
    SHOP = !KIDS && !CHAMP && localStorage.getItem(KP + '-shopdemo') === '1';
  } catch (err) {}
  var DYES = [['crimson', 'Crimson', '#b91c1c'], ['royal', 'Royal blue', '#1d4ed8'], ['forest', 'Forest green', '#15803d'],
    ['violet', 'Violet', '#7e22ce'], ['teal', 'Teal', '#0f766e'], ['ember', 'Ember', '#ea580c'], ['rose', 'Rose', '#be185d'],
    ['coal', 'Coal', '#27272a'], ['bone', 'Bone white', '#e7e5e4'], ['gold', 'Royal gold', '#ca8a04']];
  var LEATHER = [['tan', 'Tan', '#a16207'], ['brown', 'Brown', '#78350f'], ['black', 'Black', '#1c1917'], ['oxblood', 'Oxblood', '#7f1d1d'],
    ['gold', 'Gilded', '#ca8a04']];
  var HAIRS = [['black', 'Black', '#111111'], ['brown', 'Brown', '#4a2c16'], ['auburn', 'Auburn', '#9a3412'], ['blond', 'Blond', '#d4a017'],
    ['white', 'White', '#e7e5e4'], ['blue', 'Blue', '#2563eb'], ['green', 'Green', '#16a34a'], ['pink', 'Pink', '#db2777']];
  var METALS = [['steel', 'Steel', '#e5e7eb'], ['bronze', 'Bronze', '#c2793d'], ['dark', 'Blackened', '#52525b'], ['frost', 'Frost', '#7dd3fc'],
    ['blood', 'Bloodsteel', '#dc2626'], ['gold', 'Gold', '#facc15']];
  var SLOTS = [['head', 'Head'], ['chest', 'Chest'], ['legs', 'Legs'], ['boots', 'Boots'], ['cape', 'Cape'], ['weapon', 'Weapon']];
  // a kind of thing to wear: its slot, its name, its price, the colors it comes in and what it does to the figure
  var KINDS = [
    { id: 'band', slot: 'head', name: 'Headband', price: 100, dyes: DYES, put: function (c, v) { c.head = 'band'; c.band = v; } },
    { id: 'hood', slot: 'head', name: 'Hood', price: 150, dyes: DYES, put: function (c, v) { c.head = 'hood'; c.hood = v; } },
    { id: 'mane', slot: 'head', name: 'Horn and braid', price: 150, dyes: HAIRS, put: function (c, v) { c.head = 'hair'; c.hair = v; } },
    { id: 'helm', slot: 'head', name: 'Plumed helmet', price: 250, dyes: DYES, put: function (c, v) { c.head = 'helmet'; c.plume = v; } },
    { id: 'tunic', slot: 'chest', name: 'Tunic', price: 100, dyes: DYES, put: function (c, v) { c.body = v; c.tunic = shade(v, 0.75); } },
    { id: 'harness', slot: 'chest', name: 'Leather harness', price: 150, dyes: LEATHER, put: function (c, v) { c.body = c.skin; c.tunic = v; c.strap = true; } },
    { id: 'mail', slot: 'chest', name: 'Chainmail', price: 250, dyes: DYES, put: function (c, v) { c.body = '#9ca3af'; c.tunic = v; } },
    { id: 'pants', slot: 'legs', name: 'Trousers', price: 100, dyes: LEATHER.slice(0, 4).concat(DYES), put: function (c, v) { c.legs = v; } },
    { id: 'boots', slot: 'boots', name: 'Boots', price: 100, dyes: LEATHER.slice(0, 4).concat(DYES), put: function (c, v) { c.boots = v; } },
    { id: 'cape', slot: 'cape', name: 'Cape', price: 200, dyes: DYES, put: function (c, v) { c.cape = v; } },
    { id: 'dagger', slot: 'weapon', name: 'Dagger', price: 150, dyes: METALS, put: function (c, v) { c.weapon = 'dagger'; c.metal = v; } },
    { id: 'sword', slot: 'weapon', name: 'Sword', price: 250, dyes: METALS, put: function (c, v) { c.weapon = 'sword'; c.metal = v; } },
    { id: 'axe', slot: 'weapon', name: 'Axe', price: 250, dyes: METALS, put: function (c, v) { c.weapon = 'axe'; c.metal = v; } }
  ];
  var ITEMS = {};                                            // every color of every kind, by id ('hood:teal'); gold costs 50 more
  KINDS.forEach(function (k) {
    k.items = k.dyes.map(function (d) {
      var it = { id: k.id + ':' + d[0], kind: k, name: d[1] + ' ' + k.name.toLowerCase(), color: d[2], price: k.price + (d[0] === 'gold' ? 50 : 0) };
      ITEMS[it.id] = it; return it;
    });
  });
  var BARE = HERO;                                           // the day's hero, for their skin: in rags until they buy something
  function dress(worn) {
    var c = { look: 'bare', skin: BARE.skin, body: BARE.skin, tunic: shade(BARE.skin, 0.88), legs: '#8a7b66', boots: shade(BARE.skin, 0.8),
              head: 'plain', hair: '#4a2c16', weapon: null, cape: null };
    SLOTS.forEach(function (s) { var it = ITEMS[worn[s[0]]]; if (it) it.kind.put(c, it.color); });
    return c;
  }
  var SHOP_KEY = KP + '-shop', shop = { date: DAY, earned: 0, spent: 0, owned: [], worn: {} };
  try { var shopSaved = JSON.parse(localStorage.getItem(SHOP_KEY)); if (shopSaved && shopSaved.date === DAY) shop = shopSaved; } catch (err) {}
  function saveShop() { try { localStorage.setItem(SHOP_KEY, JSON.stringify(shop)); } catch (err) {} }
  // Gold that couldn't have been won isn't taken: a run adds at most RUN_MAX (more than any run can collect: every coin,
  // bag, chest, stomp, plank and boss bonus in a dungeon comes to about 1,450 to 1,520, measured on 20 dungeons, and an
  // escape that tries for gold gets about 550), and the purse holds at most PURSE_MAX (about 9 escapes or 30 ordinary
  // runs without buying anything; the dearest thing is 300). What's kept is checked when the page loads: numbers that
  // are numbers, things that are for sale, and no more bought than the gold spent pays for. The purse is the browser's,
  // so this stops a quick edit, not a determined one; it's only clothes.
  var RUN_MAX = 1600, PURSE_MAX = 5000;
  function whole(v) { return typeof v === 'number' && isFinite(v) && v > 0 ? Math.floor(v) : 0; }
  (function checkShop() {
    shop.earned = whole(shop.earned); shop.spent = whole(shop.spent);
    var paid = 0, owned = [];
    (Array.isArray(shop.owned) ? shop.owned : []).forEach(function (id) {
      var it = ITEMS[id];
      if (it && owned.indexOf(id) < 0 && paid + it.price <= shop.spent) { paid += it.price; owned.push(id); }
    });
    shop.owned = owned;
    var worn = {};
    if (shop.worn && typeof shop.worn === 'object') SLOTS.forEach(function (s) { var id = shop.worn[s[0]]; if (owned.indexOf(id) >= 0 && ITEMS[id].kind.slot === s[0]) worn[s[0]] = id; });
    shop.worn = worn;
    if (shop.earned < shop.spent) shop.earned = shop.spent;
    if (shop.earned - shop.spent > PURSE_MAX) shop.earned = shop.spent + PURSE_MAX;
    if (SHOP && shopSaved && shopSaved.date === DAY) saveShop();
  })();
  function purse() { return Math.max(0, Math.min(PURSE_MAX, shop.earned - shop.spent)); }
  function earn(g) {
    if (!SHOP) return;
    g = Math.min(whole(g), RUN_MAX);
    if (!g) return;
    shop.earned = Math.min(shop.earned + g, shop.spent + PURSE_MAX); saveShop(); shopButton();
  }
  function shopButton() {
    $('dd-shoprow').hidden = !SHOP;
    $('dd-shopgold').textContent = purse().toLocaleString() + ' gold';
  }
  // the hero between replays: on a watch page the champion as they ran, else the player's own clothes, else the day's hero
  function homeHero() { return CHAMP && CHAMP.look ? dress(CHAMP.look) : SHOP ? dress(shop.worn) : BARE; }
  HERO = homeHero();
  // what the hero has on for a run, kept with it so its replay shows it (null: no Armory, the day's own hero)
  function myLook() { return SHOP ? Object.assign({}, shop.worn) : null; }
  shopButton();

  // the shop: a slot at a time, a tile for each thing (and None); a tap tries it on the figure, the button buys or wears it
  var shopOpen = false, shopSlot = 'head', shopSel = null, mqRAF = 0;
  function owns(id) { return shop.owned.indexOf(id) >= 0; }
  function trying() { var w = Object.assign({}, shop.worn); if (shopSel) w[shopSlot] = shopSel; else delete w[shopSlot]; return w; }
  function shopDraw() {
    $('dd-purse').textContent = purse().toLocaleString() + (purse() >= PURSE_MAX ? ' (full)' : '');
    $('dd-shoptabs').innerHTML = SLOTS.map(function (s) {
      return '<button type="button" role="tab" data-slot="' + s[0] + '" aria-selected="' + (s[0] === shopSlot) + '">' + s[1] + '</button>';
    }).join('');
    var tiles = [{ id: '', name: 'Nothing', color: null, price: 0 }];
    KINDS.forEach(function (k) { if (k.slot === shopSlot) tiles = tiles.concat(k.items); });
    $('dd-shopgrid').innerHTML = tiles.map(function (it) {
      var worn = (shop.worn[shopSlot] || '') === it.id, have = !it.id || owns(it.id), sel = (shopSel || '') === it.id;
      var tag = worn ? 'Wearing' : have ? 'Yours' : it.price + ' gold';
      return '<button type="button" class="dd-ware' + (sel ? ' sel' : '') + (have ? ' have' : '') + (!have && it.price > purse() ? ' dear' : '') +
        '" data-id="' + it.id + '" aria-pressed="' + sel + '"><i' + (it.color ? ' style="background:' + it.color + '"' : ' class="none"') + '></i><span>' +
        it.name + '</span><em>' + tag + '</em></button>';
    }).join('');
    var it = ITEMS[shopSel], btn = $('dd-shopbuy'), worn = (shop.worn[shopSlot] || null) === (shopSel || null);
    if (worn) { btn.textContent = 'Wearing it'; btn.disabled = true; }
    else if (!it || owns(it.id)) { btn.textContent = it ? 'Wear it' : 'Take it off'; btn.disabled = false; }
    else if (it.price > purse()) { btn.textContent = 'Need ' + (it.price - purse()) + ' more gold'; btn.disabled = true; }
    else { btn.textContent = 'Buy for ' + it.price + ' gold'; btn.disabled = false; }
  }
  function shopAct() {
    var it = ITEMS[shopSel];
    if (it && !owns(it.id)) {
      if (it.price > purse()) return;
      shop.spent += it.price; shop.owned.push(it.id); sfx('coin');
    }
    if (shopSel) shop.worn[shopSlot] = shopSel; else delete shop.worn[shopSlot];
    saveShop(); HERO = dress(shop.worn); shopButton(); shopDraw();
  }
  function mannequin() {
    var cv = $('dd-mq'), g = cv.getContext('2d'), w = cv.width, h = cv.height, keep = ctx;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h);
    var fl = g.createRadialGradient(w / 2, h - 18, 4, w / 2, h - 18, w / 2);
    fl.addColorStop(0, 'rgba(250,204,21,.28)'); fl.addColorStop(1, 'rgba(250,204,21,0)');
    g.fillStyle = fl; g.fillRect(0, h - 40, w, 40);
    var t = performance.now() / 1000, pose = Math.floor(t * 5) % 2 ? 'runA' : 'runB';
    ctx = g;
    try { figure(dress(trying()), pose, w / 2, h - 18, { scale: h / 90 }); } finally { ctx = keep; }
    mqRAF = shopOpen ? requestAnimationFrame(mannequin) : 0;
  }
  function openShop() {
    if (!SHOP) return;
    shopOpen = true; shopSel = shop.worn[shopSlot] || null;
    $('dd-shop').hidden = false; shopDraw();
    if (!mqRAF) mannequin();
    setTimeout(function () { var b = $('dd-shoptabs').querySelector('[aria-selected="true"]'); if (b) b.focus(); }, 50);
  }
  function closeShop() {
    shopOpen = false; $('dd-shop').hidden = true;
    if (popOpen) $('dd-again').focus(); else canvas.focus();
  }
  $('dd-shopbtn').addEventListener('click', openShop);
  $('dd-sclose').addEventListener('click', closeShop);
  $('dd-sdone').addEventListener('click', closeShop);
  $('dd-shopbuy').addEventListener('click', shopAct);
  $('dd-shop').addEventListener('click', function (e) { if (e.target === this) closeShop(); });
  $('dd-shoptabs').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    shopSlot = b.getAttribute('data-slot'); shopSel = shop.worn[shopSlot] || null; shopDraw();
    var nb = $('dd-shoptabs').querySelector('[data-slot="' + shopSlot + '"]'); if (nb) nb.focus();
  });
  $('dd-shopgrid').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    shopSel = b.getAttribute('data-id') || null; shopDraw();
    var nb = $('dd-shopgrid').querySelector('[data-id="' + (shopSel || '') + '"]'); if (nb) nb.focus();
  });

  /* ---------- keeping the game: install it as an app, or bookmark it ---------- */
  // Chrome and Edge (Android and desktop) say when the page can be installed: the button then shows their own Install
  // prompt. Safari on an iPhone or iPad never does, so there the button explains Share, then Add to Home Screen. Any
  // other browser on a computer gets how to bookmark it (no page can add a bookmark itself), anything else on a phone
  // the browser menu's Add to Home screen. Already running as the installed app: nothing shows.
  var installEvt = null, NAV = window.navigator, UA = NAV.userAgent || '';
  var IOS = /iPad|iPhone|iPod/.test(UA) || (/Macintosh/.test(UA) && NAV.maxTouchPoints > 1);
  var MAC = /Mac/.test(NAV.platform || UA);
  function installed() {
    return !!(NAV.standalone || (window.matchMedia && (matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches && !inFullNow())));
  }
  function inFullNow() { return !!(document.fullscreenElement || document.webkitFullscreenElement); }
  // installed from this browser: remembered, until the browser offers to install it again (it was removed)
  function gotApp(on) { try { if (on) localStorage.setItem(KP + '-app', '1'); else localStorage.removeItem(KP + '-app'); } catch (e) {} }
  function hasApp() { try { return localStorage.getItem(KP + '-app') === '1'; } catch (e) { return false; } }
  function appWay() {
    if (KIDS || installed()) return null;
    if (installEvt) return { label: 'Install the app', how: null };
    if (hasApp()) return null;
    if (IOS) return { label: 'Add to your Home Screen', how: 'Tap the Share button (the square with the arrow), then Add to Home Screen. It opens full screen, like an app.' };
    if (window.matchMedia && matchMedia('(pointer: coarse)').matches) return { label: 'Add to your Home screen', how: 'Open your browser\'s menu and choose Add to Home screen (or Install app).' };
    return { label: 'Bookmark it', how: 'Press ' + (MAC ? '⌘D' : 'Ctrl+D') + ' to bookmark Daily Dungeon Runner, and come back for tomorrow\'s dungeon.' };
  }
  function showApp() {
    var way = appWay();
    Array.prototype.forEach.call(document.querySelectorAll('.dd-getapp'), function (box) {
      box.hidden = !way;
      if (!way) return;
      box.querySelector('.dd-appbtn').textContent = way.label;
      var hint = box.querySelector('.dd-apphint');
      if (!way.how) hint.hidden = true; else hint.textContent = way.how;
    });
  }
  Array.prototype.forEach.call(document.querySelectorAll('.dd-getapp .dd-appbtn'), function (btn) {
    btn.addEventListener('click', function () {
      var hint = btn.parentNode.querySelector('.dd-apphint');
      if (installEvt) {
        var evt = installEvt;
        evt.prompt();
        evt.userChoice.then(function (c) { if (c && c.outcome === 'accepted') { installEvt = null; gotApp(true); } showApp(); }, function () {});
        return;
      }
      hint.hidden = !hint.hidden;
    });
  });
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); installEvt = e; gotApp(false); showApp(); });
  window.addEventListener('appinstalled', function () { installEvt = null; gotApp(true); showApp(); });
  showApp();
  // the service worker: what makes it installable, and the last dungeon with no connection (src/page/sw.js)
  if (!KIDS && 'serviceWorker' in NAV && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    setTimeout(function () { NAV.serviceWorker.register('/sw.js').catch(function () {}); }, 1500);
  }

  /* ---------- being told of each new dungeon: a notification, only if the player asks (api/push.js, sw.js) ---------- */
  // The server keeps the address the browser gives it and the hour, no name. Kept here in ddr-push: the hour, and when
  // the server was last told (told again each week, so one nobody opens any more is forgotten). An iPhone only has this
  // once the game is on its Home Screen; where a browser can't, nothing shows. The bell by the countdown and the button in
  // the About card turn it on and off. The browser's own question only ever comes after a tap on one of them, or on Call me.
  var WAKE_KEY = KP + '-push', wakeBusy = false, wakeWhy = '', wakeSaid = false;   // wakeSaid: the bell's line shows
  var WAKES = !KIDS && saving && 'serviceWorker' in NAV && 'PushManager' in window && 'Notification' in window &&
              (location.protocol === 'https:' || location.hostname === 'localhost');
  function wakeKept() { try { return JSON.parse(localStorage.getItem(WAKE_KEY)); } catch (e) { return null; } }
  function wakeKeep(v) { try { if (v) localStorage.setItem(WAKE_KEY, JSON.stringify(v)); else localStorage.removeItem(WAKE_KEY); } catch (e) {} }
  function waking() { return !!wakeKept() && Notification.permission === 'granted'; }
  // when to tell this player: as the dungeon opens if that's between 9 in the morning and 9 at night here, or else at 9
  function wakeAt() {
    var d = new Date(D.next), h = d.getHours();
    if (h < 9 || h > 20) d.setHours(9, 0, 0, 0);
    return d;
  }
  function showWake() {
    Array.prototype.forEach.call(document.querySelectorAll('.dd-wake'), function (box) {
      var btn = box.querySelector('.dd-appbtn'), hint = box.querySelector('.dd-apphint'), on = WAKES && waking();
      box.hidden = !WAKES;
      if (!WAKES) return;
      btn.disabled = wakeBusy;
      btn.textContent = wakeBusy ? 'One moment…' : on ? 'Stop telling me of new dungeons' : 'Tell me when a new dungeon opens';
      hint.textContent = wakeWhy || (on ? 'The dungeon will call you at about ' + wakeAt().toLocaleTimeString([], { hour: 'numeric' }) + ' each day.' : '');
      hint.hidden = !hint.textContent;
    });
    var bell = $('dd-bell'), lit = WAKES && waking(), msg = $('dd-bellmsg');
    bell.hidden = !WAKES;
    bell.disabled = wakeBusy;
    bell.setAttribute('aria-pressed', lit ? 'true' : 'false');
    bell.setAttribute('aria-label', 'Tell me when a new dungeon opens');
    bell.title = lit ? 'Stop telling me of new dungeons' : 'Tell me when a new dungeon opens';
    // the bell's line: only once it's been tapped, and gone the next time the box opens
    msg.textContent = !wakeSaid ? '' : wakeBusy ? 'One moment…' : wakeWhy ||
      (lit ? 'The dungeon will call you at about ' + wakeAt().toLocaleTimeString([], { hour: 'numeric' }) + ' each day.' : 'The dungeon won\'t call you.');
    msg.hidden = !msg.textContent;
  }
  // The dungeon offers to call, in the end-of-run box: after a player's first escape, and after the first run of a day when
  // they've played on an earlier one. Each once ever (kept in ddr-asked), never again after Not now, and never when it's on
  // already or the browser won't have it. It's a line in the box: playing on passes it by.
  var ASKED_KEY = KP + '-asked';
  function asked(add) {
    var a;
    try { a = JSON.parse(localStorage.getItem(ASKED_KEY)) || {}; } catch (e) { a = {}; }
    if (add) { a[add] = 1; try { localStorage.setItem(ASKED_KEY, JSON.stringify(a)); } catch (e) { a.no = 1; } }
    return a;
  }
  // played on an earlier day: the bestiary keeps the day each monster was first met
  function beenBefore() { return Object.keys(met).some(function (k) { return met[k].d < DAY; }); }
  function hideOffer() { $('dd-offer').hidden = true; wakeSaid = false; wakeWhy = ''; showWake(); }
  function showOffer(won) {
    hideOffer();
    if (!WAKES || waking() || Notification.permission === 'denied') return;
    var a = asked(), why = won ? 'escape' : day.tries === 1 && beenBefore() ? 'back' : '';
    if (!why || a.no || a[why]) return;
    if (asked(why).no) return;                                // can't be kept that it asked: it doesn't, rather than ask every time
    $('dd-offert').textContent = won ? 'You got out. The next dungeon is already hungry. Shall it call you?' : 'Back again. Shall the dungeon call you when it changes?';
    $('dd-offer').hidden = false;
  }
  function wakeKeyBytes(key) {
    var s = atob(key.replace(/-/g, '+').replace(/_/g, '/')), out = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }
  function wakeTell(sub) {
    var hour = wakeAt().getUTCHours();
    return api('/api/push', { sub: sub.toJSON(), hour: hour }).then(function () { wakeKeep({ hour: hour, at: Date.now() }); });
  }
  function wakeReg() { return NAV.serviceWorker.register('/sw.js').then(function () { return NAV.serviceWorker.ready; }); }
  function wakeOn() {
    // asked first, while it's still the player's tap (an iPhone insists)
    return Notification.requestPermission().then(function (p) {
      if (p !== 'granted') { var no = new Error('blocked'); no.blocked = p === 'denied'; no.quiet = p !== 'denied'; throw no; }
      return Promise.all([wakeReg(), api('/api/push')]);
    }).then(function (got) {
      var pm = got[0].pushManager, how = { userVisibleOnly: true, applicationServerKey: wakeKeyBytes(got[1].key) };
      return pm.subscribe(how).then(null, function (e) {
        if (e.name !== 'InvalidStateError') throw e;             // an old one, signed for with another key: a new one in its place
        return pm.getSubscription().then(function (old) { return old && old.unsubscribe(); }).then(function () { return pm.subscribe(how); });
      });
    }).then(wakeTell);
  }
  function wakeOff() {
    return wakeReg().then(function (reg) { return reg.pushManager.getSubscription(); }).then(function (sub) {
      if (!sub) return;
      // if the server can't be reached it finds out at the next push: the address is dead from here on
      return api('/api/push', { endpoint: sub.endpoint, off: true }).then(null, function () {}).then(function () { return sub.unsubscribe(); });
    }).then(function () { wakeKeep(null); });
  }
  function wakeFlip() {
    if (wakeBusy) return;
    wakeBusy = true; wakeWhy = ''; wakeSaid = true;
    $('dd-offer').hidden = true;                             // answered, whichever button it was
    var go = waking() ? wakeOff() : wakeOn();
    showWake();
    go.then(null, function (e) {
      if (e && e.quiet) wakeSaid = false;                    // the browser's question closed without an answer: nothing to say
      else wakeWhy = e && e.blocked ? 'Your browser blocks notifications from this page. Allow them in its site settings, then try again.'
        : 'The dungeon didn\'t answer. Try again in a moment.';
    }).then(function () { wakeBusy = false; showWake(); });
  }
  Array.prototype.forEach.call(document.querySelectorAll('.dd-wake .dd-appbtn'), function (btn) { btn.addEventListener('click', wakeFlip); });
  $('dd-bell').addEventListener('click', wakeFlip);
  $('dd-offeryes').addEventListener('click', function () { wakeFlip(); $('dd-again').focus(); });
  $('dd-offerno').addEventListener('click', function () { asked('no'); $('dd-offer').hidden = true; $('dd-again').focus(); });
  showWake();
  // still wanted: the server told again now and then, or when the clocks have changed
  if (WAKES && waking() && (wakeKept().hour !== wakeAt().getUTCHours() || Date.now() - wakeKept().at > 7 * 864e5)) {
    setTimeout(function () {
      wakeReg().then(function (reg) { return reg.pushManager.getSubscription(); }).then(function (sub) {
        if (sub) return wakeTell(sub);
        wakeKeep(null); showWake();
      }).catch(function () {});
    }, 4000);
  }

  /* ---------- input ---------- */
  function press() {
    /*DEV*/ if (devPaused) return; /*END DEV*/
    if (popOpen || hallOpen || aboutOpen || creditsOpen || bookOpen || beastsOpen || shopOpen || reportOpen) return;
    if (mode === 'ready') { if (CHAMP) watch(CHAMP); else startBox(); return; }
    if (REPLAY) { if (!replayOver()) togglePause(); return; }
    if (mode === 'run') { R.queued = true; return; }
    if (mode === 'down' && (downShown || clock - modeAt > 1)) showDown();
  }
  function start() {
    // left open past 4 AM: today's dungeon instead
    if (Date.now() >= D.next) { location.reload(); return; }
    close();
    REPLAY = null;
    reset();
    CHAIN = []; deadRun = null;
    mode = 'run'; modeAt = clock;
    sfx('start');
    getTicket(R, 0);
  }
  // the run's ticket from the server: when it started, so an escape can show it took as long as it should have
  function getTicket(run, tries) {
    if (!saving || KIDS) return;
    api('/api/start', { date: DAY }).then(function (r) { run.ticket = r.ticket; }, function () {
      if (R === run && mode === 'run' && tries < 2) setTimeout(function () { getTicket(run, tries + 1); }, 3000);
    });
  }
  canvas.addEventListener(window.PointerEvent ? 'pointerdown' : 'mousedown', function (e) {
    if (e.button > 0) return;
    e.preventDefault();
    SND.wake();
    if (e.pointerType !== 'touch' && e.pointerType !== 'pen') canvas.focus();   // off the buttons, for the keys after a click (a tap has none)
    press();
  });
  document.addEventListener('keydown', function (e) {
    var t = e.target, tag = t && t.tagName;
    if (hallOpen) { if (e.key === 'Escape') { e.preventDefault(); closeHall(); } return; }
    if (reportOpen) { if (e.key === 'Escape') { e.preventDefault(); closeReport(); } return; }
    if (bookOpen) {
      if (e.key === 'Escape') { e.preventDefault(); closeBook(); }
      else if (e.key === 'ArrowLeft' && tag !== 'BUTTON') $('dd-bprev').click();
      else if (e.key === 'ArrowRight' && tag !== 'BUTTON') $('dd-bnext').click();
      return;
    }
    if (aboutOpen) { if (e.key === 'Escape') { e.preventDefault(); closeAbout(); } return; }
    if (creditsOpen) { if (e.key === 'Escape') { e.preventDefault(); closeCredits(); } return; }
    if (shopOpen) { if (e.key === 'Escape') { e.preventDefault(); closeShop(); } return; }
    if (beastsOpen) { if (e.key === 'Escape') { e.preventDefault(); closeBeasts(); } return; }
    if (REPLAY && !popOpen && tag !== 'INPUT') {
      if (e.key === 'ArrowLeft') { e.preventDefault(); seekTo(rtick() - SKIP); return; }
      if (e.key === 'ArrowRight') { e.preventDefault(); seekTo(rtick() + SKIP); return; }
      if (e.key === 'Escape') { e.preventDefault(); replayDone(); return; }
    }
    if (popOpen) {
      SND.wake();
      // the box has no way to close it but its buttons: the run's Continue would be lost with it
      if (e.key === 'Escape') { e.preventDefault(); if (!$('dd-sure').hidden) askSure(false); }
      else if (!$('dd-sure').hidden) return;
      else if ((e.key === ' ' || e.key === 'Enter') && tag !== 'BUTTON' && tag !== 'INPUT' && clock - modeAt > 0.7) { e.preventDefault(); if (canContinue()) continueRun(); else start(); }
      return;
    }
    if ((e.key === 'm' || e.key === 'M') && tag !== 'INPUT' && tag !== 'TEXTAREA' && !e.ctrlKey && !e.metaKey) { SND.wake(); toggleMute(); return; }
    if (e.key !== ' ' && e.key !== 'ArrowUp' && e.key !== 'w' && e.key !== 'W') return;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return;
    e.preventDefault();
    SND.wake();
    if (!e.repeat) press();
  });
  // Play again with a checkpoint to go back to: asked first, so a slip of the finger doesn't throw the checkpoint away
  function again() {
    SND.wake();
    if (canContinue()) { askSure(true); return; }
    start(); canvas.focus();
  }
  // the question takes the two big buttons' place at their size, so nothing in the box moves
  function askSure(on) {
    var sure = $('dd-sure'), a = $('dd-again');
    if (on && !a.hidden) {
      var cs = getComputedStyle(a);
      sure.style.height = a.offsetHeight + 'px';
      sure.style.marginTop = cs.marginTop; sure.style.marginBottom = cs.marginBottom;
    }
    sure.hidden = !on;
    $('dd-pop').classList.toggle('sure', on);
    fitPop();
    setTimeout(function () { (on ? $('dd-surekeep') : canContinue() ? $('dd-cont') : $('dd-again')).focus(); }, 30);
  }
  $('dd-again').addEventListener('click', again);
  $('dd-surekeep').addEventListener('click', function () { askSure(false); });
  $('dd-sureyes').addEventListener('click', function () { SND.wake(); askSure(false); start(); canvas.focus(); });
  $('dd-cont').addEventListener('click', function () { SND.wake(); continueRun(); canvas.focus(); });

  /* ---------- the sound button (a tap mutes, M too) and its volume slider ---------- */
  var sndBtn = $('dd-sound'), sndVol = $('dd-vol');
  function showSound() {
    var off = SND.muted();
    sndBtn.className = off ? 'off' : '';
    sndBtn.setAttribute('aria-pressed', off ? 'true' : 'false');
    sndBtn.title = off ? 'Sound off: tap to turn on (M)' : 'Mute (M)';
    sndBtn.setAttribute('aria-label', off ? 'Turn sound on' : 'Mute');
    sndVol.value = Math.round(SND.vol() * 100);
  }
  function toggleMute() {
    if (SND.muted() && !SND.vol()) SND.set(0.7, false); else SND.set(null, !SND.muted());
    showSound();
    if (!SND.muted()) sfx('coin');
  }
  sndBtn.addEventListener('click', function (e) { e.stopPropagation(); SND.wake(); toggleMute(); canvas.focus(); });
  sndVol.addEventListener('input', function () { SND.wake(); SND.set(sndVol.value / 100, false); showSound(); });
  sndVol.addEventListener('change', function () { sfx('coin'); });
  showSound();
  $('dd-share').addEventListener('click', share);

  /* ---------- full screen: the browser's where there is one, else just the page (iPhone) ---------- */
  var docEl = document.documentElement, fullBtn = $('dd-full');
  var request = docEl.requestFullscreen || docEl.webkitRequestFullscreen;
  var native = !!(request && (document.fullscreenEnabled || document.webkitFullscreenEnabled));
  function inFull() { return !!(document.fullscreenElement || document.webkitFullscreenElement) || docEl.classList.contains('dd-play'); }
  function showFull() {
    var on = inFull();
    fullBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    fullBtn.title = on ? 'Exit full screen (Esc)' : 'Full screen';
    fullBtn.setAttribute('aria-label', fullBtn.title);
    fullBtn.className = on ? 'on' : '';
    setTimeout(resize, 60);
  }
  fullBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    if (native) {
      if (document.fullscreenElement || document.webkitFullscreenElement) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      else { try { var r = request.call(docEl); if (r && r.catch) r.catch(function () { docEl.classList.add('dd-play'); showFull(); }); } catch (err) { docEl.classList.add('dd-play'); } }
    } else docEl.classList.toggle('dd-play');
    showFull();
    canvas.focus();
  });
  document.addEventListener('fullscreenchange', showFull);
  document.addEventListener('webkitfullscreenchange', showFull);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && docEl.classList.contains('dd-play')) { docEl.classList.remove('dd-play'); showFull(); } });

  /* ---------- a step ---------- */
  function tick() {
    /*DEV*/ devBoxes = []; var devHits = R.hits; /*END DEV*/
    var s = R.s;
    if (mode === 'run') {
      var j = !!(R.auto ? R.auto[R.f] : R.queued); R.queued = false;
      if (j) R.presses.push(R.f);
      var ev = RULES.step(L, R, j, listen);
      /*DEV*/ if (devGod) { R.hits = devHits; R.over = null; } /*END DEV*/
      if (ev === 'air') R.spin = 0.42;
      if (ev === 'jump' || ev === 'air' || ev === 'land') sfx(ev);
      if (ev === 'grab') sfx('land');                         // caught a rope
      if (ev === 'let') sfx('jump');                          // let go of it
      if (ev === 'creak') { shake = Math.max(shake, 0.18); say('CREAK...', 0, -60); }   // a bridge starts to go
      if (R.over === 'down') {
        if (REPLAY && REPLAY.tries && REPLAY.at < REPLAY.tries.length - 1) { replayOn(); return; }   // it was carried on from here
        down(); return;
      }
      R.spin = Math.max(0, R.spin - DT); R.downT = Math.max(0, R.downT - DT);
      if (s.light > 0 && Math.random() < 0.6) parts.push({ x: PX - 8 + (Math.random() - 0.5) * 20, y: s.y - 10 - Math.random() * 50, vx: -90, vy: -60, t: 0, life: 0.5, c: Math.random() < 0.5 ? '#fff' : '#fde68a', r: 2.5 });
      var pr = progress();
      while ((R.mile || 0) < MILES.length && pr >= MILES[R.mile || 0][0]) {
        var ml = MILES[R.mile || 0]; R.mile = (R.mile || 0) + 1;
        say(ml[1], 0, -14, 'mile'); sfx('mile');
        burst(VW / 2 - SHIFT, -30, ['#facc15', '#fff', P.torch.main], 10 + 8 * R.mile, 160 + 40 * R.mile);
      }
      var hx = xAt(R.t);
      if (ZPLAN) {
        var zz = zoneAt(ZPLAN, hx, E.PX, E.RUN);
        if (zz.i !== R.zone) { R.zone = zz.i; flashes.push({ text: ZONES[ZPLAN[zz.i]].name, x: 0, y: -150, t: 0, kind: 'zone', col: ZONES[ZPLAN[zz.i]].torch[1] }); }
      }
      // an archer lets fly (on the screen)
      for (var a = 0; a < L.arrows.length; a++) {
        var c = L.arrows[a];
        if (c.ts > R.t - DT && c.ts <= R.t && !c.from.dead && c.x0 - hx < VW - SHIFT - PX) sfx('arrow');
      }
      R.seen = Math.max(R.seen || 0, hx + VW - SHIFT - PX);
      spot(hx);
      if (DEMON) {
        if (!R.demonSeen && DEMON.x - hx < 820) {
          R.demonSeen = true; sfx('growl'); shake = 0.4;
          say('A DEMON!', 0, -14, 'mile');
        }
      }
      (L.minis || []).forEach(function (mo) {
        if (mo.k === 'demon') return;
        R.seenMini = R.seenMini || {};
        if (!R.seenMini[mo.k] && mo.x - hx < 820) {
          R.seenMini[mo.k] = true; shake = 0.35;
          if (mo.k === 'troll') {
            sfx('trollroar'); say('A TROLL!', 0, -14, 'mile');
          } else {
            sfx('lich'); say('THE LICH!', 0, -14, 'mile');
          }
        }
        if (mo.k === 'troll' && R.seenMini.troll && !(R.past && R.past.troll) && R.t >= mo.t0) {
          var k0 = Math.floor((R.t - mo.t0) / mo.every), k1 = Math.floor((R.t - DT - mo.t0) / mo.every);
          if (k0 !== k1 || R.t - DT < mo.t0) { sfx('slam'); shake = Math.max(shake, 0.18); }
        }
      });
      if (BOSS && !R.slain) {
        if (!R.bossSeen && BOSS.x - hx < 760) {
          R.bossSeen = true; sfx('roar'); shake = 0.35;
          say('A DRAGON!', 0, -14, 'mile');
        }
        if (R.bossSeen && !R.passed && E.flameOn(BOSS, R.t) && !E.flameOn(BOSS, R.t - DT) && BOSS.x - hx > -40) sfx('breath');
      }
      if (R.over === 'exit') finish();
    } else if (mode === 'finale') {
      var f = R.fin; f.t += DT;
      var tx = doorScreen() + DOOR_W / 2, ty = GROUND;
      if (f.t < 0.35) { f.x += speedAt(END_X) * DT; f.y = Math.min(GROUND, f.y + 300 * DT); }
      else if (f.t < 1.0) {
        if (!f.from) f.from = { x: f.x, y: f.y };
        var k = (f.t - 0.35) / 0.65;
        f.x = f.from.x + (tx - f.from.x) * k;
        f.y = f.from.y + (ty - f.from.y) * k - Math.sin(k * Math.PI) * 120;
      } else { f.x = tx; f.y = ty; if (!f.won) { f.won = true; burst(tx, ty - 60, ['#facc15', '#fff', P.torch.main, P.banner], 40, 260); win(); } }
    }
  }

  /* =====================================================================================================
   * Drawing. The picture is 900 tall (the dungeon's play strip is its lower half); it's as wide as the window,
   * and on a tall phone the extra height goes above and below.
   * ===================================================================================================== */
  var VW = W, TOPX = 0, BOTX = 0, SHIFT = 0;
  function scroll() { return mode === 'finale' || mode === 'won' ? END_X - PX : xAt(R.t) - PX; }
  function h2(i, j) { var v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v); }
  function rx0() { return -SHIFT; }
  function rx1() { return VW - SHIFT; }
  // How much of a stalker shows, from how far it is in front of the hero (fx: where it is on the screen): all of it
  // until STALK_FAR, nothing from STALK_NEAR in, and nothing once you're past it. In the dungeon's own pixels, so it's
  // the same on every screen: the narrowest (MINW) shows about 460 of them in front of the hero, so it's always seen
  // whole before it fades. Stomped, it shows again as it falls (drawn apart from this).
  var STALK_FAR = 300, STALK_NEAR = 180;
  function stalkerSeen(o, fx) {
    var gap = fx - o.w / 2 - (PX + E.HALF);
    return Math.max(0, Math.min(1, (gap - STALK_NEAR) / (STALK_FAR - STALK_NEAR)));
  }

  function sigil(kind, x, y, s, col) {
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.fillStyle = col; ctx.strokeStyle = col; ctx.lineWidth = 2;
    ctx.beginPath();
    if (kind === 'tower') { ctx.rect(-6, -6, 12, 16); ctx.rect(-8, -10, 4, 5); ctx.rect(-2, -10, 4, 5); ctx.rect(4, -10, 4, 5); ctx.fill(); }
    else if (kind === 'sword') { ctx.rect(-1.5, -12, 3, 18); ctx.rect(-7, 4, 14, 3); ctx.rect(-1.5, 7, 3, 5); ctx.fill(); }
    else if (kind === 'crown') { ctx.moveTo(-10, 6); ctx.lineTo(-10, -6); ctx.lineTo(-5, 0); ctx.lineTo(0, -9); ctx.lineTo(5, 0); ctx.lineTo(10, -6); ctx.lineTo(10, 6); ctx.closePath(); ctx.fill(); }
    else if (kind === 'key') { ctx.arc(0, -6, 5, 0, 6.283); ctx.stroke(); ctx.fillRect(-1.5, -1, 3, 14); ctx.fillRect(1, 8, 5, 2.5); ctx.fillRect(1, 4, 4, 2.5); }
    else if (kind === 'skull') { ctx.arc(0, -2, 8, 0, 6.283); ctx.fill(); ctx.fillRect(-5, 4, 10, 6); ctx.fillStyle = P.banner; ctx.beginPath(); ctx.arc(-3, -2, 2.4, 0, 6.283); ctx.arc(3, -2, 2.4, 0, 6.283); ctx.fill(); }
    else if (kind === 'moon') { ctx.arc(0, 0, 9, 0.6, 5.7); ctx.arc(4, 0, 7, 5.4, 0.9, true); ctx.fill(); }
    else { ctx.moveTo(-10, 8); ctx.quadraticCurveTo(-8, -10, 4, -10); ctx.lineTo(10, -6); ctx.lineTo(4, -4); ctx.quadraticCurveTo(-2, 0, 6, 8); ctx.closePath(); ctx.fill(); }
    ctx.restore();
  }

  // the vault above the dungeon floor: the ceiling, arches, banners, chains, light from the high windows
  function sky(sc) {
    var a = rx0(), b = rx1();
    var g = ctx.createLinearGradient(0, -TOPX, 0, OFF + GROUND);
    g.addColorStop(0, P.sky0); g.addColorStop(0.55, P.sky1); g.addColorStop(1, P.sky2);
    ctx.fillStyle = g; ctx.fillRect(a, -TOPX, b - a, VH + TOPX + BOTX);
    // the vault's ribs
    var vo = sc * 0.08, v0 = Math.floor((a + vo) / 300) - 1;
    for (var vi = v0; vi < v0 + (b - a) / 300 + 3; vi++) {
      var vx = vi * 300 - vo;
      ctx.strokeStyle = P.stoneDark; ctx.lineWidth = 14;
      ctx.beginPath(); ctx.moveTo(vx, 300); ctx.quadraticCurveTo(vx + 150, -60 - TOPX * 0.5, vx + 300, 300); ctx.stroke();
    }
    // arches of the gallery, with windows of torchlight
    var ao = sc * 0.14, a0 = Math.floor((a + ao) / 180) - 1;
    for (var ai = a0; ai < a0 + (b - a) / 180 + 3; ai++) {
      var ax = ai * 180 - ao;
      ctx.fillStyle = P.stoneDark; ctx.fillRect(ax - 14, 120, 28, 340);
      ctx.fillStyle = 'rgba(0,0,0,.35)';
      ctx.beginPath(); ctx.moveTo(ax + 22, 460); ctx.lineTo(ax + 22, 200); ctx.quadraticCurveTo(ax + 90, 110, ax + 158, 200); ctx.lineTo(ax + 158, 460); ctx.fill();
      if (h2(ai, 3) < 0.45) {
        var fl = 0.5 + 0.2 * Math.sin(clock * 6 + ai);
        ctx.fillStyle = P.glow(0.25 * fl); ctx.beginPath(); ctx.arc(ax + 90, 260, 26, 0, 6.283); ctx.fill();
        ctx.fillStyle = P.glow(0.6); ctx.fillRect(ax + 82, 245, 16, 30);
        ctx.fillStyle = P.stoneDark; ctx.fillRect(ax + 89, 245, 2, 30); ctx.fillRect(ax + 82, 259, 16, 2);
      }
    }
    // shafts of light from the high windows
    for (var sh = 0; sh < 4; sh++) {
      var sx = ((sh * 420 - sc * 0.11) % (VW + 600) + VW + 600) % (VW + 600) - 300 - SHIFT;
      var lg = ctx.createLinearGradient(sx, 0, sx + 260, 760);
      lg.addColorStop(0, 'rgba(255,248,220,.10)'); lg.addColorStop(1, 'rgba(255,248,220,0)');
      ctx.fillStyle = lg; ctx.beginPath(); ctx.moveTo(sx, -TOPX); ctx.lineTo(sx + 50, -TOPX); ctx.lineTo(sx + 330, 780); ctx.lineTo(sx + 200, 780); ctx.closePath(); ctx.fill();
    }
    // banners hanging from the vault
    var bo = sc * 0.2, b0 = Math.floor((a + bo) / 260) - 1;
    for (var bi = b0; bi < b0 + (b - a) / 260 + 3; bi++) {
      var bnx = bi * 260 - bo + 80, sway = Math.sin(clock * 1.4 + bi) * 3;
      ctx.strokeStyle = '#57534e'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(bnx - 6, 40); ctx.lineTo(bnx + 62, 40); ctx.stroke();
      ctx.fillStyle = P.banner;
      ctx.beginPath(); ctx.moveTo(bnx, 40); ctx.lineTo(bnx + 56, 40); ctx.lineTo(bnx + 56 + sway, 200); ctx.lineTo(bnx + 28 + sway, 180); ctx.lineTo(bnx + sway, 200); ctx.closePath(); ctx.fill();
      ctx.fillStyle = P.trim; ctx.fillRect(bnx, 46, 56, 4); ctx.fillRect(bnx, 166, 56, 3);
      sigil(P.sigil, bnx + 28 + sway / 2, 104, 1.6, P.trim);
    }
    // chains hanging from the dark
    var co = sc * 0.3, c0 = Math.floor((a + co) / 150) - 1;
    for (var ci = c0; ci < c0 + (b - a) / 150 + 3; ci++) {
      if (h2(ci, 11) < 0.5) continue;
      var chx = ci * 150 - co + 40, len = 80 + h2(ci, 5) * 160;
      ctx.strokeStyle = '#44403c'; ctx.lineWidth = 2;
      for (var ly = -TOPX; ly < len; ly += 9) { ctx.beginPath(); ctx.ellipse(chx, ly, 2.5, 4.5, 0, 0, 6.283); ctx.stroke(); }
    }
    // the gallery's ledge, with carved stones
    ctx.fillStyle = P.stone; ctx.fillRect(a, 456, b - a, 44);
    ctx.fillStyle = P.stoneLight; ctx.fillRect(a, 456, b - a, 4);
    ctx.fillStyle = P.mortar;
    for (var fx = -((sc * 0.2) % 64) - SHIFT; fx < b; fx += 64) {
      ctx.fillRect(fx, 460, 2, 40);
      ctx.fillStyle = P.stoneDark; ctx.beginPath(); ctx.arc(fx + 32, 480, 7, 0, 6.283); ctx.fill(); ctx.fillStyle = P.mortar;
    }
    ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.fillRect(a, 496, b - a, 6);
  }

  /* ---------- the vault's life: things to look at up top (none of it touches the game) ---------- */
  // Every few seconds something happens in the vault above the floor: now and then the day's dragon flies over
  // (sometimes breathing fire), a swarm of bats, a ghost, a spider letting itself down, a rat or a skeleton on the
  // gallery ledge, eyes in the dark arches; and dust drifts in the light. Drawn with the vault, behind everything
  // the hero meets, and nothing here is in the physics or the rules: it's only there to look at (and to distract).
  var CALM = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var SKY_DRAGON = DRAGONS[((BOSS && BOSS.style) || 0) % DRAGONS.length];
  var VAULT = { big: null, small: null, nextBig: 6, nextSmall: 3, dragonAt: 10 + Math.random() * 8, motes: [] };
  function rnd(lo, hi) { return lo + Math.random() * (hi - lo); }
  function life(sc) {
    var a = rx0(), b = rx1(), top = -TOPX, low = 440;
    motes(a, b, top);
    if (CALM) return;
    var V = VAULT;
    if (!V.big && clock >= V.nextBig) {
      var kind = V.force || (clock >= V.dragonAt ? 'dragon' : Math.random() < 0.55 ? 'bats' : 'ghost');
      V.force = null;
      if (kind === 'dragon') V.dragonAt = clock + rnd(35, 60);
      var dir = Math.random() < 0.5 ? 1 : -1, speed = kind === 'dragon' ? 230 : kind === 'bats' ? 260 : 70;
      V.big = { kind: kind, t0: clock, dir: dir, speed: speed, dur: (b - a + 700) / speed, fire: Math.random() < 0.6,
                y: top + (low - top) * rnd(0.3, 0.55), s: kind === 'dragon' ? rnd(1.35, 1.65) : rnd(0.9, 1.1), said: false,
                bats: kind === 'bats' ? Array.apply(null, Array(14)).map(function () { return { dx: rnd(-140, 140), dy: rnd(-60, 60), ph: rnd(0, 6.3), s: rnd(0.7, 1.2) }; }) : null };
    }
    if (!V.small && clock >= V.nextSmall) {
      var r = Math.random(), sk = V.forceSmall || (r < 0.3 ? 'spider' : r < 0.55 ? 'rat' : r < 0.75 ? 'skeleton' : 'eyes'), d2 = Math.random() < 0.5 ? 1 : -1;
      V.forceSmall = null;
      V.small = { kind: sk, t0: clock, sc0: sc, dir: d2, said: false,
                  dur: sk === 'spider' ? 9 : sk === 'rat' ? (b - a + 120) / 240 : sk === 'skeleton' ? (b - a + 120) / 75 : 4.5,
                  x: rnd(a + 60, b - 60), drop: rnd(90, 200), arch: 0, eye: ['#fde047', '#ef4444', '#4ade80', '#c084fc'][Math.floor(Math.random() * 4)] };
      if (sk === 'eyes') V.small.arch = Math.floor((rnd(a + 80, b - 80) + sc * 0.14) / 180);
    }
    if (V.big) { var bt = clock - V.big.t0; if (bt >= V.big.dur) { V.big = null; V.nextBig = clock + rnd(5, 12); } else bigShow(V.big, bt, a, b); }
    if (V.small) { var st = clock - V.small.t0; if (st >= V.small.dur) { V.small = null; V.nextSmall = clock + rnd(3, 8); } else smallShow(V.small, st, sc, a, b, top); }
  }
  // dust in the light, always
  function motes(a, b, top) {
    var M = VAULT.motes;
    while (M.length < 22) M.push({ x: rnd(0, 1), y: rnd(0, 1), v: rnd(4, 12), ph: rnd(0, 6.3), r: rnd(0.8, 1.8) });
    ctx.fillStyle = 'rgba(255,248,220,.35)';
    for (var i = 0; i < M.length; i++) {
      var m = M[i], y = top + ((m.y * (456 - top) + clock * m.v) % (456 - top));
      var x = a + ((m.x * (b - a) + Math.sin(clock * 0.5 + m.ph) * 14) % (b - a) + (b - a)) % (b - a);
      ctx.globalAlpha = 0.4 + 0.6 * Math.abs(Math.sin(clock * 0.7 + m.ph));
      ctx.beginPath(); ctx.arc(x, y, m.r, 0, 6.283); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  function bigShow(o, t, a, b) {
    var x = o.dir > 0 ? a - 350 + o.speed * t : b + 350 - o.speed * t, u = t / o.dur;
    if (o.kind === 'dragon') {
      if (!o.said && u > 0.25) { o.said = true; sfx('far'); }
      skyDragon(x, o.y + Math.sin(t * 1.6) * 30, o.s, o.dir, t, o.fire && u > 0.42 && u < 0.62);
    } else if (o.kind === 'bats') {
      if (!o.said && u > 0.3) { o.said = true; sfx('squeak'); }
      for (var i = 0; i < o.bats.length; i++) {
        var q = o.bats[i];
        skyBat(x + q.dx + Math.sin(t * 3 + q.ph) * 14, o.y + q.dy + Math.sin(t * 1.3) * 26 + Math.cos(t * 2.5 + q.ph) * 10, q.s, t * 22 + q.ph, o.dir);
      }
    } else ghost(x, o.y - 30 + Math.sin(t * 1.8) * 16, Math.sin(Math.PI * u) * 0.6, t, o.dir);
  }
  function smallShow(o, t, sc, a, b, top) {
    var u = t / o.dur;
    if (o.kind === 'spider') {
      var hang = u < 0.3 ? u / 0.3 : u > 0.72 ? 1 - (u - 0.72) / 0.28 : 1, sx = o.x - (sc - o.sc0) * 0.3;
      var sy = top + 6 + o.drop * (1 - Math.pow(1 - hang, 2)) + (hang === 1 ? Math.sin(t * 2.2) * 5 : 0);
      ctx.strokeStyle = 'rgba(255,255,255,.45)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(sx, top); ctx.lineTo(sx, sy); ctx.stroke();
      spider(sx, sy, t);
    } else if (o.kind === 'rat' || o.kind === 'skeleton') {
      var v = o.kind === 'rat' ? 240 : 75, wx = (o.dir > 0 ? a - 60 + v * t : b + 60 - v * t) - (sc - o.sc0) * 0.2;
      if (o.kind === 'rat') { if (!o.said && u > 0.4) { o.said = true; sfx('squeak'); } rat(wx, 456, t, o.dir); }
      else figure(SKELETON, Math.floor(t * 3) % 2 ? 'walkA' : 'walkB', wx, 456, { scale: 0.75, flip: o.dir < 0 });
    } else {
      var ex = o.arch * 180 - sc * 0.14 + 90, fade = Math.min(1, t / 0.6, (o.dur - t) / 0.6);
      var blink = (t % 1.7) < 0.12 ? 0.15 : 1;
      ctx.save(); ctx.globalAlpha = Math.max(0, fade); ctx.fillStyle = o.eye; ctx.shadowColor = o.eye; ctx.shadowBlur = 10;
      for (var e = -1; e <= 1; e += 2) { ctx.beginPath(); ctx.ellipse(ex + e * 10 + Math.sin(t * 0.8) * 4, 330, 5, 3.5 * blink, 0, 0, 6.283); ctx.fill(); }
      ctx.restore();
    }
  }
  // the day's dragon, far up in the vault, facing dir
  function skyDragon(x, y, s, dir, t, breathing) {
    var d = SKY_DRAGON, up = Math.sin(t * 6.5), col = FIRES[d.fire];
    ctx.save(); ctx.translate(x, y); ctx.scale(dir * s, s);
    function wing(fill, k) {
      var ex = -6, ey = -12 - 48 * up * k, tx = -44, ty = -10 - 80 * up * k;
      ctx.fillStyle = fill; ctx.beginPath(); ctx.moveTo(10, -10); ctx.lineTo(ex, ey); ctx.lineTo(tx, ty);
      ctx.quadraticCurveTo(-36, -8 - 30 * up * k, -28, -4); ctx.quadraticCurveTo(-18, -8 - 22 * up * k, -6, -2);
      ctx.quadraticCurveTo(2, -6, 10, -10); ctx.fill();
      ctx.strokeStyle = d.dark; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(-28, -4); ctx.moveTo(ex, ey); ctx.lineTo(-6, -2); ctx.moveTo(10, -10); ctx.lineTo(ex, ey); ctx.lineTo(tx, ty); ctx.stroke();
    }
    wing(d.dark, 0.85);                                          // the far wing, behind
    // the tail, swishing
    ctx.strokeStyle = d.body; ctx.lineCap = 'round';
    var sw = Math.sin(t * 3) * 10;
    [[10, -38, 0, -70, 4 + sw / 2], [6, -70, 4 + sw / 2, -100, 10 + sw], [3, -100, 10 + sw, -118, 6 + sw]].forEach(function (p) {
      ctx.lineWidth = p[0]; ctx.beginPath(); ctx.moveTo(p[1], p[2]); ctx.lineTo(p[3], p[4]); ctx.stroke();
    });
    ctx.fillStyle = d.dark; ctx.beginPath(); ctx.moveTo(-118, 6 + sw); ctx.lineTo(-130, 0 + sw); ctx.lineTo(-126, 12 + sw); ctx.closePath(); ctx.fill();
    // the body, the legs tucked under, the neck and the head
    ctx.fillStyle = d.body; ctx.beginPath(); ctx.ellipse(0, 0, 44, 15, 0, 0, 6.283); ctx.fill();
    ctx.fillStyle = d.belly; ctx.beginPath(); ctx.ellipse(4, 6, 32, 7, 0, 0, 6.283); ctx.fill();
    ctx.fillStyle = d.dark; ctx.fillRect(-14, 10, 8, 8); ctx.fillRect(16, 10, 8, 8);
    ctx.strokeStyle = d.body; ctx.lineWidth = 13;
    ctx.beginPath(); ctx.moveTo(34, -4); ctx.quadraticCurveTo(56, -10, 72, -18); ctx.stroke();
    ctx.fillStyle = d.body; ctx.beginPath(); ctx.ellipse(80, -20, 15, 9, -0.1, 0, 6.283); ctx.fill();
    ctx.beginPath(); ctx.moveTo(86, -26); ctx.lineTo(104, -18); ctx.lineTo(102, -12); ctx.lineTo(84, -12); ctx.closePath(); ctx.fill();
    ctx.fillStyle = d.horn; ctx.beginPath(); ctx.moveTo(72, -26); ctx.lineTo(60, -38); ctx.lineTo(78, -28); ctx.closePath(); ctx.fill();
    ctx.fillStyle = d.eye; ctx.shadowColor = d.eye; ctx.shadowBlur = 8; ctx.beginPath(); ctx.arc(84, -23, 2.6, 0, 6.283); ctx.fill(); ctx.shadowBlur = 0;
    wing(d.wing, 1);                                             // the near wing, in front
    if (breathing) {
      var fl = 0.85 + Math.random() * 0.3;
      var gl = ctx.createRadialGradient(150, 0, 10, 150, 0, 150);
      gl.addColorStop(0, 'rgba(255,170,60,.25)'); gl.addColorStop(1, 'rgba(255,170,60,0)');
      ctx.fillStyle = gl; ctx.fillRect(0, -150, 300, 300);
      [[col[0], 1], [col[1], 0.7], [col[2], 0.4]].forEach(function (f) {
        ctx.fillStyle = f[0]; ctx.beginPath(); ctx.moveTo(102, -16);
        ctx.quadraticCurveTo(170, -16 - 30 * f[1] * fl, 250 * f[1] * fl + 100, 10 * f[1]);
        ctx.quadraticCurveTo(170, 24 * f[1] * fl, 102, -12); ctx.fill();
      });
    }
    ctx.restore();
  }
  function skyBat(x, y, s, ph, dir) {
    var f = Math.sin(ph);
    ctx.save(); ctx.translate(x, y); ctx.scale(dir * s * 1.8, s * 1.8);
    ctx.fillStyle = '#4a3b57'; ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-16, -8 * f); ctx.lineTo(-11, -1 - 3 * f); ctx.lineTo(-7, 2 - 3 * f); ctx.lineTo(0, 3);
    ctx.lineTo(7, 2 - 3 * f); ctx.lineTo(11, -1 - 3 * f); ctx.lineTo(16, -8 * f); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, 1, 4, 5, 0, 0, 6.283); ctx.fill();
    ctx.fillStyle = '#ef4444'; ctx.fillRect(1, -1, 1.5, 1.5);
    ctx.restore();
  }
  function ghost(x, y, alpha, t, dir) {
    ctx.save(); ctx.translate(x, y); ctx.scale(dir, 1); ctx.globalAlpha = Math.max(0, alpha);
    ctx.shadowColor = 'rgba(200,225,255,.9)'; ctx.shadowBlur = 24; ctx.fillStyle = '#e6eeff';
    ctx.beginPath(); ctx.arc(0, 0, 24, Math.PI, 0); ctx.lineTo(24, 46);
    for (var w = 0; w < 4; w++) { var wx = 24 - (w + 1) * 12; ctx.quadraticCurveTo(wx + 6, 46 + 8 * Math.sin(t * 5 + w * 1.6), wx, 46); }
    ctx.closePath(); ctx.fill(); ctx.shadowBlur = 0;
    ctx.fillStyle = '#1e1b4b';
    ctx.beginPath(); ctx.ellipse(-7, -2, 3.5, 5.5, 0, 0, 6.283); ctx.ellipse(8, -2, 3.5, 5.5, 0, 0, 6.283); ctx.fill();
    ctx.beginPath(); ctx.ellipse(1, 13, 4, 5 + 2 * Math.sin(t * 3), 0, 0, 6.283); ctx.fill();
    ctx.restore();
  }
  function spider(x, y, t) {
    ctx.save(); ctx.translate(x, y); ctx.scale(1.9, 1.9);
    ctx.strokeStyle = '#57534e'; ctx.lineWidth = 1.4;
    for (var i = 0; i < 4; i++) for (var sd = -1; sd <= 1; sd += 2) {
      var wig = Math.sin(t * 9 + i + sd) * 2, ly = -3 + i * 3;
      ctx.beginPath(); ctx.moveTo(0, ly); ctx.lineTo(sd * (8 + i), ly - 5 + wig); ctx.lineTo(sd * (12 + i * 1.5), ly + 4 + wig); ctx.stroke();
    }
    ctx.fillStyle = '#44403c'; ctx.beginPath(); ctx.arc(0, -4, 4, 0, 6.283); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, 5, 6, 7, 0, 0, 6.283); ctx.fill();
    ctx.fillStyle = '#78716c'; ctx.beginPath(); ctx.ellipse(-1.5, 3, 2, 3, 0, 0, 6.283); ctx.fill();
    ctx.fillStyle = '#ef4444'; ctx.shadowColor = '#ef4444'; ctx.shadowBlur = 4; ctx.fillRect(-2.5, -6, 1.5, 1.5); ctx.fillRect(1, -6, 1.5, 1.5);
    ctx.restore();
  }
  function rat(x, y, t, dir) {
    var k = Math.sin(t * 30);
    ctx.save(); ctx.translate(x, y); ctx.scale(dir * 1.5, 1.5);
    ctx.strokeStyle = '#a8a29e'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-10, -4); ctx.quadraticCurveTo(-22, -12 + k * 3, -30, -4); ctx.stroke();
    ctx.fillStyle = '#78716c'; ctx.beginPath(); ctx.ellipse(0, -5, 11, 5, 0, 0, 6.283); ctx.fill();
    ctx.beginPath(); ctx.moveTo(8, -9); ctx.lineTo(17, -4); ctx.lineTo(8, -1); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#d6d3d1'; ctx.beginPath(); ctx.arc(7, -10, 2.5, 0, 6.283); ctx.fill();
    ctx.fillStyle = '#0c0a09'; ctx.fillRect(11, -6, 1.5, 1.5);
    ctx.fillStyle = '#44403c'; ctx.fillRect(-6 + k * 2, -1, 2, 2); ctx.fillRect(5 - k * 2, -1, 2, 2);
    ctx.restore();
  }

  // behind the floor (drawn OFF down): the dungeon wall with torches, moss and barred windows, and the entrance gate
  // the zone's light over the wall, and what drifts in its air (behind everything that can hurt, never over it)
  function zoneLayer(sc) {
    if (!ZN) return;
    var a = rx0(), b = rx1();
    ctx.fillStyle = zoneTintAt(ZN); ctx.fillRect(a, -TOPX, b - a, GROUND + 90 + TOPX);
    [[ZN.a, 1 - ZN.k], [ZN.b, ZN.b !== ZN.a ? ZN.k : 0]].forEach(function (zw) {
      if (zw[1] <= 0.01) return;
      zoneDeco(ctx, zw[0].deco, zw[1], clock, a, b, sc * 0.5, 50, GROUND, CALM);
      zoneAir(ctx, zw[0], zw[1], clock, a, b, 50, GROUND, CALM);
    });
  }
  function background(sc) {
    var a = rx0(), b = rx1();
    var wo = sc * 0.5;
    ctx.fillStyle = P.stone; ctx.fillRect(a, 50, b - a, GROUND + 90 - 50);      // down past the floor, for the dips
    for (var r = 0; r < 18; r++) {
      var y = 50 + r * 22, off = (r % 2) * 22;
      for (var x = -((wo + off) % 44) - 44 - SHIFT; x < b; x += 44) {
        var bi = Math.floor((x + wo + off) / 44), lit = h2(bi, r);
        ctx.fillStyle = lit < 0.3 ? P.stoneDark : lit > 0.85 ? P.stoneMid : P.stone;
        ctx.fillRect(x + 1, y + 1, 42, 20);
      }
    }
    if (ART && ZN) {
      [[ZN.a, 1 - ZN.k], [ZN.b, ZN.k]].forEach(function (zk) {
        var zi = ZONES.indexOf(zk[0]), im = ARTWALL[zi];
        if (!im || zk[1] <= 0.01) return;
        var th = GROUND + 40 - 50, tw = Math.round(im.width * th / im.height), t0 = Math.floor((a + wo) / tw);
        ctx.save(); ctx.globalAlpha = zk[1];
        for (var ti = t0; ti * tw - wo < b; ti++) {
          var tx = ti * tw - wo - SHIFT;
          if (ti % 2) { ctx.save(); ctx.translate(tx + tw, 50); ctx.scale(-1, 1); ctx.drawImage(im, 0, 0, tw, th); ctx.restore(); }
          else ctx.drawImage(im, tx, 50, tw, th);
        }
        ctx.restore();
      });
    }
    // moss creeping down from the top and up from the floor
    for (var mx = -((wo) % 70) - 70 - SHIFT; mx < b; mx += 70) {
      var mi = Math.floor((mx + wo) / 70);
      if (h2(mi, 31) < 0.5) continue;
      ctx.fillStyle = P.moss;
      ctx.beginPath(); ctx.ellipse(mx + 30, 54, 26 + h2(mi, 2) * 20, 8 + h2(mi, 4) * 10, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = P.mossLight; ctx.fillRect(mx + 18 + h2(mi, 6) * 20, 54, 2, 10 + h2(mi, 7) * 22);
    }
    // barred windows at the back
    var wn = sc * 0.5, w0 = Math.floor((a + wn) / 520) - 1;
    for (var wi = w0; wi < w0 + (b - a) / 520 + 3; wi++) {
      var wx = wi * 520 - wn + 300;
      ctx.fillStyle = '#050407'; ctx.beginPath(); ctx.moveTo(wx, 180); ctx.lineTo(wx, 130); ctx.quadraticCurveTo(wx + 30, 96, wx + 60, 130); ctx.lineTo(wx + 60, 180); ctx.fill();
      ctx.fillStyle = '#44403c'; for (var bar = 1; bar < 4; bar++) ctx.fillRect(wx + bar * 15 - 1.5, 110, 3, 70);
    }
    // the light falls off: the floor is lit, the high wall darker
    var dg = ctx.createLinearGradient(0, 50, 0, GROUND);
    dg.addColorStop(0, 'rgba(0,0,0,.55)'); dg.addColorStop(1, 'rgba(0,0,0,.15)');
    ctx.fillStyle = dg; ctx.fillRect(a, 50, b - a, GROUND - 50);
    // torches along the wall
    var to = sc * 0.85, t0 = Math.floor((a + to) / 300) - 1;
    for (var ti = t0; ti < t0 + (b - a) / 300 + 3; ti++) {
      var tx = ti * 300 - to + 140, fl2 = Math.sin(clock * 13 + ti * 3) * 0.5 + Math.sin(clock * 7.3 + ti) * 0.5;
      var rg = ctx.createRadialGradient(tx, 170, 4, tx, 170, 150);
      rg.addColorStop(0, ZT.glow(0.35 + fl2 * 0.05)); rg.addColorStop(1, ZT.glow(0));
      ctx.fillStyle = rg; ctx.fillRect(tx - 150, 20, 300, 300);
      ctx.fillStyle = '#292524'; ctx.fillRect(tx - 3, 180, 6, 22); ctx.fillRect(tx - 7, 176, 14, 5);
      ctx.fillStyle = ZT.main;
      ctx.beginPath(); ctx.moveTo(tx - 7, 176); ctx.quadraticCurveTo(tx - 8, 160, tx + fl2 * 3, 148 - fl2 * 4); ctx.quadraticCurveTo(tx + 8, 160, tx + 7, 176); ctx.fill();
      ctx.fillStyle = ZT.core;
      ctx.beginPath(); ctx.moveTo(tx - 3, 176); ctx.quadraticCurveTo(tx - 3, 166, tx + fl2, 160); ctx.quadraticCurveTo(tx + 3, 166, tx + 3, 176); ctx.fill();
    }
    // the entrance gate the hero came in by, with the day's name carved over it
    var gx = 20 - sc * 0.5;
    if (gx > -480) {
      ctx.fillStyle = P.stoneDark; ctx.fillRect(gx, 60, 360, 300);
      ctx.fillStyle = '#050407'; ctx.beginPath(); ctx.moveTo(gx + 60, 360); ctx.lineTo(gx + 60, 190); ctx.quadraticCurveTo(gx + 180, 90, gx + 300, 190); ctx.lineTo(gx + 300, 360); ctx.fill();
      ctx.fillStyle = '#3f3f46';
      for (var pb = 0; pb < 8; pb++) ctx.fillRect(gx + 76 + pb * 30, 120 - Math.min(0, 0), 4, 60);
      ctx.fillStyle = P.stoneLight; ctx.font = '700 26px ' + FONT; ctx.textAlign = 'center';
      ctx.fillText('DUNGEON  #' + NUM, gx + 180, 92);
    }
    // below the floor line the wall's in shadow (it shows in the dips)
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(a, GROUND, b - a, 90);
  }

  // the floor: its top, its front, the pits, and the rubble in front of it all
  function floor(sc) {
    var a = rx0(), b = rx1();
    var segs = [[-1e9, 1e9]];
    L.pits.forEach(function (p) {
      var out = [];
      segs.forEach(function (s) {
        if (p[1] <= s[0] || p[0] >= s[1]) out.push(s);
        else { if (p[0] > s[0]) out.push([s[0], p[0]]); if (p[1] < s[1]) out.push([p[1], s[1]]); }
      });
      segs = out;
    });
    // the floor's top, along the slopes: the points where it bends, on the screen
    function topLine(x0, x1) {
      var pts = [[x0, floorAt(x0 + sc)]];
      L.slopes.forEach(function (p) {
        if (p[0] - sc > x0 && p[0] - sc < x1) pts.push([p[0] - sc, GROUND + p[2]]);
        if (p[1] - sc > x0 && p[1] - sc < x1) pts.push([p[1] - sc, GROUND + p[3]]);
      });
      pts.push([x1, floorAt(x1 + sc)]);
      pts.sort(function (u, v) { return u[0] - v[0]; });
      return pts;
    }
    function shape(pts, down) {
      ctx.beginPath(); ctx.moveTo(pts[0][0], H + BOTX);
      pts.forEach(function (q) { ctx.lineTo(q[0], q[1] + down); });
      ctx.lineTo(pts[pts.length - 1][0], H + BOTX); ctx.closePath();
    }
    function edge(pts, dy) { ctx.beginPath(); pts.forEach(function (q, i) { if (i) ctx.lineTo(q[0], q[1] + dy); else ctx.moveTo(q[0], q[1] + dy); }); ctx.stroke(); }
    segs.forEach(function (s) {
      var x0 = Math.max(a - 10, s[0] - sc), x1 = Math.min(b + 10, s[1] - sc);
      if (x1 <= x0) return;
      var pts = topLine(x0, x1);
      ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.lineWidth = 6; edge(pts, -3);      // the floor's back edge
      ctx.fillStyle = P.floorTop; shape(pts, 0); ctx.fill();
      ctx.fillStyle = P.floor; shape(pts, 8); ctx.fill();
      ctx.save(); shape(pts, 8); ctx.clip();
      ctx.fillStyle = P.mortar;
      for (var row = -4; row < 4; row++) {
        var yy = GROUND + 8 + row * 24, o2 = ((row + 8) % 2) * 40;
        ctx.fillRect(x0, yy, x1 - x0, 2);
        for (var x = x0 - ((x0 + sc + o2) % 80); x < x1; x += 80) if (x > x0) ctx.fillRect(x, yy, 2, 24);
      }
      ctx.restore();
      ctx.strokeStyle = P.moss; ctx.lineWidth = 2; edge(pts, 1);
    });
    // the pits: dark, with spikes at the bottom, and the rune bridge while it holds you
    L.pits.forEach(function (p) {
      var x0 = p[0] - sc, w = p[1] - p[0];
      if (x0 > b || x0 + w < a) return;
      var pl = lookAt(p[0] + w / 2, 'pit');
      if (pl && pitLook(pl, x0, w)) return;
      var pg = ctx.createLinearGradient(0, GROUND, 0, H + BOTX);
      pg.addColorStop(0, '#0a0608'); pg.addColorStop(1, '#000');
      ctx.fillStyle = pg; ctx.fillRect(x0, GROUND, w, H - GROUND + BOTX);
      ctx.fillStyle = P.stoneDark; ctx.fillRect(x0, GROUND, 4, 90); ctx.fillRect(x0 + w - 4, GROUND, 4, 90);
      ctx.fillStyle = '#57534e';
      for (var sx = x0 + 6; sx < x0 + w - 10; sx += 14) {
        ctx.beginPath(); ctx.moveTo(sx, GROUND + 82); ctx.lineTo(sx + 7, GROUND + 56); ctx.lineTo(sx + 14, GROUND + 82); ctx.fill();
      }
      ctx.fillStyle = '#7f1d1d';
      for (var sx2 = x0 + 6; sx2 < x0 + w - 10; sx2 += 28) { ctx.beginPath(); ctx.moveTo(sx2 + 5, GROUND + 62); ctx.lineTo(sx2 + 7, GROUND + 56); ctx.lineTo(sx2 + 9, GROUND + 62); ctx.fill(); }
    });
    // below the floor, on a tall screen: the dark
    if (BOTX > 0) {
      var bg = ctx.createLinearGradient(0, H - 10, 0, H + BOTX);
      bg.addColorStop(0, 'rgba(5,3,8,0)'); bg.addColorStop(0.5, 'rgba(5,3,8,.92)'); bg.addColorStop(1, '#050308');
      ctx.fillStyle = bg; ctx.fillRect(a, H - 10, b - a, BOTX + 12);
    }
    // rubble and pillars in front
    var off = sc * 1.25, sp = 110, i0 = Math.floor((a + off) / sp) - 1;
    for (var i = i0; i < i0 + (b - a) / sp + 3; i++) {
      var fx = i * sp - off, k = h2(i, 17);
      ctx.fillStyle = '#060508';
      if (k < 0.12) { ctx.fillRect(fx, GROUND + 20, 34, H - GROUND + BOTX); ctx.fillRect(fx - 5, GROUND + 18, 44, 8); }
      else if (k < 0.6) { ctx.beginPath(); ctx.ellipse(fx, GROUND + 86, 22 + k * 30, 12 + k * 10, 0, 0, 6.283); ctx.fill(); }
    }
  }

  // what a zone makes of something here (zones.js: look), or nothing: how it's drawn, never how it acts
  function lookAt(x, part) { var z = zoneOf(x); return z && z.look ? z.look[part] || null : null; }

  // the risen dead (fx: where it is on the screen): a grave with a hand clawing out of it, then the corpse tearing up
  // out of the dirt (its box comes up with it: E.foeLift), then shambling at you
  function risen(o, fx, t) {
    var lift = E.foeLift(o, t), up = lift >= 0, u = o.rise != null ? t - o.rise : 1;
    // the grave: a headstone behind, the dug earth in front (flat, nothing to trip on)
    ctx.fillStyle = '#475569'; ctx.beginPath(); ctx.moveTo(fx + 8, GROUND); ctx.lineTo(fx + 8, GROUND - 30); ctx.quadraticCurveTo(fx + 19, GROUND - 42, fx + 30, GROUND - 30); ctx.lineTo(fx + 30, GROUND); ctx.fill();
    ctx.fillStyle = '#334155'; ctx.fillRect(fx + 15, GROUND - 28, 8, 2); ctx.fillRect(fx + 18, GROUND - 33, 2, 12);
    ctx.fillStyle = '#3b2a1e'; ctx.beginPath(); ctx.ellipse(fx, GROUND - 1, 26, 5, 0, Math.PI, 0); ctx.fill();
    if (u < 0) {
      // a hand, clawing at the air
      var cl = CALM ? 0.3 : 0.5 + 0.5 * Math.sin(clock * 7 + o.x);
      ctx.strokeStyle = '#c9d6e8'; ctx.lineWidth = 2; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(fx - 4, GROUND); ctx.lineTo(fx - 2, GROUND - 12); ctx.stroke();
      for (var fi = 0; fi < 4; fi++) { ctx.beginPath(); ctx.moveTo(fx - 2, GROUND - 12); ctx.lineTo(fx - 7 + fi * 3.5, GROUND - 18 - cl * 3 + Math.abs(fi - 1.5)); ctx.stroke(); }
      return;
    }
    // coming up: only what's above the floor shows, and the dirt flies
    ctx.save();
    if (!up) { ctx.beginPath(); ctx.rect(fx - 80, GROUND - 200, 160, 200); ctx.clip(); }
    var pose = t < o.tAct ? 'up' : Math.floor(clock * 4) % 2 ? 'shambleA' : 'shambleB';
    figure(RISEN, pose, fx, GROUND - lift, { flip: true, scale: 1.1 });
    ctx.restore();
    if (u < 0.6 && !CALM) {
      ctx.fillStyle = '#57422e';
      for (var d = 0; d < 7; d++) { var a = d * 0.9 + 0.4, r = u * (60 + d * 9); ctx.fillRect(fx + Math.cos(a) * r * (d % 2 ? 1 : -1) * 0.6, GROUND - Math.sin(a) * r + u * u * 260, 3, 3); }
    }
  }

  // the frozen thrall: in its block of ice until it breaks out (o.tAct), then the shards fly and it walks
  function thrall(o, fx, t) {
    var u = t - o.tAct, two = Math.floor(clock * 5) % 2;
    if (u < 0) {
      figure(THRALL, 'idle', fx, GROUND, { flip: true, scale: 1.1 });
      // the ice round it: a cold block with a shine down one side, and frost at its foot
      ctx.fillStyle = 'rgba(186,230,253,.55)'; ctx.strokeStyle = '#e0f2fe'; ctx.lineWidth = 2;
      ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(fx - 19, GROUND - 76, 38, 76, 5); else ctx.rect(fx - 19, GROUND - 76, 38, 76); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fillRect(fx - 14, GROUND - 70, 4, 50);
      ctx.strokeStyle = 'rgba(14,116,144,.6)'; ctx.lineWidth = 1;
      // cracks spreading as you come (the last half second before it breaks)
      if (u > -0.5) { var k = (u + 0.5) * 2; ctx.beginPath(); ctx.moveTo(fx + 4, GROUND - 40); ctx.lineTo(fx + 4 + 12 * k, GROUND - 52 - 10 * k); ctx.moveTo(fx + 4, GROUND - 40); ctx.lineTo(fx - 6 * k, GROUND - 22 + 8 * k); ctx.moveTo(fx + 4, GROUND - 40); ctx.lineTo(fx + 14 * k, GROUND - 28); ctx.stroke(); }
      return;
    }
    figure(THRALL, two ? 'walkA' : 'walkB', fx, GROUND, { flip: true, scale: 1.1 });
    if (u < 0.6 && !CALM) {
      ctx.fillStyle = 'rgba(224,242,254,' + (1 - u / 0.6) + ')';
      for (var sh = 0; sh < 8; sh++) { var a = sh * 0.78, r = 20 + u * 140; ctx.save(); ctx.translate(fx + Math.cos(a) * r, GROUND - 38 - Math.sin(a) * r * 0.7 + u * u * 300); ctx.rotate(a + u * 6); ctx.fillRect(-4, -2, 8, 4); ctx.restore(); }
    }
  }

  // the bog lurker: a pool of bog round its feet; it goes down into it and comes back up (its box with it: E.foeLift),
  // its eyes and bubbles showing while it's under
  function lurker(o, fx, t) {
    var lift = E.foeLift(o, t), deep = -lift / (o.h + 2), two = Math.floor(clock * 4) % 2;
    ctx.fillStyle = '#3f4d1c'; ctx.beginPath(); ctx.ellipse(fx, GROUND - 1, 28, 6, 0, 0, 6.283); ctx.fill();
    ctx.fillStyle = '#65a30d'; ctx.beginPath(); ctx.ellipse(fx, GROUND - 2, 22, 3, 0, 0, 6.283); ctx.fill();
    if (deep < 1) {
      ctx.save(); ctx.beginPath(); ctx.rect(fx - 80, GROUND - 200, 160, 198); ctx.clip();
      figure(LURKER, two ? 'shambleA' : 'shambleB', fx, GROUND - lift, { flip: true, scale: 1.1 });
      ctx.restore();
    }
    if (deep > 0.5) {
      // under: two eyes over the slime, and bubbles
      ctx.fillStyle = '#d9f99d'; ctx.fillRect(fx - 7, GROUND - 6, 3, 2); ctx.fillRect(fx + 1, GROUND - 6, 3, 2);
      ctx.strokeStyle = 'rgba(190,242,100,.8)'; ctx.lineWidth = 1;
      for (var bb = 0; bb < 3; bb++) { var bp = (clock * 0.9 + bb * 0.33) % 1; ctx.beginPath(); ctx.arc(fx - 12 + bb * 12, GROUND - 4 - bp * 10, 1.5 + bp * 2, 0, 6.283); ctx.stroke(); }
    }
  }

  // the mimic at fx, u: how long since it woke (under 0: still asleep, a chest like any other): its lid gapes and snaps,
  // a tongue lolls, and it hops along on its stubby legs
  function mimic(o, fx, u) {
    var awake = u >= 0, hop = awake && !CALM ? Math.abs(Math.sin(u * 9)) * 5 : 0, gape = awake ? 0.35 + 0.3 * Math.abs(Math.sin(u * 7)) : 0;
    var by = GROUND - hop, w = o.w, x0 = fx - w / 2;
    if (awake) { ctx.fillStyle = '#451a03'; ctx.fillRect(x0 + 4, GROUND - 6, 5, 6 - hop * 0.3); ctx.fillRect(x0 + w - 9, GROUND - 6, 5, 6 - hop * 0.3); }
    // the box
    ctx.fillStyle = '#92400e'; ctx.fillRect(x0, by - 20, w, 18);
    ctx.fillStyle = '#fbbf24'; ctx.fillRect(x0, by - 20, w, 2); ctx.fillRect(x0, by - 4, w, 2); ctx.fillRect(x0 + 2, by - 20, 3, 18); ctx.fillRect(x0 + w - 5, by - 20, 3, 18);
    // the mouth and the lid, hinged at the back (its right)
    ctx.save(); ctx.translate(x0 + w, by - 20); ctx.rotate(gape);
    if (awake) { ctx.fillStyle = '#7f1d1d'; ctx.fillRect(-w, 0, w, 4); }
    ctx.fillStyle = '#b45309'; ctx.beginPath(); ctx.moveTo(-w, 0); ctx.lineTo(-w, -8); ctx.quadraticCurveTo(-w / 2, -16, 0, -8); ctx.lineTo(0, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fbbf24'; ctx.fillRect(-w, -2, w, 2); ctx.fillRect(-w / 2 - 3, -6, 6, 6);
    if (awake) { ctx.fillStyle = '#f5f5f4'; for (var t1 = 0; t1 < 6; t1++) { ctx.beginPath(); ctx.moveTo(-w + 3 + t1 * 5.5, 0); ctx.lineTo(-w + 5.5 + t1 * 5.5, 5); ctx.lineTo(-w + 8 + t1 * 5.5, 0); ctx.fill(); } }
    ctx.restore();
    if (awake) {
      ctx.fillStyle = '#f5f5f4'; for (var t2 = 0; t2 < 6; t2++) { ctx.beginPath(); ctx.moveTo(x0 + 3 + t2 * 5.5, by - 20); ctx.lineTo(x0 + 5.5 + t2 * 5.5, by - 25); ctx.lineTo(x0 + 8 + t2 * 5.5, by - 20); ctx.fill(); }
      ctx.fillStyle = '#e11d48'; ctx.beginPath(); ctx.ellipse(x0 - 2, by - 17, 8, 3, 0.4, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#facc15'; ctx.fillRect(x0 + 8, by - 30 - gape * 10, 3, 3); ctx.fillRect(x0 + 15, by - 30 - gape * 12, 3, 3);
    } else if (!CALM) {
      // asleep it glints like any chest
      var gl = (clock * 0.5 + o.x * 0.01) % 1; if (gl < 0.15) { ctx.fillStyle = 'rgba(255,255,255,' + (1 - gl / 0.15) + ')'; ctx.fillRect(x0 + 6 + gl * 120, by - 26, 2, 6); ctx.fillRect(x0 + 3 + gl * 120, by - 24, 8, 2); }
    }
  }

  // the grate eel at fx, deep: how far down it is (0 up, 1 gone): the grate, and the eel reared up out of it
  function eel(o, fx, deep) {
    var up = (1 - deep) * o.h;
    if (up > 1) {
      ctx.save(); ctx.beginPath(); ctx.rect(fx - 60, GROUND - 200, 120, 200); ctx.clip();
      var sw = CALM ? 0 : Math.sin(clock * 6 + o.x) * 4;
      ctx.strokeStyle = '#a16207'; ctx.lineWidth = 15; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(fx, GROUND + 4); ctx.bezierCurveTo(fx + 10 + sw, GROUND - up * 0.3, fx - 10 - sw, GROUND - up * 0.65, fx - 4, GROUND - up + 12); ctx.stroke();
      ctx.strokeStyle = '#fde047'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(fx + 5, GROUND); ctx.bezierCurveTo(fx + 15 + sw, GROUND - up * 0.3, fx - 5 - sw, GROUND - up * 0.65, fx + 1, GROUND - up + 12); ctx.stroke();
      // the head, jaws open, facing you
      ctx.fillStyle = '#ca8a04'; ctx.beginPath(); ctx.ellipse(fx - 8, GROUND - up + 10, 14, 9, -0.3, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#1c0a0a'; ctx.beginPath(); ctx.moveTo(fx - 22, GROUND - up + 8); ctx.lineTo(fx - 6, GROUND - up + 12); ctx.lineTo(fx - 20, GROUND - up + 18); ctx.fill();
      ctx.fillStyle = '#f0fdfa'; for (var tt = 0; tt < 3; tt++) ctx.fillRect(fx - 19 + tt * 4, GROUND - up + 10, 1.5, 2.5);
      ctx.fillStyle = '#0c0a09'; ctx.fillRect(fx - 10, GROUND - up + 4, 3, 3);
      ctx.restore();
    }
    // the grate over its hole, water lapping at it
    ctx.fillStyle = '#042f2e'; ctx.fillRect(fx - 20, GROUND - 2, 40, 4);
    ctx.fillStyle = '#57534e'; for (var g = 0; g < 5; g++) ctx.fillRect(fx - 20 + g * 9, GROUND - 3, 3, 5);
    if (deep > 0.5 && !CALM) { ctx.strokeStyle = 'rgba(204,251,241,.7)'; ctx.lineWidth = 1; var bp = (clock * 1.2) % 1; ctx.beginPath(); ctx.arc(fx + 4, GROUND - 4 - bp * 14, 1.5 + bp * 2, 0, 6.283); ctx.stroke(); }
  }

  // the ash golem, its feet at (fx, fy), step: which foot's forward: blocks of charred stone, embers glowing between them
  function golem(o, fx, fy, step) {
    var w = o.w, h = o.h, top = fy - h, sx = step ? 3 : -3;
    ctx.fillStyle = '#292524';
    ctx.fillRect(fx - 15 + sx, fy - 22, 12, 22); ctx.fillRect(fx + 3 - sx, fy - 22, 12, 22);        // legs
    ctx.fillStyle = '#44403c'; ctx.fillRect(fx - w / 2 - 2, top + 18, w + 4, 40);                  // the chest
    ctx.fillStyle = '#292524'; ctx.fillRect(fx - w / 2 - 10, top + 22 - sx, 10, 34); ctx.fillRect(fx + w / 2, top + 22 + sx, 10, 34);   // arms
    ctx.fillStyle = '#57534e'; ctx.fillRect(fx - 12, top, 24, 20);                                  // the head
    var hot = CALM ? 0.8 : 0.65 + 0.35 * Math.sin(clock * 5 + o.x);
    ctx.fillStyle = 'rgba(249,115,22,' + hot + ')';
    ctx.fillRect(fx - 7, top + 30, 14, 12); ctx.fillRect(fx - w / 2 - 2, top + 38, w + 4, 2); ctx.fillRect(fx - 2, top + 18, 2, 40);
    ctx.fillStyle = '#fde047'; ctx.fillRect(fx - 9, top + 7, 5, 3); ctx.fillRect(fx - 1, top + 7, 5, 3);
    ctx.fillStyle = 'rgba(214,211,209,.5)'; if (!CALM) for (var a = 0; a < 3; a++) ctx.fillRect(fx - 10 + a * 9, top - 4 - ((clock * 20 + a * 7) % 18), 2, 2);
  }

  // the bone roller, on the floor at fx, turned by ang: a ball of bones with skulls in it, dust behind
  function roller(o, fx, fy, ang) {
    var r = o.h / 2 + 1, cy = fy - r;
    if (!CALM) { ctx.fillStyle = 'rgba(214,211,209,.35)'; for (var d = 0; d < 4; d++) { ctx.beginPath(); ctx.arc(fx + r + 6 + d * 9, fy - 4 - (d % 2) * 4, 5 - d, 0, 6.283); ctx.fill(); } }
    ctx.fillStyle = '#57534e'; ctx.beginPath(); ctx.arc(fx, cy, r, 0, 6.283); ctx.fill();
    ctx.save(); ctx.translate(fx, cy); ctx.rotate(ang);
    ctx.strokeStyle = '#e7e5e4'; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
    for (var b = 0; b < 5; b++) { var a = b * 1.26; ctx.beginPath(); ctx.moveTo(Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.9); ctx.lineTo(Math.cos(a + 2.2) * r * 0.85, Math.sin(a + 2.2) * r * 0.85); ctx.stroke(); }
    for (var k = 0; k < 3; k++) {
      var ka = k * 2.09, kx = Math.cos(ka) * r * 0.45, ky = Math.sin(ka) * r * 0.45;
      ctx.fillStyle = '#f5f5f4'; ctx.beginPath(); ctx.arc(kx, ky, 7, 0, 6.283); ctx.fill(); ctx.fillRect(kx - 4, ky + 3, 8, 5);
      ctx.fillStyle = '#1c1917'; ctx.fillRect(kx - 4, ky - 2, 3, 3); ctx.fillRect(kx + 1, ky - 2, 3, 3);
    }
    ctx.restore();
  }

  // the ember wyrmling, its belly at (fx, fy): its pool of lava on the floor, and it, curled up in the air or poking out
  function wyrm(o, fx, fy, t) {
    var air = GROUND - fy;
    ctx.fillStyle = '#7c2d12'; ctx.beginPath(); ctx.ellipse(fx, GROUND - 1, 26, 6, 0, 0, 6.283); ctx.fill();
    ctx.fillStyle = '#f97316'; ctx.beginPath(); ctx.ellipse(fx, GROUND - 2, 20, 3.5, 0, 0, 6.283); ctx.fill();
    ctx.fillStyle = '#fde68a'; ctx.beginPath(); ctx.ellipse(fx - 4, GROUND - 2.5, 8, 1.5, 0, 0, 6.283); ctx.fill();
    if (air > 6 && !CALM) { ctx.fillStyle = 'rgba(251,146,60,.6)'; for (var tr = 1; tr < 5; tr++) ctx.fillRect(fx - 3 + Math.sin(tr * 2 + clock * 9) * 4, fy + tr * 9, 4, 4); }
    var ang = air > 6 ? -Math.PI / 2 : 0;
    ctx.save(); ctx.translate(fx, fy - 15); ctx.rotate(ang * 0.25);
    // a coiled lizard of cooling rock, glowing through its cracks, in a haze of heat
    var halo = ctx.createRadialGradient(0, 0, 4, 0, 0, 34); halo.addColorStop(0, 'rgba(251,146,60,.55)'); halo.addColorStop(1, 'rgba(251,146,60,0)');
    ctx.fillStyle = halo; ctx.fillRect(-36, -36, 72, 72);
    ctx.fillStyle = '#dc2626'; ctx.beginPath(); ctx.ellipse(0, 0, 17, 13, 0, 0, 6.283); ctx.fill();
    ctx.beginPath(); ctx.moveTo(10, -6); ctx.quadraticCurveTo(26, 8, 14, 14); ctx.lineTo(8, 8); ctx.fill();
    ctx.beginPath(); ctx.ellipse(-16, -6, 10, 7, -0.3, 0, 6.283); ctx.fill();
    ctx.strokeStyle = '#fde047'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-8, -8); ctx.lineTo(-2, 0); ctx.lineTo(6, -4); ctx.moveTo(-4, 6); ctx.lineTo(4, 9); ctx.stroke();
    ctx.fillStyle = '#fde047'; ctx.fillRect(-21, -9, 3, 3);
    ctx.fillStyle = '#1c1917'; for (var sp = 0; sp < 4; sp++) { ctx.beginPath(); ctx.moveTo(-8 + sp * 6, -12); ctx.lineTo(-5 + sp * 6, -19); ctx.lineTo(-2 + sp * 6, -12); ctx.fill(); }
    ctx.restore();
  }

  // the vampire, its feet at (fx, fy): standing, cape hanging; off the floor, its cape spread wide like a bat's wings
  function vampire(o, fx, fy) {
    var air = GROUND - fy, sp = Math.min(1, air / 50);
    if (sp > 0) {
      ctx.fillStyle = '#9f1239';
      for (var sd = -1; sd <= 1; sd += 2) {
        ctx.beginPath(); ctx.moveTo(fx, fy - 50);
        ctx.quadraticCurveTo(fx + sd * 30 * sp, fy - 66 - 10 * sp, fx + sd * 46 * sp, fy - 40);
        ctx.lineTo(fx + sd * 34 * sp, fy - 30); ctx.lineTo(fx + sd * 24 * sp, fy - 36); ctx.lineTo(fx + sd * 12 * sp, fy - 22); ctx.lineTo(fx, fy - 30);
        ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = '#4c0519';
      for (var sd2 = -1; sd2 <= 1; sd2 += 2) { ctx.beginPath(); ctx.moveTo(fx, fy - 48); ctx.quadraticCurveTo(fx + sd2 * 22 * sp, fy - 56, fx + sd2 * 34 * sp, fy - 40); ctx.lineTo(fx, fy - 34); ctx.closePath(); ctx.fill(); }
    }
    figure(VAMPIRE, air > 4 ? 'jump' : Math.floor(clock * 4) % 2 ? 'walkA' : 'walkB', fx, fy, { flip: true, scale: 1.05 });
    ctx.fillStyle = '#fb7185'; ctx.fillRect(fx - 5, fy - 56, 2, 2); ctx.fillRect(fx - 1, fy - 56, 2, 2);
  }

  // a pit as a zone has it (x0: its left edge on the screen, w: how wide): answers false if it's drawn the usual way
  function pitLook(kind, x0, w) {
    if (kind === 'grave') {
      // an open grave: dug earth down the sides, a coffin at the bottom
      var g = ctx.createLinearGradient(0, GROUND, 0, H + BOTX);
      g.addColorStop(0, '#1f1712'); g.addColorStop(1, '#000');
      ctx.fillStyle = g; ctx.fillRect(x0, GROUND, w, H - GROUND + BOTX);
      ctx.fillStyle = '#3b2a1e'; ctx.fillRect(x0, GROUND, 7, 96); ctx.fillRect(x0 + w - 7, GROUND, 7, 96);
      ctx.fillStyle = '#2a1d14'; for (var e = 0; e < 6; e++) { ctx.fillRect(x0 + 2, GROUND + 10 + e * 15, 3, 3); ctx.fillRect(x0 + w - 5, GROUND + 4 + e * 15, 3, 3); }
      var cw = Math.min(w - 24, 76), cx = x0 + (w - cw) / 2, cy = GROUND + 64;
      ctx.fillStyle = '#3f2a1a'; ctx.beginPath(); ctx.moveTo(cx, cy + 6); ctx.lineTo(cx + cw * 0.22, cy); ctx.lineTo(cx + cw, cy + 3); ctx.lineTo(cx + cw, cy + 13); ctx.lineTo(cx + cw * 0.22, cy + 16); ctx.lineTo(cx, cy + 10); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#a8a29e'; ctx.fillRect(cx + cw * 0.55, cy + 3, 2, 10); ctx.fillRect(cx + cw * 0.55 - 4, cy + 6, 10, 2);
      return true;
    }
    if (kind === 'hoard') {
      // the Gilded Vault: a pit with a hoard at the bottom, and gilded spikes standing up out of the gold (still a pit)
      var hg = ctx.createLinearGradient(0, GROUND, 0, H + BOTX);
      hg.addColorStop(0, '#1c1206'); hg.addColorStop(1, '#000');
      ctx.fillStyle = hg; ctx.fillRect(x0, GROUND, w, H - GROUND + BOTX);
      ctx.fillStyle = '#78350f'; ctx.fillRect(x0, GROUND, 5, 96); ctx.fillRect(x0 + w - 5, GROUND, 5, 96);
      ctx.fillStyle = '#ca8a04'; ctx.beginPath(); ctx.moveTo(x0 + 5, GROUND + 90); ctx.quadraticCurveTo(x0 + w / 2, GROUND + 60, x0 + w - 5, GROUND + 90); ctx.fill();
      ctx.fillStyle = '#fde047'; for (var hc = 0; hc < Math.max(3, w / 12); hc++) { var hx = x0 + 10 + ((hc * 19) % Math.max(8, w - 20)); ctx.beginPath(); ctx.ellipse(hx, GROUND + 80 - Math.sin((hx - x0) / w * Math.PI) * 18, 3.5, 1.5, 0, 0, 6.283); ctx.fill(); }
      ctx.fillStyle = '#fbbf24'; for (var hs = x0 + 12; hs < x0 + w - 10; hs += 18) { ctx.beginPath(); ctx.moveTo(hs - 3, GROUND + 80); ctx.lineTo(hs, GROUND + 52); ctx.lineTo(hs + 3, GROUND + 80); ctx.fill(); }
      return true;
    }
    if (kind === 'flooded') {
      // the Sunken Hall: a shaft full of dark water to just under the floor (still a pit: down you go)
      ctx.fillStyle = '#021716'; ctx.fillRect(x0, GROUND, w, H - GROUND + BOTX);
      var wy = GROUND + 12, wg = ctx.createLinearGradient(0, wy, 0, wy + 90);
      wg.addColorStop(0, '#0f766e'); wg.addColorStop(0.3, '#134e4a'); wg.addColorStop(1, '#021716');
      ctx.fillStyle = wg; ctx.fillRect(x0, wy, w, 90);
      ctx.strokeStyle = 'rgba(153,246,228,.7)'; ctx.lineWidth = 1.5; ctx.beginPath();
      for (var wx = 0; wx <= w; wx += 6) { var yy = wy + (CALM ? 0 : Math.sin(clock * 3 + (x0 + wx) * 0.15) * 1.5); if (wx) ctx.lineTo(x0 + wx, yy); else ctx.moveTo(x0, yy); }
      ctx.stroke();
      ctx.fillStyle = '#334155'; ctx.fillRect(x0, GROUND, 5, wy - GROUND + 4); ctx.fillRect(x0 + w - 5, GROUND, 5, wy - GROUND + 4);
      return true;
    }
    if (kind === 'ashpit') {
      // the Ashen Keep: a pit of soft grey ash over live embers (still a pit: in you go)
      ctx.fillStyle = '#0c0a09'; ctx.fillRect(x0, GROUND, w, H - GROUND + BOTX);
      var ay = GROUND + 18, ag = ctx.createLinearGradient(0, ay, 0, ay + 80);
      ag.addColorStop(0, '#78716c'); ag.addColorStop(0.3, '#44403c'); ag.addColorStop(1, '#0c0a09');
      ctx.fillStyle = ag; ctx.fillRect(x0, ay, w, 80);
      for (var em = 0; em < Math.max(3, w / 12); em++) {
        var ex = x0 + 6 + ((em * 29) % Math.max(8, w - 12)), ey = ay + 6 + (em % 4) * 7, glow = CALM ? 0.7 : 0.4 + 0.6 * Math.abs(Math.sin(clock * 2 + em));
        ctx.fillStyle = 'rgba(249,115,22,' + glow + ')'; ctx.fillRect(ex, ey, 3, 2);
      }
      ctx.fillStyle = '#292524'; ctx.fillRect(x0, GROUND, 5, ay - GROUND + 2); ctx.fillRect(x0 + w - 5, GROUND, 5, ay - GROUND + 2);
      return true;
    }
    if (kind === 'skulls') {
      // the Bone Pit: a pit half full of the dead, skulls and bones heaped at the bottom (still a pit: in you go)
      var sg = ctx.createLinearGradient(0, GROUND, 0, H + BOTX);
      sg.addColorStop(0, '#1c1917'); sg.addColorStop(1, '#000');
      ctx.fillStyle = sg; ctx.fillRect(x0, GROUND, w, H - GROUND + BOTX);
      ctx.fillStyle = '#44403c'; ctx.fillRect(x0, GROUND, 5, 96); ctx.fillRect(x0 + w - 5, GROUND, 5, 96);
      for (var sk = 0; sk < Math.max(3, w / 14); sk++) {
        var sx = x0 + 9 + ((sk * 23) % Math.max(8, w - 18)), sy = GROUND + 58 + (sk % 3) * 9;
        ctx.fillStyle = sk % 2 ? '#a8a29e' : '#d6d3d1';
        ctx.beginPath(); ctx.arc(sx, sy, 6, 0, 6.283); ctx.fill(); ctx.fillRect(sx - 3.5, sy + 3, 7, 4);
        ctx.fillStyle = '#1c1917'; ctx.fillRect(sx - 3, sy - 1, 2.5, 2.5); ctx.fillRect(sx + 1, sy - 1, 2.5, 2.5);
      }
      return true;
    }
    if (kind === 'lava') {
      // the Furnace: a pit of molten rock to just under the floor, glowing up the walls (still a pit: in you go)
      ctx.fillStyle = '#1c0702'; ctx.fillRect(x0, GROUND, w, H - GROUND + BOTX);
      var ly = GROUND + 16, lg = ctx.createLinearGradient(0, ly, 0, ly + 90);
      lg.addColorStop(0, '#fde047'); lg.addColorStop(0.12, '#f97316'); lg.addColorStop(0.5, '#9a3412'); lg.addColorStop(1, '#1c0702');
      ctx.fillStyle = lg; ctx.fillRect(x0, ly, w, 90);
      var gl = ctx.createLinearGradient(0, ly, 0, GROUND);
      gl.addColorStop(0, 'rgba(249,115,22,.55)'); gl.addColorStop(1, 'rgba(249,115,22,0)');
      ctx.fillStyle = gl; ctx.fillRect(x0, GROUND, w, ly - GROUND);
      ctx.fillStyle = '#fef3c7';
      for (var lb = 0; lb < Math.max(2, w / 34); lb++) { var lp = (clock * 0.8 + lb * 0.41) % 1, lx = x0 + 10 + ((lb * 41) % Math.max(10, w - 20)); ctx.beginPath(); ctx.arc(lx, ly - lp * 4, 1.5 + lp * 2.5, Math.PI, 0); ctx.fill(); }
      ctx.fillStyle = '#44190c'; ctx.fillRect(x0, GROUND, 5, ly - GROUND + 2); ctx.fillRect(x0 + w - 5, GROUND, 5, ly - GROUND + 2);
      return true;
    }
    if (kind === 'blood') {
      // the Blood Court: a pool of blood to just under the floor, its tiled lip stained (still a pit: in you go)
      ctx.fillStyle = '#120205'; ctx.fillRect(x0, GROUND, w, H - GROUND + BOTX);
      var by = GROUND + 14, bg = ctx.createLinearGradient(0, by, 0, by + 90);
      bg.addColorStop(0, '#b91c1c'); bg.addColorStop(0.2, '#7f1d1d'); bg.addColorStop(1, '#120205');
      ctx.fillStyle = bg; ctx.fillRect(x0, by, w, 90);
      ctx.fillStyle = 'rgba(254,202,202,.5)'; ctx.fillRect(x0 + 6, by, w - 12, 1.5);
      if (!CALM) { var rp = (clock * 0.6) % 1; ctx.strokeStyle = 'rgba(254,202,202,' + (0.5 - rp * 0.5) + ')'; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(x0 + w / 2, by + 3, 6 + rp * w * 0.35, 1.5 + rp * 2, 0, 0, 6.283); ctx.stroke(); }
      ctx.fillStyle = '#57534e'; ctx.fillRect(x0, GROUND, 6, by - GROUND + 4); ctx.fillRect(x0 + w - 6, GROUND, 6, by - GROUND + 4);
      ctx.fillStyle = '#991b1b'; ctx.fillRect(x0 + 1, by - 3, 5, 9); ctx.fillRect(x0 + w - 6, by - 5, 5, 11);
      return true;
    }
    if (kind === 'goo') {
      // the Mire: a pit full of bubbling ooze to just under the floor (still a pit: in you go)
      ctx.fillStyle = '#0b1205'; ctx.fillRect(x0, GROUND, w, H - GROUND + BOTX);
      var gy = GROUND + 16, gg = ctx.createLinearGradient(0, gy, 0, gy + 90);
      gg.addColorStop(0, '#65a30d'); gg.addColorStop(0.25, '#3f6212'); gg.addColorStop(1, '#0b1205');
      ctx.fillStyle = gg; ctx.fillRect(x0, gy, w, 90);
      ctx.fillStyle = '#a3e635'; ctx.fillRect(x0, gy, w, 2);
      ctx.strokeStyle = 'rgba(217,249,157,.85)'; ctx.lineWidth = 1.2;
      for (var gb = 0; gb < Math.max(2, w / 30); gb++) { var gp = (clock * 0.7 + gb * 0.37) % 1, gx = x0 + 10 + ((gb * 37) % Math.max(10, w - 20)); ctx.beginPath(); ctx.arc(gx, gy - gp * 5, 2 + gp * 3, Math.PI, 0); ctx.stroke(); }
      ctx.fillStyle = '#365314'; ctx.fillRect(x0, GROUND, 5, gy - GROUND); ctx.fillRect(x0 + w - 5, GROUND, 5, gy - GROUND);
      return true;
    }
    if (kind === 'crevasse') {
      // a crack in the ice: blue going black, icicles down its lips, ice teeth at the bottom
      var cg = ctx.createLinearGradient(0, GROUND, 0, H + BOTX);
      cg.addColorStop(0, '#0c4a6e'); cg.addColorStop(0.5, '#082f49'); cg.addColorStop(1, '#020617');
      ctx.fillStyle = cg; ctx.fillRect(x0, GROUND, w, H - GROUND + BOTX);
      ctx.fillStyle = '#bae6fd'; ctx.fillRect(x0, GROUND, 5, 96); ctx.fillRect(x0 + w - 5, GROUND, 5, 96);
      ctx.fillStyle = '#e0f2fe';
      for (var ic = 0; ic < 3; ic++) { ctx.beginPath(); ctx.moveTo(x0 + 3 + ic * 7, GROUND); ctx.lineTo(x0 + 6 + ic * 7, GROUND + 14 + ic * 5); ctx.lineTo(x0 + 9 + ic * 7, GROUND); ctx.fill(); ctx.beginPath(); ctx.moveTo(x0 + w - 3 - ic * 7, GROUND); ctx.lineTo(x0 + w - 6 - ic * 7, GROUND + 12 + ic * 6); ctx.lineTo(x0 + w - 9 - ic * 7, GROUND); ctx.fill(); }
      ctx.fillStyle = '#7dd3fc';
      for (var it = x0 + 8; it < x0 + w - 12; it += 16) { ctx.beginPath(); ctx.moveTo(it, GROUND + 84); ctx.lineTo(it + 8, GROUND + 58); ctx.lineTo(it + 16, GROUND + 84); ctx.fill(); }
      return true;
    }
    return false;
  }

  function crate(x, y, ang) {   // a crate, its bottom left at (x, y)
    ctx.save(); ctx.translate(x + 17, y - 15); if (ang) ctx.rotate(ang);
    ctx.fillStyle = '#92400e'; ctx.fillRect(-17, -15, 34, 30);
    ctx.strokeStyle = '#451a03'; ctx.lineWidth = 2; ctx.strokeRect(-16, -14, 32, 28);
    ctx.strokeStyle = '#b45309'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-14, -12); ctx.lineTo(14, 12); ctx.stroke();
    ctx.restore();
  }
  function coin(x, y, r, spin) {
    var sx = Math.abs(Math.cos(spin)) * 0.75 + 0.25;
    ctx.save(); ctx.translate(x, y); ctx.scale(sx, 1);
    ctx.fillStyle = '#ca8a04'; ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.283); ctx.fill();
    ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.arc(0, 0, r * 0.78, 0, 6.283); ctx.fill();
    ctx.fillStyle = '#fef08a'; ctx.fillRect(-r * 0.15, -r * 0.5, r * 0.3, r);
    ctx.restore();
  }
  function powerUp(o, x, y) {
    y += Math.sin(clock * 4 + o.x) * 4;
    ctx.save(); ctx.translate(x, y);
    ctx.shadowColor = '#fde68a'; ctx.shadowBlur = 16;
    ctx.fillStyle = 'rgba(15,10,20,.85)'; ctx.beginPath(); ctx.arc(0, 0, 17, 0, 6.283); ctx.fill();
    ctx.shadowBlur = 0; ctx.strokeStyle = '#facc15'; ctx.lineWidth = 2.5; ctx.stroke();
    if (o.p === 'shield') {
      ctx.fillStyle = '#2563eb'; ctx.beginPath(); ctx.moveTo(-9, -10); ctx.lineTo(9, -10); ctx.lineTo(9, 0); ctx.quadraticCurveTo(9, 8, 0, 12); ctx.quadraticCurveTo(-9, 8, -9, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#facc15'; ctx.fillRect(-1.5, -8, 3, 17); ctx.fillRect(-7, -3, 14, 3);
    } else if (o.p === 'boots') {
      ctx.fillStyle = '#92400e'; ctx.fillRect(-6, -8, 8, 14); ctx.fillRect(-6, 3, 14, 5);
      ctx.fillStyle = '#e5e7eb'; ctx.beginPath(); ctx.moveTo(-6, -4); ctx.lineTo(-14, -12); ctx.lineTo(-12, -4); ctx.lineTo(-15, -6); ctx.lineTo(-7, 1); ctx.fill();
    } else if (o.p === 'light') {
      ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.arc(0, 0, 13, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#fef9c3'; ctx.beginPath(); ctx.arc(0, 3, 7, 0, 6.283); ctx.fill(); ctx.fillRect(-2.5, -9, 5, 8);
      ctx.fillStyle = '#a16207'; ctx.fillRect(-3, -11, 6, 3);
    } else {
      ctx.fillStyle = '#78350f'; ctx.fillRect(-11, -4, 22, 12);
      ctx.fillStyle = '#92400e'; ctx.beginPath(); ctx.moveTo(-11, -4); ctx.quadraticCurveTo(0, -14, 11, -4); ctx.fill();
      ctx.fillStyle = '#facc15'; ctx.fillRect(-11, -4, 22, 2); ctx.fillRect(-2, -3, 4, 6);
    }
    ctx.restore();
  }

  function things(sc) {
    var t = R.t, list = E.span(L, sc + rx0(), sc + rx1() + 60);
    for (var i = 0; i < list.length; i++) {
      var o = list[i], x = o.x - sc;
      if (!o.met && (MEETS[o.k] || (o.k === 'flame' && BEAST_FLAMES[o.kind]) || (o.k === 'beam' && o.low != null)) && mode === 'run' && !REPLAY && (o.k === 'foe' ? E.foeX(o, t) - sc : x) < rx1() - 30) meet(o);
      if (x < rx0() - 650 || x > rx1() + 60) continue;
      switch (o.k) {
        case 'crate': if (o.dead) splinters(o, x, t); else crate(x, o.base || GROUND); break;
        case 'barrel':
          if (o.dead) { splinters(o, x, t); break; }
          ctx.save(); ctx.translate(0, (o.base || GROUND) - GROUND);   // on a high road's shelf, or the floor
          ctx.fillStyle = '#7c2d12'; ctx.beginPath(); ctx.ellipse(x + o.w / 2, GROUND - o.h / 2, o.w / 2 + 2, o.h / 2, 0, 0, 6.283); ctx.fill();
          ctx.fillStyle = '#9a3412'; ctx.fillRect(x + 1, GROUND - o.h + 2, o.w - 2, o.h - 4);
          ctx.fillStyle = '#44403c'; ctx.fillRect(x, GROUND - o.h + 6, o.w, 3); ctx.fillRect(x, GROUND - 9, o.w, 3);
          ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.fillRect(x + 6, GROUND - o.h + 4, 3, o.h - 8);
          ctx.restore();
          break;
        case 'spikes':
          if (lookAt(o.x, 'spikes') === 'ribs') {
            // the Bone Pit: the ribcage of something huge, half buried, the ribs up like spikes
            ctx.strokeStyle = '#e7e5e4'; ctx.lineCap = 'round';
            ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(x + 2, GROUND - 6); ctx.lineTo(x + o.w - 2, GROUND - 6); ctx.stroke();
            for (var rb = 0; rb < 4; rb++) {
              var bx = x + 6 + rb * 11, hh = o.h * (0.7 + 0.3 * Math.sin(1 + rb));
              ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(bx, GROUND - 6); ctx.quadraticCurveTo(bx - 10, GROUND - hh * 0.6, bx + 3, GROUND - hh); ctx.stroke();
            }
            ctx.fillStyle = '#d6d3d1'; ctx.beginPath(); ctx.arc(x + o.w - 4, GROUND - 14, 8, 0, 6.283); ctx.fill();
            ctx.fillStyle = '#1c1917'; ctx.fillRect(x + o.w - 9, GROUND - 16, 3, 3); ctx.fillRect(x + o.w - 4, GROUND - 16, 3, 3);
            break;
          }
          if (lookAt(o.x, 'spikes') === 'roses') {
            // the Blood Court: a hedge of black thorny briars as tall as the post, blood-red roses in it
            ctx.strokeStyle = '#1c0a0a'; ctx.lineWidth = 3; ctx.lineCap = 'round';
            for (var st = 0; st < 5; st++) {
              var sx = x + 6 + st * 8, sy = GROUND - o.h + 6 + (st % 2) * 16;
              ctx.beginPath(); ctx.moveTo(sx, GROUND); ctx.bezierCurveTo(sx + 10, GROUND - o.h * 0.35, sx - 10, GROUND - o.h * 0.65, sx + 2, sy); ctx.stroke();
            }
            ctx.fillStyle = '#e5e7eb';
            for (var th = 0; th < 14; th++) { var ty = GROUND - 8 - th * (o.h - 16) / 14, tx = x + 4 + ((th * 13) % (o.w - 8)); ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx + (th % 2 ? 6 : -6), ty - 3); ctx.lineTo(tx, ty - 3); ctx.fill(); }
            [[0.3, 0.25], [0.7, 0.45], [0.4, 0.68], [0.65, 0.88]].forEach(function (r) {
              var rx = x + o.w * r[0], ry = GROUND - o.h * r[1];
              ctx.fillStyle = '#9f1239'; ctx.beginPath(); ctx.arc(rx, ry, 5.5, 0, 6.283); ctx.fill();
              ctx.fillStyle = '#e11d48'; ctx.beginPath(); ctx.arc(rx - 1, ry - 1, 3, 0, 6.283); ctx.fill();
            });
            break;
          }
          if (lookAt(o.x, 'spikes') === 'stalagmite') {
            // the Frostvault: a clump of ice spikes, the tallest as tall as the post
            [[0.5, 1], [0.18, 0.62], [0.82, 0.72]].forEach(function (s) {
              var cx4 = x + o.w * s[0], hh = o.h * s[1], ww = 10 + 8 * s[1];
              ctx.fillStyle = '#bae6fd'; ctx.beginPath(); ctx.moveTo(cx4 - ww, GROUND); ctx.lineTo(cx4, GROUND - hh); ctx.lineTo(cx4 + ww, GROUND); ctx.closePath(); ctx.fill();
              ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.beginPath(); ctx.moveTo(cx4 - ww * 0.4, GROUND); ctx.lineTo(cx4, GROUND - hh); ctx.lineTo(cx4 - ww * 0.1, GROUND); ctx.closePath(); ctx.fill();
            });
            break;
          }
          if (lookAt(o.x, 'spikes') === 'railing') {
            // the Crypt: a stretch of iron grave railing, spear tips up
            for (var rb = 0; rb < 4; rb++) {
              var rx = x + 5 + rb * 11, rt = GROUND - o.h + Math.abs(rb - 1.5) * 14;
              ctx.fillStyle = '#1f2937'; ctx.fillRect(rx, rt, 4, GROUND - rt);
              ctx.fillStyle = '#94a3b8'; ctx.beginPath(); ctx.moveTo(rx - 3, rt + 2); ctx.lineTo(rx + 2, rt - 13); ctx.lineTo(rx + 7, rt + 2); ctx.closePath(); ctx.fill();
            }
            ctx.fillStyle = '#1f2937'; ctx.fillRect(x + 2, GROUND - 84, o.w - 4, 4); ctx.fillRect(x + 2, GROUND - 24, o.w - 4, 4);
            ctx.strokeStyle = '#1f2937'; ctx.lineWidth = 2;
            for (var rc = 0; rc < 3; rc++) { ctx.beginPath(); ctx.arc(x + 12 + rc * 11, GROUND - 74, 4, 0, Math.PI); ctx.stroke(); }
            break;
          }
          // a broken portcullis rising out of the floor, spikes up
          ctx.fillStyle = '#3f3f46';
          for (var bar = 0; bar < 4; bar++) {
            var bx = x + 4 + bar * 12, top = GROUND - o.h + Math.abs(bar - 1.5) * 14;
            ctx.fillRect(bx, top, 5, GROUND - top);
            ctx.fillStyle = '#a1a1aa'; ctx.beginPath(); ctx.moveTo(bx - 2, top); ctx.lineTo(bx + 2.5, top - 12); ctx.lineTo(bx + 7, top); ctx.fill(); ctx.fillStyle = '#3f3f46';
          }
          ctx.fillRect(x + 2, GROUND - 90, o.w - 4, 5); ctx.fillRect(x + 2, GROUND - 40, o.w - 4, 5);
          break;
        case 'planks':
          if (lookAt(o.x, 'planks') === 'gilt') {
            // the Gilded Vault: a gilded board on two gold posts, only gold leaf over rot, that snaps when you bounce on it
            var gt2 = GROUND - o.h;
            ctx.fillStyle = '#a16207'; ctx.fillRect(x + 8, gt2 + 6, 8, o.h - 6); ctx.fillRect(x + o.w - 16, gt2 + 6, 8, o.h - 6);
            ctx.fillStyle = '#fde047'; ctx.fillRect(x + 6, gt2 + 6, 12, 3); ctx.fillRect(x + o.w - 18, gt2 + 6, 12, 3);
            if (o.broken) {
              ctx.fillStyle = '#ca8a04';
              ctx.save(); ctx.translate(x + 30, GROUND - 6); ctx.rotate(0.35); ctx.fillRect(-30, -4, 60, 8); ctx.restore();
              ctx.save(); ctx.translate(x + 90, GROUND - 6); ctx.rotate(-0.35); ctx.fillRect(-30, -4, 60, 8); ctx.restore();
              break;
            }
            ctx.fillStyle = '#ca8a04'; ctx.fillRect(x, gt2, o.w, 8);
            ctx.fillStyle = '#fef08a'; ctx.fillRect(x, gt2, o.w, 2);
            ctx.fillStyle = '#713f12'; ctx.fillRect(x + 44, gt2 + 3, 10, 3); ctx.fillRect(x + 80, gt2 + 4, 6, 2);
            break;
          }
          if (lookAt(o.x, 'planks') === 'charred') {
            // the Ashen Keep: burnt boards still glowing at the cracks, that crumble to ash when you bounce on them
            var ct = GROUND - o.h;
            ctx.fillStyle = '#1c1917'; ctx.fillRect(x + 8, ct + 8, 9, o.h - 8); ctx.fillRect(x + o.w - 17, ct + 8, 9, o.h - 8);
            if (o.broken) {
              ctx.fillStyle = '#57534e'; ctx.beginPath(); ctx.ellipse(x + o.w / 2, GROUND - 2, o.w / 2 - 6, 4, 0, Math.PI, 0); ctx.fill();
              ctx.fillStyle = 'rgba(249,115,22,.7)'; ctx.fillRect(x + 40, GROUND - 4, 3, 2); ctx.fillRect(x + 70, GROUND - 3, 3, 2);
              break;
            }
            for (var cb = 0; cb < 4; cb++) {
              ctx.fillStyle = cb % 2 ? '#292524' : '#1c1917'; ctx.fillRect(x + cb * 30, ct + (cb % 2), 29, 9);
              ctx.fillStyle = 'rgba(249,115,22,.75)'; ctx.fillRect(x + cb * 30 + 8 + cb * 3, ct + 3, 6, 1.5);
            }
            break;
          }
          if (lookAt(o.x, 'planks') === 'grate') {
            // the Furnace: an iron grating, red hot at its middle, on two posts; it buckles when you bounce on it
            var gt = GROUND - o.h;
            ctx.fillStyle = '#292524'; ctx.fillRect(x + 8, gt + 6, 8, o.h - 6); ctx.fillRect(x + o.w - 16, gt + 6, 8, o.h - 6);
            if (o.broken) {
              ctx.strokeStyle = '#44403c'; ctx.lineWidth = 5;
              ctx.beginPath(); ctx.moveTo(x + 6, gt + 4); ctx.quadraticCurveTo(x + o.w / 2, GROUND + 6, x + o.w - 6, gt + 4); ctx.stroke();
              break;
            }
            var hot = ctx.createLinearGradient(x, 0, x + o.w, 0);
            hot.addColorStop(0, '#44403c'); hot.addColorStop(0.5, '#b45309'); hot.addColorStop(1, '#44403c');
            ctx.fillStyle = hot; ctx.fillRect(x, gt, o.w, 8);
            ctx.fillStyle = '#1c1917'; for (var gb = x + 6; gb < x + o.w - 4; gb += 9) ctx.fillRect(gb, gt + 1, 4, 6);
            break;
          }
          if (lookAt(o.x, 'planks') === 'log') {
            // the Mire: a rotten log across two stumps, that gives way when you bounce on it
            var lt = GROUND - o.h;
            ctx.fillStyle = '#3f2a14'; ctx.fillRect(x + 10, lt + 10, 12, o.h - 10); ctx.fillRect(x + o.w - 22, lt + 10, 12, o.h - 10);
            if (o.broken) {
              ctx.fillStyle = '#5b3a1c';
              ctx.save(); ctx.translate(x + 32, GROUND - 7); ctx.rotate(0.3); ctx.fillRect(-30, -6, 58, 12); ctx.restore();
              ctx.save(); ctx.translate(x + 88, GROUND - 7); ctx.rotate(-0.3); ctx.fillRect(-28, -6, 58, 12); ctx.restore();
              break;
            }
            ctx.fillStyle = '#5b3a1c'; ctx.fillRect(x, lt, o.w, 13);
            ctx.fillStyle = '#7c5230'; ctx.fillRect(x, lt, o.w, 4);
            ctx.fillStyle = '#2a1a0c'; ctx.beginPath(); ctx.ellipse(x + o.w, lt + 6.5, 4, 6.5, 0, 0, 6.283); ctx.fill();
            ctx.fillStyle = '#65a30d'; ctx.fillRect(x + 14, lt - 1, 22, 3); ctx.fillRect(x + 70, lt - 1, 14, 3);
            ctx.fillStyle = '#d9f99d'; ctx.beginPath(); ctx.arc(x + 52, lt - 2, 3, Math.PI, 0); ctx.fill();
            break;
          }
          if (lookAt(o.x, 'planks') === 'iceslab') {
            // the Frostvault: a slab of ice on two frozen posts, that cracks in two when you bounce on it
            var it2 = GROUND - o.h;
            if (o.broken) {
              ctx.fillStyle = '#bae6fd';
              ctx.save(); ctx.translate(x + 30, GROUND - 6); ctx.rotate(0.35); ctx.fillRect(-30, -4, 60, 7); ctx.restore();
              ctx.save(); ctx.translate(x + 90, GROUND - 6); ctx.rotate(-0.35); ctx.fillRect(-30, -4, 60, 7); ctx.restore();
              break;
            }
            ctx.fillStyle = '#7dd3fc'; ctx.fillRect(x + 8, it2 + 8, 8, o.h - 8); ctx.fillRect(x + o.w - 16, it2 + 8, 8, o.h - 8);
            ctx.fillStyle = '#e0f2fe'; ctx.fillRect(x, it2, o.w, 10);
            ctx.fillStyle = '#7dd3fc'; ctx.fillRect(x, it2 + 8, o.w, 2);
            ctx.fillStyle = '#e0f2fe';
            for (var ih = x + 22; ih < x + o.w - 20; ih += 14) { ctx.beginPath(); ctx.moveTo(ih - 3, it2 + 10); ctx.lineTo(ih, it2 + 18 + (ih % 3) * 4); ctx.lineTo(ih + 3, it2 + 10); ctx.fill(); }
            break;
          }
          if (lookAt(o.x, 'planks') === 'web') {
            // the Crypt: a thick old web strung between two posts, that tears when you bounce on it
            var wt = GROUND - o.h;
            ctx.fillStyle = '#334155'; ctx.fillRect(x + 4, wt - 6, 8, o.h + 6); ctx.fillRect(x + o.w - 12, wt - 6, 8, o.h + 6);
            ctx.strokeStyle = 'rgba(226,232,240,.75)'; ctx.lineWidth = 1.4;
            if (o.broken) {
              for (var ws = 0; ws < 4; ws++) { ctx.beginPath(); ctx.moveTo(x + 10, wt + ws * 3); ctx.quadraticCurveTo(x + 18, wt + 20 + ws * 8, x + 14 + ws * 4, wt + 30 + ws * 6); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x + o.w - 10, wt + ws * 3); ctx.quadraticCurveTo(x + o.w - 18, wt + 20 + ws * 8, x + o.w - 14 - ws * 4, wt + 30 + ws * 6); ctx.stroke(); }
              break;
            }
            ctx.fillStyle = 'rgba(226,232,240,.85)'; ctx.fillRect(x + 8, wt, o.w - 16, 5);
            var wc = x + o.w / 2, wy = wt + 4;
            for (var sp2 = 0; sp2 < 7; sp2++) { var ang = Math.PI * (0.08 + sp2 * 0.14); ctx.beginPath(); ctx.moveTo(wc, wy); ctx.lineTo(wc + Math.cos(ang) * 54, wy + Math.sin(ang) * 40); ctx.stroke(); }
            for (var rg = 1; rg < 4; rg++) { ctx.beginPath(); ctx.ellipse(wc, wy, rg * 15, rg * 11, 0, 0, Math.PI); ctx.stroke(); }
            break;
          }
          if (o.broken) {
            ctx.fillStyle = '#57381d';
            ctx.save(); ctx.translate(x + 30, GROUND - 6); ctx.rotate(0.35); ctx.fillRect(-30, -4, 60, 7); ctx.restore();
            ctx.save(); ctx.translate(x + 90, GROUND - 6); ctx.rotate(-0.35); ctx.fillRect(-30, -4, 60, 7); ctx.restore();
            break;
          }
          ctx.fillStyle = '#3b2512'; ctx.fillRect(x + 8, GROUND - o.h + 6, 6, o.h - 6); ctx.fillRect(x + o.w - 14, GROUND - o.h + 6, 6, o.h - 6);
          ctx.strokeStyle = '#3b2512'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x + 11, GROUND - 4); ctx.lineTo(x + o.w - 11, GROUND - o.h + 10); ctx.stroke();
          for (var pl = 0; pl < 5; pl++) {
            ctx.fillStyle = pl % 2 ? '#6b4423' : '#7c5230';
            ctx.fillRect(x + pl * 24, GROUND - o.h + (pl === 2 ? 1 : 0), 23, 9);
          }
          ctx.fillStyle = P.moss; ctx.fillRect(x + 30, GROUND - o.h, 14, 2); ctx.fillRect(x + 80, GROUND - o.h, 9, 2);
          ctx.fillStyle = '#1c1008'; ctx.fillRect(x + 52, GROUND - o.h + 3, 5, 4);
          break;
        case 'stairs':
          for (var st = 0; st < 3; st++) {
            ctx.fillStyle = st % 2 ? P.stoneMid : P.stone;
            ctx.fillRect(x + st * o.w / 3, GROUND - o.h * (st + 1) / 3, o.w - st * o.w / 3, o.h * (st + 1) / 3);
            ctx.fillStyle = P.stoneLight; ctx.fillRect(x + st * o.w / 3, GROUND - o.h * (st + 1) / 3, o.w / 3, 3);
          }
          break;
        case 'ledge':
          ctx.fillStyle = P.stone; ctx.fillRect(x, GROUND - o.h, o.w, o.h);
          ctx.fillStyle = P.stoneLight; ctx.fillRect(x, GROUND - o.h, o.w, 5);
          ctx.fillStyle = P.moss; ctx.fillRect(x, GROUND - o.h, o.w, 2);
          ctx.fillStyle = P.mortar;
          for (var lr = GROUND - o.h + 24; lr < GROUND; lr += 24) ctx.fillRect(x, lr, o.w, 2);
          for (var lc = x + 40; lc < x + o.w; lc += 60) ctx.fillRect(lc, GROUND - o.h + 5, 2, o.h - 5);
          if (o.h > 80) sigil(P.sigil, x + o.w / 2, GROUND - o.h / 2 + 4, 1.3, P.stoneDark);
          break;
        case 'beam':
          if (o.low != null) { vine(o, x, t); break; }
          ctx.strokeStyle = '#57534e'; ctx.lineWidth = 2;
          for (var cx2 = x + 20; cx2 < x + o.w; cx2 += 120) {
            for (var cy2 = -OFF - TOPX; cy2 < o.bottom - 30; cy2 += 9) { ctx.beginPath(); ctx.ellipse(cx2, cy2, 2.5, 4.5, 0, 0, 6.283); ctx.stroke(); }
          }
          ctx.fillStyle = '#3b2512'; ctx.fillRect(x, o.bottom - 30, o.w, 30);
          ctx.fillStyle = '#57381d'; ctx.fillRect(x, o.bottom - 30, o.w, 6);
          ctx.fillStyle = '#27272a'; for (var bd = x + 50; bd < x + o.w - 10; bd += 100) ctx.fillRect(bd, o.bottom - 30, 8, 30);
          // hooks hanging from it
          ctx.strokeStyle = '#a1a1aa'; ctx.lineWidth = 2;
          for (var hk = x + 25; hk < x + o.w - 10; hk += 50) {
            ctx.beginPath(); ctx.moveTo(hk, o.bottom); ctx.lineTo(hk, o.bottom + 6); ctx.arc(hk + 3, o.bottom + 6, 3, Math.PI, 0.3, true); ctx.stroke();
          }
          break;
        case 'flame': flame(o, x, t); break;
        case 'bat':
          if (!o.dead) { flyer(o, x, E.batY(o, t), t); break; }
          // stomped: it tumbles away and fades
          var bt = t - o.deadAt;
          if (o.fly && bt < 1) {
            ctx.save(); ctx.globalAlpha = 1 - bt;
            ctx.translate(x + o.w / 2 + 160 * bt, E.batY(o, o.deadAt) + o.h / 2 - 120 * bt + 500 * bt * bt); ctx.rotate(bt * 9);
            flyer(o, -o.w / 2, -o.h / 2, t);
            ctx.restore();
          }
          break;
        case 'shelf': shelf(o, x); break;
        case 'crumble': crumble(o, x, t); break;
        case 'rope': rope(o, x, t, sc); break;
        case 'boss': dragon(o, x, t); break;
        case 'demon': demon(o, x, t); break;
        case 'troll': troll(o, x, t); break;
        case 'lich': lich(o, x, t); break;
        case 'foe':
          var fx = E.foeX(o, t) - sc;                               // on the screen, not in the dungeon
          ctx.save(); ctx.translate(0, o.base ? o.base - GROUND : E.floorOff(L, fx + sc));   // over a slope, or up on a shelf
          if (o.kind === 'slime') {
            if (o.fly) { var st2 = t - o.deadAt; if (st2 < 1.2) { ctx.save(); ctx.translate(fx + 260 * st2, -400 * st2 + 700 * st2 * st2); ctx.rotate(st2 * 6); slime(o, 0, 0, t); ctx.restore(); } }
            else slime(o, fx, E.foeLift(o, t), t);
            ctx.restore();
            break;
          }
          if (o.kind === 'risen' && !o.fly) { risen(o, fx, t); ctx.restore(); break; }
          if (o.kind === 'thrall' && !o.fly) { thrall(o, fx, t); ctx.restore(); break; }
          if (o.kind === 'lurker' && !o.fly) { lurker(o, fx, t); ctx.restore(); break; }
          if (o.kind === 'mimic' && !o.fly) { mimic(o, fx, t - o.tAct); ctx.restore(); break; }
          if (o.kind === 'puffcap') { puffcap(o, fx, t); ctx.restore(); break; }
          if (o.kind === 'sandworm') {
            if (!o.fly) sandworm(o, fx, t);
            else { var wt = t - o.deadAt; if (wt < 1.2) { ctx.save(); ctx.translate(fx + 260 * wt, -400 * wt + 700 * wt * wt); ctx.rotate(wt * 6); ctx.translate(-fx, 0); sandworm(o, fx, o.rise + 9); ctx.restore(); } }
            ctx.restore(); break;
          }
          if (o.kind === 'eel' && !o.fly) { eel(o, fx, -E.foeLift(o, t) / (o.h + 2)); ctx.restore(); break; }
          if (o.kind === 'golem' && !o.fly) { golem(o, fx, GROUND, Math.floor(clock * 2.5) % 2); ctx.restore(); break; }
          if (o.kind === 'roller' && !o.fly) { roller(o, fx, GROUND, (o.x - fx) / 19); ctx.restore(); break; }
          if (o.kind === 'wyrm' && !o.fly) { wyrm(o, fx, GROUND - E.foeLift(o, t), t); ctx.restore(); break; }
          if (o.kind === 'vampire' && !o.fly) { vampire(o, fx, GROUND - E.foeLift(o, t)); ctx.restore(); break; }
          var spec = foeSpec(o);
          var big = o.kind === 'knight' ? 1.22 : 1.1;
          // the goblin on a bridge whose plank under it has gone: down into the pit, flailing
          if (o.cb && !o.fly && E.foeFell(L, o, R.s, t)) {
            var cr = bridgeAt(o), gt = cr ? t - E.plankFalls(cr, E.plankOf(cr, fx + sc), R.s) : 9;
            if (gt < 1.2) figure(spec, 'ohno', fx, GROUND + 60 * gt + 800 * gt * gt, { flip: true, scale: big, rot: gt * 4 });
            ctx.restore();
            break;
          }
          if (o.fly) {
            var ft = t - o.deadAt;
            if (ft < 1.2) figure(spec, 'ohno', fx + 260 * ft, GROUND - 400 * ft + 700 * ft * ft, { flip: true, scale: big, rot: ft * 9 });
            ctx.restore();
            break;
          }
          var pose, two = Math.floor(clock * 5) % 2;
          if (o.kind === 'archer') pose = aiming(o, t) ? 'aim' : 'idle';
          else if (t < o.tAct) pose = 'idle';
          else if (o.kind === 'knight') pose = Math.floor(clock * 9) % 2 ? 'charge' : 'chargeB';
          else if (o.kind === 'stalker') pose = Math.floor(clock * 6) % 2 ? 'charge' : 'chargeB';
          else pose = spec.shamble ? (two ? 'shambleA' : 'shambleB') : two ? 'walkA' : 'walkB';
          var seen = o.kind === 'stalker' ? stalkerSeen(o, fx) : 1;
          if (seen > 0) figure(spec, pose, fx, GROUND, { flip: true, scale: big, alpha: seen < 1 ? seen : null });
          ctx.restore();
          break;
        case 'coin': if (!o.got) coin(x, o.y, 9, clock * 4 + o.x); break;
        case 'power': if (!o.got) powerUp(o, x, o.y); break;
        case 'bag': if (!o.got) bag(x, o.y); break;
      }
    }
    L.arrows.forEach(function (c) {
      if (c.dead || t < c.ts || c.from.dead && c.from.deadAt < c.ts) return;
      var ax = E.arrowX(c, t) - sc;
      if (ax < rx0() - 60 || ax > rx1() + 40) return;
      if (!E.groundAt(L, ax + sc)) return;
      var ay = floorAt(ax + sc) - 15, look = pick(ARROWS, c.from);
      if (look === ARROWS[2]) { ctx.fillStyle = 'rgba(167,139,250,.35)'; ctx.fillRect(ax - 14, ay - 4, 44, 8); }
      seg(ax - 14, ay, ax + 16, ay, 2.5, look[0]);
      ctx.fillStyle = look[1]; ctx.beginPath(); ctx.moveTo(ax - 20, ay); ctx.lineTo(ax - 12, ay - 5); ctx.lineTo(ax - 12, ay + 5); ctx.fill();
      ctx.fillStyle = look[2]; ctx.beginPath(); ctx.moveTo(ax + 10, ay); ctx.lineTo(ax + 18, ay - 6); ctx.lineTo(ax + 16, ay); ctx.lineTo(ax + 18, ay + 6); ctx.fill();
    });
  }
  // the bridge a goblin stands on (the page's own note on it, found once)
  function bridgeAt(o) {
    if (o.bridge === undefined) o.bridge = L.items.filter(function (b) { return b.k === 'crumble' && o.x >= b.x && o.x < b.x + b.w; })[0] || null;
    return o.bridge;
  }
  // the crumbling bridge in each zone's planks (zones.js: look.planks): posts, their caps, the hand rope, two planks'
  // colours, their nails, and what's on them (glow: hot cracks, moss: tufts, frost: a pale edge, sheen: a gold edge)
  var BRIDGES = {
    '':      { post: '#57452f', cap: '#7c5a3a', rail: '#a16207', a: '#8b5a2b', b: '#7a4e25', nail: '#3f2a14' },
    web:     { post: '#334155', cap: '#475569', rail: 'rgba(226,232,240,.8)', a: 'rgba(203,213,225,.85)', b: 'rgba(226,232,240,.75)', nail: 'rgba(100,116,139,.8)', web: 1 },
    grate:   { post: '#292524', cap: '#44403c', rail: '#57534e', a: '#44403c', b: '#3f3a36', nail: '#1c1917', glow: 'rgba(249,115,22,.8)', chain: 1 },
    log:     { post: '#3f2a14', cap: '#5b3a1c', rail: '#4d7c0f', a: '#5b3a1c', b: '#6b4423', nail: '#2a1a0c', moss: '#65a30d' },
    iceslab: { post: '#7dd3fc', cap: '#e0f2fe', rail: '#bae6fd', a: '#e0f2fe', b: '#bae6fd', nail: '#7dd3fc', frost: '#f0f9ff' },
    charred: { post: '#1c1917', cap: '#292524', rail: '#44403c', a: '#292524', b: '#1c1917', nail: '#0c0a09', glow: 'rgba(249,115,22,.75)' },
    gilt:    { post: '#a16207', cap: '#fde047', rail: '#ca8a04', a: '#ca8a04', b: '#b45309', nail: '#713f12', sheen: '#fef08a' },
    // the zones from Dec 14 (look.bridge): broken columns and ivy, brass plates on a chain, mushroom caps, wet iron,
    // sandstone slabs and crystal
    ruins:    { post: '#78716c', cap: '#a8a29e', rail: '#4d7c0f', a: '#6b4423', b: '#5b3a1c', nail: '#2a1a0c', moss: '#84cc16', ivy: '#65a30d' },
    brass:    { post: '#78350f', cap: '#fbbf24', rail: '#92400e', a: '#b45309', b: '#a16207', nail: '#fde68a', sheen: '#fcd34d', chain: 1, rivets: 1 },
    caps:     { post: '#e9d5ff', cap: '#f0abfc', rail: '#67e8f9', a: '#c026d3', b: '#a21caf', nail: '#f5d0fe', spots: '#67e8f9', round: 1 },
    ironwet:  { post: '#1e293b', cap: '#475569', rail: '#64748b', a: '#334155', b: '#3f4b5f', nail: '#0f172a', frost: 'rgba(186,230,253,.55)', chain: 1, rivets: 1 },
    sandstone: { post: '#a16207', cap: '#fde68a', rail: '#b45309', a: '#d6a35c', b: '#c4914a', nail: '#92400e', grit: '#fde68a' },
    crystal:  { post: '#4338ca', cap: '#a5f3fc', rail: '#c7d2fe', a: 'rgba(165,180,252,.92)', b: 'rgba(196,181,253,.88)', nail: '#eef2ff', frost: '#ffffff', shine: 1 }
  };
  // the crumbling bridge: planks on two posts over the pit, a hand rope sagging between. Stood on, it shakes, then
  // falls plank by plank out from where it was first stood on (physics.js: plankFalls)
  function crumble(o, x, t) {
    var s = R.s || {}, n = Math.ceil(o.w / E.CR_W), going = s.cx === o.x, since = going ? t - s.ct : -1;
    var shaking = going ? Math.min(1, since / E.CR_SHAKE) : 0, B = BRIDGES[lookAt(o.x, 'bridge') || lookAt(o.x, 'planks') || ''] || BRIDGES[''];
    ctx.fillStyle = B.post; ctx.fillRect(x - 5, GROUND - 38, 8, 46); ctx.fillRect(x + o.w - 3, GROUND - 38, 8, 46);
    ctx.fillStyle = B.cap; ctx.fillRect(x - 6, GROUND - 40, 10, 4); ctx.fillRect(x + o.w - 4, GROUND - 40, 10, 4);
    if (B.ivy) { ctx.fillStyle = B.ivy; [x - 6, x + o.w - 4].forEach(function (px) { for (var iv = 0; iv < 4; iv++) ctx.fillRect(px + (iv % 2 ? 6 : 0), GROUND - 34 + iv * 9, 5, 3); }); }
    if (B.round) { ctx.fillStyle = B.cap; [x - 1, x + o.w + 1].forEach(function (px) { ctx.beginPath(); ctx.arc(px, GROUND - 40, 9, Math.PI, 0); ctx.fill(); }); ctx.fillStyle = B.spots; [x - 4, x + o.w - 2].forEach(function (px) { ctx.fillRect(px, GROUND - 46, 3, 3); }); }
    if (!going || since < E.CR_SHAKE + 0.2) {
      ctx.strokeStyle = B.rail; ctx.lineWidth = B.web ? 1.2 : 2;
      if (B.chain) ctx.setLineDash([5, 3]);
      ctx.beginPath(); ctx.moveTo(x, GROUND - 32); ctx.quadraticCurveTo(x + o.w / 2, GROUND - 4, x + o.w, GROUND - 32); ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 0.6; ctx.lineWidth = 1;
      for (var hk = 1; hk < 8; hk++) { var hx2 = x + o.w * hk / 8, hy2 = GROUND - 32 + 28 * (1 - Math.pow(2 * hk / 8 - 1, 2)); ctx.beginPath(); ctx.moveTo(hx2, hy2); ctx.lineTo(hx2, GROUND); ctx.stroke(); }
      if (B.web) for (var hw = 1; hw < 8; hw += 2) { var wx = x + o.w * hw / 8; ctx.beginPath(); ctx.moveTo(wx, GROUND); ctx.quadraticCurveTo(wx + o.w / 16, GROUND - 10, wx + o.w / 8, GROUND - 26 + 28 * (1 - Math.pow(2 * (hw + 1) / 8 - 1, 2)) - 6); ctx.stroke(); }
      ctx.globalAlpha = 1;
    }
    for (var k = 0; k < n; k++) {
      var pw = Math.min(E.CR_W, o.w - k * E.CR_W) - 2, ft = t - E.plankFalls(o, k, s), y = GROUND, rot = 0;
      if (ft > 0) { if (ft > 1.2) continue; y += 40 * ft + 800 * ft * ft; rot = (k % 2 ? 1 : -1) * 3 * ft; }
      else if (shaking && !CALM) y += (Math.random() - 0.5) * 4 * shaking;
      ctx.save(); ctx.translate(x + k * E.CR_W + 1 + pw / 2, y + 5); ctx.rotate(rot);
      ctx.fillStyle = k % 2 ? B.a : B.b; ctx.fillRect(-pw / 2, -5, pw, 10);
      ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(-pw / 2, 3, pw, 2);
      if (B.web) {
        ctx.strokeStyle = 'rgba(71,85,105,.6)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(-pw / 2, -5); ctx.lineTo(pw / 2, 5); ctx.moveTo(-pw / 2, 5); ctx.lineTo(pw / 2, -5); ctx.stroke();
      } else { ctx.fillStyle = B.nail; ctx.fillRect(-pw / 2 + 3, -3, 2, 2); ctx.fillRect(pw / 2 - 5, -3, 2, 2); }
      if (B.glow) { ctx.fillStyle = B.glow; ctx.fillRect(-pw / 2 + 6 + (k * 7) % 9, -1, 7, 1.5); }
      if (B.moss && k % 2 === 0) { ctx.fillStyle = B.moss; ctx.fillRect(-pw / 2 + 2 + (k * 5) % 8, -6, 9, 2); }
      if (B.frost) { ctx.fillStyle = B.frost; ctx.fillRect(-pw / 2, -5, pw, 2); ctx.beginPath(); ctx.moveTo(-3, 5); ctx.lineTo(0, 10 + k % 3 * 2); ctx.lineTo(3, 5); ctx.fill(); }
      if (B.sheen) { ctx.fillStyle = B.sheen; ctx.fillRect(-pw / 2, -5, pw, 2); }
      if (B.rivets) { ctx.fillStyle = B.nail; ctx.fillRect(-pw / 2 + 3, 2, 2, 2); ctx.fillRect(pw / 2 - 5, 2, 2, 2); }
      if (B.spots) { ctx.fillStyle = B.spots; ctx.beginPath(); ctx.arc(-pw / 4 + (k % 3) * 3, -1, 2, 0, 6.283); ctx.arc(pw / 4 - (k % 2) * 4, 1, 1.5, 0, 6.283); ctx.fill(); }
      if (B.grit) { ctx.fillStyle = B.grit; for (var gr = 0; gr < 4; gr++) ctx.fillRect(-pw / 2 + 3 + ((k * 11 + gr * 7) % (pw - 6)), -4 + (gr % 3) * 3, 1.5, 1.5); if (ft > 0 && !CALM) for (var gs = 0; gs < 5; gs++) ctx.fillRect(-pw / 2 + gs * pw / 5, 6 + gs * 4 * ft * 6, 1.5, 1.5); }
      if (B.shine && !CALM) { var sh = (clock * 0.7 + k * 0.23) % 1; if (sh < 0.2) { ctx.fillStyle = 'rgba(255,255,255,' + (1 - sh * 5) + ')'; ctx.fillRect(-pw / 2 + sh * 5 * pw, -5, 2, 10); } }
      if (k % 3 === 1) { ctx.strokeStyle = B.glow || 'rgba(28,25,23,.6)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-6, -5); ctx.lineTo(-1, 0); ctx.lineTo(-4, 5); ctx.stroke(); }
      ctx.restore();
    }
  }
  // the rope in each zone (zones.js: look.rope): what it is (how: rope, chain, vine, web, frozen, kelp, spine, briar, in
  // these colours) and what crawls down it (ball: an iron ball of spikes, an ember, a thorn pod, a spider, an ice ball,
  // a sea urchin, a skull, a briar, a gold ball)
  var ROPES = {
    '':     { how: 'rope', c: '#c8a46b', ball: 'iron' },
    chain:  { how: 'chain', c: '#57534e', hi: '#a8a29e', ball: 'ember' },
    sooty:  { how: 'chain', c: '#292524', hi: '#78716c', ball: 'ember' },
    gold:   { how: 'chain', c: '#ca8a04', hi: '#fde047', ball: 'gold' },
    vine:   { how: 'vine', c: '#3f6212', hi: '#84cc16', ball: 'pod' },
    web:    { how: 'web', c: 'rgba(226,232,240,.85)', ball: 'spider' },
    frozen: { how: 'frozen', c: '#bae6fd', hi: '#f0f9ff', ball: 'ice' },
    kelp:   { how: 'kelp', c: '#0f766e', hi: '#5eead4', ball: 'urchin' },
    spine:  { how: 'spine', c: '#d6d3d1', hi: '#a8a29e', ball: 'skull' },
    briar:  { how: 'briar', c: '#4c0519', hi: '#be123c', ball: 'briar' },
    // the zones from Dec 14
    ivy:    { how: 'vine', c: '#365314', hi: '#a3e635', ball: 'bloom', flowers: '#f9a8d4' },
    brass:  { how: 'chain', c: '#92400e', hi: '#fbbf24', ball: 'cog' },
    mycel:  { how: 'vine', c: '#a21caf', hi: '#67e8f9', ball: 'spore', glow: 'rgba(103,232,249,.25)' },
    cable:  { how: 'chain', c: '#1e293b', hi: '#94a3b8', ball: 'spark' },
    wrap:   { how: 'wrap', c: '#e7d7b5', hi: '#a8916a', ball: 'scarab' },
    prism:  { how: 'frozen', c: '#a5b4fc', hi: '#eef2ff', ball: 'geode' }
  };
  // a stretch of the rope, from (x0, y0) to (x1, y1), drawn as the zone has it
  function strand(R2, x0, y0, x1, y1) {
    var dx = x1 - x0, dy = y1 - y0, l = Math.sqrt(dx * dx + dy * dy) || 1, ux = dx / l, uy = dy / l, k, a, px, py;
    ctx.lineCap = 'round';
    if (R2.how === 'chain') {
      ctx.lineWidth = 2;
      for (a = 0, k = 0; a < l; a += 7, k++) {
        ctx.save(); ctx.translate(x0 + ux * a, y0 + uy * a); ctx.rotate(Math.atan2(uy, ux));
        ctx.strokeStyle = k % 2 ? R2.c : R2.hi; ctx.beginPath(); ctx.ellipse(0, 0, 5, k % 2 ? 1.2 : 3, 0, 0, 6.283); ctx.stroke(); ctx.restore();
      }
      return;
    }
    if (R2.how === 'spine') {
      ctx.strokeStyle = R2.hi; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      ctx.fillStyle = R2.c;
      for (a = 4; a < l; a += 9) { ctx.save(); ctx.translate(x0 + ux * a, y0 + uy * a); ctx.rotate(Math.atan2(uy, ux)); ctx.fillRect(-3, -5, 6, 10); ctx.fillRect(-1, -7, 2, 14); ctx.restore(); }
      return;
    }
    if (R2.how === 'kelp') {
      ctx.strokeStyle = R2.c; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x0, y0);
      for (a = 8; a <= l; a += 8) { var w = (a / 8) % 2 ? 3 : -3; ctx.lineTo(x0 + ux * a - uy * w, y0 + uy * a + ux * w); }
      ctx.stroke();
      ctx.fillStyle = R2.hi;
      for (a = 20; a < l; a += 26) { px = x0 + ux * a; py = y0 + uy * a; ctx.beginPath(); ctx.ellipse(px - uy * 6, py + ux * 6, 6, 2.5, Math.atan2(uy, ux) + 0.6, 0, 6.283); ctx.fill(); }
      return;
    }
    if (R2.how === 'wrap') {
      // a mummy's wrappings: a strip of linen, wound round, a loose end now and then
      ctx.strokeStyle = R2.c; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      ctx.strokeStyle = R2.hi; ctx.lineWidth = 1.2;
      for (a = 4; a < l; a += 7) { px = x0 + ux * a; py = y0 + uy * a; ctx.beginPath(); ctx.moveTo(px - uy * 3 - ux * 2, py + ux * 3 - uy * 2); ctx.lineTo(px + uy * 3 + ux * 2, py - ux * 3 + uy * 2); ctx.stroke(); }
      ctx.strokeStyle = R2.c; ctx.lineWidth = 3;
      for (a = 30; a < l; a += 55) { px = x0 + ux * a; py = y0 + uy * a; ctx.beginPath(); ctx.moveTo(px + uy * 3, py - ux * 3); ctx.quadraticCurveTo(px + uy * 10, py - ux * 10 + 6, px + uy * 8 + ux * 10, py - ux * 8 + uy * 10 + 8); ctx.stroke(); }
      return;
    }
    if (R2.glow) { ctx.strokeStyle = R2.glow; ctx.lineWidth = 10; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); }
    ctx.strokeStyle = R2.c; ctx.lineWidth = R2.how === 'web' ? 2 : R2.how === 'briar' ? 3 : 4;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    for (a = 14, k = 0; a < l - 4; a += R2.how === 'web' ? 30 : 16, k++) {
      var side = k % 2 ? 1 : -1, nx = -uy * side, ny = ux * side;
      px = x0 + ux * a; py = y0 + uy * a;
      if (R2.how === 'vine') {
        ctx.fillStyle = R2.hi; ctx.beginPath(); ctx.ellipse(px + nx * 5, py + ny * 5, 5, 2.5, Math.atan2(ny, nx), 0, 6.283); ctx.fill();
        if (R2.flowers && k % 3 === 1) { ctx.fillStyle = R2.flowers; ctx.beginPath(); ctx.arc(px - nx * 4, py - ny * 4, 3, 0, 6.283); ctx.fill(); ctx.fillStyle = '#fde047'; ctx.fillRect(px - nx * 4 - 1, py - ny * 4 - 1, 2, 2); }
      }
      else if (R2.how === 'briar') { ctx.fillStyle = R2.hi; ctx.beginPath(); ctx.moveTo(px - ux * 3, py - uy * 3); ctx.lineTo(px + nx * 6, py + ny * 6); ctx.lineTo(px + ux * 3, py + uy * 3); ctx.fill(); }
      else if (R2.how === 'frozen') { ctx.fillStyle = R2.hi; ctx.beginPath(); ctx.moveTo(px - 2.5, py); ctx.lineTo(px, py + 6 + k % 3 * 3); ctx.lineTo(px + 2.5, py); ctx.fill(); }
      else if (R2.how === 'web') { ctx.strokeStyle = 'rgba(226,232,240,.5)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + nx * 7 + ux * 6, py + ny * 7 + uy * 6); ctx.stroke(); ctx.strokeStyle = R2.c; ctx.lineWidth = 2; }
    }
  }
  // the rope: from an iron ring in the ceiling, swaying; caught, it runs from the ring to the hero's hands, the rest
  // hanging below. Something nasty clings at the top and crawls down to the hands while they hold on (physics.js)
  function rope(o, x, t, sc) {
    var s = R.s || {}, held = s.rx === o.x, ay = E.ROPE_Y, ex, ey, hx, hy, q, R2 = ROPES[lookAt(o.x, 'rope') || ''] || ROPES[''];
    ctx.fillStyle = '#44403c'; ctx.fillRect(x - 16, ay - 46, 32, 30);
    ctx.strokeStyle = R2.how === 'chain' ? R2.hi : '#a8a29e'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, ay - 6, 7, 0, 6.283); ctx.stroke();
    if (held) {
      hx = PX; hy = s.y - E.HANDS;
      var dx = (hx - x) / s.rr, dy = (hy - ay) / s.rr, tail = o.len - s.rr;
      ex = hx + dx * tail * 0.6; ey = hy + dy * tail;
      strand(R2, x, ay, hx, hy); strand(R2, hx, hy, ex, ey);
      q = 14 / s.rr + (1 - 14 / s.rr) * E.ropeSpikes(s, PX + sc) * (s.rr - 14) / s.rr;
      spikeBall(x + (hx - x) * q, ay + (hy - ay) * q, Math.atan2(hx - x, hy - ay), E.ropeSpikes(s, PX + sc), R2.ball);
    } else {
      var d = E.ropeDir(o, t);
      ex = x + d.x * o.len; ey = ay + d.y * o.len;
      strand(R2, x, ay, ex, ey);
      if (R2.how === 'rope') { ctx.fillStyle = R2.c; ctx.beginPath(); ctx.arc(ex, ey, 5, 0, 6.283); ctx.fill(); }
      spikeBall(x + d.x * 16, ay + d.y * 16, Math.atan2(d.x, d.y), 0, R2.ball);
    }
    ctx.strokeStyle = 'rgba(0,0,0,.3)'; ctx.lineWidth = 1; ctx.setLineDash([3, 5]);
    ctx.beginPath(); ctx.moveTo(x, ay); ctx.lineTo(held ? hx : ex, held ? hy : ey); ctx.stroke(); ctx.setLineDash([]);
    ctx.lineCap = 'butt';
  }
  // what crawls down the rope: spikes (n of them, this long, this wide, in this colour) round a body (light to dark),
  // with eyes; a spider has legs instead, a skull a face. Each is the same size: what hurts is where it is (near: 0 to 1)
  var BALLS = {
    iron:   { n: 10, l: 15, w: 0.28, sp: '#a8a29e', body: ['#57534e', '#1c1917'], eye: '#ef4444' },
    ember:  { n: 10, l: 15, w: 0.28, sp: '#292524', body: ['#fdba74', '#c2410c'], eye: '#fef08a', glow: 'rgba(249,115,22,.35)' },
    gold:   { n: 10, l: 15, w: 0.28, sp: '#fde047', body: ['#fef08a', '#a16207'], eye: '#7f1d1d' },
    pod:    { n: 12, l: 14, w: 0.2, sp: '#a3e635', body: ['#65a30d', '#1a2e05'], eye: '#facc15' },
    ice:    { n: 8, l: 16, w: 0.24, sp: '#e0f2fe', body: ['#bae6fd', '#0369a1'], eye: '#22d3ee' },
    urchin: { n: 18, l: 16, w: 0.1, sp: '#7e22ce', body: ['#a855f7', '#3b0764'], eye: '#fde047' },
    briar:  { n: 14, l: 14, w: 0.16, sp: '#be123c', body: ['#9f1239', '#3f0614'], eye: '#fecdd3' },
    bloom:  { n: 9, l: 15, w: 0.3, sp: '#4d7c0f', body: ['#f9a8d4', '#9d174d'], eye: '#fde047' },
    cog:    { n: 12, l: 13, w: 0.32, sp: '#b45309', body: ['#fde68a', '#92400e'], eye: '#ef4444' },
    spore:  { n: 16, l: 13, w: 0.12, sp: '#67e8f9', body: ['#f0abfc', '#86198f'], eye: '#ecfeff', glow: 'rgba(103,232,249,.35)' },
    spark:  { n: 10, l: 16, w: 0.12, sp: '#e0f2fe', body: ['#ffffff', '#38bdf8'], eye: '#1e3a8a', glow: 'rgba(186,230,253,.45)' },
    geode:  { n: 8, l: 16, w: 0.24, sp: '#c4b5fd', body: ['#e0e7ff', '#4338ca'], eye: '#f0abfc' },
    scarab: { n: 0, l: 0, w: 0, sp: '#0f172a', body: ['#2dd4bf', '#134e4a'], eye: '#fcd34d', legs: 1 },
    skull:  { n: 8, l: 14, w: 0.3, sp: '#d6d3d1', body: ['#f5f5f4', '#a8a29e'], eye: '#1c1917', skull: 1 },
    spider: { n: 0, l: 0, w: 0, sp: '#0f172a', body: ['#475569', '#0f172a'], eye: '#ef4444', legs: 1 }
  };
  function spikeBall(x, y, ang, near, kind) {
    var B = BALLS[kind] || BALLS.iron, wig = near > 0 && !CALM;
    ctx.save(); ctx.translate(x, y); ctx.rotate(-ang);
    if (B.glow) { var eg = ctx.createRadialGradient(0, 0, 4, 0, 0, 22); eg.addColorStop(0, B.glow); eg.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = eg; ctx.fillRect(-22, -22, 44, 44); }
    if (near > 0.6) { var gl = ctx.createRadialGradient(0, 0, 4, 0, 0, 26); gl.addColorStop(0, 'rgba(239,68,68,' + (near - 0.5) + ')'); gl.addColorStop(1, 'rgba(239,68,68,0)'); ctx.fillStyle = gl; ctx.fillRect(-26, -26, 52, 52); }
    var k, a;
    if (B.legs) {
      ctx.strokeStyle = B.sp; ctx.lineWidth = 2; ctx.lineCap = 'round';
      for (k = 0; k < 8; k++) {
        var sd = k < 4 ? -1 : 1, i = k % 4, kick = wig ? 3 * Math.sin(clock * 24 + k * 1.7) : 0;
        ctx.beginPath(); ctx.moveTo(sd * 5, -4 + i * 3); ctx.lineTo(sd * 13, -10 + i * 6 + kick); ctx.lineTo(sd * 16, -2 + i * 6 + kick); ctx.stroke();
      }
    }
    ctx.fillStyle = B.sp;
    for (k = 0; k < B.n; k++) {
      a = near * 20 + k * 2 * Math.PI / B.n; var l = B.l + (wig ? 3 * Math.sin(clock * 30 + k) : 0);
      ctx.beginPath(); ctx.moveTo(Math.cos(a - B.w) * 8, Math.sin(a - B.w) * 8); ctx.lineTo(Math.cos(a) * l, Math.sin(a) * l); ctx.lineTo(Math.cos(a + B.w) * 8, Math.sin(a + B.w) * 8); ctx.fill();
    }
    var bg = ctx.createRadialGradient(-3, -3, 1, 0, 0, 10); bg.addColorStop(0, B.body[0]); bg.addColorStop(1, B.body[1]);
    ctx.fillStyle = bg; ctx.beginPath();
    if (B.legs) { ctx.ellipse(0, 0, 7, 10, 0, 0, 6.283); } else ctx.arc(0, 0, 10, 0, 6.283);
    ctx.fill();
    if (B.skull) {
      ctx.fillStyle = B.eye; ctx.beginPath(); ctx.arc(-3.5, 1, 2.6, 0, 6.283); ctx.arc(3.5, 1, 2.6, 0, 6.283); ctx.fill();
      ctx.fillRect(-0.8, 4, 1.6, 2.5); ctx.fillRect(-4, 7, 8, 1.2);
      if (near > 0.6) { ctx.fillStyle = '#ef4444'; ctx.beginPath(); ctx.arc(-3.5, 1, 1, 0, 6.283); ctx.arc(3.5, 1, 1, 0, 6.283); ctx.fill(); }
    } else {
      ctx.fillStyle = B.eye; ctx.beginPath(); ctx.arc(-3.5, 2, 2, 0, 6.283); ctx.arc(3.5, 2, 2, 0, 6.283); ctx.fill();
      if (B.legs) { ctx.beginPath(); ctx.arc(-1.5, 5.5, 1.2, 0, 6.283); ctx.arc(1.5, 5.5, 1.2, 0, 6.283); ctx.fill(); }
    }
    ctx.restore();
  }
  function aiming(o, t) {
    if (o.dead) return false;
    for (var i = 0; i < L.arrows.length; i++) { var c = L.arrows[i]; if (c.from === o && t > c.ts - 0.45 && t < c.ts) return true; }
    return false;
  }

  // the way out: a great arched door, open, with daylight beyond
  function door(sc) {
    var lx = DOOR_X - sc;
    if (lx > rx1() + 20) return;
    var top = GROUND - 250, w = DOOR_W;
    ctx.fillStyle = P.stoneDark; ctx.fillRect(lx - 40, top - 40, w + 80, GROUND - top + 40);
    ctx.fillStyle = P.stoneMid;
    for (var k = 0; k < 9; k++) {
      var a0 = Math.PI + k * Math.PI / 9, a1 = a0 + Math.PI / 9 - 0.03;
      ctx.beginPath(); ctx.arc(lx + w / 2, top + w / 2, w / 2 + 24, a0, a1); ctx.arc(lx + w / 2, top + w / 2, w / 2 + 2, a1, a0, true); ctx.fill();
    }
    var won = mode === 'won' || mode === 'finale';
    var dg = ctx.createLinearGradient(0, top, 0, GROUND);
    dg.addColorStop(0, won ? '#fff7d6' : '#fde68a'); dg.addColorStop(1, won ? '#fef3c7' : '#f59e0b');
    ctx.fillStyle = dg;
    ctx.beginPath(); ctx.moveTo(lx, GROUND); ctx.lineTo(lx, top + w / 2); ctx.arc(lx + w / 2, top + w / 2, w / 2, Math.PI, 0); ctx.lineTo(lx + w, GROUND); ctx.closePath(); ctx.fill();
    // the raised portcullis, its spikes showing at the top
    ctx.fillStyle = '#3f3f46';
    for (var pb = 0; pb < 8; pb++) {
      var px = lx + 20 + pb * 30, py = top + 40 + Math.abs(pb - 3.5) * 6;
      ctx.fillRect(px, top + 10, 4, py - top - 10);
      ctx.beginPath(); ctx.moveTo(px - 2, py); ctx.lineTo(px + 2, py + 10); ctx.lineTo(px + 6, py); ctx.fill();
    }
    ctx.fillStyle = P.trim; ctx.font = '700 22px ' + FONT; ctx.textAlign = 'center';
    ctx.fillText('EXIT', lx + w / 2, top - 12);
    // light spilling onto the floor
    var lg = ctx.createRadialGradient(lx + w / 2, GROUND, 10, lx + w / 2, GROUND, 260);
    lg.addColorStop(0, 'rgba(255,240,190,.45)'); lg.addColorStop(1, 'rgba(255,240,190,0)');
    ctx.fillStyle = lg; ctx.fillRect(lx - 220, GROUND - 260, w + 440, 300);
    // banners either side
    [lx - 30, lx + w + 6].forEach(function (bx) {
      ctx.fillStyle = P.banner; ctx.fillRect(bx, top, 24, 110);
      ctx.beginPath(); ctx.moveTo(bx, top + 110); ctx.lineTo(bx + 12, top + 100); ctx.lineTo(bx + 24, top + 110); ctx.fill();
      sigil(P.sigil, bx + 12, top + 50, 0.9, P.trim);
    });
  }

  function hero(sc) {
    var s = R.s, x = PX, feet = s.y, pose, rot = 0, alpha = null;
    // the torchlight around the hero
    var lightX = mode === 'finale' || mode === 'won' ? R.fin.x : PX;
    var fy = mode === 'finale' || mode === 'won' ? GROUND : floorAt(PX + sc);
    var sg = ctx.createRadialGradient(lightX, fy - 30, 6, lightX, fy - 30, 110);
    sg.addColorStop(0, P.glow(0.22)); sg.addColorStop(1, P.glow(0));
    ctx.fillStyle = sg; ctx.fillRect(lightX - 110, fy - 140, 220, 220);
    if (mode !== 'finale' && mode !== 'won' && (E.groundAt(L, PX + sc) || s.net)) {
      var lift = Math.max(0, Math.min(1, (fy - s.y) / 200));
      ctx.fillStyle = 'rgba(0,0,0,' + (0.5 - lift * 0.3) + ')';
      ctx.beginPath(); ctx.ellipse(PX, fy + 2, 18 - lift * 8, 4, 0, 0, 6.283); ctx.fill();
    }
    // on a slope: leaning with it, and sliding downhill (a crouch, dust off the heels, streaks behind)
    var grade = mode === 'run' && s.grounded ? E.gradeAt(L, PX + sc) : 0, extra = mode === 'run' ? E.speedOf(L, R.t) - speedAt(PX + sc) : 0;
    var sliding = grade > 0 && s.grounded && R.downT <= 0;
    if (mode === 'run' && extra > 40) {
      ctx.strokeStyle = 'rgba(255,255,255,' + Math.min(0.35, extra / 500) + ')'; ctx.lineWidth = 2;
      for (var ln = 0; ln < 4; ln++) {
        var ly = s.y - 12 - ln * 13, lx = PX - 30 - ((clock * 900 + ln * 37) % 60);
        ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx - 20 - extra / 8, ly); ctx.stroke();
      }
    }
    if (sliding && Math.random() < 0.7) parts.push({ x: PX - 10, y: s.y - 2, vx: -120 - Math.random() * 80, vy: -40 - Math.random() * 60, t: 0, life: 0.35, c: Math.random() < 0.5 ? P.floorTop : '#d6d3d1', r: 3 });
    if (mode === 'finale' || mode === 'won') {
      x = R.fin.x; feet = R.fin.y;
      pose = mode === 'won' ? (Math.floor(clock * 2) % 2 ? 'up' : 'idle') : R.fin.t < 0.35 ? 'runA' : 'jump';
      if (mode === 'finale' && R.fin.t >= 0.35 && R.fin.t < 1) rot = (R.fin.t - 0.35) / 0.65 * 6.283;
    } else if (mode === 'ready') pose = 'idle';
    else if (mode === 'down' && R.fell) return;
    else if (mode === 'down') { pose = 'ohno'; rot = -1.4; feet = Math.min(s.y, fy); }
    else if (R.downT > 0) pose = 'ohno';
    else if (s.rx) { pose = 'up'; rot = -Math.atan2(PX + sc - s.rx, s.y - E.HANDS - E.ROPE_Y); }   // hanging on a rope, leaning with it
    else if (R.spin > 0) { pose = 'tuck'; rot = (1 - R.spin / 0.42) * 6.283; }
    else if (!s.grounded) pose = 'jump';
    else if (sliding) { pose = 'tuck'; rot = Math.atan(grade); }
    else { pose = Math.floor(R.t * 9) % 2 ? 'runA' : 'runB'; rot = Math.atan(grade) * 0.6; }
    if (mode === 'run' && s.inv > 0 && Math.floor(clock * 14) % 2) alpha = 0.35;
    if (mode === 'run' && s.light > 0) { ctx.save(); ctx.shadowColor = '#fff7cc'; ctx.shadowBlur = 28; }
    if (mode === 'run' && s.shield) {
      ctx.strokeStyle = 'rgba(96,165,250,.85)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(x, feet - 34, 28, 40, 0, 0, 6.283); ctx.stroke();
    }
    figure(HERO, pose, x, feet, { scale: 1.2, rot: rot, alpha: alpha });
    if (mode === 'run' && s.light > 0) ctx.restore();
    if (mode === 'run' && s.boots > 0) {
      var wf = Math.sin(clock * 20) * 4;
      ctx.fillStyle = 'rgba(229,231,235,.9)';
      ctx.beginPath(); ctx.moveTo(x - 6, feet - 8); ctx.lineTo(x - 22, feet - 18 - wf); ctx.lineTo(x - 16, feet - 8); ctx.lineTo(x - 20, feet - 6 - wf / 2); ctx.closePath(); ctx.fill();
    }
    // the rune bridge that catches a fall
    if (mode === 'run' && s.net > 0 && !E.groundAt(L, PX + sc)) {
      ctx.fillStyle = 'rgba(147,197,253,' + (0.4 + 0.3 * Math.sin(clock * 20)) + ')';
      ctx.fillRect(x - 40, GROUND, 80, 6);
      ctx.fillStyle = '#e0f2fe'; for (var rr = -32; rr <= 28; rr += 15) ctx.fillRect(x + rr, GROUND + 1, 5, 3);
    }
  }

  // the whole dungeon drawn small, once: the floor with its slopes and pits, what's on it, the high roads, the demon and
  // the dragon. The fog goes over it in hud()
  var MAP_W = 1600, MAP_H = 52, MAP_FLOOR = 38, MAP_END = DOOR_X + 300, MAP = null;
  function mapX(x) { return Math.max(0, Math.min(1, x / MAP_END)); }
  function mapImage() {
    if (MAP) return MAP;
    MAP = document.createElement('canvas'); MAP.width = MAP_W; MAP.height = MAP_H;
    var g = MAP.getContext('2d'), kx = MAP_W / MAP_END, ky = 0.13, ks = 0.22;
    function X(x) { return x * kx; }
    function fy(x) { return MAP_FLOOR + E.floorOff(L, x) * ks; }
    // the floor
    g.fillStyle = P.floor; g.beginPath(); g.moveTo(0, MAP_H);
    for (var x = 0; x <= MAP_END; x += 30) g.lineTo(X(x), fy(x));
    g.lineTo(MAP_W, MAP_H); g.closePath(); g.fill();
    g.strokeStyle = P.floorTop; g.lineWidth = 2; g.beginPath();
    for (var x2 = 0; x2 <= MAP_END; x2 += 30) { if (x2) g.lineTo(X(x2), fy(x2)); else g.moveTo(0, fy(0)); }
    g.stroke();
    L.pits.forEach(function (pt) { g.clearRect(X(pt[0]), MAP_FLOOR - 2, Math.max(2, X(pt[1]) - X(pt[0])), MAP_H); g.fillStyle = '#000'; g.fillRect(X(pt[0]), MAP_FLOOR, Math.max(2, X(pt[1]) - X(pt[0])), MAP_H); });
    // the way and what's in it, but no monsters: where they wait is found by running (your own marks show where they got you)
    L.items.forEach(function (o) {
      var x0 = X(o.x), w = Math.max(2, (o.w || 6) * kx), base = o.base ? MAP_FLOOR - (GROUND - o.base) * ky : fy(o.x);
      switch (o.k) {
        case 'crate': case 'barrel': g.fillStyle = '#b45309'; g.fillRect(x0, base - Math.max(3, o.h * ky), w, Math.max(3, o.h * ky)); break;
        case 'planks': g.fillStyle = '#a16207'; g.fillRect(x0, base - 6, w, 2); break;
        case 'crumble': g.fillStyle = '#a16207'; g.fillRect(x0, base - 2, w, 2); break;
        case 'rope': g.fillStyle = '#c8a46b'; g.fillRect(x0, 4, 1.5, MAP_FLOOR - 16); break;
        case 'stairs': case 'ledge': g.fillStyle = P.stoneLight; g.fillRect(x0, base - o.h * ky, w, o.h * ky); break;
        case 'spikes': g.fillStyle = '#a8a29e'; g.fillRect(x0, base - o.h * ky, 2.5, o.h * ky); break;
        case 'flame': g.fillStyle = '#f97316'; g.fillRect(x0, base - Math.max(6, o.h * ky), 3, Math.max(6, o.h * ky)); break;
        case 'beam': g.fillStyle = '#57381d'; g.fillRect(x0, MAP_FLOOR - (GROUND - o.bottom) * ky - 3, w, 3); break;
        case 'shelf': g.fillStyle = '#d6d3d1'; g.fillRect(x0, MAP_FLOOR - (GROUND - o.top) * ky, w, 2); break;
        case 'coin': g.fillStyle = 'rgba(250,204,21,.55)'; g.fillRect(x0, MAP_FLOOR - (GROUND - o.y) * ky, 1.5, 1.5); break;
        case 'bag': g.fillStyle = '#facc15'; g.beginPath(); g.arc(x0, MAP_FLOOR - (GROUND - o.y) * ky, 2.5, 0, 6.283); g.fill(); break;
        case 'power': g.fillStyle = '#7dd3fc'; g.beginPath(); g.arc(x0, MAP_FLOOR - (GROUND - o.y) * ky, 3, 0, 6.283); g.fill(); break;
      }
    });
    return MAP;
  }

  // a heart: a ruby set in gold while you have it, an empty iron setting once it's gone
  function heart(x, y, r, full) {
    ctx.save(); ctx.translate(x, y);
    var shape = function (k) {
      ctx.beginPath(); ctx.moveTo(0, r * 0.9 * k);
      ctx.bezierCurveTo(-r * 1.3 * k, -r * 0.1 * k, -r * 0.6 * k, -r * 1.1 * k, 0, -r * 0.4 * k);
      ctx.bezierCurveTo(r * 0.6 * k, -r * 1.1 * k, r * 1.3 * k, -r * 0.1 * k, 0, r * 0.9 * k);
    };
    shape(1.18); ctx.fillStyle = full ? '#a16207' : '#292524'; ctx.fill();
    ctx.lineWidth = 1.5; ctx.strokeStyle = full ? '#fde68a' : '#57534e'; ctx.stroke();
    shape(1);
    if (full) {
      var g = ctx.createLinearGradient(0, -r, 0, r);
      g.addColorStop(0, '#fca5a5'); g.addColorStop(0.35, '#ef4444'); g.addColorStop(1, '#7f1d1d');
      ctx.fillStyle = g; ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.arc(-r * 0.4, -r * 0.35, r * 0.2, 0, 6.283); ctx.fill();
    } else { ctx.fillStyle = '#0c0a09'; ctx.fill(); }
    ctx.restore();
  }
  // a plaque: dark oak in an iron frame, a line of gold inside, a rivet at each corner (the hearts, the gold, the map)
  function plaque(x, y, w, h) {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 3;
    ctx.fillStyle = '#0c0a09'; rounded(x, y, w, h, 6); ctx.fill();
    ctx.restore();
    var g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, '#4a3322'); g.addColorStop(0.5, '#3a2718'); g.addColorStop(1, '#24170e');
    ctx.fillStyle = g; rounded(x + 2, y + 2, w - 4, h - 4, 5); ctx.fill();
    ctx.save(); rounded(x + 2, y + 2, w - 4, h - 4, 5); ctx.clip();           // the grain
    ctx.strokeStyle = 'rgba(0,0,0,.22)'; ctx.lineWidth = 1;
    for (var gy = y + 6; gy < y + h; gy += 5) { ctx.beginPath(); ctx.moveTo(x, gy + Math.sin(gy) * 1.5); ctx.lineTo(x + w, gy - Math.sin(gy * 1.7) * 1.5); ctx.stroke(); }
    ctx.restore();
    ctx.strokeStyle = 'rgba(250,204,21,.55)'; ctx.lineWidth = 1.2; rounded(x + 5, y + 5, w - 10, h - 10, 3); ctx.stroke();
    [[x + 6, y + 6], [x + w - 6, y + 6], [x + 6, y + h - 6], [x + w - 6, y + h - 6]].forEach(function (p) {
      ctx.fillStyle = '#1c1917'; ctx.beginPath(); ctx.arc(p[0], p[1], 3.2, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#a8a29e'; ctx.beginPath(); ctx.arc(p[0] - 0.4, p[1] - 0.4, 1.7, 0, 6.283); ctx.fill();
    });
  }
  function rounded(x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  // gold-leaf letters: a dark edge, a gold gradient
  function goldText(text, x, y, size) {
    ctx.font = '700 ' + size + 'px ' + FONT; ctx.lineJoin = 'round';
    ctx.lineWidth = 4; ctx.strokeStyle = '#1c0f05'; ctx.strokeText(text, x, y);
    var g = ctx.createLinearGradient(0, y - size * 0.8, 0, y);
    g.addColorStop(0, '#fff7d6'); g.addColorStop(0.5, '#facc15'); g.addColorStop(1, '#b45309');
    ctx.fillStyle = g; ctx.fillText(text, x, y);
  }
  // a small skull on the map, glowing red: the toughest spot (rank 0) brightest
  function skull(x, y, r, rank) {
    ctx.save();
    ctx.shadowColor = '#ef4444'; ctx.shadowBlur = rank ? 6 : 10 + 4 * Math.sin(clock * 4);
    ctx.fillStyle = rank ? '#fecaca' : '#fff1f2';
    ctx.beginPath(); ctx.arc(x, y - r * 0.15, r, 0, 6.283); ctx.fill();
    ctx.fillRect(x - r * 0.55, y + r * 0.45, r * 1.1, r * 0.55);
    ctx.shadowBlur = 0; ctx.fillStyle = '#7f1d1d';
    ctx.beginPath(); ctx.arc(x - r * 0.38, y - r * 0.1, r * 0.27, 0, 6.283); ctx.arc(x + r * 0.38, y - r * 0.1, r * 0.27, 0, 6.283); ctx.fill();
    ctx.fillRect(x - r * 0.08, y + r * 0.3, r * 0.16, r * 0.25);
    ctx.restore();
  }
  // your marks today, as few as say it: the same spot once, and marks closer than an icon's width are one, a skull
  // where any of them was a death (at the first death), else a heart (at the middle of them)
  var marksKey = '', marksAre = [];
  function myMarks() {
    var key = day.died.join() + '/' + day.hurt.join() + '/' + VW;
    if (key === marksKey) return marksAre;
    var all = day.died.map(function (p) { return { at: p, died: true }; })
      .concat(day.hurt.map(function (p) { return { at: p, died: false }; }))
      .sort(function (a, b) { return a.at - b.at || b.died - a.died; });
    var GAP = 13 / Math.min(640, VW - 220) * MAP_END / RUN * 100;   // an icon's width, in percent of the run
    var out = [], g = null;
    all.forEach(function (m) {
      if (!g || m.at - g.from > GAP) { g = { from: m.at, to: m.at, died: false, at: m.at }; out.push(g); }
      g.to = m.at;
      if (m.died && !g.died) { g.died = true; g.at = m.at; }
      if (!g.died) g.at = (g.from + g.to) / 2;
    });
    // then any two still closer than that are one too (a skull covers the hearts lost just before it)
    for (var i = 1; i < out.length; i++) {
      var a = out[i - 1], c = out[i];
      if (c.at - a.at > GAP) continue;
      a.to = c.to;
      if (c.died && !a.died) { a.died = true; a.at = c.at; } else if (!a.died) a.at = (a.from + a.to) / 2;
      out.splice(i--, 1);
    }
    marksKey = key; marksAre = out;
    return out;
  }
  // your own skull on the map: bone, outlined dark, no glow (the glowing ones are everyone's toughest spots)
  function mySkull(x, y, r) {
    ctx.save();
    ctx.fillStyle = '#e7e5e4'; ctx.strokeStyle = '#1c1917'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(x, y - r * 0.15, r, 0, 6.283); ctx.rect(x - r * 0.55, y + r * 0.45, r * 1.1, r * 0.55); ctx.stroke(); ctx.fill();
    ctx.fillStyle = '#1c1917';
    ctx.beginPath(); ctx.arc(x - r * 0.38, y - r * 0.1, r * 0.27, 0, 6.283); ctx.arc(x + r * 0.38, y - r * 0.1, r * 0.27, 0, 6.283); ctx.fill();
    ctx.restore();
  }
  // a heart broken in two, its halves apart
  function brokenHeart(x, y, r) {
    ctx.save(); ctx.translate(x, y);
    var half = function (side) {
      ctx.save(); ctx.translate(side * r * 0.18, 0); ctx.rotate(side * 0.18);
      ctx.beginPath(); ctx.moveTo(0, r * 0.9);
      ctx.bezierCurveTo(side * r * 1.3, -r * 0.1, side * r * 0.6, -r * 1.1, 0, -r * 0.4);
      ctx.lineTo(side * r * 0.2, -r * 0.05); ctx.lineTo(-side * r * 0.12, r * 0.3); ctx.closePath();
      ctx.fillStyle = '#ef4444'; ctx.strokeStyle = '#450a0a'; ctx.lineWidth = 1.2; ctx.stroke(); ctx.fill();
      ctx.restore();
    };
    half(-1); half(1);
    ctx.restore();
  }
  function hud() {
    // the map of the dungeon, in the fog: what you've seen today is uncovered, the rest is fog until you get there
    if (!REPLAY) {
    var p = mode === 'ready' ? 0 : mode === 'finale' || mode === 'won' ? 1 : progress();
    var bw = Math.min(640, VW - 220), bh = 36, bx = (VW - bw) / 2, by = TOPX + VH - bh - 7;
    var seen = Math.max(day.seen || 0, day.best ? PX + RUN * day.best / 100 + 700 : 0, mode === 'run' || mode === 'down' ? R.seen || 0 : 0);
    if (day.won || mode === 'finale' || mode === 'won') seen = MAP_END;
    var mx = bx + mapX(PX + RUN * p) * bw, fx = bx + Math.min(1, mapX(seen)) * bw;
    plaque(bx - 9, by - 9, bw + 18, bh + 18);
    ctx.drawImage(mapImage(), bx, by, bw, bh);
    // the way you've come, lit
    ctx.fillStyle = 'rgba(250,204,21,.16)'; ctx.fillRect(bx, by, mx - bx, bh);
    // the fog: a soft edge, then cloud rolling over the rest
    if (fx < bx + bw) {
      ctx.save(); ctx.beginPath(); ctx.rect(fx - 24, by - 2, bx + bw - fx + 26, bh + 4); ctx.clip();
      var fg = ctx.createLinearGradient(fx - 24, 0, fx + 16, 0);
      fg.addColorStop(0, 'rgba(14,11,20,0)'); fg.addColorStop(1, 'rgba(14,11,20,.97)');
      ctx.fillStyle = fg; ctx.fillRect(fx - 24, by - 2, 40, bh + 4);
      ctx.fillStyle = 'rgba(14,11,20,.97)'; ctx.fillRect(fx + 16, by - 2, bx + bw - fx, bh + 4);
      for (var cl = 0; cl < 26; cl++) {
        var u = h2(cl, 41), cxp = fx - 10 + ((u * (bw + 60) + clock * (6 + 10 * h2(cl, 3))) % (bx + bw - fx + 30));
        var cyp = by + h2(cl, 7) * bh, r = 8 + h2(cl, 9) * 14;
        ctx.fillStyle = 'rgba(' + (60 + 30 * h2(cl, 2) | 0) + ',' + (54 + 20 * h2(cl, 5) | 0) + ',72,' + (0.18 + 0.2 * h2(cl, 8)) + ')';
        ctx.beginPath(); ctx.arc(cxp, cyp, r, 0, 6.283); ctx.fill();
      }
      ctx.restore();
    }
    // the exit's always on the map: that's where you're going
    var ex = bx + mapX(DOOR_X + 130) * bw, close = Math.max(0, (p - 0.75) / 0.25);
    ctx.save(); ctx.shadowColor = '#facc15'; ctx.shadowBlur = 8 + 14 * close;
    ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.moveTo(ex - 6, by + 34); ctx.lineTo(ex - 6, by + 22); ctx.arc(ex, by + 22, 6, Math.PI, 0); ctx.lineTo(ex + 6, by + 34); ctx.closePath(); ctx.fill();
    ctx.restore();
    // the toughest spots: where the most hearts are lost today, everyone's runs counted (a skull, the worst the biggest)
    var spots = stats && statsFor === DAY && stats.tough || [];
    for (var ts = spots.length - 1; ts >= 0; ts--) skull(bx + mapX(PX + RUN * spots[ts].at / 100) * bw, by + bh / 2, ts ? 6 : 8, ts);
    // your best today, a white flag
    if (day.best > 0 && day.best < 100) {
      var bfx = bx + mapX(PX + RUN * day.best / 100) * bw;
      ctx.fillStyle = '#fff'; ctx.fillRect(bfx - 1, by + 2, 2, bh - 4);
      ctx.beginPath(); ctx.moveTo(bfx + 1, by + 2); ctx.lineTo(bfx + 11, by + 6); ctx.lineTo(bfx + 1, by + 10); ctx.fill();
    }
    // your own marks: a skull where you went down, a broken heart where you lost one (along the top, over everyone's and over your flag)
    myMarks().forEach(function (m) {
      var x = bx + mapX(PX + RUN * m.at / 100) * bw;
      if (m.died) mySkull(x, by + 9, 5.5); else brokenHeart(x, by + 9, 5.5);
    });
    // you
    var myy = by + MAP_FLOOR / MAP_H * bh - 6;
    ctx.save(); ctx.shadowColor = '#facc15'; ctx.shadowBlur = 10 + 10 * p;
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(mx, myy, 5 + (mode === 'run' ? Math.sin(clock * 8) : 0), 0, 6.283); ctx.fill();
    ctx.restore();
    if (mode === 'run' && p > 0.02) {
      ctx.font = '700 15px ' + FONT; ctx.textAlign = 'center';
      ctx.lineWidth = 3; ctx.strokeStyle = '#0c0a09'; ctx.strokeText(Math.floor(p * 100) + '%', mx, by - 10);
      ctx.fillStyle = p > 0.75 ? '#facc15' : '#fff'; ctx.fillText(Math.floor(p * 100) + '%', mx, by - 10);
    }
    if (bx > 90) {
      ctx.fillStyle = '#e7e5e4'; ctx.font = '700 13px ' + FONT; ctx.textAlign = 'right'; ctx.fillText('ENTRANCE', bx - 12, by + bh / 2 + 4);
      ctx.save(); ctx.translate(bx + bw + 12, by + bh / 2);
      var pulse = close ? 1 + close * (0.25 + 0.15 * Math.sin(clock * 10)) : 1; ctx.scale(pulse, pulse);
      if (close) { ctx.shadowColor = '#facc15'; ctx.shadowBlur = 16 * close; }
      ctx.fillStyle = close ? '#facc15' : '#e7e5e4'; ctx.font = '700 ' + (13 + Math.round(4 * close)) + 'px ' + FONT; ctx.textAlign = 'left';
      ctx.fillText('EXIT', 0, 4);
      ctx.restore();
    }
    }
    // the hearts and the gold, at the top of the dungeon floor where the eyes are; big enough for a phone
    var hy = TOPX + OFF - 120;                                    // above the high road, out of the way
    ctx.save(); ctx.translate(0, hy);
    var HW = 18 + COUNTS * 46;                                    // the hearts' plaque: 156 for three
    plaque(8, -2, HW, 56); plaque(VW - 202, -2, 194, 56);
    for (var i = 0; i < COUNTS; i++) heart(39 + i * 46, 27, 14, i >= R.hits);
    coin(VW - 176, 26, 15, 0);
    ctx.textAlign = 'left'; goldText(R.gold + ' GOLD', VW - 152, 36, 27);
    // power-ups running, between the two
    var s = R.s, tags = [];
    if (s.shield) tags.push(['SHIELD', 1]);
    if (s.boots > 0) tags.push(['BOOTS', s.boots / 10]);
    if (s.light > 0) tags.push(['LIGHT', s.light / 5]);
    tags.forEach(function (tg, k) {
      var x = HW + 14 + k * 118;
      if (x + 110 > VW - 210) return;
      plaque(x, -2, 110, 56);
      ctx.fillStyle = '#facc15'; ctx.fillRect(x + 10, 41, 90 * tg[1], 4);
      ctx.textAlign = 'center'; goldText(tg[0], x + 55, 31, 19);
    });
    ctx.restore();
  }

  // the monsters of the day's dungeon, each kind once, in the order they come: drawn once each (by the same code that
  // draws them in the run) onto a canvas of their own, cut to size, for the start screen
  var BEASTS = null, SOLO = false;                              // SOLO: drawing one for its picture
  function bestiary() {
    if (BEASTS) return BEASTS;
    var seen = {}, kinds = { foe: 1, bat: 1, troll: 1, demon: 1, lich: 1, boss: 1 };
    BEASTS = [];
    L.items.filter(function (o) { return kinds[o.k]; }).sort(function (a, b) { return a.x - b.x; }).forEach(function (o) {
      var name = culprit(o).replace(/^(a|an|the) /, '').toUpperCase();
      if (seen[name]) return;
      seen[name] = true;
      var pic = portrait(o);
      if (pic) { pic.name = name; pic.big = o.k !== 'foe' && o.k !== 'bat'; BEASTS.push(pic); }
    });
    return BEASTS;
  }
  function portrait(o) {
    var Z = 2, cw = 420, ch = 380, foot = 350, c = document.createElement('canvas'), keep = ctx;
    c.width = cw * Z; c.height = ch * Z;
    ctx = c.getContext('2d');
    SOLO = true;
    try {
      ctx.scale(Z, Z); ctx.translate(0, foot - GROUND);
      var cx = cw / 2;
      if (o.k === 'boss') dragon(o, cx - o.w / 2, 0);
      else if (o.k === 'demon') demon(o, cx - o.w / 2, 0);
      else if (o.k === 'troll') troll(o, cx - o.w / 2, 0);
      else if (o.k === 'lich') lich(o, cx - o.w / 2, 0);
      else if (o.k === 'bat') flyer(o, cx - o.w / 2, GROUND - o.h - 10, 0);
      else if (o.kind === 'slime') slime(o, cx, 0, 0);
      else if (o.kind === 'risen') risen(o, cx, 1e9);
      else if (o.kind === 'thrall') thrall(o, cx, -1);
      else if (o.kind === 'lurker') lurker(o, cx, 0);
      else if (o.kind === 'vampire') vampire(o, cx, GROUND);
      else if (o.kind === 'wyrm') wyrm(o, cx, GROUND - 40, 0);
      else if (o.kind === 'roller') roller(o, cx, GROUND, 0);
      else if (o.kind === 'golem') golem(o, cx, GROUND, 0);
      else if (o.kind === 'eel') eel(o, cx, 0);
      else if (o.kind === 'mimic') mimic(o, cx, 1);
      else if (o.k === 'beam') vine(o, cx - o.w / 2, 1);
      else if (o.k === 'flame') flame(o, cx - o.w / 2, 0.1);
      else if (o.kind === 'puffcap') puffcap(o, cx, 0);
      else if (o.kind === 'sandworm') { o.rise = 0; o.tAct = 0; sandworm(o, cx, 5); }
      else figure(foeSpec(o), o.kind === 'archer' ? 'aim' : 'idle', cx, GROUND, { flip: true, scale: o.kind === 'knight' ? 1.22 : 1.1 });
    } catch (err) { ctx = keep; SOLO = false; return null; }
    ctx = keep; SOLO = false;
    // the drawing's edges (its solid parts: a glow round it doesn't count), and a little room round them, faded out
    var px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
    for (var y = 0; y < c.height; y++) for (var x = 0; x < c.width; x++) {
      if (px[(y * c.width + x) * 4 + 3] > 200) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    if (x1 < 0) return null;
    var pad = 8 * Z;
    x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(c.width - 1, x1 + pad); y1 = Math.min(c.height - 1, y1 + pad);
    var out = document.createElement('canvas');
    out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
    var oc = out.getContext('2d');
    oc.drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
    oc.globalCompositeOperation = 'destination-in';
    [[out.width, 0], [0, out.height]].forEach(function (d) {
      var g = oc.createLinearGradient(0, 0, d[0], d[1]), f = pad / (d[0] || d[1]);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(f, '#000'); g.addColorStop(1 - f, '#000'); g.addColorStop(1, 'rgba(0,0,0,0)');
      oc.fillStyle = g; oc.fillRect(0, 0, out.width, out.height);
    });
    return { img: out, w: out.width / Z, h: out.height / Z };
  }
  // the bestiary laid out from y down: as many to a row as fit, the rows evened out; answers how tall it is
  // how many rows: whichever shows the monsters biggest in the room there is (h is the height before it's fitted, f
  // how much it's shrunk to fit)
  function beastRows(room) {
    var n = bestiary().length, best = { n: 0, h: 0, f: 1 };
    for (var rows = 1; rows <= Math.min(4, n); rows++) {
      var per = Math.ceil(n / rows), cell = Math.min(112, (VW - 24) / per), box = cell - 14, h = 46 + rows * (box + 40);
      var f = Math.min(1, room / h);
      if (!best.n || box * f > best.box * best.f) best = { n: n, per: per, rows: rows, cell: cell, box: box, h: h, f: f };
    }
    return best;
  }
  function beastsAt(y, lay) {
    var list = bestiary();
    if (!list.length) return;
    // a dark plate behind them, so they stand out from the wall
    var CELL = lay.cell, BOX = lay.box, pw = Math.min(VW - 16, lay.per * CELL + 36);
    ctx.fillStyle = 'rgba(5,3,8,.72)'; ctx.strokeStyle = 'rgba(231,229,228,.14)'; ctx.lineWidth = 1;
    ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(-pw / 2, y - 6, pw, lay.h, 12); else ctx.rect(-pw / 2, y - 6, pw, lay.h);
    ctx.fill(); ctx.stroke();
    ctx.font = '700 16px ' + FONT; ctx.fillStyle = P.torch.core;
    var head = 'WHAT WAITS IN THE DARK', hw = ctx.measureText(head).width;
    ctx.fillText(head, 0, y + 18);
    ctx.fillStyle = 'rgba(231,229,228,.25)'; ctx.fillRect(-hw / 2 - 70, y + 12, 56, 1); ctx.fillRect(hw / 2 + 14, y + 12, 56, 1);
    list.forEach(function (b, i) {
      var row = Math.floor(i / lay.per), inRow = Math.min(lay.per, lay.n - row * lay.per), col = i - row * lay.per;
      var cx = (col - (inRow - 1) / 2) * CELL, top = y + 32 + row * (BOX + 40);
      var s = Math.min(BOX / b.w, BOX / b.h, 1.4), w = b.w * s, h = b.h * s;
      ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.beginPath(); ctx.ellipse(cx, top + BOX, Math.min(30, w / 2 + 4), 4, 0, 0, 6.283); ctx.fill();
      ctx.drawImage(b.img, cx - w / 2, top + BOX - h, w, h);
      // the name under it: on two lines if it won't fit on one, smaller if it still won't
      ctx.font = '700 15px ' + FONT; ctx.fillStyle = b.big ? '#fca5a5' : '#e7e5e4';
      var lines = [b.name], room = CELL - 6;
      if (ctx.measureText(b.name).width > room && b.name.indexOf(' ') > 0) { var sp = b.name.lastIndexOf(' '); lines = [b.name.slice(0, sp), b.name.slice(sp + 1)]; }
      var widest = Math.max.apply(null, lines.map(function (l) { return ctx.measureText(l).width; }));
      if (widest > room) ctx.font = '700 ' + (15 * room / widest).toFixed(1) + 'px ' + FONT;
      lines.forEach(function (l, li) { ctx.fillText(l, cx, top + BOX + 19 + li * 16); });
    });
  }

  /* ---------- your bestiary: every monster there is, each blacked out until you've met it in a run (kept in this
     browser, like your day: nothing is sent) ---------- */
  var BEAST_KEY = KP + '-beasts', met = {}, MEETS = { foe: 1, bat: 1, troll: 1, demon: 1, lich: 1, boss: 1 };
  try { met = JSON.parse(localStorage.getItem(BEAST_KEY)) || {}; } catch (err) { met = {}; }
  function meet(o) {
    o.met = true;
    var name = culprit(o).replace(/^(a|an|the) /, '').toUpperCase();
    if (met[name]) return;
    met[name] = { d: DAY, s: o.style || 0, n: 1 };                   // n: new, not looked at yet
    try { localStorage.setItem(BEAST_KEY, JSON.stringify(met)); } catch (err) {}
    beastDot();
  }
  // each one: its name (as the run names it), the monster to draw (as the dungeon has it, o.bare: in no zone's colours),
  // what it does, and the room round it to draw it in (left and right of its middle, and up from the floor)
  function mon(k, more) { var o = { k: k, x: 0, bare: 1, style: 0 }; for (var m in more) o[m] = more[m]; return o; }
  function foe(kind, who, more) { var o = mon('foe', { kind: kind, who: who, w: 26, h: 62, v: 0, tAct: 0 }); for (var m in more) o[m] = more[m]; return o; }
  var CATALOG = [
    ['SKELETON', foe('skeleton', 0), 'Rattles toward you with its club raised. Land on its skull and it falls to pieces.', [-50, 50, 100]],
    ['ZOMBIE', foe('skeleton', 1), 'Shambles at you, slow and hungry. Stomp it back into the dirt.', [-50, 50, 100]],
    ['ORC', foe('skeleton', 2), 'Comes at you with an axe. Jump on its head before it swings.', [-50, 50, 100]],
    ['MUMMY', foe('skeleton', 3), 'Lurches out of its tomb, trailing wrappings. One stomp and it\'s dust.', [-50, 50, 100]],
    ['DROWNED SAILOR', foe('skeleton', 4), 'Hauled up from the flooded deep, weed in its hair, still gripping its boat hook. Stomp it back under.', [-50, 50, 100]],
    ['CULTIST', foe('skeleton', 5), 'A robed servant of the Void, its face lost in its cowl, a ritual knife held low. One stomp ends its prayers.', [-50, 50, 100]],
    ['CHARRED SKELETON', foe('skeleton', 6), 'Burnt black in the Keep\'s great fire, embers still glowing in its bones. Land on its skull and it crumbles to ash.', [-50, 50, 100]],
    ['GOBLIN ARCHER', foe('archer', 0), 'Holds its ground and looses arrows along the floor. Jump them, then land on it.', [-120, 45, 100]],
    ['SKELETON ARCHER', foe('archer', 1), 'Bone fingers, bone bow, arrows low along the floor. Jump them, then stomp it.', [-120, 45, 100]],
    ['DARK ELF', foe('archer', 2), 'Its violet arrows fly low and fast. Jump them, then land on it.', [-120, 45, 100]],
    ['BLACK KNIGHT', foe('knight', 0, { lance: 83 }), 'Charges with its lance out in front. The lance hurts: jump over it and land on the knight.', [-120, 45, 110]],
    ['CRIMSON KNIGHT', foe('knight', 1, { lance: 83 }), 'Charges with its lance out in front. The lance hurts: jump over it and land on the knight.', [-120, 45, 110]],
    ['MINOTAUR', foe('knight', 2), 'Charges head down, axe swinging. Land on its horns.', [-55, 55, 110]],
    ['GOBLIN', foe('goblin', 0), 'Guards the rotten bridge, spiked club on its shoulder, and walks it out to meet you. Land on its head and it goes over the side: ride the bounce across.', [-50, 50, 100]],
    ['STALKER', foe('stalker', 0), 'Prowls toward you in plain sight, then melts into the dark as it closes in. Remember where it was: jump it, or land on it blind.', [-55, 55, 100]],
    ['RISEN DEAD', foe('risen', 0), 'A fresh grave, a hand clawing at the dirt. As you come it tears itself out and shambles at you. Jump it, or put it back down.', [-55, 55, 100]],
    ['FROZEN THRALL', foe('thrall', 0), 'Stands frozen in a block of ice, still as the dead. Come close and it breaks free, axe first. Jump it, or stomp it back into the cold.', [-55, 55, 100]],
    ['BOG LURKER', foe('lurker', 0, { sink: 2.6, phase: 0 }), 'Wades at you through the bog, sinking out of sight and rising again. Run over it while it\'s under, jump it or stomp it while it\'s up.', [-55, 55, 100]],
    ['MIMIC', foe('mimic', 0, { w: 36, h: 32 }), 'Not every chest in the Vault holds gold. This one waits, still as treasure, and when you come close it opens, all teeth, and comes for you.', [-50, 50, 90]],
    ['GRATE EEL', foe('eel', 0, { w: 30, h: 70 }), 'Lives under a grate in the flooded floor. It rears up, snapping, then drops back down. Cross while it\'s down.', [-55, 55, 100]],
    ['STRANGLER VINE', mon('beam', { kind: 'vine', w: 46, bottom: GROUND - 150, low: GROUND - 50, cycle: 2.6, on: 1.2, phase: 0 }), 'Hangs high in the ruins, still as ivy. Then it drops to strangle whatever runs beneath, and pulls back up with it. Go under while it\'s up.', [-60, 60, 200]],
    ['PENDULUM', mon('flame', { kind: 'pendulum', w: 40, h: 90, cycle: 2.4, on: 1.4, phase: 0 }), 'The Foundry\'s great clock still keeps time, its blade sweeping the floor on every beat. Slip through when it swings away, or leap it.', [-130, 130, 200]],
    ['PUFFCAP', foe('puffcap', 0, { w: 42, h: 40, spring: 1 }), 'A mushroom as big as a barrel, breathing glowing spores. Touch its side and you choke. Land on its cap and it throws you high.', [-50, 50, 90]],
    ['LIGHTNING ROD', mon('flame', { kind: 'bolt', w: 100, h: 30, cycle: 1.6, on: 0.5, phase: 0 }), 'The storm strikes the spire\'s copper again and again, and the floor beneath sings with it. Be in the air when it lands.', [-90, 90, 200]],
    ['SANDWORM', foe('sandworm', 0, { w: 34, h: 66 }), 'A ripple in the tomb\'s sand, running at you. Then it bursts up, a ring of teeth, and comes on. Jump it, or bury it with a stomp.', [-60, 60, 110]],
    ['CRYSTAL SENTRY', mon('flame', { kind: 'sentry', w: 30, h: 56, len: 220, cycle: 2.2, on: 0.45, phase: 0 }), 'A crystal with an eye of light, watching the floor. When it blazes, a beam sears all the way along it. Be in the air, and over it too.', [-180, 110, 100]],
    ['ASH GOLEM', foe('golem', 0, { w: 40, h: 78 }), 'A hulk of burnt stone with a fire still in its chest, taller than you and plodding. Jump clear over it, or land on its head.', [-60, 60, 110]],
    ['BONE ROLLER', foe('roller', 0, { w: 38, h: 38 }), 'A ball of the pit\'s dead, bones and skulls packed tight, bowling at you fast and low. Jump it.', [-55, 55, 100]],
    ['EMBER WYRMLING', foe('wyrm', 0, { w: 34, h: 30 }), 'Lives in a pool of lava and leaps out of it, high, again and again. Time your run past it, or stomp it back in.', [-55, 55, 100]],
    ['VAMPIRE', foe('vampire', 0, { w: 30, h: 58 }), 'Comes at you in long, slow leaps, cape spread like wings. Run under it while it\'s up, jump it when it lands, or stomp it.', [-55, 55, 100]],
    ['SLIME', foe('slime', 0, { w: 34, h: 28, hop: 80, hopT: 0.8 }), 'Bounces toward you. Land on it and it splats.', [-45, 45, 120]],
    ['MAGMA SLIME', foe('slime', 3, { w: 34, h: 28, hop: 80, hopT: 0.8 }), 'Molten rock under a cracking crust, spitting sparks as it bounces at you. Land on it and it splats.', [-45, 45, 120]],
    ['BLOOD SLIME', foe('slime', 4, { w: 34, h: 28, hop: 80, hopT: 0.8 }), 'A bounding clot of the Court\'s blood, dripping as it comes. Land on it and it splats.', [-45, 45, 120]],
    ['SPRING SLIME', foe('slime', 0, { w: 40, h: 46, hop: 95, hopT: 0.9, high: 1 }), 'Leaps high on its coil, and it\'s up just as you meet it. Go under, or land on it.', [-50, 50, 160]],
    ['BAT', mon('bat', { w: 44, h: 26, style: 0 }), 'Swoops up and down. Land on it from above: any other touch hurts.', [-45, 45, 90]],
    ['GHOST', mon('bat', { w: 44, h: 26, style: 1 }), 'Drifts up and down in the dark. Land on it from above: any other touch hurts.', [-45, 45, 90]],
    ['FLAMING SKULL', mon('bat', { w: 44, h: 26, style: 2 }), 'A skull on fire, bobbing in the air. Land on it from above, if you dare.', [-45, 45, 90]],
    ['VOID WISP', mon('bat', { w: 44, h: 26, style: 3 }), 'An eye of the Void in a ball of violet light, drifting up and down. Land on it from above: any other touch hurts.', [-45, 45, 90]],
    ['FROST BAT', mon('bat', { w: 44, h: 26, style: 4 }), 'Icicles hanging off its wings, frost falling off it as it swoops. Land on it from above: any other touch hurts.', [-45, 45, 90]],
    ['TROLL', mon('troll', { w: 80, h: 96, every: 2.0, t0: 0.3 }), 'Slams its club down and a shockwave rolls along the floor at you: hop it. Jump the troll, or bounce off its head for gold.', [-230, 60, 125]],
    ['DEMON', mon('demon', { w: 92, h: 176 }), 'Halfway through, too tall for one jump: double jump it, or bounce off its head. Its touch takes two hearts.', [-135, 135, 235]],
    ['LICH', mon('lich', { w: 70, h: 100, period: 2.6, phase: 0 }), 'Floats up and down: run under it when it\'s high, double jump it when it\'s low. Its touch takes two hearts.', [-70, 70, 265]],
    ['DRAGON', mon('boss', { w: 160, h: 106, cycle: 1.6, on: 0.6, phase: 0 }), 'Guards the exit. One touch, of it or its fire, and every heart is gone. Land on its head to slay it.', [-215, 160, 140]]
  ];
  // the kids' dungeon has its own few
  if (KIDS) CATALOG = CATALOG.filter(function (e) { return /^(SKELETON|ZOMBIE|ORC|MUMMY|SLIME|BAT|GHOST|FLAMING SKULL|TROLL|DRAGON)$/.test(e[0]); });
  function beastDot() { $('dd-beastbtn').classList.toggle('new', CATALOG.some(function (e) { return met[e[0]] && met[e[0]].n; })); }
  // one of them, at time t, on its card's canvas: as you met it (its look that day), or black if you haven't
  function beastFrame(e, c, t) {
    var g = c.getContext('2d'), v = e[3], o = e[1], known = met[e[0]], W = c.width, H = c.height;
    var s = Math.min(W / (v[1] - v[0]), H / (v[2] + 8)), keep = ctx;
    if (known && o.k !== 'foe' && o.k !== 'bat') o.style = known.s;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
    g.translate(W / 2, H); g.scale(s, s); g.translate(-(v[0] + v[1]) / 2, -(GROUND + 8));
    ctx = g; SOLO = true;
    try {
      if (o.k === 'troll') troll(o, -o.w / 2, t);
      else if (o.k === 'demon') demon(o, -o.w / 2, t);
      else if (o.k === 'lich') lich(o, -o.w / 2, t);
      else if (o.k === 'boss') dragon(o, -80, t);
      else if (o.k === 'bat') flyer(o, -o.w / 2, GROUND - v[2] / 2 - o.h / 2 + 10 * Math.sin(t * 3), t);
      else if (o.kind === 'slime') slime(o, 0, E.foeLift(o, t), t);
      else if (o.kind === 'risen') { o.rise = 0.6; o.tAct = 1e9; risen(o, 0, t % 3.2); }
      else if (o.kind === 'thrall') { o.tAct = 1.2; thrall(o, 0, t % 3.4); }
      else if (o.kind === 'lurker') lurker(o, 0, t);
      else if (o.kind === 'roller') roller(o, 0, GROUND, -t * 4);
      else if (o.kind === 'mimic') mimic(o, 0, t % 3 - 1.4);
      else if (o.k === 'beam') vine(o, -o.w / 2, t);
      else if (o.k === 'flame') flame(o, o.kind === 'sentry' ? 60 : -o.w / 2, t);
      else if (o.kind === 'puffcap') { o.boing = Math.floor(t / 2) * 2 + 1; puffcap(o, 0, t); }
      else if (o.kind === 'sandworm') { o.rise = 1; o.tAct = 0; sandworm(o, 0, t % 3.5); }
      else if (o.kind === 'eel') eel(o, 0, E.sunk({ sink: 1.9, phase: 0 }, t));
      else if (o.kind === 'golem') golem(o, 0, GROUND, Math.floor(t * 2.5) % 2);
      else if (o.kind === 'wyrm') wyrm(o, 0, GROUND - 55 * Math.abs(Math.sin(Math.PI * t / 1.5)), t);   // a lower leap, to stay on its card
      else if (o.kind === 'vampire') vampire(o, 0, GROUND - 118 * Math.abs(Math.sin(Math.PI * t / 1.15)));
      else {
        var two = Math.floor(t * 5) % 2, spec = foeSpec(o), pose;
        if (o.kind === 'archer') {
          pose = 'aim';
          var u = t % 1.4, ax = -28 - 230 * u, look = pick(ARROWS, o);              // an arrow along the floor now and then
          if (ax > v[0] - 20) {
            seg(ax - 14, GROUND - 15, ax + 16, GROUND - 15, 2.5, look[0]);
            ctx.fillStyle = look[1]; ctx.beginPath(); ctx.moveTo(ax - 20, GROUND - 15); ctx.lineTo(ax - 12, GROUND - 20); ctx.lineTo(ax - 12, GROUND - 10); ctx.fill();
          }
        } else if (o.kind === 'knight' || o.kind === 'stalker') pose = Math.floor(t * (o.kind === 'knight' ? 9 : 6)) % 2 ? 'charge' : 'chargeB';
        else pose = spec.shamble ? (two ? 'shambleA' : 'shambleB') : two ? 'walkA' : 'walkB';
        // a stalker you've met fades away and back on its card, to a faint ghost so the card's never empty (one you
        // haven't stays a black shape)
        var ph = (t % 3) / 3, al = o.kind !== 'stalker' || !known ? 1 : ph < 0.5 ? 1 : ph < 0.65 ? 1 - (ph - 0.5) / 0.15 : ph < 0.85 ? 0 : (ph - 0.85) / 0.15;
        al = Math.max(al, o.kind === 'stalker' && known ? 0.12 : 0);
        if (al > 0) figure(spec, pose, 0, GROUND, { flip: true, scale: o.kind === 'knight' ? 1.22 : 1.1, alpha: al < 1 ? al : null });
      }
    } catch (err) {}
    ctx = keep; SOLO = false;
    if (!known) {                                                // not met: only its shape, black
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-atop';
      g.fillStyle = '#050307'; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over';
    }
  }
  var beastsOpen = false;
  function openBeasts() {
    beastsOpen = true;
    var list = $('dd-xlist'), n = 0, fresh = [];
    list.textContent = '';
    CATALOG.forEach(function (e) {
      var k = met[e[0]], li = document.createElement('li'), c = document.createElement('canvas');
      c.setAttribute('aria-hidden', 'true');
      li.className = (k ? 'met' : 'dark') + (k && k.n ? ' new' : '') + (/^(TROLL|DEMON|LICH|DRAGON)$/.test(e[0]) ? ' big' : '');
      li.appendChild(c);
      var b = document.createElement('b'), p = document.createElement('p');
      b.textContent = k ? e[0] : '???';
      p.textContent = k ? e[2] : 'Not met yet. It waits somewhere in the dark.';
      li.appendChild(b); li.appendChild(p);
      if (k) {
        n++;
        var when = document.createElement('small');
        when.textContent = 'First met ' + nice(k.d);
        li.appendChild(when);
        if (k.n) { fresh.push(e[0]); delete k.n; }
      } else li.setAttribute('aria-label', 'A monster you have not met yet');
      list.appendChild(li);
    });
    $('dd-xcount').textContent = n === CATALOG.length ? 'You have met every horror in the dungeon. All ' + n + '.'
      : n + ' of ' + CATALOG.length + ' met. The rest are still waiting in the dark.';
    if (fresh.length) { try { localStorage.setItem(BEAST_KEY, JSON.stringify(met)); } catch (err) {} }
    $('dd-beasts').hidden = false;
    // the canvases as sharp as the screen, then drawn every frame (once, for someone who'd rather nothing moved)
    var dpr2 = Math.min(2, window.devicePixelRatio || 1);
    [].forEach.call(list.querySelectorAll('canvas'), function (c) { c.width = Math.round(c.clientWidth * dpr2); c.height = Math.round(c.clientHeight * dpr2); });
    beastDot();
    beastLoop();
    setTimeout(function () { $('dd-xclose').focus(); }, 50);
  }
  function beastLoop() {
    if (!beastsOpen) return;
    var cs = $('dd-xlist').querySelectorAll('canvas'), t = CALM ? 1.2 : performance.now() / 1000;
    CATALOG.forEach(function (e, i) { if (cs[i]) beastFrame(e, cs[i], t); });
    if (!CALM) requestAnimationFrame(beastLoop);
  }
  function closeBeasts() { beastsOpen = false; $('dd-beasts').hidden = true; if (popOpen) $('dd-again').focus(); else canvas.focus(); }
  $('dd-beastbtn').addEventListener('click', function (e) { e.stopPropagation(); openBeasts(); });
  $('dd-xclose').addEventListener('click', closeBeasts);
  $('dd-beasts').addEventListener('click', function (e) { if (e.target === this) closeBeasts(); });
  beastDot();


  function overlay() {
    if (mode !== 'ready') return;
    if (CHAMP) { watchOverlay(); return; }
    ctx.fillStyle = 'rgba(5,3,8,.55)'; ctx.fillRect(0, 0, VW, VH + TOPX + BOTX);
    if (popOpen) return;                                     // the start box says it all, and Play is in it
    // the words above the hearts and the gold if there's room there (a phone), else under them as they always were;
    // the monsters under the hearts and the gold, then the call to go in (the monsters smaller if they won't fit)
    var above = TOPX + 320 - (64 / k + 8) >= 210;
    var words = above ? TOPX + 320 - 236 : TOPX + 330, by = above ? TOPX + 392 : words + 250;
    var lay = beastRows(TOPX + OFF + GROUND - 10 - 46 - by), f = lay.f;
    ctx.save(); ctx.translate(VW / 2, by); ctx.scale(f, f); ctx.textAlign = 'center';
    beastsAt(0, lay);
    ctx.restore();
    var tapY = by + lay.h * f + 38;
    ctx.save(); ctx.translate(VW / 2, words);
    ctx.textAlign = 'center';
    ctx.font = '700 22px ' + FONT; ctx.fillStyle = P.torch.core;
    ctx.fillText('DUNGEON #' + NUM + '  ·  ' + nice(DAY).toUpperCase(), 0, 60);
    ctx.font = '700 ' + Math.min(52, VW / 13) + 'px ' + FONT; ctx.fillStyle = '#fff';
    ctx.fillText('CAN YOU ESCAPE?', 0, 120);
    ctx.font = '600 20px ' + FONT; ctx.fillStyle = '#e7e5e4';
    ctx.fillText('Tap or press space to jump. Tap again in the air to double jump.', 0, 168);
    ctx.fillText(KIDS ? 'Four hearts. Jump the troll, then the dragon at the exit!' : 'Three hits and the dungeon devours your soul. Find the exit!', 0, 196);
    if (day.tries) { ctx.fillStyle = '#d6d3d1'; ctx.fillText(day.won ? 'You escaped today on try ' + day.wonTry + '.' : 'Your best today: ' + day.best + '% of the way.', 0, 228); }
    if (Math.floor(clock * 1.6) % 2 === 0) {
      ctx.font = '700 28px ' + FONT; ctx.fillStyle = '#facc15';
      ctx.fillText(day.tries ? 'TAP TO GO AGAIN' : 'TAP TO ENTER THE DUNGEON', 0, (lay.h ? tapY : TOPX + 616) - words);
    }
    ctx.restore();
  }

  function watchOverlay() {
    ctx.fillStyle = 'rgba(5,3,8,.6)'; ctx.fillRect(0, 0, VW, VH + TOPX + BOTX);
    ctx.save(); ctx.translate(VW / 2, TOPX + 330);
    ctx.textAlign = 'center';
    ctx.font = '700 22px ' + FONT; ctx.fillStyle = P.torch.core;
    ctx.fillText('DUNGEON #' + NUM + '  ·  ' + nice(DAY).toUpperCase() + '  ·  LEVEL ' + LEVEL, 0, 60);
    var size = Math.min(56, VW / 12), name = CHAMP.name.toUpperCase();
    ctx.font = '700 ' + size + 'px ' + FONT;
    var wide = ctx.measureText(name).width;
    if (wide > VW * 0.88) { size *= VW * 0.88 / wide; ctx.font = '700 ' + size + 'px ' + FONT; }
    ctx.shadowColor = '#facc15'; ctx.shadowBlur = 18; ctx.fillStyle = '#fde68a';
    ctx.fillText(name, 0, 124);
    ctx.shadowBlur = 0;
    ctx.font = '700 26px ' + FONT; ctx.fillStyle = '#fff';
    ctx.fillText('ESCAPED THE DUNGEON', 0, 166);
    ctx.font = '600 20px ' + FONT; ctx.fillStyle = '#d6d3d1';
    ctx.fillText('The first soul out that day, with ' + (CHAMP.gold || 0) + ' gold and ' + plural(COUNTS - (CHAMP.hits || 0), 'heart') + ' left.', 0, 206);
    if (Math.floor(clock * 1.6) % 2 === 0) {
      ctx.font = '700 28px ' + FONT; ctx.fillStyle = '#facc15';
      ctx.fillText(watched ? 'TAP TO WATCH AGAIN' : 'TAP TO WATCH', 0, 262);
    }
    ctx.restore();
  }
  // a replay's label, at the top while it plays
  function replayTag() {
    if (!REPLAY || mode === 'ready') return;
    ctx.save();
    ctx.translate(VW / 2, Math.max(TOPX + 84, 70 / k + 24));         // a wide screen crops the top: just under the name
    ctx.textAlign = 'center';
    var rt = RATES[rateAt], text = 'REPLAY  ·  ' + (CHAMP ? CHAMP.name.toUpperCase() + '’S ESCAPE' : 'YOUR RUN') +
      (paused && !replayOver() ? '  ·  PAUSED' : rt !== 1 ? '  ·  ' + rt + '×' : '');
    var size = 20;
    ctx.font = '700 ' + size + 'px ' + FONT;
    var tw = ctx.measureText(text).width;
    if (tw + 56 > VW * 0.92) { size *= (VW * 0.92 - 56) / tw; ctx.font = '700 ' + size + 'px ' + FONT; tw = ctx.measureText(text).width; }
    var w = tw + 56;
    ctx.fillStyle = 'rgba(10,8,14,.72)'; ctx.strokeStyle = 'rgba(239,68,68,.6)'; ctx.lineWidth = 2;
    ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(-w / 2, -24, w, 36, 18); else ctx.rect(-w / 2, -24, w, 36); ctx.fill(); ctx.stroke();
    ctx.fillStyle = Math.floor(clock * 2) % 2 ? '#7f1d1d' : '#ef4444';
    ctx.beginPath(); ctx.arc(-w / 2 + 22, -6, 7, 0, 6.283); ctx.fill();
    ctx.fillStyle = '#fef2f2';
    ctx.fillText(text, 12, 1);
    ctx.restore();
  }

  function words(dt) {
    // big: a hit, in the middle; mile: a progress callout, in the middle, held longer; the rest float up where they happen
    function life(f) { return f.kind.indexOf('big') >= 0 ? 0.9 : f.kind === 'mile' ? 1.5 : f.kind === 'zone' ? 3 : 0.8; }
    flashes = flashes.filter(function (f) { f.t += dt; return f.t < life(f); });
    flashes.forEach(function (f) {
      var big = f.kind.indexOf('big') >= 0, mile = f.kind === 'mile' || f.kind === 'zone', mid = big || mile, k = f.t / life(f);
      ctx.save(); ctx.globalAlpha = f.kind === 'zone' ? Math.min(1, f.t * 3, (1 - k) * 3) : Math.min(1, (1 - k) * 2);
      ctx.translate(mid ? VW / 2 - SHIFT : f.x, mid ? f.y : f.y - k * 30);
      var sc2 = mid && f.kind !== 'zone' ? 1 + Math.max(0, 0.3 - f.t) * 2 : 1;
      ctx.scale(sc2, sc2);
      var fsize = big ? 64 : f.kind === 'zone' ? Math.min(30, VW / 22) : mile ? Math.min(40, VW / 18) : 22;
      ctx.font = '700 ' + fsize + 'px ' + FONT; ctx.textAlign = 'center';
      if (mid) { var tw = ctx.measureText(f.text).width, room = VW * 0.9; if (tw > room) ctx.font = '700 ' + (fsize * room / tw) + 'px ' + FONT; }   // a long line shrinks to fit the screen
      ctx.lineWidth = mid ? 6 : 4; ctx.strokeStyle = '#0c0a09'; ctx.strokeText(f.text, 0, 0);
      ctx.fillStyle = f.col ? f.col : f.kind.indexOf('red') >= 0 ? '#ef4444' : f.kind.indexOf('gold') >= 0 || mile ? '#facc15' : '#fff';
      ctx.fillText(f.text, 0, 0);
      ctx.restore();
    });
    // fireworks out of the exit
    rockets = rockets.filter(function (r) {
      if (clock < r.at) return true;
      var cx = doorScreen() + DOOR_W / 2 + (Math.random() - 0.5) * 300, cy = GROUND - 260 - Math.random() * 300;
      burst(cx, cy, [['#facc15', '#fff'], [P.torch.main, P.torch.core], [P.banner, '#fff'], ['#f472b6', '#fde68a']][Math.floor(Math.random() * 4)], 36, 240);
      return false;
    });
    parts = parts.filter(function (p) { p.t += dt; return p.t < p.life; });
    parts.forEach(function (p) {
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 500 * dt;
      ctx.globalAlpha = 1 - p.t / p.life; ctx.fillStyle = p.c; ctx.fillRect(p.x, p.y, p.r, p.r);
    });
    ctx.globalAlpha = 1;
  }

  function draw(dt) {
    var sc = scroll();
    L.scroll = sc;
    ZN = ZPLAN ? zoneAt(ZPLAN, sc + PX + 250, E.PX, E.RUN) : null;
    if (ZN) { var zp = zonePalette(ZN), zk; for (zk in zp) P[zk] = zp[zk]; }                       // the stone, sky and floor in the zone's colours
    ZT = ZN ? zoneTorch(ZN) : { main: P.torch.main, core: P.torch.core, glow: P.glow };
    ctx.save();
    if (shake > 0) { ctx.translate((Math.random() - 0.5) * 10 * shake, (Math.random() - 0.5) * 10 * shake); shake = Math.max(0, shake - dt); }
    ctx.translate(SHIFT, TOPX);
    sky(sc);
    life(sc);
    ctx.translate(0, OFF);
    background(sc);
    zoneLayer(sc);
    floor(sc);
    door(sc);
    things(sc);
    hero(sc);
    talkPop();
    /*DEV*/ devDraw(sc); /*END DEV*/
    soul();
    words(dt);
    ctx.restore();
    hud();
    replayTag();
    darkness();
    overlay();
  }
  // your soul leaving you as you go down: a pale wisp rising and fading
  function soul() {
    if (mode !== 'down') return;
    var t = clock - modeAt - 0.25;
    if (t < 0 || t > 1.6) return;
    var k = t / 1.6, y = Math.min(R.s.y, GROUND) - 30 - (CALM ? 0 : 150 * k), x = PX + (CALM ? 0 : Math.sin(t * 5) * 10);
    ctx.save();
    ctx.globalAlpha = Math.min(1, t * 4) * (1 - k);
    ctx.shadowColor = '#c7d2fe'; ctx.shadowBlur = 24;
    ctx.fillStyle = 'rgba(224,231,255,.85)';
    ctx.beginPath(); ctx.arc(x, y, 13, Math.PI, 0);
    ctx.quadraticCurveTo(x + 14, y + 22, x + 4, y + 34); ctx.quadraticCurveTo(x, y + 22, x - 6, y + 30); ctx.quadraticCurveTo(x - 14, y + 18, x - 13, y);
    ctx.fill();
    ctx.shadowBlur = 0; ctx.fillStyle = '#1e1b4b';
    ctx.beginPath(); ctx.arc(x - 4.5, y - 1, 2.6, 0, 6.283); ctx.arc(x + 4.5, y - 1, 2.6, 0, 6.283); ctx.fill();
    ctx.restore();
  }
  // the screen going black, then the dungeon's line, and how many souls it's had today
  function darkness() {
    if (mode !== 'down') return;
    var t = clock - modeAt, a = Math.max(0, Math.min(1, (t - 0.7) / 0.8));
    if (!a) return;
    var fh = VH + TOPX + BOTX;
    ctx.fillStyle = 'rgba(0,0,0,' + (0.93 * a) + ')'; ctx.fillRect(0, 0, VW, fh + LIFT / k);
    var ta = Math.max(0, Math.min(1, (t - 1.2) / 0.6));
    if (!ta) return;
    ctx.save();
    ctx.globalAlpha = ta; ctx.textAlign = 'center';
    // the line fits the screen: on two lines (split at the middle word) if it won't on one, smaller if it still won't
    var size = Math.min(46, VW / 17), y = fh / 2 - 10, room = VW * 0.88, lines = [devoured];
    ctx.font = '700 ' + size + 'px ' + FONT;
    if (ctx.measureText(devoured).width > room) {
      var words = devoured.split(' '), best = null;
      for (var wi = 1; wi < words.length; wi++) {
        var two = [words.slice(0, wi).join(' '), words.slice(wi).join(' ')];
        var wide = Math.max(ctx.measureText(two[0]).width, ctx.measureText(two[1]).width);
        if (!best || wide < best.wide) best = { lines: two, wide: wide };
      }
      if (best) lines = best.lines;
    }
    var widest = Math.max.apply(null, lines.map(function (l) { return ctx.measureText(l).width; }));
    if (widest > room) { size *= room / widest; ctx.font = '700 ' + size + 'px ' + FONT; }
    y -= (lines.length - 1) * size * 1.05;                       // two lines: the first one up, the second where it was
    ctx.shadowColor = '#b91c1c'; ctx.shadowBlur = 24 + 8 * Math.sin(clock * 3);
    lines.forEach(function (l, li) {
      var ly = y + li * size * 1.1, g = ctx.createLinearGradient(0, ly - size, 0, ly);
      g.addColorStop(0, '#fee2e2'); g.addColorStop(0.55, '#ef4444'); g.addColorStop(1, '#7f1d1d');
      ctx.fillStyle = g; ctx.fillText(l, VW / 2, ly);
    });
    y += (lines.length - 1) * size * 1.1;
    ctx.shadowBlur = 0;
    var gone = stats && statsFor === DAY ? stats.plays - stats.escaped : 0;
    ctx.font = 'italic 600 ' + Math.round(size * 0.45) + 'px ' + FONT; ctx.fillStyle = '#a8a29e';
    if (gone > 0) ctx.fillText(gone.toLocaleString() + (gone === 1 ? ' soul' : ' souls') + ' devoured today', VW / 2, y + size * 1.1);
    if (t > 1.8 && !REPLAY) { ctx.globalAlpha = ta * 0.6; ctx.font = '600 ' + Math.round(size * 0.36) + 'px ' + FONT; ctx.fillText('tap to go on', VW / 2, y + size * 2); }
    ctx.restore();
  }

  /* ---------- the window: as wide and as tall as it is ---------- */
  // MAXW: no wider than an ultrawide screen's view (about 21:9); a wider window gets dark bars at the sides,
  // so stretching the window never shows more of the dungeon ahead
  var MINW = 680, MAXW = 1760, cssW = 0, cssH = 0, k = 1, dpr = 1;
  // the name and the day take what the buttons leave them, and the day goes when it won't fit whole
  function fitTop() {
    var top = $('dd-top'), day = $('dd-day'), snd = $('dd-snd');
    top.style.maxWidth = Math.max(0, snd.getBoundingClientRect().left - top.getBoundingClientRect().left - 12) + 'px';
    day.style.display = '';
    if (top.scrollWidth > top.clientWidth + 1) day.style.display = 'none';
  }
  function resize() {
    var winW = window.innerWidth; cssH = window.innerHeight;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    // a wide window shows less of the vault, so the dungeon floor is bigger
    var crop = winW > cssH ? 170 : 0;
    k = Math.min(cssH / (VH - crop), winW / MINW);
    cssW = Math.min(winW, Math.round(MAXW * k));
    canvas.width = Math.round(cssW * dpr); canvas.height = Math.round(cssH * dpr);
    canvas.style.width = cssW + 'px'; canvas.style.height = cssH + 'px';
    canvas.style.left = Math.floor((winW - cssW) / 2) + 'px';
    VW = cssW / k;
    var extra = cssH / k - VH;
    TOPX = extra >= 0 ? extra * 0.7 : extra; BOTX = extra >= 0 ? extra - TOPX : 0;
    SHIFT = Math.max(0, Math.min(VW * 0.22, 380) - PX);
  }
  window.addEventListener('resize', function () { resize(); replayLift(); fitTop(); });
  resize(); fitTop();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitTop);

  /* ---------- the loop ---------- */
  var acc = 0, lastNow = 0, speedUp = 1;
  function frame(now) {
    var dt = lastNow ? Math.min(0.1, (now - lastNow) / 1000) : DT;
    lastNow = now; clock += dt;
    if (mode === 'run' || mode === 'finale') {
      acc += dt * speedUp * (REPLAY ? (paused || scrubbing ? 0 : RATES[rateAt]) : 1) /*DEV*/ * (devPaused ? 0 : 1) /*END DEV*/;
      while (acc >= DT) { tick(); acc -= DT; if (mode !== 'run' && mode !== 'finale') { acc = 0; break; } }
    }
    if (REPLAY) showControls();
    ctx.setTransform(dpr * k, 0, 0, dpr * k, 0, -LIFT * dpr);
    L.scroll = scroll();
    draw(dt);
    window.requestAnimationFrame(frame);
  }
  showStats();
  if (saving) setTimeout(flush, 1500);
  window.requestAnimationFrame(frame);
  // the first frame's up: the loading screen goes
  window.requestAnimationFrame(function () {
    var ld = $('dd-loading');
    if (!ld) return;
    ld.className = 'done';
    setTimeout(function () { if (ld.parentNode) ld.parentNode.removeChild(ld); }, 300);
  });
  canvas.focus();
  /*DEV*/
  // for checking the game by hand (a dev build only, tools/build.mjs --dev): the dungeon, the state, a jump to any
  // time of the run, and the solver's way through (in the page only when rendered with --dev)
  // the dev panel (a dev build only): collision boxes, and a pause that the live game doesn't have
  var devPaused = false, devBoxes = [], devShow = true, devGod = false;
  E.watch(function (ax0, ax1, ay0, ay1, bx0, bx1, by0, by1, hit) {
    devBoxes.push([bx0, bx1, by0, by1, hit]);                // only what the physics tests this step: it skips what can't matter (a fire that's off, things out of range)
  });
  function devDraw(sc) {
    if (devPaused) { ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(PX - 70, 6, 140, 22); ctx.fillStyle = '#fde68a'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('PAUSED (dev only)', PX, 22); ctx.textAlign = 'left'; }
    if (!devShow) return;
    ctx.save(); ctx.lineWidth = 1; ctx.setLineDash([4, 3]); ctx.strokeStyle = 'rgba(167,139,250,.9)';
    L.items.forEach(function (o) {                           // what stands still, as big as it is built (a hit box may be smaller)
      if (o.x < sc - 300 || o.x > sc + 1100) return;
      var base = o.base || GROUND, k = o.k;
      if (k === 'beam') ctx.strokeRect(o.x - sc, 0, o.w, o.bottom);
      else if (k === 'crate' || k === 'barrel' || k === 'spikes' || k === 'stairs' || k === 'ledge' || k === 'planks' || k === 'flame') ctx.strokeRect(o.x - sc, base - o.h, o.w, o.h);
      else if (k === 'shelf') ctx.strokeRect(o.x - sc, o.top, o.w, 8);
    });
    L.pits.forEach(function (p) { if (p[1] > sc - 300 && p[0] < sc + 1100) ctx.strokeRect(p[0] - sc, GROUND, p[1] - p[0], 10); });
    ctx.setLineDash([]); ctx.lineWidth = 1.5;
    devBoxes.forEach(function (b) {
      ctx.strokeStyle = b[4] ? '#ef4444' : 'rgba(250,250,250,.75)'; ctx.fillStyle = 'rgba(239,68,68,.3)';
      if (b[4]) ctx.fillRect(b[0] - sc, b[2], b[1] - b[0], b[3] - b[2]);
      ctx.strokeRect(b[0] - sc, b[2], b[1] - b[0], b[3] - b[2]);
    });
    if (R && R.s) {                                          // the hero's box every frame, not only on the steps that test something
      var hx = E.xOf(L, R.t);
      ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 2; ctx.strokeRect(hx - E.HALF - sc, R.s.y - E.TALL, 2 * E.HALF, E.TALL);
    }
    ctx.restore();
  }
  // one frame back: the run is played again from the start, up to the frame before (the way a replay is wound back)
  function devUndo() {
    if (!devPaused || !R || R.f < 1 || CHAIN.length) return;
    var to = R.f - 1, auto = {}, ticket = R.ticket;
    R.presses.forEach(function (f) { if (f < to) auto[f] = true; });
    reset(); R.ticket = ticket; R.auto = auto;
    mode = 'run'; modeAt = clock; downShown = false;
    seeking = true;
    try { while (R.f < to && mode === 'run') tick(); } finally { seeking = false; }
    R.auto = null; flashes = []; parts = []; rockets = []; shake = 0; acc = 0;
  }
  function devSpeed(fps) { speedUp = fps / 60; $('dd-dfps').textContent = fps + ' frames/s' + (fps === 60 ? '' : ' (' + (fps / 60).toFixed(2) + 'x)'); }
  function devStep() { if (devPaused && (mode === 'run' || mode === 'finale')) tick(); }
  function devToggle() { devPaused = !devPaused; devLook(); }
  var devCog = document.createElement('button');
  devCog.type = 'button'; devCog.title = 'Dev settings (this local build only)'; devCog.setAttribute('aria-label', 'Dev settings');
  devCog.style.cssText = 'position:fixed;right:8px;top:62px;z-index:51;width:38px;height:38px;padding:0;background:rgba(15,23,42,.92);border:1px solid #475569;border-radius:8px;cursor:pointer';
  devCog.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><circle cx="12" cy="12" r="9.2" fill="none" stroke="#e2e8f0" stroke-width="4" stroke-dasharray="3.6 3.6"/><circle cx="12" cy="12" r="8" fill="#0f172a" stroke="#e2e8f0" stroke-width="2"/><polyline points="10.3,9.3 7.6,12 10.3,14.7" fill="none" stroke="#fcd34d" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><polyline points="13.7,9.3 16.4,12 13.7,14.7" fill="none" stroke="#fcd34d" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var devBox = document.createElement('div');
  devBox.style.cssText = 'position:fixed;right:8px;top:106px;z-index:50;width:min(230px,calc(100vw - 16px));box-sizing:border-box;background:rgba(15,23,42,.92);color:#e2e8f0;font:12px/1.4 sans-serif;padding:6px 8px;border-radius:8px';
  devBox.hidden = true;
  devCog.addEventListener('click', function () { devBox.hidden = !devBox.hidden; canvas.focus(); });
  devBox.innerHTML = '<div style="font-weight:bold">Dev panel</div>' +
    '<label style="display:block;margin:6px 0"><input type="checkbox" id="dd-dbox" checked> Show collision boxes</label>' +
    '<div style="margin:2px 0 6px"><span style="color:#38bdf8">&#9632;</span> hero &nbsp;<span style="color:#e5e7eb">&#9633;</span> tested &nbsp;<span style="color:#ef4444">&#9632;</span> touching &nbsp;<span style="color:#a78bfa">&#9635;</span> as built</div>' +
    '<label style="display:block;margin:6px 0"><input type="checkbox" id="dd-dgod"> Invincible (hearts are kept)</label>' +
    '<button id="dd-dhp" type="button">Reset hearts</button>' +
    '<div style="margin:8px 0 2px">Game speed: <span id="dd-dfps"></span></div><input type="range" id="dd-dspeed" min="1" max="120" value="60" style="width:100%">' +
    '<div style="margin-top:6px"><button id="dd-dpause" type="button">Pause (P)</button> <button id="dd-dback" type="button">&#9664; Frame</button> <button id="dd-dstep" type="button">Frame &#9654;</button></div>' +
    '<div id="dd-dinfo" style="margin-top:6px;color:#94a3b8"></div>' +
    '<div style="margin-top:6px;color:#fcd34d">P pauses the game on this local dev build only. The live game has no pause.</div>' +
    '<a href="/review/" style="display:block;margin-top:8px;color:#93c5fd">Asset review: every obstacle and monster, in every zone &#8594;</a>';
  document.body.appendChild(devCog); document.body.appendChild(devBox);
  function devLook() { $('dd-dpause').textContent = devPaused ? 'Resume (P)' : 'Pause (P)'; $('dd-dstep').disabled = $('dd-dback').disabled = !devPaused; }
  $('dd-dbox').addEventListener('change', function (e) { devShow = e.target.checked; });
  $('dd-dpause').addEventListener('click', function () { devToggle(); canvas.focus(); });
  $('dd-dstep').addEventListener('click', function () { devStep(); canvas.focus(); });
  $('dd-dback').addEventListener('click', function () { devUndo(); canvas.focus(); });
  $('dd-dgod').addEventListener('change', function (e) { devGod = e.target.checked; });
  $('dd-dhp').addEventListener('click', function () { if (R) { R.hits = 0; if (R.over === 'down') R.over = null; } canvas.focus(); });
  $('dd-dspeed').addEventListener('input', function (e) { devSpeed(+e.target.value); });
  devSpeed(60);
  document.addEventListener('keydown', function (e) {
    var tag = e.target && e.target.tagName;
    if ((e.key === 'p' || e.key === 'P') && tag !== 'INPUT' && tag !== 'TEXTAREA') { e.preventDefault(); devToggle(); }
  });
  setInterval(function () { $('dd-dinfo').textContent = 'frame ' + (R ? R.f : 0) + (R ? ', ' + R.t.toFixed(2) + ' s' : ''); }, 200);
  devLook();

  /* ---------- the asset review (dev only). The dev server's /review/ opens this page with ?review: every obstacle,
     fire, pit, pickup and monster, each on a stage of its own, drawn by the same code as the game, in any zone's look
     or all of them side by side; and a dungeon made of nothing but that one thing (/review/play, built by the dev
     server from src/generate.js). Other things it reads from the address, on any dev page: ?zone=N puts the whole run
     in one zone (none: in no zone), ?god starts invincible. Nothing it does is kept or sent. ---------- */
  var QS = new URLSearchParams(location.search), P0 = {};
  for (var pk in P) P0[pk] = P[pk];                              // the day's own colours, for a thing drawn in no zone
  if (QS.has('zone') && !KIDS) { var zq = QS.get('zone'); ZPLAN = zq === 'none' ? null : [+zq, +zq, +zq, +zq]; }
  if (QS.has('god')) { devGod = true; $('dd-dgod').checked = true; }
  if (QS.has('review') || QS.has('god') || QS.has('zone')) saving = false;
  if (QS.has('review')) reviewPanel();

  function reviewPanel() {
    var X = 30000, BIG = { troll: 1, demon: 1, lich: 1, boss: 1 };
    // each one: its name, the shelf it's on, what's on its stage (at world x X: items, pits, arrows), how wide a view it
    // needs either side, the chunks a dungeon of only it is made of (and the big monster it keeps), and what it is
    function one(o, more) { var c = { x: X }; for (var m in o) c[m] = o[m]; for (var n in more || {}) c[n] = more[n]; return c; }
    function items(list) { return function () { return { items: list.map(function (o) { return one(o); }), pits: [], arrows: [] }; }; }
    var A = [
      ['Crate', 'Obstacle', items([{ k: 'crate', w: 34, h: 30, stomp: 1, fit: 1 }]), 220, ['crate', 'crates']],
      ['Barrel', 'Obstacle', items([{ k: 'barrel', w: 28, h: 42, stomp: 1, fit: 1 }]), 220, ['barrel']],
      ['Spike post', 'Obstacle', items([{ k: 'spikes', w: 44, h: 130, fit: 1 }]), 220, ['spikes']],
      ['Planks', 'Obstacle', items([{ k: 'planks', w: 120, h: 48, fit: 1 }]), 220, ['planks', 'twoplanks', 'bridge']],
      // the rope swing and the crumbling bridge, over their pits (each dungeon has one of each, not a chunk: no level of only it)
      ['Crumbling bridge', 'Obstacle', function () { return { items: [one({ k: 'crumble', w: 520 })], pits: [[X, X + 520]], arrows: [] }; }, 300, null],
      ['Rope swing', 'Obstacle', function () { return { items: [one({ k: 'rope', x: X + 190, len: 228, period: 2.4, phase: 0 })], pits: [[X, X + 560]], arrows: [] }; }, 320, null],
      ['Stairs', 'Obstacle', function () { return { items: [one({ k: 'stairs', w: 70, h: 56, fit: 1 }), one({ k: 'ledge', w: 250, h: 96 }, { x: X + 70 })], pits: [], arrows: [] }; }, 340, ['stairs']],
      ['Ledge', 'Obstacle', items([{ k: 'ledge', w: 170, h: 70 }]), 260, ['hop']],
      ['Low beam', 'Obstacle', function () { return { items: [one({ k: 'beam', w: 600, bottom: GROUND - 212 }, { x: X - 300 })], pits: [], arrows: [] }; }, 360, ['beampit', 'beamcrates', 'beamplanks']],
      ['High shelf', 'Obstacle', items([{ k: 'shelf', w: 220, top: GROUND - 170 }]), 260, null],
      ['Fire jet', 'Fire', items([{ k: 'flame', w: 26, h: 165, cycle: 1.7, on: 0.75, phase: 0, style: 0, fit: 1 }]), 220, ['flame', 'flames']],
      ['Rapid fire jet', 'Fire', items([{ k: 'flame', kind: 'rapid', w: 26, h: 165, cycle: 1, on: 0.4, phase: 0, style: 0, fit: 1 }]), 220, ['rapid']],
      ['Fire pit', 'Fire', items([{ k: 'flame', kind: 'low', w: 34, h: 70, cycle: 1.4, on: 0.7, phase: 0, style: 0, fit: 1 }]), 220, ['brazier']],
      ['Dragon head in the floor', 'Fire', items([{ k: 'flame', kind: 'breath', w: 34, h: 46, len: 140, cycle: 2, on: 0.9, phase: 0, style: 0, fit: 1 }]), 260, ['dragon']],
      ['Pit', 'Pit', function () { return { items: [one({ k: 'pit', w: 120 })], pits: [[X, X + 120]], arrows: [] }; }, 240, ['pit', 'pits']],
      ['Wide pit', 'Pit', function () { return { items: [one({ k: 'pit', w: 230 })], pits: [[X, X + 230]], arrows: [] }; }, 300, ['widepit']],
      ['Coins', 'Pickup', items([{ k: 'coin', y: GROUND - 60 }, { k: 'coin', y: GROUND - 60 }, { k: 'coin', y: GROUND - 60 }].map(function (c, i) { c.x = X + i * 34; return c; })), 200, null],
      ['Sack of gold', 'Pickup', items([{ k: 'bag', y: GROUND - 100 }]), 200, null]
    ];
    // the items above keep their own x where they set one
    A.forEach(function (a) { var f = a[2]; a[2] = function () { var s = f(); s.items.forEach(function (o, i) { if (o.x == null) o.x = X; }); return s; }; });
    ['shield', 'boots', 'light', 'chest'].forEach(function (p) {
      A.push(['Power-up: ' + p, 'Pickup', items([{ k: 'power', y: GROUND - 120, p: p }]), 200, null]);
    });
    // the monsters, as the bestiary has them (its words too)
    var CHUNK = { SKELETON: 'skeleton', ZOMBIE: 'skeleton', ORC: 'skeleton', MUMMY: 'skeleton', 'GOBLIN ARCHER': 'archer',
      'SKELETON ARCHER': 'archer', 'DARK ELF': 'archer', 'BLACK KNIGHT': 'knight', 'CRIMSON KNIGHT': 'knight', MINOTAUR: 'knight',
      STALKER: 'stalker', 'RISEN DEAD': 'risen', 'FROZEN THRALL': 'thrall', 'BOG LURKER': 'lurker', MIMIC: 'mimic', 'GRATE EEL': 'eel',
      'ASH GOLEM': 'golem', 'STRANGLER VINE': 'strangler', PENDULUM: 'pendulum', PUFFCAP: 'puffcap', 'LIGHTNING ROD': 'bolt',
      SANDWORM: 'sandworm', 'CRYSTAL SENTRY': 'sentry', 'BONE ROLLER': 'roller', 'EMBER WYRMLING': 'wyrm', VAMPIRE: 'vampire', SLIME: 'slime', 'SPRING SLIME': 'hopper',
      BAT: 'bat', GHOST: 'bat', 'FLAMING SKULL': 'bat', 'VOID WISP': 'bat', 'FROST BAT': 'bat',
      'DROWNED SAILOR': 'skeleton', CULTIST: 'skeleton', 'CHARRED SKELETON': 'skeleton', 'MAGMA SLIME': 'slime', 'BLOOD SLIME': 'slime', TROLL: 'troll', DEMON: 'demon', LICH: 'lich', DRAGON: 'boss' };
    var OWN_BEASTS = { stalker: 1, risen: 1, thrall: 1, lurker: 1, mimic: 1, eel: 1, golem: 1, roller: 1, wyrm: 1, vampire: 1,
                       vine: 1, pendulum: 1, puffcap: 1, bolt: 1, sandworm: 1, sentry: 1 };
    CATALOG.forEach(function (e) {
      var o = e[1], c = CHUNK[e[0]], shelf = BIG[o.k] ? 'Boss' : o.k === 'bat' ? 'Flyer' : OWN_BEASTS[o.kind] ? 'Zone beast' : 'Monster';
      var make = function () {
        var m = {}, k;
        for (k in o) m[k] = o[k];
        m.x = X; m.bare = 0; m.v = 0; m.mine = 1;               // it stands where it is, in the zone's colours, in its own look
        if (m.k === 'bat') { m.period = 2.2; m.phase = 0; }    // its flight, as the dungeon builder gives it
        if (m.kind === 'risen') { m.rise = 0.6; m.tAct = 0.6 + E.RISE_T; }
        else if (m.kind === 'thrall' || m.kind === 'mimic') m.tAct = 1;
        else if (m.kind === 'sandworm') { m.rise = 0.8; m.tAct = 0; }
        var arrows = m.kind === 'archer' ? [{ f: 0, ts: 1, x0: X - 24, w: 30, h: 26 }, { f: 0, ts: 2.25, x0: X - 24, w: 30, h: 26 }] : [];
        return { items: [m], pits: [], arrows: arrows };
      };
      // the ones that wake (risen, thrall, mimic) or shoot (archers) go round again every few seconds
      var loop = o.kind === 'risen' || o.kind === 'thrall' || o.kind === 'mimic' || o.kind === 'sandworm' ? 4 : o.kind === 'archer' ? 3.5 : 0;
      var span = (e[3][1] - e[3][0]) / 2 + 80;
      // an everyday monster's look is only in some zones (zones.js, foes): say which
      var f = o.k === 'foe' && !o.high && LOOK_KIND[o.kind], about = e[2];
      if (f) {
        var w = o.who || 0, here = ZONES.filter(function (z) { return !z.foes || !z.foes[f] ? w < BASE_LOOKS[f] : (f === 'knight' && w % 3 === 2) || z.foes[f].indexOf(w) >= 0; });
        about += ' Found in: ' + (here.length === ZONES.length ? 'every zone' : here.length ? here.map(function (z) { return z.name.toLowerCase().replace(/\b\w/g, function (ch) { return ch.toUpperCase(); }); }).join(', ') : 'no zone (only where no zone is drawn)') + '.';
      }
      A.push([e[0].charAt(0) + e[0].slice(1).toLowerCase(), shelf, make, Math.max(220, span), BIG[c] ? ['hill'] : [c], about, loop, BIG[c] ? c : '']);
    });
    var LIST = A.map(function (a) {
      return { id: a[0].toLowerCase().replace(/[^a-z0-9]+/g, '-'), name: a[0], shelf: a[1], make: a[2], span: a[3], only: a[4],
               about: a[5] || '', loop: a[6] || 0, keep: a[7] || '' };
    });
    var SHELVES = ['All', 'Obstacle', 'Fire', 'Pit', 'Pickup', 'Monster', 'Zone beast', 'Flyer', 'Boss', 'Builder chunk'];

    // the panel: a list down the left (search, shelf, zone), the stage on the right
    var css = 'position:fixed;inset:0;z-index:60;overflow:auto;display:flex;flex-wrap:wrap;background:#0b1020;color:#e2e8f0;font:13px/1.4 system-ui,sans-serif';
    var box = document.createElement('div'); box.style.cssText = css; box.id = 'dd-review';
    var zoneOpts = '<option value="none">No zone (the day\'s colours)</option>' + ZONES.map(function (z, i) { return '<option value="' + i + '">' + z.name + '</option>'; }).join('') +
                   '<option value="all">Every zone, side by side</option>';
    box.innerHTML =
      '<div style="flex:0 0 260px;max-width:100%;display:flex;flex-direction:column;border-right:1px solid #1e293b;max-height:100vh;box-sizing:border-box">' +
        '<div style="padding:10px 10px 6px"><div style="font-weight:bold;font-size:15px">Asset review <span style="color:#64748b;font-weight:normal">(dev only)</span></div>' +
        '<input id="dd-rq" type="search" placeholder="Search..." style="width:100%;box-sizing:border-box;margin-top:6px;padding:6px;background:#111827;color:#e2e8f0;border:1px solid #334155;border-radius:6px">' +
        '<select id="dd-rshelf" style="width:100%;margin-top:6px;padding:5px;background:#111827;color:#e2e8f0;border:1px solid #334155;border-radius:6px">' + SHELVES.map(function (s) { return '<option>' + s + '</option>'; }).join('') + '</select>' +
        '<select id="dd-rzone" style="width:100%;margin-top:6px;padding:5px;background:#111827;color:#e2e8f0;border:1px solid #334155;border-radius:6px">' + zoneOpts + '</select></div>' +
        '<div id="dd-rlist" role="listbox" tabindex="0" style="flex:1;overflow:auto;padding:0 6px 10px;min-height:120px;max-height:calc(100vh - 150px)"></div>' +
      '</div>' +
      '<div style="flex:1 1 320px;min-width:0;display:flex;flex-direction:column;padding:10px;box-sizing:border-box;max-height:100vh">' +
        '<div style="display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center">' +
          '<div id="dd-rname" style="font-weight:bold;font-size:17px"></div><div id="dd-rshelfname" style="color:#94a3b8"></div>' +
          '<label><input type="checkbox" id="dd-rbox" checked> Boxes</label><label><input type="checkbox" id="dd-rhero" checked> Hero for scale</label>' +
          '<label>Speed <input type="range" id="dd-rspeed" min="0" max="200" value="100" style="vertical-align:middle;width:90px"></label>' +
          '<label><input type="checkbox" id="dd-rgod" checked> Invincible in its level</label>' +
          '<a id="dd-rplay" target="_blank" style="padding:5px 10px;background:#a16207;color:#fff;border-radius:6px;text-decoration:none;font-weight:bold">Play a level of only this &#9654;</a>' +
          '<a href="/" style="color:#94a3b8">Back to the game</a>' +
        '</div>' +
        '<div id="dd-rabout" style="color:#cbd5e1;margin:6px 0 8px;max-width:70ch"></div>' +
        '<div id="dd-rstage" style="flex:1;min-height:0;overflow:auto"></div>' +
      '</div>';
    document.body.appendChild(box);
    devCog.hidden = true; devBox.hidden = true;

    var sel = null, zone = QS.get('zone') || 'none', speed = 1, showBox = true, showHero = true, stages = [], elapsed = 0, last = 0;
    if (zone !== 'none' && zone !== 'all' && !ZONES[+zone]) zone = 'none';
    $('dd-rzone').value = zone;
    // the chunks the dungeon builder has, each a dungeon of its own to play (they're not drawn on a stage)
    // (the foes in one stand where they're put, as on every stage)
    var WORD = { crate: 'crate', barrel: 'barrel', spikes: 'spike post', planks: 'planks', stairs: 'stairs', ledge: 'ledge',
                 beam: 'low beam', pit: 'pit', bat: 'bat', shelf: 'shelf', power: 'power-up', bag: 'sack of gold' };
    function made(c) {
      var said = [];
      c.items.forEach(function (o) {
        if (o.k === 'coin') return;
        var w = o.k === 'foe' ? (o.kind === 'slime' && o.high ? 'spring slime' : o.kind) : o.k === 'flame' ? (o.kind === 'low' ? 'fire pit' : o.kind === 'breath' ? 'dragon head' : o.kind === 'rapid' ? 'rapid fire jet' : 'fire jet') : WORD[o.k] || o.k;
        said.push(w);
      });
      if (c.slopes.length) said.push(c.slopes.some(function (s) { return s[2] < 0 || s[3] < 0; }) ? 'a rise in the floor' : 'a dip in the floor');
      return said.length ? said.join(', ') : 'gold only';
    }
    fetch('/review/chunks').then(function (r) { return r.json(); }).then(function (chunks) {
      chunks.forEach(function (c) {
        LIST.push({ id: 'chunk-' + c.name, name: c.name, shelf: 'Builder chunk', only: [c.name], wide: c.w,
          about: 'One of the pieces the dungeon builder strings a day together from ("' + c.name + '" in src/generate.js), as it builds it: ' + made(c) + '.',
          make: function () {
            var items = c.items.map(function (o) { var m = {}, k; for (k in o) m[k] = o[k]; m.x += X; if (m.k === 'foe') { m.v = 0; m.tAct = 0; } return m; });
            return { items: items, pits: c.pits.map(function (p) { return [p[0] + X, p[1] + X]; }), arrows: [],
                     slopes: c.slopes.map(function (s) { return [s[0] + X, s[1] + X, s[2], s[3]]; }) };
          } });
      });
      fill();
      if (!sel || sel.id !== QS.get('a')) { var want = LIST.filter(function (a) { return a.id === QS.get('a'); })[0]; if (want) choose(want); }
    }, function () {});

    function shown() {
      var q = $('dd-rq').value.trim().toLowerCase(), shelf = $('dd-rshelf').value;
      return LIST.filter(function (a) {
        return (shelf === 'All' || a.shelf === shelf) && (!q || (a.name + ' ' + a.shelf + ' ' + a.about + ' ' + (a.only || []).join(' ')).toLowerCase().indexOf(q) >= 0);
      });
    }
    function fill() {
      var list = shown(), el = $('dd-rlist'), last2 = '';
      el.innerHTML = '';
      list.forEach(function (a) {
        if (a.shelf !== last2) { var h = document.createElement('div'); h.textContent = a.shelf; h.style.cssText = 'color:#64748b;text-transform:uppercase;font-size:11px;letter-spacing:.08em;margin:10px 4px 2px'; el.appendChild(h); last2 = a.shelf; }
        var b = document.createElement('div');
        b.textContent = a.name; b.setAttribute('role', 'option'); b.dataset.id = a.id;
        b.style.cssText = 'padding:4px 8px;border-radius:5px;cursor:pointer' + (sel === a ? ';background:#1e3a8a' : '');
        b.addEventListener('click', function () { choose(a); });
        el.appendChild(b);
      });
      if (!list.length) el.innerHTML = '<div style="color:#64748b;padding:8px">Nothing matches.</div>';
    }
    function choose(a) {
      sel = a; fill();
      $('dd-rname').textContent = a.name; $('dd-rshelfname').textContent = a.shelf; $('dd-rabout').textContent = a.about;
      look();
      var u = new URL(location.href); u.searchParams.set('a', a.id); u.searchParams.set('zone', zone); history.replaceState(null, '', u);
    }
    function playLink() {
      var a = $('dd-rplay');
      if (!sel || !sel.only) { a.style.opacity = 0.35; a.style.pointerEvents = 'none'; a.title = 'Nothing builds a dungeon of only this'; a.removeAttribute('href'); return; }
      a.style.opacity = 1; a.style.pointerEvents = ''; a.title = '';
      a.href = '/review/play?only=' + encodeURIComponent(sel.only.join(',')) + (sel.keep ? '&keep=' + sel.keep : '') +
               '&zone=' + (zone === 'all' ? 'none' : zone) + ($('dd-rgod').checked ? '&god' : '');
    }
    // the stage, or one for each zone
    function look() {
      var st = $('dd-rstage'); st.innerHTML = ''; stages = [];
      playLink();
      if (!sel) return;
      var zs = zone === 'all' ? [null].concat(ZONES.map(function (z, i) { return i; })) : [zone === 'none' ? null : +zone];
      var grid = document.createElement('div');
      grid.style.cssText = zs.length > 1 ? 'display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:8px' : 'height:100%';
      st.appendChild(grid);
      zs.forEach(function (z) {
        var cell = document.createElement('div'), c = document.createElement('canvas');
        cell.style.cssText = zs.length > 1 ? 'background:#000;border-radius:6px;overflow:hidden' : 'height:100%;min-height:240px';
        c.style.cssText = 'display:block;width:100%;' + (zs.length > 1 ? 'aspect-ratio:16/10' : 'height:100%');
        if (zs.length > 1) { var cap = document.createElement('div'); cap.textContent = z == null ? 'No zone' : ZONES[z].name; cap.style.cssText = 'padding:3px 8px;color:#94a3b8;font-size:12px'; cell.appendChild(cap); }
        cell.appendChild(c); grid.appendChild(cell);
        var s = sel.make();
        var lv = RULES.level({ items: s.items, pits: s.pits, arrows: s.arrows, slopes: s.slopes || [], pace: 1 });
        stages.push({ c: c, z: z, L: lv, a: sel });
      });
    }
    // one stage, drawn by the game's own code: the game's level, run and zones are swapped for the stage's for a moment
    function stageDraw(sg, t) {
      var c = sg.c, d = window.devicePixelRatio || 1, cw = Math.round(c.clientWidth * d), ch = Math.round(c.clientHeight * d);
      if (!cw || !ch) return;
      if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
      var keep = { ctx: ctx, L: L, R: R, Z: ZPLAN, ZN: ZN, ZT: ZT, boxes: devBoxes };
      var g = c.getContext('2d');
      ctx = g; L = sg.L; R = { t: t, f: 0, s: null }; devBoxes = [];
      ZPLAN = sg.z == null ? null : [sg.z, sg.z, sg.z, sg.z];
      var k;
      if (ZPLAN) { ZN = zoneAt(ZPLAN, X, E.PX, E.RUN); var zp = zonePalette(ZN); for (k in zp) P[k] = zp[k]; ZT = zoneTorch(ZN); }
      else { for (k in P0) P[k] = P0[k]; ZN = null; ZT = { main: P.torch.main, core: P.torch.core, glow: P.glow }; }
      var w = sg.L.items.reduce(function (m, o) { return Math.max(m, (o.w || 0)); }, 0), span = sg.a.span;
      var sc = X - span, vw = 2 * span + Math.min(w, 200), vh = 420, top = GROUND + 70 - vh;
      if (sg.a.wide != null) { sc = X - 250; vw = sg.a.wide + 500; vh = Math.max(420, vw * 0.45); top = GROUND + 70 - vh; }   // a builder chunk, all of it
      var s = Math.min(cw / vw, ch / vh);
      try {
        g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, cw, ch);
        g.translate((cw - vw * s) / 2, (ch - vh * s) / 2); g.scale(s, s); g.translate(0, -top);
        g.save(); g.beginPath(); g.rect(0, top, vw, vh); g.clip();
        g.save(); g.translate(0, -OFF); sky(sc); g.restore();
        background(sc); zoneLayer(sc); floor(sc); things(sc);
        if (showHero) figure(HERO, 'idle', 70, GROUND, {});
        if (showBox) devDraw(sc);
        g.restore();
      } catch (err) { console.error('review stage', sg.a.name, err); }
      ctx = keep.ctx; L = keep.L; R = keep.R; ZPLAN = keep.Z; ZN = keep.ZN; ZT = keep.ZT; devBoxes = keep.boxes;
    }
    function loop(now) {
      var dt = last ? Math.min(0.1, (now - last) / 1000) : 0; last = now;
      elapsed += dt * speed;
      stages.forEach(function (sg) { stageDraw(sg, sg.a.loop ? elapsed % sg.a.loop : elapsed); });
      requestAnimationFrame(loop);
    }

    $('dd-rq').addEventListener('input', fill);
    $('dd-rshelf').addEventListener('change', fill);
    $('dd-rzone').addEventListener('change', function (e) { zone = e.target.value; if (sel) choose(sel); });
    $('dd-rbox').addEventListener('change', function (e) { showBox = e.target.checked; });
    $('dd-rhero').addEventListener('change', function (e) { showHero = e.target.checked; });
    $('dd-rgod').addEventListener('change', playLink);
    $('dd-rspeed').addEventListener('input', function (e) { speed = +e.target.value / 100; });
    // up and down the list with the arrow keys
    box.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      var list = shown(), i = list.indexOf(sel);
      i = Math.max(0, Math.min(list.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)));
      if (list[i]) { e.preventDefault(); choose(list[i]); var el = $('dd-rlist').querySelector('[data-id="' + list[i].id + '"]'); if (el) el.scrollIntoView({ block: 'nearest' }); }
    });
    fill();
    choose(LIST.filter(function (a) { return a.id === QS.get('a'); })[0] || LIST[0]);
    requestAnimationFrame(loop);
  }

  window.dungeonScene = {
    level: function () { return L; }, palette: P, hero: HERO, state: function () { return { mode: mode, R: R, day: day }; },
    warp: function (t) { if (mode !== 'run') start(); R.f = Math.round(t / DT); R.t = R.f * DT; R.s.inv = 1; }, press: press,
    autopilot: function () {
      start();
      var auto = {};
      (D.path || []).forEach(function (f) { auto[f] = true; });
      R.auto = auto;
      return (D.path || []).length;
    },
    popup: popup, shareText: shareText, tAt: E.tAt, sound: SND, vault: VAULT,
    // n steps of the game at once, without drawing (works in a hidden tab)
    steps: function (n) { for (var i = 0; i < n && (mode === 'run' || mode === 'finale'); i++) tick(); return mode; },
    // the day's four zones (indexes into ZONES), or set them to look at one: dungeonScene.zones([3, 3, 3, 3])
    zones: function (plan) { if (plan) ZPLAN = plan; return ZPLAN; },
    // run the clock n times as fast (for testing a whole run)
    fast: function (n) { speedUp = n || 1; },
    // clear the words on the screen and the dev boxes and stop the clock (for a clean screenshot; steps() still runs)
    quiet: function () { flashes.length = 0; parts.length = 0; devShow = false; devPaused = true; }
  };
  /*END DEV*/
  }
})();
