/*
 * Zones: a dungeon is four stretches, each in a look of its own (the light, the torches, what drifts in the air, what flies
 * and what walks). They are only drawn: the physics, the rules, the solver and the api never see them, and everything is
 * the same size and acts the same in every zone. Four of the ten below are picked by the day's date, in an order the date
 * picks too. Bundled into the page's script by tools/build.mjs, ahead of game.js.
 *   wall: the stone's hue and saturation   grow: what grows on it and along the floor's edge   deco: what is on the wall
 *   tint: the colour laid over the wall (r, g, b, a: kept faint, nothing is hidden)   torch: [flame, core, glow rgb]
 *   fire: which of the fire colours the jets use   fly: what flies   skin: how the walkers look
 *   [colour they lean toward, how far, glow round them, a crown]   air: what drifts [kind, colour]
 *   beast: the zone's own creature, found nowhere else (src/generate.js puts it down, from the day it comes in)
 *   foes: which looks the everyday monsters come in there (indexes into WALKERS, ARCHERS, KNIGHTS, SLIMES in game.js, a look
 *   listed twice comes up twice as often; the ones past the first few are a zone's own;
 *   drawing only: a knight that is a minotaur stays one, as it has no lance)
 *   look: how its pits, fire jets, planks, spike posts... are drawn there (drawing only: each is the same size and acts the same)
 *   (the crumbling bridge takes its planks' look; rope is the swinging rope and what crawls down it)
 *
 * The dungeon builder reads which zones a day has (zonePlan) to place each zone's beast, so from then on the list below
 * is part of how a day is built: adding, removing or reordering zones would change days already played. A new zone or
 * beast comes in from a date, like everything else that changes a dungeon (see ZONE_BEASTS in src/generate.js).
 */
