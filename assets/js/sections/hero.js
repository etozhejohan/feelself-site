/* =========================================================================
   чувствуй / feel self — первый экран (hero)
   Шёлковые гамаки на закатном небе: verlet-симуляция ткани на canvas 2D,
   вступление заголовка по буквам, кнопки записи, строка фактов.
   ========================================================================= */
(function () {
  'use strict';

  var FS = window.FS;
  if (!FS || !FS.section) return;

  var PI = Math.PI;
  var FOCAL = 1700;          // фокусное расстояние перспективы, px
  var STEP_MS = 1000 / 60;   // шаг симуляции
  var GRAVITY = 0.4;         // px за шаг в квадрате
  var DAMP = 0.986;          // сопротивление воздуха
  var ITER = 6;              // проходов по ограничениям за шаг
  var SS = 3;                // во сколько раз текстура ткани подробнее сетки поперёк полотна

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function cosh(x) { var e = Math.exp(x); return (e + 1 / e) / 2; }
  function sinh(x) { var e = Math.exp(x); return (e - 1 / e) / 2; }
  function asinh(x) { return Math.log(x + Math.sqrt(x * x + 1)); }

  /* ---------- цвета: берём из токенов base.css ---------- */
  function parseColor(str, fb) {
    var s = String(str || '').trim(), m;
    if ((m = s.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i))) return [parseInt(m[1] + m[1], 16), parseInt(m[2] + m[2], 16), parseInt(m[3] + m[3], 16)];
    if ((m = s.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i))) return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
    if ((m = s.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i))) return [+m[1], +m[2], +m[3]];
    return fb;
  }
  function readTokens() {
    var cs = null;
    try { cs = window.getComputedStyle(document.documentElement); } catch (e) {}
    function t(name, fb) { return parseColor(cs ? cs.getPropertyValue(name) : '', fb); }
    return {
      dusk: t('--c-dusk', [34, 26, 56]), dusk2: t('--c-dusk-2', [47, 36, 80]), dusk3: t('--c-dusk-3', [61, 48, 102]),
      silk: t('--c-silk', [247, 241, 245]), haze: t('--c-haze', [233, 224, 247]),
      lilac: t('--c-lilac', [169, 140, 240]), violet: t('--c-violet', [111, 75, 216]),
      rose: t('--c-rose', [255, 111, 145]), peach: t('--c-peach', [255, 179, 138]),
      amber: t('--c-amber', [255, 200, 87]), river: t('--c-river', [77, 126, 168])
    };
  }
  function mix(a, b, k) { return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; }
  /** Таблица из 256 цветов по опорным точкам [[t, rgb], ...]. */
  function buildLut(stops, out) {
    var lut = out || new Float32Array(768), i, s, a, b, k, t;
    for (i = 0; i < 256; i++) {
      t = i / 255; s = 0;
      while (s < stops.length - 2 && t > stops[s + 1][0]) s++;
      a = stops[s]; b = stops[s + 1];
      k = clamp((t - a[0]) / ((b[0] - a[0]) || 1), 0, 1);
      k = k * k * (3 - 2 * k);
      lut[i * 3] = a[1][0] + (b[1][0] - a[1][0]) * k;
      lut[i * 3 + 1] = a[1][1] + (b[1][1] - a[1][1]) * k;
      lut[i * 3 + 2] = a[1][2] + (b[1][2] - a[1][2]) * k;
    }
    return lut;
  }
  /** Палитры полотен: закатная и «остуженная» новогодняя; ny = 0..1. */
  function palettes(T, ny) {
    var coral = mix(T.rose, T.peach, 0.45);
    var warm = [
      [[0, mix(T.violet, T.lilac, 0.55)], [0.26, T.lilac], [0.52, T.rose], [0.76, coral], [1, T.amber]],
      [[0, mix(T.violet, T.dusk3, 0.3)], [0.34, T.violet], [0.66, T.lilac], [1, T.rose]],
      [[0, T.dusk3], [0.4, T.river], [0.75, T.lilac], [1, T.peach]]
    ];
    var cold = [
      [[0, T.violet], [0.26, T.river], [0.52, T.lilac], [0.76, T.haze], [1, T.silk]],
      [[0, T.dusk3], [0.34, T.river], [0.66, mix(T.river, T.haze, 0.5)], [1, T.haze]],
      [[0, T.dusk3], [0.4, T.river], [0.75, T.lilac], [1, T.haze]]
    ];
    return warm.map(function (stops, p) {
      return stops.map(function (st, i) { return [st[0], mix(st[1], cold[p][i][1], ny)]; });
    });
  }

  /* ---------- цепная линия: форма свободно висящей нити ---------- */
  function catBySag(D, sag) {            // параметр по пролёту и провесу
    var lo = D / 50, hi = D * 80, a = D, i;
    for (i = 0; i < 44; i++) { a = (lo + hi) / 2; if (a * (cosh(D / (2 * a)) - 1) > sag) lo = a; else hi = a; }
    return a;
  }
  function catByLen(D, L) {              // параметр по пролёту и длине нити
    var lo = D / 50, hi = D * 80, a = D, i;
    for (i = 0; i < 44; i++) { a = (lo + hi) / 2; if (2 * a * sinh(D / (2 * a)) > L) lo = a; else hi = a; }
    return a;
  }

  /* =======================================================================
     Полотно: сетка nu (вдоль) x nv (поперёк). Выкройка: сектор кольца,
     поэтому нижний край длиннее верхнего и гамак раскрывается полумесяцем.
     Концы собраны в узлы и закреплены в двух точках.
     ======================================================================= */
  function buildFabric(cfg, mode) {
    var nu = cfg.nu, nv = cfg.nv, n = nu * nv, i, j, k, u, v;
    var D = cfg.bx - cfg.ax, xm = (cfg.ax + cfg.bx) / 2;
    var aT = catBySag(D, cfg.sagTop), aB = catBySag(D, cfg.sagBot);
    var Lt = 2 * aT * sinh(D / (2 * aT)), Lb = 2 * aB * sinh(D / (2 * aB));
    var Wc = (cfg.sagBot - cfg.sagTop) * cfg.fullness;
    var theta = Math.max(0.02, (Lb - Lt) / Wc), R0 = Lt / theta;

    var F = {
      cfg: cfg, nu: nu, nv: nv, n: n, Wc: Wc,
      x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n),
      ox: new Float32Array(n), oy: new Float32Array(n), oz: new Float32Array(n),
      inv: new Float32Array(n),
      nx: new Float32Array(n), ny: new Float32Array(n), nz: new Float32Array(n),
      sx: new Float32Array(n), sy: new Float32Array(n),
      tx: new Float32Array(n), ty: new Float32Array(n), tz: new Float32Array(n),   // направление поперёк ткани
      cm: new Float32Array(n), wr: new Float32Array(n),                             // сжатие поперёк и ширина по выкройке
      tone: new Float32Array(n), soft: new Float32Array(n),
      qx: new Float32Array(n), qy: new Float32Array(n),
      order: new Uint16Array((nu - 1) * (nv - 1)), depth: new Float32Array((nu - 1) * (nv - 1)),
      bbox: [0, 0, 0, 0], tex: null, tctx: null, img: null
    };
    // текстура «вершина = пиксель» (с каймой в 1 пиксель): браузер сам сгладит цвет между вершинами
    F.rows = (nv - 1) * SS + 1;
    F.tex = document.createElement('canvas');
    F.tex.width = nu + 2; F.tex.height = F.rows + 2;
    F.tctx = F.tex.getContext('2d');
    F.img = F.tctx.createImageData(nu + 2, F.rows + 2);
    for (k = 0; k < F.order.length; k++) F.order[k] = k;
    for (k = 0; k < n; k++) F.nz[k] = 1;

    // выкройка (плоские координаты) и статичные параметры вершин
    for (j = 0; j < nv; j++) {
      v = j / (nv - 1);
      for (i = 0; i < nu; i++) {
        u = i / (nu - 1); k = j * nu + i;
        var hang = Math.sin(PI * u);
        // к узлам полотно сужается (как собранный край), в середине раскрыто на всю ширину
        var rad = R0 + Wc * (0.5 + (v - 0.5) * (0.17 + 0.83 * Math.pow(hang, 0.7)));
        F.qx[k] = rad * Math.cos(theta * u);
        F.qy[k] = rad * Math.sin(theta * u);
        F.tone[k] = 255 * clamp(0.04 + 0.7 * Math.pow(hang, 1.25) + 0.3 * v * (0.35 + 0.65 * hang), 0, 1);
        F.soft[k] = clamp(Math.min(i, nu - 1 - i) / 4.5, 0, 1);   // у узлов нормали шумят: приглушаем светотень
        F.inv[k] = (i === 0 || i === nu - 1) ? 0 : 1;
      }
    }

    // ограничения
    var ca = [], cb = [], cr = [], ks = [], kc = [];
    function add(a, b, s, c) {
      ca.push(a); cb.push(b); ks.push(s); kc.push(c);
      cr.push(Math.sqrt((F.qx[a] - F.qx[b]) * (F.qx[a] - F.qx[b]) + (F.qy[a] - F.qy[b]) * (F.qy[a] - F.qy[b])));
    }
    for (j = 0; j < nv; j++) {
      for (i = 0; i < nu; i++) {
        k = j * nu + i;
        if (i < nu - 1) add(k, k + 1, 1, 0.3);                         // вдоль нити
        if (j < nv - 1) add(k, k + nu, 1, 0.1);                        // поперёк: почти не сопротивляется сжатию
        if (i < nu - 1 && j < nv - 1) { add(k, k + nu + 1, 0.45, 0); add(k + 1, k + nu, 0.45, 0); }   // сдвиг
        if (i < nu - 2) add(k, k + 2, 0.12, 0.12);                     // изгиб вдоль
        if (j < nv - 2) add(k, k + 2 * nu, 0, 0.08);                   // изгиб поперёк: складки не мельчат
      }
    }
    for (j = 0; j < nv; j++) {
      for (i = 0; i < nu; i++) {
        k = j * nu + i;
        var kA = j > 0 ? k - nu : k, kB = j < nv - 1 ? k + nu : k;
        F.wr[k] = Math.sqrt((F.qx[kA] - F.qx[kB]) * (F.qx[kA] - F.qx[kB]) + (F.qy[kA] - F.qy[kB]) * (F.qy[kA] - F.qy[kB])) || 1;
      }
    }
    F.ia = new Uint16Array(ca); F.ib = new Uint16Array(cb); F.rest = new Float32Array(cr);
    F.ks = new Float32Array(ks); F.kc = new Float32Array(kc);

    // начальное положение
    var gw = Math.max(9, Wc * 0.07), gz = Math.max(4, Wc * 0.035);
    for (j = 0; j < nv; j++) {
      v = j / (nv - 1);
      var Lj = Lt + (Lb - Lt) * v, aj = catByLen(D, Lj), sagJ = aj * (cosh(D / (2 * aj)) - 1);
      for (i = 0; i < nu; i++) {
        u = i / (nu - 1); k = j * nu + i;
        var pleat = Math.sin(v * PI * 2.8 + cfg.seed + u * 2.2);
        if (F.inv[k] === 0) {
          // узел: край ткани собран в пучок
          F.x[k] = (i === 0 ? cfg.ax : cfg.bx) + (v - 0.5) * gw * (i === 0 ? 1 : -1);
          F.y[k] = cfg.ay + 5 + Math.abs(v - 0.5) * 4;
          F.z[k] = cfg.z + Math.sin(j * 2.4 + cfg.seed) * gz;
        } else if (mode === 'drop') {
          // свёрнуто под потолком: развернётся, когда отпустим
          F.x[k] = cfg.ax + D * u + Math.sin(i * 1.7 + j) * 2;
          F.y[k] = cfg.ay + 5 + v * 10 + Math.sin(PI * u) * 14;
          F.z[k] = cfg.z + pleat * 6;
        } else {
          var s = Lj * (u - 0.5);
          F.x[k] = xm + aj * asinh(s / aj);
          F.y[k] = cfg.ay + sagJ - (Math.sqrt(aj * aj + s * s) - aj);
          F.z[k] = cfg.z + pleat * Wc * 0.07 * Math.sqrt(Math.sin(PI * u));
        }
        F.ox[k] = F.x[k]; F.oy[k] = F.y[k]; F.oz[k] = F.z[k];
      }
    }
    return F;
  }

  /* =======================================================================
     Сцена: полотна, физика, указатель, отрисовка
     ======================================================================= */
  function createCloth(host, canvas, opts) {
    var ctx = null, off = null, octx = null;
    try { ctx = canvas.getContext('2d'); } catch (e) {}
    if (!ctx) return null;
    off = document.createElement('canvas');
    octx = off.getContext('2d');

    var T = readTokens();
    var W = 0, H = 0, dpr = 1, dprCap = 2, fabrics = [], luts = [null, null, null];
    var ny = FS.isNY() ? 1 : 0, nyTarget = ny;
    var time = Math.random() * 40, kick = 0;
    var released = false, running = false, visible = true, raf = 0, last = 0, acc = 0;
    var scrollLast = window.pageYOffset || 0, scrollImp = 0, scrollWind = 0;
    var ptr = { x: -9999, y: -9999, lx: -9999, ly: -9999, inside: false, mouse: false };
    var grab = null, overCloth = false, tap = null;
    var slowFrames = 0, frames = 0, quality = 0;

    function rebuildLuts() {
      var p = palettes(T, ny), i;
      for (i = 0; i < 3; i++) luts[i] = buildLut(p[i], luts[i]);
    }
    rebuildLuts();

    /* ----- расстановка полотен под размер экрана ----- */
    function layout() {
      var list = [], small = W < 720, side = W >= 1000 && W / H > 1.08;
      var headerH = 76;
      var ay, ax, bx, D, bottom, thick, sagB;
      if (side) {
        // текст слева, гамаки справа
        ay = Math.max(headerH + 30, H * 0.13);
        ax = W * 0.555; bx = W * 0.915; D = bx - ax;
        sagB = clamp(H * 0.75 - ay, 200, D * 1.3); thick = clamp(H * 0.21, 120, 215);
        list.push({ ax: ax, bx: bx, ay: ay, sagBot: sagB, sagTop: sagB - thick, nu: 44, nv: 11, pal: 0, dim: 1, alpha: 0.94, z: 0, fullness: 1.2, pleats: 4.6, seed: 0.6 });
        // второй, дальше и правее, уходит за край
        list.unshift({ ax: W * 0.8, bx: W * 1.075, ay: ay - 34, sagBot: sagB * 0.74, sagTop: sagB * 0.74 - thick * 0.72, nu: 30, nv: 9, pal: 1, dim: 0.74, alpha: 0.86, z: -160, fullness: 1.22, pleats: 3.6, seed: 2.1 });
        // третий, совсем вдали
        if (W >= 1200) list.unshift({ ax: W * 0.385, bx: W * 0.52, ay: ay - 52, sagBot: sagB * 0.4, sagTop: sagB * 0.4 - thick * 0.42, nu: 22, nv: 7, pal: 2, dim: 0.46, alpha: 0.8, z: -320, fullness: 1.2, pleats: 3, seed: 4.2 });
      } else {
        // гамак над текстом и за ним
        ay = Math.max(headerH + 16, H * 0.12);
        ax = W * (small ? 0.1 : 0.2); bx = W * (small ? 0.9 : 0.8); D = bx - ax;
        sagB = clamp(H * (small ? 0.47 : 0.5) - ay, 150, D * 1.25); thick = clamp(sagB * 0.42, 90, 190);
        list.push({ ax: ax, bx: bx, ay: ay, sagBot: sagB, sagTop: sagB - thick, nu: small ? 30 : 38, nv: small ? 9 : 11, pal: 0, dim: 1, alpha: 0.94, z: 0, fullness: 1.2, pleats: 4.2, seed: 0.6 });
        list.unshift({ ax: W * (small ? 0.56 : 0.62), bx: W * (small ? 1.16 : 1.06), ay: ay - 26, sagBot: sagB * 0.66, sagTop: sagB * 0.66 - thick * 0.7, nu: small ? 22 : 26, nv: small ? 7 : 9, pal: 1, dim: 0.7, alpha: 0.84, z: -160, fullness: 1.22, pleats: 3.4, seed: 2.1 });
      }
      return list;
    }

    function build(mode) {
      fabrics = layout().map(function (cfg) { return buildFabric(cfg, mode); });
      grab = null;
      var main = fabrics[fabrics.length - 1];
      if (main && opts.onLayout) opts.onLayout({ x: (main.cfg.ax + main.cfg.bx) / 2, y: main.cfg.ay + main.cfg.sagTop * 0.56 });
    }

    function resize() {
      W = host.clientWidth; H = host.clientHeight;
      dpr = Math.min(window.devicePixelRatio || 1, dprCap);
      canvas.width = off.width = Math.max(1, Math.round(W * dpr));
      canvas.height = off.height = Math.max(1, Math.round(H * dpr));
    }

    /* ----- физика ----- */
    function simulate() {
      time += 1 / 60;
      var t = time, f, F, k, n, c, m, it;
      var gust = 0.5 + 0.5 * Math.sin(t * 0.33) * Math.sin(t * 0.19 + 1.3);
      var amp = 0.1 + 0.2 * gust + kick;
      kick *= 0.972;
      var drift = 0.05 * Math.sin(t * 0.27 + 0.8);
      var sImp = clamp(scrollImp * 0.14, -14, 14);
      scrollWind = scrollWind * 0.9 + clamp(scrollImp * 0.012, -0.5, 0.5);
      scrollImp = 0;

      // указатель: скорость за шаг
      var mvx = 0, mvy = 0, msp = 0, hover = ptr.inside && ptr.mouse && !grab;
      if (hover && ptr.lx > -9000) { mvx = clamp(ptr.x - ptr.lx, -48, 48); mvy = clamp(ptr.y - ptr.ly, -48, 48); msp = Math.sqrt(mvx * mvx + mvy * mvy); }
      ptr.lx = ptr.x; ptr.ly = ptr.y;
      var R2 = 92 * 92, near = 1e9;

      for (f = 0; f < fabrics.length; f++) {
        F = fabrics[f]; n = F.n;
        var x = F.x, y = F.y, z = F.z, ox = F.ox, oy = F.oy, oz = F.oz, inv = F.inv, nx = F.nx, nyv = F.ny, nz = F.nz;
        var ph = F.cfg.seed, px, py, pz, vx, vy, vz, wx, wz, d;
        for (k = 0; k < n; k++) {
          if (inv[k] === 0) continue;
          px = x[k]; py = y[k]; pz = z[k];
          vx = (px - ox[k]) * DAMP; vy = (py - oy[k]) * DAMP; vz = (pz - oz[k]) * DAMP;
          ox[k] = px; oy[k] = py; oz[k] = pz;
          // сквозняк: бегущие волны, ткань ловит его как парус (сила вдоль нормали)
          wz = amp * (Math.sin(px * 0.0105 + py * 0.006 - t * 1.1 + ph) + 0.6 * Math.sin(px * 0.004 - py * 0.0115 + t * 0.8 + ph * 2)) + scrollWind;
          wx = amp * 0.45 * Math.sin(py * 0.008 + t * 0.6 + ph) + drift;
          d = nx[k] * wx + nz[k] * wz;
          x[k] = px + vx + nx[k] * d + wx * 0.03;
          y[k] = py + vy + nyv[k] * d + GRAVITY + sImp;
          z[k] = pz + vz + nz[k] * d;
        }

        // курсор «расталкивает» ткань
        if (hover) {
          var sx = F.sx, sy = F.sy, dx, dy, d2, w;
          for (k = 0; k < n; k++) {
            dx = sx[k] - ptr.x; dy = sy[k] - ptr.y; d2 = dx * dx + dy * dy;
            if (d2 < near && inv[k] !== 0) near = d2;
            if (d2 > R2 || inv[k] === 0 || msp < 0.2) continue;
            w = 1 - d2 / R2; w *= w;
            x[k] += mvx * w * 0.3; y[k] += mvy * w * 0.3; z[k] -= msp * w * 0.22;
          }
        }
        // короткое касание: толчок вглубь
        if (tap) {
          var tx = F.sx, ty = F.sy, tw, tr2 = tap.r * tap.r;
          for (k = 0; k < n; k++) {
            dx = tx[k] - tap.x; dy = ty[k] - tap.y; d2 = dx * dx + dy * dy;
            if (d2 > tr2 || inv[k] === 0) continue;
            tw = 1 - d2 / tr2; tw *= tw;
            z[k] -= tap.power * tw; y[k] += tap.power * 0.25 * tw;
          }
        }
        // тянем схваченный участок за указателем
        if (grab && grab.F === F) {
          var g = grab.k, sc = FOCAL / (FOCAL - z[g]);
          var gx = (W / 2 + (grab.x - W / 2) / sc) - x[g], gy = (H * 0.4 + (grab.y - H * 0.4) / sc) - y[g];
          var gl = Math.sqrt(gx * gx + gy * gy), gmax = 70;
          if (gl > gmax) { gx *= gmax / gl; gy *= gmax / gl; }
          for (c = 0; c < grab.idx.length; c++) {
            k = grab.idx[c]; w = grab.wt[c] * 0.55;
            x[k] += gx * w; y[k] += gy * w;
            ox[k] += (x[k] - ox[k]) * 0.25 * grab.wt[c]; oy[k] += (y[k] - oy[k]) * 0.25 * grab.wt[c];
          }
        }

        // ограничения (Гаусс-Зейдель)
        var ca = F.ia, cb = F.ib, rest = F.rest, ks = F.ks, kc = F.kc, a, b, r, st, dz, wa, wb, ws, q;
        m = ca.length;
        for (it = 0; it < ITER; it++) {
          for (c = 0; c < m; c++) {
            a = ca[c]; b = cb[c];
            dx = x[b] - x[a]; dy = y[b] - y[a]; dz = z[b] - z[a];
            d2 = dx * dx + dy * dy + dz * dz; r = rest[c];
            st = d2 > r * r ? ks[c] : kc[c];
            if (st === 0) continue;
            wa = inv[a]; wb = inv[b]; ws = wa + wb;
            if (ws === 0) continue;
            d = Math.sqrt(d2) || 0.0001;
            q = (d - r) / d * st / ws;
            x[a] += dx * q * wa; y[a] += dy * q * wa; z[a] += dz * q * wa;
            x[b] -= dx * q * wb; y[b] -= dy * q * wb; z[b] -= dz * q * wb;
          }
        }
        // не даём улететь в камеру
        var z0 = F.cfg.z;
        for (k = 0; k < n; k++) { if (z[k] > z0 + 420) z[k] = z0 + 420; else if (z[k] < z0 - 520) z[k] = z0 - 520; }
      }
      tap = null;

      if (hover && opts.onHover) {
        var over = near < 46 * 46;
        if (over !== overCloth) { overCloth = over; opts.onHover(over); }
      } else if (overCloth && !grab && opts.onHover) { overCloth = false; opts.onHover(false); }
    }

    /* ----- свет ----- */
    var L1 = [-0.42, -0.5, 0.757], L2 = [0.5, 0.62, 0.6], HV = [-0.224, -0.266, 0.938];

    function shade(F) {
      var nu = F.nu, nv = F.nv, x = F.x, y = F.y, z = F.z, i, j, k;
      var cx = W / 2, cy = H * 0.4;
      var minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;

      // 1) вершины: нормаль, направление поперёк, сжатие, проекция на экран
      for (j = 0; j < nv; j++) {
        for (i = 0; i < nu; i++) {
          k = j * nu + i;
          var kl = i > 0 ? k - 1 : k, kr = i < nu - 1 ? k + 1 : k, ku = j > 0 ? k - nu : k, kd = j < nv - 1 ? k + nu : k;
          var ux = x[kr] - x[kl], uy = y[kr] - y[kl], uz = z[kr] - z[kl];
          var vx = x[kd] - x[ku], vy = y[kd] - y[ku], vz = z[kd] - z[ku];
          var nx = uy * vz - uz * vy, nyy = uz * vx - ux * vz, nz = ux * vy - uy * vx;
          var len = Math.sqrt(nx * nx + nyy * nyy + nz * nz);
          if (len < 1e-5) { nx = 0; nyy = 0; nz = 1; } else { len = (nz < 0 ? -1 : 1) / len; nx *= len; nyy *= len; nz *= len; }
          // у узлов нормаль тянем к «лицом к зрителю»
          var so = F.soft[k];
          if (so < 1) { nx *= so; nyy *= so; nz = nz * so + (1 - so); len = 1 / Math.sqrt(nx * nx + nyy * nyy + nz * nz); nx *= len; nyy *= len; nz *= len; }
          F.nx[k] = nx; F.ny[k] = nyy; F.nz[k] = nz;
          var vl = Math.sqrt(vx * vx + vy * vy + vz * vz);
          if (vl > 1e-4) { F.tx[k] = vx / vl; F.ty[k] = vy / vl; F.tz[k] = vz / vl; } else { F.tx[k] = 0; F.ty[k] = 1; F.tz[k] = 0; }
          F.cm[k] = vl / F.wr[k];

          var scl = FOCAL / (FOCAL - z[k]);
          var sx = cx + (x[k] - cx) * scl, sy = cy + (y[k] - cy) * scl;
          F.sx[k] = sx; F.sy[k] = sy;
          if (sx < minX) minX = sx; if (sx > maxX) maxX = sx; if (sy < minY) minY = sy; if (sy > maxY) maxY = sy;
        }
      }
      F.bbox[0] = Math.max(0, Math.floor(minX - 4)); F.bbox[1] = Math.max(0, Math.floor(minY - 4));
      F.bbox[2] = Math.min(W, Math.ceil(maxX + 4)); F.bbox[3] = Math.min(H, Math.ceil(maxY + 4));

      // 2) текстура: свет считаем подробнее сетки, добавляя мелкие продольные складки шёлка.
      //    Складки глубже там, где ткань собрана (сжата поперёк), и разглаживаются, когда её тянут.
      var lut = luts[F.cfg.pal], dim = F.cfg.dim, hz = T.dusk2, wm = T.peach;
      var data = F.img.data, tw = nu + 2, rows = F.rows, seed = F.cfg.seed, waves = F.cfg.pleats * PI * 2;
      var jj, fr, k2, p, vv, u;
      for (jj = 0; jj < rows; jj++) {
        j = (jj / SS) | 0; if (j > nv - 2) j = nv - 2;
        fr = (jj - j * SS) / SS; vv = jj / (rows - 1);
        for (i = 0; i < nu; i++) {
          k = j * nu + i; k2 = k + nu; u = i / (nu - 1);
          var n0 = F.nx[k] + (F.nx[k2] - F.nx[k]) * fr, n1 = F.ny[k] + (F.ny[k2] - F.ny[k]) * fr, n2 = F.nz[k] + (F.nz[k2] - F.nz[k]) * fr;
          var t0 = F.tx[k] + (F.tx[k2] - F.tx[k]) * fr, t1 = F.ty[k] + (F.ty[k2] - F.ty[k]) * fr, t2 = F.tz[k] + (F.tz[k2] - F.tz[k]) * fr;
          var cmp = F.cm[k] + (F.cm[k2] - F.cm[k]) * fr;
          var sf = F.soft[k], hang = Math.sin(PI * u), away = 1 - hang;
          // мелкие складки: веером от узлов, к середине реже и мягче
          var ph = vv * waves + 1.1 * Math.sin(u * 6.3 + seed) + 0.6 * Math.sin(u * 13 + vv * 4 + seed * 2);
          var amp = (0.2 + 0.8 * away * Math.sqrt(away)) * clamp(0.3 + 1.9 * (1.02 - cmp), 0.2, 1.5) * sf;
          var slope = amp * (0.62 * Math.cos(ph) + 0.3 * Math.cos(ph * 2.3 + 1.3 + seed));
          n0 += t0 * slope; n1 += t1 * slope; n2 += t2 * slope;
          var nl = 1 / (Math.sqrt(n0 * n0 + n1 * n1 + n2 * n2) || 1);
          n0 *= nl; n1 *= nl; n2 *= nl;

          var d1 = n0 * L1[0] + n1 * L1[1] + n2 * L1[2];
          var w1 = d1 * 0.5 + 0.5; w1 *= w1;
          var d2 = n0 * L2[0] + n1 * L2[1] + n2 * L2[2]; if (d2 < 0) d2 = 0;
          var sp = n0 * HV[0] + n1 * HV[1] + n2 * HV[2]; if (sp < 0) sp = 0;
          var s2 = sp * sp, s4 = s2 * s2, s8 = s4 * s4, s16 = s8 * s8, s32 = s16 * s16;
          var gloss = s8 * 0.06 + s32 * s16 * 0.34;
          var lit = 0.3 + 0.86 * w1 + amp * 0.1 * Math.sin(ph);
          // тени не сереют, а уходят по палитре в холодную сторону
          var shadow = lit < 1 ? 1 - lit : 0;
          var tone = F.tone[k] + (F.tone[k2] - F.tone[k]) * fr - shadow * 78;
          var ti = (tone < 0 ? 0 : (tone > 255 ? 255 : tone | 0)) * 3;
          var br = lit < 1 ? 1 - shadow * 0.52 : lit;
          var r = lut[ti] * br + wm[0] * d2 * 0.2 + 255 * gloss;
          var g = lut[ti + 1] * br + wm[1] * d2 * 0.2 + 255 * gloss;
          var b = lut[ti + 2] * br + wm[2] * d2 * 0.2 + 255 * gloss;
          // воздушная перспектива: дальние полотна тонут в сумерках
          if (dim < 1) { r = hz[0] + (r - hz[0]) * dim; g = hz[1] + (g - hz[1]) * dim; b = hz[2] + (b - hz[2]) * dim; }
          p = ((jj + 1) * tw + i + 1) * 4;
          data[p] = r; data[p + 1] = g; data[p + 2] = b; data[p + 3] = 255;   // Uint8ClampedArray сам обрежет до 0..255
        }
      }
      // кайма: повторяем крайние пиксели
      var th = rows + 2, q, src;
      for (jj = 1; jj <= rows; jj++) {
        p = jj * tw * 4; src = p + 4;
        data[p] = data[src]; data[p + 1] = data[src + 1]; data[p + 2] = data[src + 2]; data[p + 3] = 255;
        p = (jj * tw + tw - 1) * 4; src = p - 4;
        data[p] = data[src]; data[p + 1] = data[src + 1]; data[p + 2] = data[src + 2]; data[p + 3] = 255;
      }
      for (q = 0; q < tw * 4; q++) { data[q] = data[q + tw * 4]; data[(th - 1) * tw * 4 + q] = data[(th - 2) * tw * 4 + q]; }
      F.dirty = true;
    }

    function rgb(r, g, b) { return 'rgb(' + (r | 0) + ',' + (g | 0) + ',' + (b | 0) + ')'; }

    /* ----- отрисовка одного полотна в буфер (непрозрачно), затем в кадр -----
       Цвета вершин кладём в крошечную текстуру и натягиваем её на ячейки сетки
       аффинным преобразованием: получается гладкая заливка без полос. */
    function drawFabric(F) {
      var nu = F.nu, nv = F.nv, sx = F.sx, sy = F.sy, z = F.z;
      var bb = F.bbox, bw = bb[2] - bb[0], bh = bb[3] - bb[1];
      if (bw <= 0 || bh <= 0) return;
      var order = F.order, depth = F.depth, cells = order.length, c, i, j, k, q, o;

      if (F.dirty) { F.tctx.putImageData(F.img, 0, 0); F.dirty = false; }

      // сортировка ячеек по глубине (вставками: порядок почти не меняется от кадра к кадру)
      for (c = 0; c < cells; c++) { j = (c / (nu - 1)) | 0; i = c - j * (nu - 1); k = j * nu + i; depth[c] = z[k] + z[k + 1] + z[k + nu] + z[k + nu + 1]; }
      for (c = 1; c < cells; c++) {
        o = order[c]; var dv = depth[o]; q = c - 1;
        while (q >= 0 && depth[order[q]] > dv) { order[q + 1] = order[q]; q--; }
        order[q + 1] = o;
      }

      var g = octx, E = 0.8;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(bb[0], bb[1], bw, bh);
      g.fillStyle = g.createPattern(F.tex, 'no-repeat');
      for (c = 0; c < cells; c++) {
        o = order[c]; j = (o / (nu - 1)) | 0; i = o - j * (nu - 1); k = j * nu + i;
        var k1 = k + 1, k2 = k + nu, k3 = k2 + 1;
        var x0 = sx[k], y0 = sy[k], x1 = sx[k1], y1 = sy[k1], x2 = sx[k2], y2 = sy[k2], x3 = sx[k3], y3 = sy[k3];
        var u0 = i + 1.5, v0 = j * SS + 1.5;
        var a = x1 - x0, b = y1 - y0, cc = (x2 - x0) / SS, d = (y2 - y0) / SS, det = a * d - b * cc;
        // запас в долях ячейки, чтобы соседи слегка перекрывались (без щелей)
        var eu, ev, wx = x0 + x3 - x1 - x2, wy = y0 + y3 - y1 - y2;
        if (wx * wx + wy * wy < 1.2) {
          // ячейка почти параллелограмм: рисуем целиком
          if (det > 0.006 || det < -0.006) {
            eu = E / Math.sqrt(a * a + b * b); ev = E / Math.sqrt(cc * cc + d * d);
            if (eu > 0.5) eu = 0.5; if (ev > 0.5 * SS) ev = 0.5 * SS;
            g.setTransform(a * dpr, b * dpr, cc * dpr, d * dpr, (x0 - a * u0 - cc * v0) * dpr, (y0 - b * u0 - d * v0) * dpr);
            g.beginPath(); g.moveTo(u0 - eu, v0 - ev); g.lineTo(u0 + 1 + eu, v0 - ev); g.lineTo(u0 + 1 + eu, v0 + SS + ev); g.lineTo(u0 - eu, v0 + SS + ev); g.closePath(); g.fill();
          }
          continue;
        }
        // иначе двумя треугольниками
        if (det > 0.006 || det < -0.006) {
          eu = E / Math.sqrt(a * a + b * b); ev = E / Math.sqrt(cc * cc + d * d);
          if (eu > 0.5) eu = 0.5; if (ev > 0.5 * SS) ev = 0.5 * SS;
          g.setTransform(a * dpr, b * dpr, cc * dpr, d * dpr, (x0 - a * u0 - cc * v0) * dpr, (y0 - b * u0 - d * v0) * dpr);
          g.beginPath(); g.moveTo(u0 - eu, v0 - ev); g.lineTo(u0 + 1 + 2 * eu, v0 - ev); g.lineTo(u0 - eu, v0 + SS + 2 * ev); g.closePath(); g.fill();
        }
        a = x3 - x2; b = y3 - y2; cc = (x3 - x1) / SS; d = (y3 - y1) / SS; det = a * d - b * cc;
        if (det > 0.006 || det < -0.006) {
          eu = E / Math.sqrt(a * a + b * b); ev = E / Math.sqrt(cc * cc + d * d);
          if (eu > 0.5) eu = 0.5; if (ev > 0.5 * SS) ev = 0.5 * SS;
          g.setTransform(a * dpr, b * dpr, cc * dpr, d * dpr, (x3 - a * (u0 + 1) - cc * (v0 + SS)) * dpr, (y3 - b * (u0 + 1) - d * (v0 + SS)) * dpr);
          g.beginPath(); g.moveTo(u0 + 1 + eu, v0 + SS + ev); g.lineTo(u0 - 2 * eu, v0 + SS + ev); g.lineTo(u0 + 1 + eu, v0 - 2 * ev); g.closePath(); g.fill();
        }
      }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);

      // кромки: тонкая светлая линия подшитого края
      g.lineWidth = 1.1; g.lineJoin = 'round';
      g.strokeStyle = 'rgba(' + T.silk[0] + ',' + T.silk[1] + ',' + T.silk[2] + ',' + (0.34 * F.cfg.dim) + ')';
      for (j = 0; j < nv; j += nv - 1) {
        g.beginPath();
        g.moveTo(sx[j * nu], sy[j * nu]);
        for (i = 1; i < nu; i++) g.lineTo(sx[j * nu + i], sy[j * nu + i]);
        g.stroke();
      }

      ctx.globalAlpha = F.cfg.alpha;
      ctx.drawImage(off, Math.round(bb[0] * dpr), Math.round(bb[1] * dpr), Math.round(bw * dpr), Math.round(bh * dpr), bb[0], bb[1], bw, bh);
      ctx.globalAlpha = 1;
    }

    /* ----- подвес: стропа, кольцо, узел ----- */
    function drawRig(F) {
      var c = F.cfg, cx = W / 2, cy = H * 0.4, scl = FOCAL / (FOCAL - c.z), p, x, y, s;
      var top = luts[c.pal];
      for (p = 0; p < 2; p++) {
        x = cx + ((p ? c.bx : c.ax) - cx) * scl; y = cy + (c.ay - cy) * scl; s = scl * (0.75 + 0.25 * c.dim);
        ctx.globalAlpha = 0.25 + 0.4 * c.dim;
        // стропа растворяется в темноте под потолком и не спорит с меню
        var rope = ctx.createLinearGradient(0, y - 9 * s, 0, Math.min(y - 60, y * 0.3));
        rope.addColorStop(0, 'rgba(' + T.haze[0] + ',' + T.haze[1] + ',' + T.haze[2] + ',1)');
        rope.addColorStop(1, 'rgba(' + T.haze[0] + ',' + T.haze[1] + ',' + T.haze[2] + ',0)');
        ctx.strokeStyle = rope;
        ctx.lineWidth = 1.4 * s;
        ctx.beginPath(); ctx.moveTo(x, -4); ctx.lineTo(x, y - 9 * s); ctx.stroke();
        ctx.strokeStyle = rgb(T.peach[0], T.peach[1], T.peach[2]);
        ctx.lineWidth = 1.6 * s;
        ctx.beginPath(); ctx.arc(x, y - 4 * s, 5 * s, 0, PI * 2); ctx.stroke();
        ctx.globalAlpha = 1;
        // узел в цвет верхнего края ткани
        var kr = top[30] * 0.8, kg = top[31] * 0.8, kb = top[32] * 0.8, d = c.dim, hz = T.dusk2;
        ctx.fillStyle = rgb(hz[0] + (kr - hz[0]) * d, hz[1] + (kg - hz[1]) * d, hz[2] + (kb - hz[2]) * d);
        ctx.beginPath();
        if (ctx.ellipse) ctx.ellipse(x, y + 7 * s, 6.5 * s, 9 * s, 0, 0, PI * 2); else ctx.arc(x, y + 7 * s, 7 * s, 0, PI * 2);
        ctx.fill();
      }
    }

    function render() {
      var f;
      if (ny !== nyTarget) {
        ny += (nyTarget - ny) * 0.06;
        if (Math.abs(nyTarget - ny) < 0.01) ny = nyTarget;
        rebuildLuts();
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      for (f = 0; f < fabrics.length; f++) {
        shade(fabrics[f]);
        drawFabric(fabrics[f]);
        drawRig(fabrics[f]);
      }
    }

    /* ----- цикл ----- */
    function frame(now) {
      raf = 0;
      if (!running) return;
      var dt = now - last; last = now;
      if (dt > 120 || dt < 0) dt = STEP_MS;
      // слабое устройство: сначала снижаем плотность пикселей, потом убираем градиенты
      if (++frames > 40) {
        if (dt > 30) slowFrames++;
        if (frames >= 160) {
          if (slowFrames > 60 && quality < 2) { quality++; if (quality === 1 && dprCap > 1.25) { dprCap = 1.25; resize(); } }
          frames = 40; slowFrames = 0;
        }
      }
      acc += dt;
      var steps = 0;
      while (acc >= STEP_MS - 1.5 && steps < 2) { simulate(); acc -= STEP_MS; steps++; }
      if (acc > STEP_MS * 2) acc = 0;
      if (steps) render();
      raf = window.requestAnimationFrame(frame);
    }
    function sync() {
      var want = released && visible && !document.hidden && !FS.reduced;
      if (want === running) return;
      running = want;
      if (running && !raf) { last = (window.performance && performance.now()) || 0; acc = 0; frames = 0; slowFrames = 0; raf = window.requestAnimationFrame(frame); }
    }

    /** Спокойный кадр без анимации: даём ткани повиснуть и рисуем один раз. */
    function settle(steps) {
      var i;
      for (i = 0; i < steps; i++) { if (i % 6 === 0) shadeAll(); simulate(); }
      shadeAll();
    }

    /* ----- указатель ----- */
    function local(e) {
      var r = host.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }
    function pick(px, py, radius) {
      var best = null, bd = radius * radius, f, F, k, dx, dy, d2;
      for (f = fabrics.length - 1; f >= 0; f--) {
        F = fabrics[f];
        for (k = 0; k < F.n; k++) {
          if (F.inv[k] === 0) continue;
          dx = F.sx[k] - px; dy = F.sy[k] - py; d2 = dx * dx + dy * dy;
          if (d2 < bd) { bd = d2; best = { F: F, k: k }; }
        }
        if (best) break;   // ближнее полотно перекрывает дальние
      }
      return best;
    }
    function startGrab(hit, p, id) {
      var F = hit.F, k, dx, dy, d, rn = Math.max(60, F.Wc * 0.42), idx = [], wt = [], w;
      for (k = 0; k < F.n; k++) {
        if (F.inv[k] === 0) continue;
        dx = F.qx[k] - F.qx[hit.k]; dy = F.qy[k] - F.qy[hit.k]; d = Math.sqrt(dx * dx + dy * dy);
        if (d < rn) { w = 1 - d / rn; idx.push(k); wt.push(w * w * (3 - 2 * w)); }
      }
      grab = { F: F, k: hit.k, idx: idx, wt: wt, x: p.x, y: p.y, id: id };
    }
    function endGrab() {
      if (!grab) return;
      grab = null; kick = Math.max(kick, 0.12);
      if (opts.onGrab) opts.onGrab(false);
    }

    host.addEventListener('pointermove', function (e) {
      var p = local(e);
      if (grab && e.pointerId === grab.id) { grab.x = p.x; grab.y = p.y; }
      if (e.pointerType === 'mouse' || e.pointerType === 'pen') { ptr.x = p.x; ptr.y = p.y; ptr.inside = true; ptr.mouse = true; }
    });
    host.addEventListener('pointerleave', function () { ptr.inside = false; ptr.lx = -9999; });
    host.addEventListener('pointerdown', function (e) {
      if (!running || (e.pointerType === 'mouse' && e.button !== 0)) return;
      if (e.target.closest && e.target.closest('a, button, input, select, textarea, [data-book]')) return;
      var p = local(e), touch = e.pointerType === 'touch';
      var hit = pick(p.x, p.y, touch ? 64 : 56);
      if (!hit) return;
      // мышью: без выделения текста; пальцем: вертикальный скролл остаётся за браузером (touch-action: pan-y)
      if (!touch) e.preventDefault();
      startGrab(hit, p, e.pointerId);
      if (touch) tap = { x: p.x, y: p.y, r: 120, power: 26 };
      try { host.setPointerCapture(e.pointerId); } catch (err) {}
      if (opts.onGrab) opts.onGrab(true);
      if (opts.onTouch) opts.onTouch();
    });
    function up(e) { if (grab && (!e || e.pointerId === grab.id)) endGrab(); }
    host.addEventListener('pointerup', up);
    host.addEventListener('pointercancel', up);
    host.addEventListener('lostpointercapture', up);

    /* ----- прокрутка: ткань отстаёт от страницы и ловит встречный воздух ----- */
    window.addEventListener('scroll', FS.throttleRAF(function () {
      var sy = window.pageYOffset || 0;
      if (running) scrollImp += sy - scrollLast;
      scrollLast = sy;
    }), { passive: true });

    /* ----- видимость ----- */
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        visible = entries[entries.length - 1].isIntersecting; sync();
      }, { rootMargin: '40px 0px' }).observe(host);
    }
    document.addEventListener('visibilitychange', sync);

    /* ----- размер ----- */
    var lastW = 0, lastH = 0;
    function fit(first) {
      var w = host.clientWidth, h = host.clientHeight;
      if (!first && w === lastW && Math.abs(h - lastH) < 90) {
        if (h !== lastH) { lastH = h; resize(); render(); }
        return;
      }
      lastW = w; lastH = h;
      resize();
      if (FS.reduced) { build('hang'); settle(200); render(); }
      else if (!released) { build('drop'); shadeAll(); render(); }
      else { build('hang'); settle(50); render(); }
    }
    function shadeAll() { for (var i = 0; i < fabrics.length; i++) shade(fabrics[i]); }
    window.addEventListener('resize', FS.debounce(function () { fit(false); }, 180));

    fit(true);

    return {
      /** Отпустить свёрнутую ткань: она падает и раскрывается. */
      release: function () {
        if (released) return;
        released = true; kick = 0.22;
        sync();
      },
      setNY: function (on) {
        nyTarget = on ? 1 : 0;
        if (!running) { ny = nyTarget; rebuildLuts(); render(); }
      },
      refit: function () { fit(false); }
    };
  }

  /* =======================================================================
     Разметка секции
     ======================================================================= */
  FS.section('hero', function (el, c) {
    c = c || {};
    var h = c.hero || {};
    var esc = FS.esc;
    var title = String(h.title || '').trim() || String((c.site && c.site.name) || '').trim() || 'чувствуй';
    var hidden = (c.sections && c.sections.hidden) || [];
    var greeting = c.theme && c.theme.newYear && c.theme.newYear.greeting;
    var facts = (Array.isArray(h.facts) ? h.facts : []).filter(function (f) { return f && (f.value || f.label); });

    // заголовок по буквам: для скринридеров отдельная цельная строка
    var n = 0;
    var words = title.split(/\s+/).map(function (word) {
      var letters = Array.from(word, function (ch) {
        return '<span class="s-hero__ch" style="--i:' + Math.min(n++, 10) + '">' + esc(ch) + '</span>';
      }).join('');
      return '<span class="s-hero__word">' + letters + '</span>';
    }).join(' ');

    // куда ведёт индикатор прокрутки: следующая видимая секция
    var next = el.nextElementSibling;
    while (next && (next.hidden || !next.id)) next = next.nextElementSibling;

    var html = '';
    html += '<div class="s-hero__sky" aria-hidden="true"><span class="s-hero__sunset"></span></div>';
    html += '<canvas class="s-hero__cloth" aria-hidden="true"></canvas>';
    html += '<div class="s-hero__shade" aria-hidden="true"></div>';
    html += '<div class="container s-hero__inner">';
    if (greeting) html += '<p class="s-hero__ny small">' + FS.icon('snow') + '<span>' + esc(greeting) + '</span></p>';
    html += '<p class="demo-label">Демонстрационный сайт</p>';
    html += '<h1 class="h-display s-hero__title"><span class="sr-only">' + esc(title) + '</span><span class="s-hero__title-ink" aria-hidden="true">' + words + '</span></h1>';
    if (h.subtitle) html += '<p class="lead s-hero__sub s-hero__rise" style="--n:0">' + esc(h.subtitle) + '</p>';
    if (h.line) html += '<p class="s-hero__line s-hero__rise" style="--n:1">' + esc(h.line) + '</p>';
    if (facts.length) {
      html += '<ul class="s-hero__facts s-hero__rise" style="--n:2">' + facts.map(function (f) {
        return '<li class="s-hero__fact">' + (f.value ? '<span class="s-hero__fact-v">' + esc(f.value) + '</span> ' : '') +
          (f.label ? '<span class="s-hero__fact-l">' + esc(f.label) + '</span>' : '') + '</li>';
      }).join('') + '</ul>';
    }
    if (h.ctaPrimary || h.ctaSecondary) {
      html += '<div class="s-hero__cta s-hero__rise" style="--n:3">';
      if (h.ctaPrimary) {
        html += '<button class="btn btn--sunset s-hero__book" type="button" data-book data-book-topic="Пробное занятие" data-magnetic>' +
          '<span>' + esc(h.ctaPrimary) + '</span><span class="s-hero__cta-icon" aria-hidden="true">' + FS.icon('arrow') + '</span></button>';
      }
      if (h.ctaSecondary && hidden.indexOf('schedule') === -1) html += '<a class="btn btn--ghost" href="' + esc(FS.href('schedule')) + '">' + esc(h.ctaSecondary) + '</a>';
      html += '</div>';
    }
    html += '<div class="s-hero__foot s-hero__rise" style="--n:4">';
    if (next) html += '<a class="s-hero__scroll" href="#' + esc(next.id) + '" aria-label="К следующему разделу">' +
      FS.icon('chevron-down') + '</a>';
    html += '</div>';
    html += '</div>';
    if (h.hint && !FS.reduced) html += '<p class="s-hero__hint tiny" aria-hidden="true"><span>' + esc(h.hint) + '</span>' + FS.icon('chevron-down') + '</p>';
    el.innerHTML = html;

    var hint = FS.qs('.s-hero__hint', el);
    var cloth = null;
    try {
      cloth = createCloth(el, FS.qs('.s-hero__cloth', el), {
        onLayout: function (p) { if (hint) { hint.style.left = Math.round(p.x) + 'px'; hint.style.top = Math.round(p.y) + 'px'; } },
        onHover: function (over) { el.classList.toggle('is-over-cloth', over); },
        onGrab: function (on) { el.classList.toggle('is-grabbing', on); },
        onTouch: function () { if (hint) hint.classList.add('is-gone'); }
      });
    } catch (e) {
      console.error('[hero] cloth failed', e);
    }
    if (!cloth) el.classList.add('is-flat');

    FS.on('ny:change', function (d) { if (cloth) cloth.setNY(!!(d && d.on)); });

    // плавная прокрутка по индикатору
    var sc = FS.qs('.s-hero__scroll', el);
    if (sc) sc.addEventListener('click', function (e) { e.preventDefault(); FS.scrollTo(sc.getAttribute('href').slice(1)); });

    // шрифт заголовка мог догрузиться и изменить высоту секции
    if (document.fonts && document.fonts.ready && cloth) document.fonts.ready.then(function () { cloth.refit(); });

    /* ----- вступление: буквы, затем текст; ткань падает из-под потолка ----- */
    var started = false;
    var removeListener, introTimeout;
    function start() {
      if (started) return;
      started = true;
      if (removeListener) removeListener();
      clearTimeout(introTimeout);
      el.classList.remove('is-pre');
      el.classList.add('is-in');
      if (cloth) cloth.release();
    }
    if (FS.reduced) { el.classList.add('is-in'); return; }
    if (document.documentElement.classList.contains('intro-done') || !document.getElementById('preloader')) {
      start();
      return;
    }
    el.classList.add('is-pre');
    removeListener = FS.on('intro:done', start);
    introTimeout = setTimeout(start, 2700);
  });
})();
