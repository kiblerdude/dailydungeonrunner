/*
 * Zones: a dungeon is four stretches, each in a look of its own (the light, the torches, what drifts in the air, what flies
 * and what walks). They are only drawn: the physics, the rules, the solver and the api never see them, and everything is
 * the same size and acts the same in every zone. Four of the ten below are picked by the day's date, in an order the date
 * picks too. Bundled into the page's script by tools/build.mjs, ahead of game.js.
 *   tint: the colour laid over the wall (r, g, b, a: kept faint, nothing is hidden)   torch: [flame, core, glow rgb]
 *   fire: which of the fire colours the jets use   fly: what flies   skin: how the walkers look
 *   [colour they lean toward, how far, glow round them, a crown]   air: what drifts [kind, colour]
 */
var ZONE_EDGES = [0.25, 0.5, 0.75], ZONE_BLEND = 320;     // where each zone ends (share of the run), and how far a change reaches
var ZONES = [
  { name: 'THE CRYPT', tint: [70, 110, 190, 0.13], torch: ['#7dd3fc', '#e0f2fe', [125, 211, 252]], fire: 1, fly: { kind: 'ghost' },
    skin: ['#9db8e8', 0.4, 'rgba(147,197,253,.4)', ''], air: ['fog', 'rgba(186,215,255,.10)'] },
  { name: 'THE FURNACE', tint: [200, 60, 20, 0.14], torch: ['#fb923c', '#fef3c7', [251, 146, 60]], fire: 0, fly: { kind: 'skull', fire: 0 },
    skin: ['#f97316', 0.35, 'rgba(249,115,22,.45)', 'flame'], air: ['embers', 'rgba(251,146,60,.9)'] },
  { name: 'THE MIRE', tint: [60, 140, 40, 0.14], torch: ['#84cc15', '#ecfccb', [132, 204, 22]], fire: 2,
    fly: { kind: 'bat', wing: '#4d7c0f', edge: '#bef264', body: '#365314', halo: 'rgba(163,230,53,.4)', drip: '#a3e635' },
    skin: ['#65a30d', 0.45, 'rgba(132,204,22,.25)', 'drip'], air: ['spores', 'rgba(190,242,100,.8)'] },
  { name: 'THE VOID', tint: [90, 40, 170, 0.16], torch: ['#a855f7', '#f3e8ff', [168, 85, 247]], fire: 3, fly: { kind: 'bat' },
    skin: ['#7c3aed', 0.4, 'rgba(167,139,250,.35)', ''], air: ['stars', 'rgba(233,213,255,.9)'] },
  { name: 'THE FROSTVAULT', tint: [120, 200, 240, 0.12], torch: ['#67e8f9', '#ecfeff', [103, 232, 249]], fire: 1,
    fly: { kind: 'bat', wing: '#7dd3fc', edge: '#f0f9ff', body: '#0e7490', halo: 'rgba(125,211,252,.45)' },
    skin: ['#bae6fd', 0.45, 'rgba(125,211,252,.35)', 'frost'], air: ['snow', 'rgba(240,249,255,.9)'] },
  { name: 'THE SUNKEN HALL', tint: [20, 130, 140, 0.15], torch: ['#2dd4bf', '#ccfbf1', [45, 212, 191]], fire: 2,
    fly: { kind: 'bat', wing: '#0f766e', edge: '#99f6e4', body: '#134e4a', halo: 'rgba(45,212,191,.4)', drip: '#5eead4' },
    skin: ['#5eead4', 0.4, 'rgba(45,212,191,.3)', 'drip'], air: ['bubbles', 'rgba(204,251,241,.7)'] },
  { name: 'THE BONE PIT', tint: [210, 200, 170, 0.10], torch: ['#e7e5e4', '#ffffff', [231, 229, 228]], fire: 1, fly: { kind: 'skull', fire: 1 },
    skin: ['#e7e5e4', 0.5, '', ''], air: ['dust', 'rgba(231,229,228,.7)'] },
  { name: 'THE ASHEN KEEP', tint: [90, 80, 80, 0.16], torch: ['#f87171', '#fee2e2', [248, 113, 113]], fire: 0,
    fly: { kind: 'bat', wing: '#57534e', edge: '#d6d3d1', body: '#292524', halo: 'rgba(248,113,113,.3)' },
    skin: ['#57534e', 0.5, 'rgba(249,115,22,.2)', ''], air: ['ash', 'rgba(168,162,158,.8)'] },
  { name: 'THE GILDED VAULT', tint: [220, 170, 40, 0.12], torch: ['#fbbf24', '#fef3c7', [251, 191, 36]], fire: 0,
    fly: { kind: 'bat', wing: '#b45309', edge: '#fde68a', body: '#78350f', halo: 'rgba(251,191,36,.45)' },
    skin: ['#fbbf24', 0.4, 'rgba(251,191,36,.35)', 'glint'], air: ['glints', 'rgba(253,230,138,.95)'] },
  { name: 'THE BLOOD COURT', tint: [160, 20, 40, 0.15], torch: ['#f43f5e', '#ffe4e6', [244, 63, 94]], fire: 0,
    fly: { kind: 'bat', wing: '#9f1239', edge: '#fecdd3', body: '#4c0519', halo: 'rgba(244,63,94,.4)', drip: '#fb7185' },
    skin: ['#be123c', 0.4, 'rgba(244,63,94,.3)', 'drip'], air: ['drips', 'rgba(220,38,38,.85)'] }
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

// what drifts in the air of a zone, between x = a and b and y = top and bottom. Nothing is drawn over the obstacles.
function zoneAir(ctx, zone, alpha, clock, a, b, top, bottom, calm) {
  var kind = zone.air[0], w = b - a, h = bottom - top, i, n = kind === 'fog' ? 9 : 30;
  ctx.save(); ctx.fillStyle = ctx.strokeStyle = zone.air[1];
  for (i = 0; i < n; i++) {
    var u = zoneNoise(i, 1), v = zoneNoise(i, 2), s = zoneNoise(i, 3), t = calm ? 0 : clock, x = a + (u * w + t * (8 + 14 * s)) % w, y, r = 1 + 1.8 * s;
    ctx.globalAlpha = alpha;
    if (kind === 'fog') { y = top + 0.3 * h + v * 0.5 * h; ctx.globalAlpha = alpha * 0.7; ctx.beginPath(); ctx.ellipse(x, y, 90 + 90 * s, 22 + 14 * s, 0, 0, 6.283); ctx.fill(); }
    else if (kind === 'embers') { y = bottom - (t * (28 + 50 * s) + v * h) % h; ctx.globalAlpha = alpha * (0.5 + 0.5 * Math.sin(t * 6 + i)); ctx.fillRect(x + Math.sin(t + i) * 8, y, r + 0.6, r + 0.6); }
    else if (kind === 'spores') { y = bottom - (t * (7 + 8 * s) + v * h) % h; ctx.globalAlpha = alpha * (0.4 + 0.4 * Math.sin(t * 1.5 + i)); ctx.beginPath(); ctx.arc(x + Math.sin(t * 0.8 + i) * 14, y, r + 0.8, 0, 6.283); ctx.fill(); }
    else if (kind === 'stars') { y = top + v * h; ctx.globalAlpha = alpha * (0.2 + 0.8 * Math.abs(Math.sin(t * 0.9 + i * 2))); ctx.fillRect(a + u * w, y, r, r); }
    else if (kind === 'snow') { y = top + (t * (22 + 30 * s) + v * h) % h; ctx.beginPath(); ctx.arc(x + Math.sin(t * 0.7 + i) * 12, y, r, 0, 6.283); ctx.fill(); }
    else if (kind === 'bubbles') { y = bottom - (t * (14 + 14 * s) + v * h) % h; ctx.lineWidth = 1; ctx.globalAlpha = alpha * 0.8; ctx.beginPath(); ctx.arc(x + Math.sin(t + i) * 6, y, 2 + 3 * s, 0, 6.283); ctx.stroke(); }
    else if (kind === 'dust') { y = top + v * h + Math.sin(t * 0.4 + i) * 10; ctx.fillRect(x, y, r, r); }
    else if (kind === 'ash') { y = top + (t * (14 + 14 * s) + v * h) % h; ctx.fillRect(x + Math.sin(t * 0.6 + i) * 16, y, r + 1, r * 0.6); }
    else if (kind === 'glints') {
      y = top + v * h; var gl = Math.max(0, Math.sin(t * 1.4 + i * 3)); ctx.globalAlpha = alpha * gl;
      ctx.fillRect(a + u * w - 3 * gl, y, 6 * gl, 1.2); ctx.fillRect(a + u * w, y - 3 * gl, 1.2, 6 * gl);
    } else if (kind === 'drips') { y = top + (t * (90 + 80 * s) + v * h) % h; ctx.fillRect(a + u * w, y, 1.6, 6 + 6 * s); }
  }
  ctx.restore();
}