var ZONE_EDGES = [0.25, 0.5, 0.75], ZONE_BLEND = 320;     // where each zone ends (share of the run), and how far a change reaches
var ZONES = [
  { name: 'THE CRYPT', wall: [215, 32], grow: ['#94a3b8', '#e2e8f0'], deco: 'webs',
    tint: [70, 110, 190, 0.13], torch: ['#7dd3fc', '#e0f2fe', [125, 211, 252]], fire: 1, fly: { kind: 'ghost' },
    skin: ['#9db8e8', 0.4, 'rgba(147,197,253,.4)', ''], air: ['fog', 'rgba(186,215,255,.10)'], beast: 'risen',
    look: { pit: 'grave', planks: 'web', spikes: 'railing', rope: 'web' },
    foes: { walker: [0, 1, 3], archer: [1], knight: [0], slime: [1] } },
  { name: 'THE FURNACE', wall: [12, 38], grow: ['#7c2d12', '#fb923c'], deco: 'lava',
    tint: [200, 60, 20, 0.14], torch: ['#fb923c', '#fef3c7', [251, 146, 60]], fire: 0, fly: { kind: 'skull', fire: 0 },
    skin: ['#f97316', 0.35, 'rgba(249,115,22,.45)', 'flame'], air: ['embers', 'rgba(251,146,60,.9)'], beast: 'wyrm',
    look: { pit: 'lava', planks: 'grate', rope: 'chain' },
    foes: { walker: [0, 2], archer: [0], knight: [1], slime: [3] } },
  { name: 'THE MIRE', wall: [95, 34], grow: ['#4d7c0f', '#a3e635'], deco: 'slime',
    tint: [60, 140, 40, 0.14], torch: ['#84cc15', '#ecfccb', [132, 204, 22]], fire: 2,
    fly: { kind: 'bat', wing: '#4d7c0f', edge: '#bef264', body: '#365314', halo: 'rgba(163,230,53,.4)', drip: '#a3e635' },
    skin: ['#65a30d', 0.45, 'rgba(132,204,22,.25)', 'drip'], air: ['spores', 'rgba(190,242,100,.8)'], beast: 'lurker',
    look: { pit: 'goo', jet: 'flower', planks: 'log', rope: 'vine' },
    foes: { walker: [1, 2], archer: [0], knight: [0], slime: [0] } },
  { name: 'THE VOID', wall: [268, 40], grow: ['#6d28d9', '#c4b5fd'], deco: 'runes',
    tint: [90, 40, 170, 0.16], torch: ['#a855f7', '#f3e8ff', [168, 85, 247]], fire: 3, fly: { kind: 'wisp' },
    skin: ['#7c3aed', 0.4, 'rgba(167,139,250,.35)', ''], air: ['stars', 'rgba(233,213,255,.9)'], beast: 'stalker',
    foes: { walker: [5, 0, 5, 1], archer: [2], knight: [0], slime: [2] } },
  { name: 'THE FROSTVAULT', wall: [198, 38], grow: ['#bae6fd', '#ffffff'], deco: 'icicles',
    tint: [120, 200, 240, 0.12], torch: ['#67e8f9', '#ecfeff', [103, 232, 249]], fire: 1,
    fly: { kind: 'frostbat', wing: '#7dd3fc', edge: '#f0f9ff', body: '#0e7490', halo: 'rgba(125,211,252,.45)' },
    skin: ['#bae6fd', 0.45, 'rgba(125,211,252,.35)', 'frost'], air: ['snow', 'rgba(240,249,255,.9)'], beast: 'thrall',
    look: { pit: 'crevasse', jet: 'spire', planks: 'iceslab', spikes: 'stalagmite', rope: 'frozen' },
    foes: { walker: [0, 1, 2], archer: [1], knight: [0], slime: [1] } },
  { name: 'THE SUNKEN HALL', wall: [178, 40], grow: ['#0f766e', '#5eead4'], deco: 'water',
    tint: [20, 130, 140, 0.15], torch: ['#2dd4bf', '#ccfbf1', [45, 212, 191]], fire: 2,
    fly: { kind: 'bat', wing: '#0f766e', edge: '#99f6e4', body: '#134e4a', halo: 'rgba(45,212,191,.4)', drip: '#5eead4' },
    skin: ['#5eead4', 0.4, 'rgba(45,212,191,.3)', 'drip'], air: ['bubbles', 'rgba(204,251,241,.7)'], beast: 'eel',
    look: { pit: 'flooded', jet: 'steam', rope: 'kelp' },
    foes: { walker: [4, 1, 4, 0], archer: [1], knight: [0], slime: [0, 1] } },
  { name: 'THE BONE PIT', wall: [40, 18], grow: ['#a8a29e', '#e7e5e4'], deco: 'bones',
    tint: [210, 200, 170, 0.10], torch: ['#e7e5e4', '#ffffff', [231, 229, 228]], fire: 1, fly: { kind: 'skull', fire: 1 },
    skin: ['#e7e5e4', 0.5, '', ''], air: ['dust', 'rgba(231,229,228,.7)'], beast: 'roller',
    look: { pit: 'skulls', spikes: 'ribs', rope: 'spine' },
    foes: { walker: [0], archer: [1], knight: [0] } },
  { name: 'THE ASHEN KEEP', wall: [20, 10], grow: ['#44403c', '#f97316'], deco: 'soot',
    tint: [90, 80, 80, 0.16], torch: ['#f87171', '#fee2e2', [248, 113, 113]], fire: 0,
    fly: { kind: 'bat', wing: '#57534e', edge: '#d6d3d1', body: '#292524', halo: 'rgba(248,113,113,.3)' },
    skin: ['#57534e', 0.5, 'rgba(249,115,22,.2)', ''], air: ['ash', 'rgba(168,162,158,.8)'], beast: 'golem',
    look: { pit: 'ashpit', planks: 'charred', rope: 'sooty' },
    foes: { walker: [6, 2, 6, 1], archer: [0], knight: [0] } },
  { name: 'THE GILDED VAULT', wall: [42, 36], grow: ['#a16207', '#fde047'], deco: 'gilt',
    tint: [220, 170, 40, 0.12], torch: ['#fbbf24', '#fef3c7', [251, 191, 36]], fire: 0,
    fly: { kind: 'bat', wing: '#b45309', edge: '#fde68a', body: '#78350f', halo: 'rgba(251,191,36,.45)' },
    skin: ['#fbbf24', 0.4, 'rgba(251,191,36,.35)', 'glint'], air: ['glints', 'rgba(253,230,138,.95)'], beast: 'mimic',
    look: { pit: 'hoard', planks: 'gilt', rope: 'gold' },
    foes: { walker: [3, 0], archer: [0], knight: [1] } },
  { name: 'THE BLOOD COURT', wall: [348, 42], grow: ['#7f1d1d', '#ef4444'], deco: 'blood',
    tint: [160, 20, 40, 0.15], torch: ['#f43f5e', '#ffe4e6', [244, 63, 94]], fire: 0,
    fly: { kind: 'bat', wing: '#9f1239', edge: '#fecdd3', body: '#4c0519', halo: 'rgba(244,63,94,.4)', drip: '#fb7185' },
    skin: ['#be123c', 0.4, 'rgba(244,63,94,.3)', 'drip'], air: ['drips', 'rgba(220,38,38,.85)'], beast: 'vampire',
    look: { pit: 'blood', spikes: 'roses', rope: 'briar' },
    foes: { walker: [1, 0], archer: [2], knight: [1], slime: [4] } }
];

