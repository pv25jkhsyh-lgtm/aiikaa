(function () {
  'use strict';

  /* ============================================================
     НАСТРОЙКИ. Здесь можно поменять тексты, слова и точки на фото.
     Точки заданы долями фото: [слева направо, сверху вниз].
     ============================================================ */
  var CONFIG = {
    chips: [
      { key: 'eye',  label: 'глаза',  at: [0.365, 0.272] },
      { key: 'lips', label: 'губы',   at: [0.395, 0.500] },
      { key: 'ring', label: 'кулон',  at: [0.565, 0.693] },
      { key: 'hair', label: 'волосы', at: [0.270, 0.065] }
    ],
    replayLabel: 'заново',
    heroAt: [0.440, 0.380],     // где в начале стоит большое слово
    // «Я тебя люблю» на разных языках. weight — как часто слово встречается.
    // Транслитерации приблизительные, их можно править.
    variants: [
      { label: 'латиница',    texts: ['I love you', 'I love you', 'Te amo', 'Ti amo', 'Je t’aime', 'Ich liebe dich', 'Seni seviyorum', 'Kocham cię', 'Anh yêu em'], color: [255, 224, 150], weight: 30 },
      { label: 'кириллица',   texts: ['я тебя люблю', 'я тебя люблю', 'мен сени сүйөм', 'я тебе кохаю'],            color: [255, 150, 205], weight: 16 },
      { label: 'арабский',    texts: ['أحبك'],            color: [185, 160, 255], weight: 6 },
      { label: 'иврит',       texts: ['אני אוהב אותך'],            color: [205, 170, 255], weight: 4 },
      { label: 'греческий',   texts: ['σ’ αγαπώ'],            color: [255, 185, 150], weight: 5 },
      { label: 'грузинский',  texts: ['მიყვარხარ'],            color: [255, 170, 200], weight: 4 },
      { label: 'армянский',   texts: ['սիրում եմ քեզ'],            color: [240, 150, 230], weight: 4 },
      { label: 'деванагари',  texts: ['मैं तुमसे प्यार करता हूँ'],            color: [255, 120, 200], weight: 6 },
      { label: 'тайский',     texts: ['ฉันรักคุณ'],           color: [255, 170, 140], weight: 4 },
      { label: 'катакана',    texts: ['愛してる'],          color: [255, 140, 175], weight: 5 },
      { label: 'хангыль',     texts: ['사랑해'],          color: [200, 160, 255], weight: 5 },
      { label: 'иероглифы',   texts: ['我爱你'],            color: [255, 215, 130], weight: 4 },
      { label: 'тамильский',  texts: ['நான் உன்னை காதலிக்கிறேன்'],             color: [255, 150, 215], weight: 3 },
      { label: 'бенгальский', texts: ['আমি তোমাকে ভালোবাসি'],            color: [230, 160, 255], weight: 3 }
    ],
    focus: 0.4      // насколько затемнять края фото, чтобы лицо было ярче (0–1)
  };

  /* ============================================================
     Константы раскладки. Мир: ширина 1000 единиц.
     ============================================================ */
  var W = 1000, FS = 4.2, PITCH = 4.9, GAP = 2.0, LV = 40, K = 20 / FS;
  var T_ZOOM = 6.4;       // секунд на отдаление камеры
  var ZLIVE = 2.6;        // выше этого зума слова рисуются «вживую»
  var FONT = '"Space Grotesk","Helvetica Neue",Arial,sans-serif';

  var $ = function (id) { return document.getElementById(id); };
  var canvas = $('c'), ctx = canvas.getContext('2d', { alpha: false });
  var reduce = false;
  try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}

  function sstep(a, b, x) { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function clamp(x, a, b) { return Math.min(b, Math.max(a, x)); }
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  /* ============================================================
     Фото: яркость для слов и цвет для «подсветки».
     ============================================================ */
  var mw = 0, mh = 0, lumMap, colMap, Hp = 1232;

  function boxBlur(src, w, h, r) {
    var tmp = new Float32Array(w * h), out = new Float32Array(w * h), x, y, acc, n;
    for (y = 0; y < h; y++) {
      acc = 0; n = 0;
      for (x = -r; x <= r; x++) { acc += src[y * w + clamp(x, 0, w - 1)]; n++; }
      for (x = 0; x < w; x++) {
        tmp[y * w + x] = acc / n;
        acc += src[y * w + clamp(x + r + 1, 0, w - 1)] - src[y * w + clamp(x - r, 0, w - 1)];
      }
    }
    for (x = 0; x < w; x++) {
      acc = 0; n = 0;
      for (y = -r; y <= r; y++) { acc += tmp[clamp(y, 0, h - 1) * w + x]; n++; }
      for (y = 0; y < h; y++) {
        out[y * w + x] = acc / n;
        acc += tmp[clamp(y + r + 1, 0, h - 1) * w + x] - tmp[clamp(y - r, 0, h - 1) * w + x];
      }
    }
    return out;
  }

  function analysePhoto(img) {
    mw = 400; mh = Math.round(400 * img.height / img.width);
    Hp = W * img.height / img.width;
    var c = document.createElement('canvas'); c.width = mw; c.height = mh;
    var g = c.getContext('2d'); g.drawImage(img, 0, 0, mw, mh);
    var px = g.getImageData(0, 0, mw, mh).data, n = mw * mh, i;
    colMap = new Uint8ClampedArray(n * 3);
    var gray = new Float32Array(n);
    for (i = 0; i < n; i++) {
      var r = px[i * 4], gg = px[i * 4 + 1], b = px[i * 4 + 2];
      colMap[i * 3] = r; colMap[i * 3 + 1] = gg; colMap[i * 3 + 2] = b;
      gray[i] = (0.299 * r + 0.587 * gg + 0.114 * b) / 255;
    }
    /* Локальный контраст, чтобы черты лица читались сквозь текст. */
    var blur = boxBlur(gray, mw, mh, 14), lum = new Float32Array(n), x, y;
    for (y = 0; y < mh; y++) {
      for (x = 0; x < mw; x++) {
        i = y * mw + x;
        var v = gray[i] + 0.9 * (gray[i] - blur[i]);
        var dx = x / mw - 0.42, dy = (y / mh - 0.36) * (mh / mw);
        var fall = Math.exp(-(dx * dx + dy * dy) / (2 * 0.36 * 0.36));
        lum[i] = v * ((1 - CONFIG.focus) + CONFIG.focus * fall);
      }
    }
    var sorted = Array.prototype.slice.call(lum).sort(function (a, b) { return a - b; });
    var lo = sorted[Math.floor(n * 0.03)], hi = sorted[Math.floor(n * 0.99)];
    lumMap = new Float32Array(n);
    for (i = 0; i < n; i++) lumMap[i] = Math.pow(clamp((lum[i] - lo) / (hi - lo), 0, 1), 0.9);
  }

  function sampleMap(map, ch, nx, ny, o) {
    var fx = clamp(nx, 0, 1) * (mw - 1), fy = clamp(ny, 0, 1) * (mh - 1);
    var x0 = fx | 0, y0 = fy | 0, x1 = Math.min(x0 + 1, mw - 1), y1 = Math.min(y0 + 1, mh - 1);
    var tx = fx - x0, ty = fy - y0;
    function at(x, y) { return map[(y * mw + x) * ch + o]; }
    return lerp(lerp(at(x0, y0), at(x1, y0), tx), lerp(at(x0, y1), at(x1, y1), tx), ty);
  }

  /* ============================================================
     Раскладка слов по строкам.
     ============================================================ */
  var V = CONFIG.variants, nRows = 0, rowS, rowE;
  var WX, WY, WW, WV, WL, WR, WG, WB, TXT, nWords = 0;
  var heroIdx = 0, heroX = 0, heroY = 0;
  var OVERVIEW_Y = 0;

  function measureAll() {
    var m = document.createElement('canvas').getContext('2d');
    m.font = '600 20px ' + FONT;
    V.forEach(function (v) {
      v.widths = v.texts.map(function (t) { return m.measureText(t).width / 20 * FS; });
    });
  }

  function layout() {
    var rnd = mulberry32(77), total = 0, i;
    V.forEach(function (v) { total += v.weight; });
    function pickVariant() {
      var r = rnd() * total;
      for (var j = 0; j < V.length; j++) { r -= V[j].weight; if (r <= 0) return j; }
      return 0;
    }
    nRows = Math.floor(Hp / PITCH);
    rowS = new Int32Array(nRows); rowE = new Int32Array(nRows);
    var X = [], Y = [], Wd = [], Vv = [], Lv = [], Rr = [], Gg = [], Bb = [], T = [];
    for (var r = 0; r < nRows; r++) {
      var y = (r + 0.5) * PITCH, x = -rnd() * 18;
      rowS[r] = X.length;
      while (x < W) {
        var vi = pickVariant(), ti = (rnd() * V[vi].texts.length) | 0, w = V[vi].widths[ti], cx = x + w / 2;
        if (cx > -w * 0.3 && cx < W + w * 0.3) {
          var nx = cx / W, ny = y / Hp;
          var l = sampleMap(lumMap, 1, nx, ny, 0);
          var lb = 0.07 + 0.93 * l;
          X.push(cx); Y.push(y); Wd.push(w); Vv.push(vi); T.push(V[vi].texts[ti]);
          Lv.push(Math.round(lb * (LV - 1)));
          var cr = sampleMap(colMap, 3, nx, ny, 0), cg = sampleMap(colMap, 3, nx, ny, 1), cb = sampleMap(colMap, 3, nx, ny, 2);
          /* Цвет подсветки делаем ярче, чтобы даже тёмные места фото светились. */
          var sc = Math.min(4, 200 / Math.max(40, cr, cg, cb));
          Rr.push(clamp(lerp(cr, cr * sc, 0.75) + 20, 0, 255));
          Gg.push(clamp(lerp(cg, cg * sc, 0.75) + 20, 0, 255));
          Bb.push(clamp(lerp(cb, cb * sc, 0.75) + 20, 0, 255));
        }
        x += w + GAP * (0.6 + 0.8 * rnd());
      }
      rowE[r] = X.length;
    }
    nWords = X.length;
    WX = Float32Array.from(X); WY = Float32Array.from(Y); WW = Float32Array.from(Wd);
    WV = Uint8Array.from(Vv); WL = Uint8Array.from(Lv);
    WR = Uint8Array.from(Rr); WG = Uint8Array.from(Gg); WB = Uint8Array.from(Bb);
    TXT = T;

    /* Большое слово в начале: ближайшее «I love you» к точке героя. */
    heroX = CONFIG.heroAt[0] * W; heroY = CONFIG.heroAt[1] * Hp;
    var best = 1e18;
    for (i = 0; i < nWords; i++) {
      if (TXT[i] !== 'I love you') continue;
      var d = (WX[i] - heroX) * (WX[i] - heroX) + (WY[i] - heroY) * (WY[i] - heroY);
      if (d < best) { best = d; heroIdx = i; }
    }
    heroX = WX[heroIdx]; heroY = WY[heroIdx];
  }

  function firstWord(r, xmin) {
    var lo = rowS[r], hi = rowE[r];
    while (lo < hi) {
      var mid = (lo + hi) >> 1;
      if (WX[mid] + WW[mid] * 0.5 < xmin) lo = mid + 1; else hi = mid;
    }
    return lo;
  }

  /* ============================================================
     Палитры: цвет слов зависит от письменности, яркости и зума.
     ============================================================ */
  var palKey = '', pal = [];
  function buildPal(z) {
    var colorAmt = sstep(1.8, 7, z), reveal = 1 - sstep(1.5, 8, z);
    var key = colorAmt.toFixed(3) + '|' + reveal.toFixed(3);
    if (key === palKey) return pal;
    palKey = key;
    pal = new Array(V.length * LV);
    for (var v = 0; v < V.length; v++) {
      var sc = V[v].color;
      for (var l = 0; l < LV; l++) {
        var lb = l / (LV - 1), bright = lerp(1, lb, reveal), gray = 255 * lb;
        var r = lerp(gray, sc[0] * bright, colorAmt), g = lerp(gray, sc[1] * bright, colorAmt), b = lerp(gray, sc[2] * bright, colorAmt);
        pal[v * LV + l] = 'rgb(' + (r | 0) + ',' + (g | 0) + ',' + (b | 0) + ')';
      }
    }
    return pal;
  }
  var bakePal = null;
  function buildBakePal() {
    var p = new Array(V.length * LV);
    for (var v = 0; v < V.length; v++) for (var l = 0; l < LV; l++) {
      var g = (255 * l / (LV - 1)) | 0;
      p[v * LV + l] = 'rgb(' + g + ',' + g + ',' + g + ')';
    }
    return p;
  }

  /* ============================================================
     Рисование слов.
     ============================================================ */
  function setTextState(c) { c.font = '600 20px ' + FONT; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; }

  function drawWords(c, Sd, tx, ty, x0, y0, x1, y1, palette) {
    var r0 = Math.max(0, Math.floor(y0 / PITCH) - 1), r1 = Math.min(nRows - 1, Math.floor(y1 / PITCH) + 1);
    c.setTransform(Sd / K, 0, 0, Sd / K, tx, ty);
    setTextState(c);
    var last = -1;
    for (var r = r0; r <= r1; r++) {
      var i = firstWord(r, x0), e = rowE[r];
      for (; i < e; i++) {
        if (WX[i] - WW[i] * 0.5 > x1) break;
        var idx = WV[i] * LV + WL[i];
        if (idx !== last) { c.fillStyle = palette[idx]; last = idx; }
        c.fillText(TXT[i], WX[i] * K, WY[i] * K + 6.8);
      }
    }
  }

  function drawHero(Sd, tx, ty, glow, z) {
    if (glow < 0.02) return;
    ctx.setTransform(Sd / K, 0, 0, Sd / K, tx, ty);
    setTextState(ctx);
    ctx.shadowColor = 'rgba(255,196,120,' + (0.9 * glow) + ')';
    ctx.shadowBlur = 28 * dpr * glow;
    var r0 = Math.floor((heroY - 30) / PITCH), r1 = Math.floor((heroY + 30) / PITCH);
    for (var r = Math.max(0, r0); r <= Math.min(nRows - 1, r1); r++) {
      for (var i = firstWord(r, heroX - 60); i < rowE[r] && WX[i] < heroX + 60; i++) {
        var hero = i === heroIdx;
        var sc = V[WV[i]].color;
        if (hero) {
          var g = ctx.createLinearGradient((WX[i] - WW[i] / 2) * K, 0, (WX[i] + WW[i] / 2) * K, 0);
          g.addColorStop(0, '#fff1b8'); g.addColorStop(0.55, '#ffd98a'); g.addColorStop(1, '#ff8fcf');
          ctx.fillStyle = g;
        } else {
          ctx.fillStyle = 'rgb(' + sc[0] + ',' + sc[1] + ',' + sc[2] + ')';
        }
        ctx.fillText(TXT[i], WX[i] * K, WY[i] * K + 6.8);
      }
    }
    ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
  }

  /* ============================================================
     Холст, камера, запекание готовой мозаики.
     ============================================================ */
  var dpr = 1, cw = 1, ch = 1, Wd = 1, Hd = 1, s1 = 1, ZMAX = 40;
  var baked = null, bakedScale = 1;

  function bake() {
    var Wb = Math.min(2600, Math.round(Wd * ZLIVE));
    baked = document.createElement('canvas');
    baked.width = Wb; baked.height = Math.ceil(Hp * Wb / W);
    bakedScale = Wb / W;
    var c = baked.getContext('2d');
    c.fillStyle = '#050409'; c.fillRect(0, 0, baked.width, baked.height);
    if (!bakePal) bakePal = buildBakePal();
    drawWords(c, bakedScale, 0, 0, -50, -50, W + 50, Hp + 50, bakePal);
  }

  function resize() {
    var app = $('app');
    cw = app.clientWidth || 1; ch = app.clientHeight || 1;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    Wd = Math.round(cw * dpr); Hd = Math.round(ch * dpr);
    canvas.width = Wd; canvas.height = Hd;
    s1 = cw / W;
    var heroW = WW[heroIdx];
    ZMAX = Math.max(8, 0.78 * cw / (heroW * s1));
    OVERVIEW_Y = Hp / 2 + 0.03 * ch / s1;
    bake();
  }

  var cam = { x: 500, y: 600, z: 1 }, camT = { x: 500, y: 600, z: 1 };

  function overview() { camT.x = W / 2; camT.y = OVERVIEW_Y; camT.z = 1; }

  function pointTarget(p) {
    var z = 3.0, S = s1 * z, halfW = cw / (2 * S);
    camT.z = z;
    camT.x = halfW * 2 < W ? clamp(p.x, halfW, W - halfW) : W / 2;
    camT.y = p.y + 0.04 * ch / S;
  }

  /* ============================================================
     Состояние: вступление, курсор, подсказка, подписи.
     ============================================================ */
  var t = 0, intro = true, tourT = -1, TOUR_STEP = 2.6;
  var spot = { x: 500, y: 600, a: 0, aT: 0, tx: 500, ty: 600 };
  var active = null, dragging = false;
  var els = { tip: $('tip'), hl: $('hl'), hr: $('hr'), chips: $('chips') };
  var chipEls = {}, tipKey = '';


  CONFIG.chips.forEach(function (c) {
    var b = document.createElement('button');
    b.type = 'button'; b.textContent = c.label;
    b.addEventListener('click', function () { cancelTour(); if (active === c.key) leave(); else visit(c); });
    els.chips.appendChild(b); chipEls[c.key] = b;
  });
  var rb = document.createElement('button');
  rb.type = 'button'; rb.textContent = '↻ ' + CONFIG.replayLabel;
  rb.addEventListener('click', function () { replay(); });
  els.chips.appendChild(rb);

  function setActive(key) {
    active = key;
    CONFIG.chips.forEach(function (c) { chipEls[c.key].classList.toggle('on', c.key === key); });
  }
  function visit(c) {
    var p = { x: c.at[0] * W, y: c.at[1] * Hp };
    setActive(c.key);
    pointTarget(p);
    spot.tx = p.x; spot.ty = p.y; spot.aT = 1;
  }
  function leave() { setActive(null); overview(); spot.aT = 0; }
  function cancelTour() { tourT = -1; }

  function replay() {
    t = 0; intro = !reduce; tourT = -1; setActive(null);
    spot.a = 0; spot.aT = 0;
    if (reduce) { t = T_ZOOM + 1; finishIntro(); }
  }
  function finishIntro() {
    intro = false;
    cam.x = W / 2; cam.y = OVERVIEW_Y; cam.z = 1; overview();
    if (!reduce) tourT = 0;
  }

  /* ---------- касание: цветная подсветка вокруг пальца ---------- */
  var geom = { Sd: 1, tx: 0, ty: 0 };
  function toWorld(e) {
    var rect = canvas.getBoundingClientRect();
    var px = (e.clientX - rect.left) * dpr, py = (e.clientY - rect.top) * dpr;
    return { x: (px - geom.tx) / geom.Sd, y: (py - geom.ty) / geom.Sd };
  }
  canvas.addEventListener('pointerdown', function (e) {
    cancelTour(); dragging = true;
    try { canvas.setPointerCapture(e.pointerId); } catch (x) {}
    var p = toWorld(e); spot.tx = p.x; spot.ty = p.y; spot.aT = 1;
  });
  canvas.addEventListener('pointermove', function (e) {
    if (!dragging) return;
    var p = toWorld(e); spot.tx = p.x; spot.ty = p.y;
  });
  function endDrag() { if (dragging) { dragging = false; if (!active) spot.aT = 0; } }
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  /* ---------- цветные слова вокруг курсора ---------- */
  function drawSpot(Sd, tx, ty, S) {
    if (spot.a < 0.01) { els.tip.classList.remove('on'); return; }
    var rWorld = 78 / S;
    var x0 = spot.x - rWorld, x1 = spot.x + rWorld;
    var r0 = Math.max(0, Math.floor((spot.y - rWorld) / PITCH)), r1 = Math.min(nRows - 1, Math.floor((spot.y + rWorld) / PITCH));

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    var gx = spot.x * Sd + tx, gy = spot.y * Sd + ty, gr = rWorld * Sd * 1.5;
    var grad = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
    grad.addColorStop(0, 'rgba(255,90,150,' + (0.16 * spot.a) + ')');
    grad.addColorStop(1, 'rgba(255,90,150,0)');
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = grad; ctx.fillRect(gx - gr, gy - gr, gr * 2, gr * 2);
    ctx.globalCompositeOperation = 'source-over';

    ctx.setTransform(Sd / K, 0, 0, Sd / K, tx, ty);
    setTextState(ctx);
    var nearest = -1, nd = 1e18;
    for (var r = r0; r <= r1; r++) {
      for (var i = firstWord(r, x0); i < rowE[r]; i++) {
        if (WX[i] - WW[i] * 0.5 > x1) break;
        var dx = WX[i] - spot.x, dy = WY[i] - spot.y, d = Math.sqrt(dx * dx + dy * dy);
        if (d < nd) { nd = d; nearest = i; }
        if (d >= rWorld) continue;
        var f = 1 - d / rWorld; f = f * f * (3 - 2 * f);
        ctx.globalAlpha = Math.min(1, spot.a * f * 1.15);
        ctx.fillStyle = 'rgb(' + WR[i] + ',' + WG[i] + ',' + WB[i] + ')';
        ctx.fillText(TXT[i], WX[i] * K, WY[i] * K + 6.8);
      }
    }
    ctx.globalAlpha = 1;

    /* Маленькое кольцо курсора. */
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.strokeStyle = 'rgba(255,255,255,' + (0.85 * spot.a) + ')'; ctx.lineWidth = 1.2 * dpr;
    ctx.beginPath(); ctx.arc(gx, gy, 9 * dpr, 0, 6.2832); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,' + (0.9 * spot.a) + ')';
    ctx.beginPath(); ctx.arc(gx, gy, 2 * dpr, 0, 6.2832); ctx.fill();

    /* Подсказка с названием письменности. */
    if (nearest >= 0 && spot.a > 0.4) {
      var key = V[WV[nearest]].label + '|' + TXT[nearest];
      if (key !== tipKey) { tipKey = key; els.tip.textContent = V[WV[nearest]].label.toUpperCase() + ' · ' + TXT[nearest]; }
      var sx = gx / dpr, sy = gy / dpr, tw = els.tip.offsetWidth || 120;
      var px = clamp(sx + 14, 8, cw - tw - 8), py = Math.max(8, sy - 44);
      els.tip.style.transform = 'translate(' + px + 'px,' + py + 'px)';
      els.tip.classList.add('on');
    } else {
      els.tip.classList.remove('on');
    }
  }

  /* ============================================================
     Главный цикл.
     ============================================================ */
  var prev = 0, hudT = 0;

  function frame(now) {
    now /= 1000;
    var dt = Math.min(0.05, prev ? now - prev : 0.016); prev = now;
    t += dt;

    if (intro) {
      var p = Math.min(1, t / T_ZOOM), e = 0.5 - 0.5 * Math.cos(Math.PI * p);
      cam.z = Math.exp(Math.log(ZMAX) * (1 - e));
      var m = sstep(0.3, 1, p);
      cam.x = lerp(heroX, W / 2, m); cam.y = lerp(heroY, OVERVIEW_Y, m);
      if (p >= 1) finishIntro();
    } else {
      var k = 1 - Math.exp(-dt * 3.4);
      cam.x += (camT.x - cam.x) * k; cam.y += (camT.y - cam.y) * k;
      cam.z = Math.exp(Math.log(cam.z) + (Math.log(camT.z) - Math.log(cam.z)) * k);
      if (tourT >= 0) {
        tourT += dt;
        var step = Math.floor(tourT / TOUR_STEP);
        if (step < CONFIG.chips.length) {
          if (active !== CONFIG.chips[step].key) visit(CONFIG.chips[step]);
        } else { leave(); tourT = -1; }
      }
    }

    /* Подписи. */

    var z = cam.z, S = s1 * z, Sd = S * dpr;
    var tx = Wd / 2 - cam.x * Sd, ty = Hd / 2 - cam.y * Sd;
    geom.Sd = Sd; geom.tx = tx; geom.ty = ty;

    spot.a += (spot.aT - spot.a) * (1 - Math.exp(-dt * 6));
    var ks = 1 - Math.exp(-dt * 14);
    spot.x += (spot.tx - spot.x) * ks; spot.y += (spot.ty - spot.y) * ks;

    ctx.globalAlpha = 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#050409'; ctx.fillRect(0, 0, Wd, Hd);

    var live = sstep(ZLIVE - 0.4, ZLIVE, z);
    if (z < ZLIVE && baked) {
      var f = Sd / bakedScale;
      ctx.setTransform(f, 0, 0, f, tx, ty);
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.globalAlpha = 1 - sstep(0.55, 1, live);
      ctx.drawImage(baked, 0, 0);
      ctx.globalAlpha = 1;
    }
    if (live > 0) {
      var x0 = -tx / Sd, x1 = (Wd - tx) / Sd, y0 = -ty / Sd, y1 = (Hd - ty) / Sd;
      ctx.globalAlpha = live;
      drawWords(ctx, Sd, tx, ty, x0, y0, x1, y1, buildPal(z));
      ctx.globalAlpha = 1;
      drawHero(Sd, tx, ty, sstep(6, 16, z) * (intro ? 1 : 0), z);
    }
    drawSpot(Sd, tx, ty, S);

    hudT += dt;
    if (hudT > 0.08) {
      hudT = 0;
      els.hl.textContent = 'words ' + nWords.toLocaleString('en-US') + ' · scripts ' + V.length;
      els.hr.textContent = (spot.a > 0.5 ? 'colour · ' : '') + 'zoom ' + z.toFixed(1) + '×';
    }
    requestAnimationFrame(frame);
  }

  /* ============================================================
     Запуск.
     ============================================================ */
  function fail(text) { var m = $('msg'); m.textContent = text; m.hidden = false; els.chips.hidden = true; }

  function start(img) {
    try {
      analysePhoto(img); measureAll(); layout(); resize();
    } catch (err) { fail('Не получилось подготовить фото.'); return; }
    window.addEventListener('resize', function () { resize(); });
    window.addEventListener('orientationchange', function () { setTimeout(resize, 250); });
    overview();
    if (reduce) { t = T_ZOOM + 1; intro = true; cam.z = 1; }
    requestAnimationFrame(frame);
  }

  var img = new Image();
  img.onload = function () {
    var ready = (document.fonts && document.fonts.load) ? document.fonts.load('600 20px "Space Grotesk"') : Promise.resolve();
    var timeout = new Promise(function (res) { setTimeout(res, 2500); });
    Promise.race([ready, timeout]).then(function () { start(img); }, function () { start(img); });
  };
  img.onerror = function () { fail('Не нашёл photo.js рядом со страницей.'); };
  if (!window.PHOTO_SRC) { fail('Не нашёл photo.js рядом со страницей.'); } else { img.src = window.PHOTO_SRC; }
})();