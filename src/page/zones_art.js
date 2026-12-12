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
    else if (kind === 'fireflies') {
      // slow wandering sparks that blink on and off, a soft glow round each
      y = top + 0.25 * h + v * 0.6 * h + Math.sin(t * 0.7 + i * 1.7) * 18; var on = Math.max(0, Math.sin(t * 1.3 + i * 2.1));
      var fx = a + (u * w + Math.sin(t * 0.5 + i) * 30 + w) % w;
      ctx.globalAlpha = alpha * on * 0.35; ctx.beginPath(); ctx.arc(fx, y, 6, 0, 6.283); ctx.fill();
      ctx.globalAlpha = alpha * on; ctx.fillRect(fx - 1.2, y - 1.2, 2.4, 2.4);
    } else if (kind === 'steam') {
      // puffs rising and spreading, fading out as they go
      if (i % 3) continue;
      var sp = (t * (0.18 + 0.1 * s) + v) % 1; y = bottom - sp * h;
      ctx.globalAlpha = alpha * 0.55 * Math.sin(sp * Math.PI); ctx.beginPath(); ctx.arc(x, y, 10 + sp * 34, 0, 6.283); ctx.fill();
    } else if (kind === 'motes') {
      // glowing spores hanging in the air, pulsing, drifting up very slowly
      y = bottom - (t * (3 + 4 * s) + v * h) % h; ctx.globalAlpha = alpha * (0.35 + 0.45 * Math.sin(t * 1.1 + i));
      ctx.beginPath(); ctx.arc(x + Math.sin(t * 0.4 + i) * 10, y, r + 1.2, 0, 6.283); ctx.fill();
    } else if (kind === 'rain') {
      // rain slanting past, fast
      y = top + (t * (420 + 160 * s) + v * h) % h; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 5, y + 16); ctx.stroke();
    } else if (kind === 'sand') {
      // sand pouring from cracks in the ceiling, in thin falls, and grains blowing along
      if (i % 6 === 0) { var sx = a + u * w; ctx.globalAlpha = alpha * 0.45; ctx.fillRect(sx, top, 2 + 2 * s, h * (0.4 + 0.5 * v)); }
      y = top + v * h; ctx.globalAlpha = alpha * 0.7; ctx.fillRect(a + (u * w + t * (40 + 30 * s)) % w, y + Math.sin(t + i) * 6, 1.6, 1.6);
    } else if (kind === 'prisms') {
      // glints of rainbow light, each a small cross that flares and fades
      y = top + v * h; var pg = Math.max(0, Math.sin(t * 1.2 + i * 2.7));
      ctx.globalAlpha = alpha * pg; ctx.fillStyle = 'hsl(' + Math.round((i * 47 + t * 40) % 360) + ',90%,80%)';
      ctx.fillRect(a + u * w - 4 * pg, y, 8 * pg, 1.4); ctx.fillRect(a + u * w, y - 4 * pg, 1.4, 8 * pg);
    }
  }
  // the Storm Spire: now and then the lightning lights the whole hall for a moment (not with reduced motion)
  if (kind === 'rain' && !calm) {
    var fl = (clock % 7.3) / 7.3, flash = fl < 0.012 ? 1 : fl > 0.02 && fl < 0.028 ? 0.6 : 0;
    if (flash) { ctx.globalAlpha = alpha * 0.22 * flash; ctx.fillStyle = '#e0f2fe'; ctx.fillRect(a, top, w, h); }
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
  } else if (kind === 'vines') {
    // ivy hanging down the broken walls, its leaves, and a fallen column here and there
    ctx.strokeStyle = 'rgba(77,124,15,.8)'; ctx.lineWidth = 3;
    each(70, function (i, x, u, v) {
      if (u < 0.3) return;
      var len = 60 + v * 190, sw = Math.sin(t * 0.6 + i) * 4;
      ctx.beginPath(); ctx.moveTo(x, top); ctx.quadraticCurveTo(x + 14 + sw, top + len / 2, x + sw, top + len); ctx.stroke();
      ctx.fillStyle = 'rgba(132,204,22,.8)';
      for (var lf = 18; lf < len; lf += 22) { var lx = x + Math.sin(lf * 0.08) * 8 + sw * lf / len; ctx.beginPath(); ctx.ellipse(lx + (lf % 44 ? 5 : -5), top + lf, 6, 3, lf % 44 ? 0.6 : -0.6, 0, 6.283); ctx.fill(); }
    });
    ctx.fillStyle = 'rgba(214,211,209,.18)';
    each(420, function (i, x, u) { var cx = x + 60, h = 120 + u * 60; ctx.fillRect(cx, g - h, 34, h); ctx.fillRect(cx - 6, g - h - 10, 46, 10); ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(cx + 8, g - h, 3, h); ctx.fillRect(cx + 22, g - h, 3, h); ctx.fillStyle = 'rgba(214,211,209,.18)'; });
  } else if (kind === 'gears') {
    // big brass gears turning on the walls, meshed in pairs, and a pipe along the top
    function gear(cx, cy, r, n, an) {
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(an);
      ctx.fillStyle = 'rgba(180,83,9,.55)'; ctx.beginPath();
      for (var q = 0; q < n * 2; q++) { var rr = q % 2 ? r : r + 7, a2 = q * Math.PI / n; ctx.lineTo(Math.cos(a2) * rr, Math.sin(a2) * rr); }
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.beginPath(); ctx.arc(0, 0, r * 0.45, 0, 6.283); ctx.fill();
      ctx.fillStyle = 'rgba(251,191,36,.7)'; ctx.beginPath(); ctx.arc(0, 0, 4, 0, 6.283); ctx.fill();
      ctx.restore();
    }
    each(340, function (i, x, u) { var cy = top + 80 + u * 90; gear(x, cy, 34, 12, t * 0.6); gear(x + 58, cy + 30, 20, 8, -t * 0.6 * 34 / 20 + 0.2); });
    ctx.fillStyle = 'rgba(146,64,14,.65)'; ctx.fillRect(a, top + 26, b - a, 9);
    ctx.fillStyle = 'rgba(251,191,36,.5)'; each(160, function (i, x) { ctx.fillRect(x, top + 23, 8, 15); });
  } else if (kind === 'glowcaps') {
    // glowing mushrooms in clumps along the foot of the wall and on ledges up it, breathing light
    each(90, function (i, x, u, v) {
      var y = u < 0.55 ? g : top + 70 + v * (g - top - 160), n = 2 + Math.floor(u * 3), p = 0.55 + 0.45 * Math.sin(t * 1.3 + i);
      for (var m = 0; m < n; m++) {
        var mx = x + m * 11, mh = 10 + zoneNoise(i, 40 + m) * 16, mr = 6 + zoneNoise(i, 50 + m) * 6, pink = (i + m) % 3 === 0;
        ctx.fillStyle = 'rgba(226,232,240,.35)'; ctx.fillRect(mx - 1.5, y - mh, 3, mh);
        ctx.globalAlpha = alpha * 0.35 * p; ctx.fillStyle = pink ? '#f0abfc' : '#67e8f9'; ctx.beginPath(); ctx.arc(mx, y - mh, mr * 2, 0, 6.283); ctx.fill();
        ctx.globalAlpha = alpha * (0.6 + 0.4 * p); ctx.beginPath(); ctx.arc(mx, y - mh, mr, Math.PI, 0); ctx.fill();
        ctx.globalAlpha = alpha;
      }
    });
  } else if (kind === 'windows') {
    // tall arched windows onto the storm, rain on the glass, and the lightning lighting them up
    var lit = calm ? 0 : Math.max(0, 1 - ((clock % 7.3) / 7.3) * 40);
    each(300, function (i, x) {
      var wx = x + 60, wy = top + 40, ww = 54, wh = 150;
      ctx.fillStyle = 'rgba(15,23,42,.85)'; ctx.beginPath(); ctx.moveTo(wx, wy + wh); ctx.lineTo(wx, wy + ww / 2); ctx.arc(wx + ww / 2, wy + ww / 2, ww / 2, Math.PI, 0); ctx.lineTo(wx + ww, wy + wh); ctx.closePath(); ctx.fill();
      if (lit) { ctx.fillStyle = 'rgba(224,242,254,' + (0.75 * lit) + ')'; ctx.fill(); }
      ctx.strokeStyle = 'rgba(100,116,139,.9)'; ctx.lineWidth = 3; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(wx + ww / 2, wy); ctx.lineTo(wx + ww / 2, wy + wh); ctx.moveTo(wx, wy + 80); ctx.lineTo(wx + ww, wy + 80); ctx.lineWidth = 2; ctx.stroke();
      ctx.strokeStyle = 'rgba(186,230,253,.5)'; ctx.lineWidth = 1;
      for (var rd = 0; rd < 5; rd++) { var ry = wy + 30 + ((t * 120 + rd * 31 + i * 17) % (wh - 34)); ctx.beginPath(); ctx.moveTo(wx + 6 + rd * 10, ry); ctx.lineTo(wx + 4 + rd * 10, ry + 8); ctx.stroke(); }
    });
  } else if (kind === 'glyphs') {
    // carved bands of glyphs along the walls, and a pharaoh's face now and then
    ctx.fillStyle = 'rgba(120,53,15,.45)'; ctx.fillRect(a, top + 60, b - a, 34); ctx.fillRect(a, g - 90, b - a, 22);
    ctx.fillStyle = 'rgba(253,230,138,.55)';
    each(30, function (i, x, u) {
      var y = top + 66, k = Math.floor(u * 5);
      if (k === 0) { ctx.beginPath(); ctx.arc(x + 10, y + 8, 6, 0, 6.283); ctx.fill(); ctx.fillRect(x + 8, y + 14, 4, 10); }
      else if (k === 1) { ctx.fillRect(x + 2, y + 2, 16, 4); ctx.fillRect(x + 8, y + 6, 4, 16); }
      else if (k === 2) { ctx.beginPath(); ctx.ellipse(x + 10, y + 12, 9, 5, 0, 0, 6.283); ctx.fill(); ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(x + 8, y + 10, 4, 4); ctx.fillStyle = 'rgba(253,230,138,.55)'; }
      else if (k === 3) { ctx.beginPath(); ctx.moveTo(x + 2, y + 22); ctx.lineTo(x + 10, y + 2); ctx.lineTo(x + 18, y + 22); ctx.fill(); }
      else { ctx.fillRect(x + 2, y + 4, 4, 18); ctx.fillRect(x + 8, y + 4, 4, 18); ctx.fillRect(x + 14, y + 4, 4, 18); }
    });
    each(460, function (i, x) {
      var cx = x + 100, cy = top + 160;
      ctx.fillStyle = 'rgba(30,64,175,.35)'; ctx.beginPath(); ctx.moveTo(cx - 34, cy - 30); ctx.lineTo(cx + 34, cy - 30); ctx.lineTo(cx + 40, cy + 50); ctx.lineTo(cx - 40, cy + 50); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(253,230,138,.4)'; ctx.fillRect(cx - 18, cy - 22, 36, 50);
      ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(cx - 12, cy - 8, 8, 4); ctx.fillRect(cx + 4, cy - 8, 8, 4); ctx.fillRect(cx - 4, cy + 14, 8, 3);
    });
  } else if (kind === 'crystals') {
    // clusters of crystals growing out of the walls and the floor's edge, glowing, a sparkle running over them
    function cluster(cx, cy, s2, hue, up) {
      for (var q = -2; q <= 2; q++) {
        var hh = (26 + (2 - Math.abs(q)) * 16) * s2, ww = 9 * s2, an = q * 0.28;
        ctx.save(); ctx.translate(cx + q * 8 * s2, cy); ctx.rotate(up ? an : Math.PI + an);
        ctx.fillStyle = 'hsla(' + hue + ',85%,72%,.55)'; ctx.beginPath(); ctx.moveTo(-ww / 2, 0); ctx.lineTo(-ww / 2, -hh * 0.75); ctx.lineTo(0, -hh); ctx.lineTo(ww / 2, -hh * 0.75); ctx.lineTo(ww / 2, 0); ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.fillRect(-ww / 2 + 1, -hh * 0.72, 2, hh * 0.6);
        ctx.restore();
      }
    }
    each(240, function (i, x, u, v) { cluster(x, g, 0.8 + u * 0.5, 230 + Math.round(v * 60), true); });
    each(330, function (i, x, u, v) { cluster(x + 120, top, 0.7 + u * 0.4, 190 + Math.round(v * 80), false); });
    each(200, function (i, x, u, v) { var sp = Math.max(0, Math.sin(t * 1.6 + i * 3)); ctx.fillStyle = 'rgba(255,255,255,' + sp + ')'; var sy = top + 90 + v * (g - top - 180); ctx.fillRect(x - 5 * sp, sy, 10 * sp, 1.5); ctx.fillRect(x, sy - 5 * sp, 1.5, 10 * sp); });
  } else if (kind === 'blood') {
    each(70, function (i, x, u, v) { if (u < 0.35) return; var len = 40 + v * 170; ctx.fillStyle = 'rgba(153,27,27,.7)'; ctx.fillRect(x, top, 5 + u * 4, len); ctx.beginPath(); ctx.arc(x + 3, top + len, 5.5, 0, 6.283); ctx.fill(); });
    ctx.fillStyle = 'rgba(127,29,29,.35)';
    each(260, function (i, x, u, v) { ctx.beginPath(); ctx.ellipse(x, 140 + v * (g - 240), 26 + u * 30, 12 + u * 10, 0, 0, 6.283); ctx.fill(); });
  }
  ctx.restore();
}