function zoneNoise(i, j) { var v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v); }

// the four zones of a day, as indexes into ZONES, in order: the date picks which and where
function zonePlan(date) {
  function h(s) { var x = 2166136261; for (var i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619) >>> 0; return x; }
  return ZONES.map(function (z, i) { return { i: i, h: h(date + '|zone|' + i) }; })
    .sort(function (a, b) { return a.h - b.h; }).slice(0, 4).map(function (z) { return z.i; });
}

// the zone at x: { a, b, k }, a and b zones and k how far from a to b (0 to 1), which is only between them near an edge
function zoneAt(plan, x, px, run) {
  var i = 0, u = (x - px) / run;
  while (i < 3 && u >= ZONE_EDGES[i]) i++;
  for (var e = 0; e < 3; e++) {
    var d = x - (px + run * ZONE_EDGES[e]);
    if (d > -ZONE_BLEND && d < ZONE_BLEND) {
      var k = (d + ZONE_BLEND) / (2 * ZONE_BLEND);
      return { i: i, a: ZONES[plan[e]], b: ZONES[plan[e + 1]], k: k * k * (3 - 2 * k) };
    }
  }
  return { i: i, a: ZONES[plan[i]], b: ZONES[plan[i]], k: 0 };
}
function zoneOne(at) { return at.k < 0.5 ? at.a : at.b; }               // the zone something at that place belongs to

function zoneMix(c1, c2, k) {                                              // two colours '#rrggbb', k of the way
  function p(c, o) { return parseInt(c.substr(1 + o * 2, 2), 16); }
  var out = '#';
  for (var o = 0; o < 3; o++) { var v = Math.round(p(c1, o) + (p(c2, o) - p(c1, o)) * k); out += (v < 16 ? '0' : '') + v.toString(16); }
  return out;
}
function zoneTorch(at) {                                                   // the torches' colours here
  var a = at.a.torch, b = at.b.torch, k = at.k, g = [0, 1, 2].map(function (n) { return Math.round(a[2][n] + (b[2][n] - a[2][n]) * k); });
  return { main: zoneMix(a[0], b[0], k), core: zoneMix(a[1], b[1], k), glow: function (al) { return 'rgba(' + g.join(',') + ',' + al + ')'; } };
}
// the stone, the sky and the floor in this zone's colours (the page puts these over the day's own for the frame)
var ZONE_LIGHT = { sky0: 4, sky1: 9, sky2: 15, stoneDark: 12, stone: 22, stoneMid: 30, stoneLight: 40, mortar: 8, floorTop: 46, floor: 26 };
function zonePalette(at) {
  var a = at.a.wall, b = at.b.wall, k = at.k, d = ((b[0] - a[0] + 540) % 360) - 180, h = (a[0] + d * k + 360) % 360, s = a[1] + (b[1] - a[1]) * k, out = {}, key;
  for (key in ZONE_LIGHT) out[key] = 'hsl(' + Math.round(h) + ',' + Math.round(key.indexOf('sky') === 0 ? s * 0.7 : s) + '%,' + ZONE_LIGHT[key] + '%)';
  out.moss = zoneMix(at.a.grow[0], at.b.grow[0], k); out.mossLight = zoneMix(at.a.grow[1], at.b.grow[1], k);
  return out;
}
function zoneTintAt(at) {
  var a = at.a.tint, b = at.b.tint, k = at.k;
  return 'rgba(' + [0, 1, 2].map(function (n) { return Math.round(a[n] + (b[n] - a[n]) * k); }).join(',') + ',' + (a[3] + (b[3] - a[3]) * k).toFixed(3) + ')';
}

// a walker as this zone has it: the same creature, its colours leaning toward the zone's, with a glow and maybe a crown
var zoneSkins = {};
function zoneSkin(spec, z) {
  var key = z.name + '|' + (spec.head || '') + (spec.weapon || '') + (spec.skin || '') + (spec.body || '');
  if (zoneSkins[key]) return zoneSkins[key];
  var s = {}, m;
  for (m in spec) s[m] = spec[m];
  ['skin', 'body', 'tunic', 'legs', 'boots'].forEach(function (f) { if (spec[f] && spec[f].charAt(0) === '#') s[f] = zoneMix(spec[f], z.skin[0], z.skin[1]); });
  s.aura = z.skin[2]; s.crown = z.skin[3];
  return (zoneSkins[key] = s);
}
// the dungeon builder (src/generate.js, on the server) reads the zones too, to put each zone's beast in it
if (typeof module === 'object' && module.exports) module.exports = { ZONES: ZONES, zonePlan: zonePlan, zoneAt: zoneAt };
