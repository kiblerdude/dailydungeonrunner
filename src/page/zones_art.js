/*
 * Zones, the drawing of them (see zones.js): what drifts in a zone's air, and what is on its walls. Behind everything that
 * can hurt: nothing here is ever drawn over an obstacle. Bundled into the page's script after zones.js, ahead of game.js.
 */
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

// what is on a zone's walls, between y = top and the floor at g; wo is how far the wall has scrolled, so it moves with the bricks
function zoneDeco(ctx, kind, alpha, clock, a, b, wo, top, g, calm) {
  var t = calm ? 0 : clock;
  function each(S, f) { var i0 = Math.floor((a + wo) / S) - 1, n = Math.ceil((b - a) / S) + 3; for (var i = i0; i < i0 + n; i++) f(i, i * S - wo, zoneNoise(i, 11), zoneNoise(i, 12), zoneNoise(i, 13)); }
  ctx.save(); ctx.globalAlpha = alpha;
  if (kind === 'icicles') {
    ctx.fillStyle = 'rgba(224,242,254,.9)';
    each(46, function (i, x, u, v) { var h = 14 + u * 44; ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x + 10, top); ctx.lineTo(x + 5, top + h); ctx.fill(); });
    ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 1.2;
    each(170, function (i, x, u, v) { var y = top + 60 + v * (g - top - 120), r = 7 + u * 8; for (var q = 0; q < 3; q++) { var an = q * 1.047; ctx.beginPath(); ctx.moveTo(x + Math.cos(an) * r, y + Math.sin(an) * r); ctx.lineTo(x - Math.cos(an) * r, y - Math.sin(an) * r); ctx.stroke(); } });
  } else if (kind === 'lava') {
    each(230, function (i, x, u, v) {
      var y = top + 40 + u * 130, pulse = 0.6 + 0.4 * Math.sin(t * 2 + i), px = x, py = y;
      ctx.beginPath(); ctx.moveTo(px, py);
      for (var s = 0; s < 6; s++) { px += (zoneNoise(i, 20 + s) - 0.5) * 50; py += 28 + zoneNoise(i, 30 + s) * 24; ctx.lineTo(px, Math.min(py, g - 4)); }
      ctx.strokeStyle = 'rgba(249,115,22,' + 0.25 * pulse + ')'; ctx.lineWidth = 9; ctx.stroke();
      ctx.strokeStyle = 'rgba(253,186,116,' + pulse + ')'; ctx.lineWidth = 2.4; ctx.stroke();
    });
  } else if (kind === 'slime') {
    each(64, function (i, x, u, v) { if (u < 0.4) return; var len = 30 + v * 150; ctx.fillStyle = 'rgba(132,204,22,.55)'; ctx.fillRect(x, top, 5, len); ctx.beginPath(); ctx.arc(x + 2.5, top + len, 4.5, 0, 6.283); ctx.fill(); });
  } else if (kind === 'runes') {
    ctx.lineWidth = 1.6;
    each(300, function (i, x, u, v) {
      var y = top + 60 + u * 150, p = 0.45 + 0.55 * Math.abs(Math.sin(t * 0.9 + i * 2)); ctx.strokeStyle = 'rgba(196,181,253,' + p + ')';
      ctx.beginPath(); ctx.arc(x, y, 22, 0, 6.283); ctx.moveTo(x - 10, y + 8); ctx.lineTo(x, y - 12); ctx.lineTo(x + 10, y + 8); ctx.lineTo(x - 12, y - 3); ctx.lineTo(x + 12, y - 3); ctx.closePath(); ctx.stroke();
    });
  } else if (kind === 'webs') {
    ctx.strokeStyle = 'rgba(226,232,240,.5)'; ctx.lineWidth = 1;
    each(380, function (i, x, u) {
      for (var q = 0; q < 5; q++) { var an = 0.2 + q * 0.3; ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x + Math.cos(an) * 90, top + Math.sin(an) * 90); ctx.stroke(); }
      for (var r = 30; r <= 90; r += 30) { ctx.beginPath(); ctx.arc(x, top, r, 0.2, 1.4); ctx.stroke(); }
    });
    each(520, function (i, x, u) {                                       // a niche with a skull in it
      ctx.fillStyle = '#05070c'; ctx.fillRect(x + 100, 250, 42, 36); ctx.fillStyle = 'rgba(226,232,240,.8)'; ctx.beginPath(); ctx.arc(x + 121, 266, 9, 0, 6.283); ctx.fill(); ctx.fillRect(x + 116, 270, 10, 8);
      ctx.fillStyle = '#05070c'; ctx.fillRect(x + 116, 263, 3, 4); ctx.fillRect(x + 123, 263, 3, 4);
    });
  } else if (kind === 'water') {
    ctx.fillStyle = 'rgba(45,212,191,.13)'; ctx.beginPath(); ctx.moveTo(a, 215);
    for (var wx = a; wx <= b; wx += 24) ctx.lineTo(wx, 215 + Math.sin((wx + wo) * 0.03 + t * 1.5) * 4);
    ctx.lineTo(b, g); ctx.lineTo(a, g); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(94,234,212,.8)'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
    each(150, function (i, x, u, v) { var h = 50 + v * 80, sway = Math.sin(t * 1.4 + i) * 7; ctx.beginPath(); ctx.moveTo(x, g); ctx.quadraticCurveTo(x + sway, g - h * 0.5, x + sway * 1.6, g - h); ctx.stroke(); });
  } else if (kind === 'bones') {
    ctx.fillStyle = 'rgba(231,229,228,.6)';
    each(210, function (i, x, u, v) { var y = top + 70 + v * (g - top - 150); ctx.beginPath(); ctx.arc(x, y, 14, 0, 6.283); ctx.fill(); ctx.fillRect(x - 8, y + 10, 16, 9); ctx.fillStyle = 'rgba(0,0,0,.7)'; ctx.fillRect(x - 7, y - 4, 5, 6); ctx.fillRect(x + 2, y - 4, 5, 6); ctx.fillStyle = 'rgba(231,229,228,.6)'; });
    ctx.strokeStyle = 'rgba(231,229,228,.45)'; ctx.lineWidth = 3;
    each(330, function (i, x, u, v) { var y = top + 40 + u * 120; for (var q = 0; q < 4; q++) { ctx.beginPath(); ctx.arc(x + 40, y + q * 16, 28, 3.4, 5.9); ctx.stroke(); } });
  } else if (kind === 'soot') {
    each(90, function (i, x, u, v) { var len = 40 + v * 140, gr = ctx.createLinearGradient(0, top, 0, top + len); gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = gr; ctx.fillRect(x, top, 8 + u * 14, len); });
    ctx.fillStyle = 'rgba(251,146,60,.9)';
    each(140, function (i, x, u, v) { ctx.globalAlpha = alpha * Math.max(0, Math.sin(t * 2.2 + i * 5)); ctx.fillRect(x, top + 90 + u * (g - top - 150), 2.4, 2.4); });
  } else if (kind === 'gilt') {
    ctx.fillStyle = 'rgba(251,191,36,.7)'; ctx.fillRect(a, 104, b - a, 3); ctx.fillRect(a, g - 74, b - a, 3);
    each(110, function (i, x) { [106, g - 72].forEach(function (y) { ctx.beginPath(); ctx.moveTo(x, y - 8); ctx.lineTo(x + 8, y); ctx.lineTo(x, y + 8); ctx.lineTo(x - 8, y); ctx.closePath(); ctx.fill(); }); });
  } else if (kind === 'blood') {
    each(70, function (i, x, u, v) { if (u < 0.35) return; var len = 40 + v * 170; ctx.fillStyle = 'rgba(153,27,27,.7)'; ctx.fillRect(x, top, 5 + u * 4, len); ctx.beginPath(); ctx.arc(x + 3, top + len, 5.5, 0, 6.283); ctx.fill(); });
    ctx.fillStyle = 'rgba(127,29,29,.35)';
    each(260, function (i, x, u, v) { ctx.beginPath(); ctx.ellipse(x, 140 + v * (g - 240), 26 + u * 30, 12 + u * 10, 0, 0, 6.283); ctx.fill(); });
  }
  ctx.restore();
}
