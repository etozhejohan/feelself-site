/* =========================================================================
   чувствуй / feel self — новогодний режим
   Кнопка в меню, морозная волна, снег, гирлянда, зимняя палитра,
   отсчёт до Нового года, поздравление и салют.
   Состояние до перезагрузки: класс html.ny.
   Наружу: FS.ny = { on, set(bool), toggle() }, событие FS.on('ny:change').
   ========================================================================= */
(function () {
  'use strict';

  var FS = window.FS;
  if (!FS) return;

  var root = document.documentElement;
  var MSK = 3 * 3600000;             // Europe/Moscow: UTC+3 круглый год
  var BULBS = ['#ffcf5c', '#ff5d7a', '#7fd4ff', '#74e3b0'];            // золото, ягода, лёд, хвоя
  var SPARKS = ['#ffcf5c', '#ff5d7a', '#7fd4ff', '#ffffff', '#ffe6a8'];
  var DEFAULT_LABEL = 'Новогодний режим';

  var cfg = {};
  var mode = 'button';
  var inited = false;
  var want = false;        // состояние, которое выбрано (FS.ny.on)
  var applied = false;     // состояние, которое уже на странице
  var cleanups = [];       // всё, что добавил режим: снимается при выключении
  var dock = null, btn = null;
  var engine = null;       // canvas: снег, искры, след курсора
  var motionQuery = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
  var activeTransition = null, transitionTimer = 0, transitionRevision = 0;
  var wave = null, waveTimer = 0;

  /* ---------------- мелкие помощники ---------------- */
  function frac(n) { return n - Math.floor(n); }
  function r1(n) { return Math.round(n * 10) / 10; }
  function reducedMotion() { return motionQuery ? motionQuery.matches : FS.reduced; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function drop(node) { if (node && node.parentNode) node.parentNode.removeChild(node); }
  /** Таймер, который сам снимется при выключении режима. */
  function later(fn, ms) {
    var id = setTimeout(fn, ms);
    cleanups.push(function () { clearTimeout(id); });
    return id;
  }

  /** «Сейчас» по Москве: поля читать через getUTC*. */
  function mskNow() { return new Date(Date.now() + MSK); }
  /** Сезон авто-режима: с 1 декабря по 14 января. */
  function inSeason(d) { return d.getUTCMonth() === 11 || (d.getUTCMonth() === 0 && d.getUTCDate() <= 14); }

  /* прелоадер: внимание к кнопке и поздравление показываем после него */
  var introDone = false, introWaiters = [];
  FS.on('intro:done', function () {
    introDone = true;
    introWaiters.splice(0).forEach(function (fn) { fn(); });
  });
  function afterIntro(fn) {
    var called = false;
    function once() { if (called) return; called = true; fn(); }
    if (introDone || !document.getElementById('preloader')) { once(); return; }
    introWaiters.push(once);
    setTimeout(once, 4500);
  }

  /* ранняя палитра: если посетитель уже включал режим, не ждём контента */

  /* ---------------- публичное API ---------------- */
  var api = {
    set: function (v) { setMode(!!v); },
    toggle: function () { setMode(!want); }
  };
  Object.defineProperty(api, 'on', { enumerable: true, get: function () { return want; } });
  FS.ny = api;

  function setMode(on) {
    if (!inited || mode === 'off') return;
    if (on === want) return;
    want = on;
    transition(on);
  }

  /* ---------------- применение состояния ---------------- */
  function apply(on, initial) {
    if (applied === on) return;
    applied = on;
    root.classList.toggle('ny', on);
    if (on) {
      try { build(initial); } catch (e) { console.error('[FS] newyear: build failed', e); }
    } else {
      teardown();
    }
    syncButton();
    FS.emit('ny:change', { on: on });
  }

  function build(initial) {
    buildFrost();
    buildAurora();
    buildHead();
    buildHat();
    buildCountdown();
    cleanups.push(stopEngine);
    syncEngine();
    if (engine && !initial) salute();
    greet(initial);
  }

  function teardown() {
    var list = cleanups; cleanups = [];
    for (var i = list.length - 1; i >= 0; i--) {
      try { list[i](); } catch (e) { console.error('[FS] newyear: cleanup failed', e); }
    }
  }

  function syncEngine() {
    if (!applied || reducedMotion()) stopEngine();
    else if (!engine) engine = startEngine();
  }

  function stopEngine() {
    if (!engine) return;
    engine.destroy();
    engine = null;
  }

  /* ---------------- переход: морозная волна ---------------- */
  function origin() {
    if (btn && btn.offsetParent !== null) {
      var r = btn.getBoundingClientRect();
      return { x: r.left + Math.min(r.width, r.height) / 2, y: r.top + r.height / 2 };
    }
    return { x: 40, y: window.innerHeight - 40 };
  }

  function clearTransition() {
    root.classList.remove('ny-vt', 'ny-vt-on', 'ny-vt-off', 'ny-shift');
    ['--ny-x', '--ny-y', '--ny-r'].forEach(function (name) { root.style.removeProperty(name); });
  }

  function cancelTransition() {
    transitionRevision++;
    if (activeTransition && typeof activeTransition.skipTransition === 'function') activeTransition.skipTransition();
    activeTransition = null;
    clearTimeout(transitionTimer);
    clearTimeout(waveTimer);
    drop(wave);
    wave = null;
    clearTransition();
  }

  function transition(on) {
    cancelTransition();
    if (applied === on) return;
    var revision = transitionRevision;
    function run() { if (revision === transitionRevision) apply(on, false); }
    if (reducedMotion() || document.hidden) { run(); refreshFx(); return; }

    var o = origin();
    var rad = Math.ceil(Math.sqrt(
      Math.pow(Math.max(o.x, window.innerWidth - o.x), 2) + Math.pow(Math.max(o.y, window.innerHeight - o.y), 2)));
    root.style.setProperty('--ny-x', Math.round(o.x) + 'px');
    root.style.setProperty('--ny-y', Math.round(o.y) + 'px');
    root.style.setProperty('--ny-r', rad + 'px');

    function done() {
      if (revision !== transitionRevision) return;
      activeTransition = null;
      clearTransition();
      refreshFx();
    }

    if (typeof document.startViewTransition === 'function') {
      root.classList.add('ny-vt', on ? 'ny-vt-on' : 'ny-vt-off');
      try { activeTransition = document.startViewTransition(run); }
      catch (e) { run(); done(); return; }
      activeTransition.ready.then(function () {
        if (revision === transitionRevision) ring(on, o, rad);
      }, function () {});
      activeTransition.finished.then(done, done);
      return;
    }

    root.classList.add('ny-shift');
    run();
    ring(on, o, rad);
    transitionTimer = setTimeout(done, on ? 1000 : 600);
  }

  /** Кольцо инея на фронте волны (маленький круг, растянутый масштабом). */
  function ring(on, o, rad) {
    var el = document.createElement('div');
    el.className = 'ny-wave' + (on ? '' : ' ny-wave--off');
    el.setAttribute('aria-hidden', 'true');
    el.style.left = (o.x - 256) + 'px';
    el.style.top = (o.y - 256) + 'px';
    el.style.setProperty('--s', (rad * (on ? 1.02 : 1.08) / 256).toFixed(3));
    wave = el;
    document.body.appendChild(el);
    waveTimer = setTimeout(function () { drop(el); wave = null; }, on ? 1000 : 600);
  }

  /** Высота страницы изменилась: пересчитать точки анимаций по скроллу. */
  var refreshFx = FS.debounce(function () {
    try {
      if (FS.fx && typeof FS.fx.refresh === 'function') FS.fx.refresh();
      else if (window.ScrollTrigger && window.ScrollTrigger.refresh) window.ScrollTrigger.refresh();
    } catch (e) {}
  }, 240);

  /* ---------------- кнопка ---------------- */
  function buildDock(withToggle) {
    dock = FS.el('<div class="ny-dock" data-noprint></div>');
    if (withToggle) {
      btn = FS.el(
        '<button class="ny-toggle" type="button" aria-label="Новогоднее оформление" aria-pressed="false">' +
        '<span class="ny-toggle__ico" aria-hidden="true">' + FS.icon('snow') + '</span>' +
        '<span class="ny-toggle__label"></span></button>');
      var label = typeof cfg.toggleLabel === 'string' ? cfg.toggleLabel.trim() : '';
      btn.querySelector('.ny-toggle__label').textContent =
        label && label !== 'Включить новый год' ? label : DEFAULT_LABEL;
      btn.addEventListener('click', function () {
        btn.classList.remove('is-fresh');
        api.toggle();
      });
      var controls = document.querySelector('.s-header__side');
      if (controls) controls.prepend(btn); else dock.appendChild(btn);
      afterIntro(function () {
        btn.classList.add('is-fresh');
        setTimeout(function () { btn.classList.remove('is-fresh'); }, 2600);
      });
    }
    document.body.appendChild(dock);
    syncButton();
  }

  function syncButton() {
    if (dock) dock.classList.toggle('is-on', applied);
    if (btn) btn.setAttribute('aria-pressed', applied ? 'true' : 'false');
  }

  /* ---------------- иней по краям экрана ---------------- */
  function buildFrost() {
    // четыре небольших угла вместо слоя на весь экран: так дешевле для видеокарты
    var el = FS.el('<div class="ny-frost" aria-hidden="true" data-noprint><i></i><i></i><i></i><i></i></div>');
    document.body.appendChild(el);
    cleanups.push(function () { drop(el); });
  }

  /* ---------------- северное сияние на первом экране ---------------- */
  function buildAurora() {
    var sky = FS.qs('#hero .s-hero__sky');
    if (!sky) return;
    var aurora = FS.el('<div class="ny-aurora" aria-hidden="true" data-noprint></div>');
    sky.appendChild(aurora);
    cleanups.push(function () { drop(aurora); });
  }

  /* ---------------- шапка сайта: гирлянда и шапка снега ---------------- */
  function buildHead() {
    var header = FS.qs('.site-header');
    var free = !header;
    if (header) {
      var cs = window.getComputedStyle(header);
      if (cs.display === 'none' || /hidden|clip|auto|scroll/.test(cs.overflowX + ' ' + cs.overflowY)) free = true;
    }
    var host = free ? document.body : header;
    var wrap = FS.el('<div class="ny-head' + (free ? ' ny-head--free' : '') + '" aria-hidden="true" data-noprint>' +
      '<div class="ny-garland"></div></div>');
    var garland = wrap.querySelector('.ny-garland');
    var lastW = -1;
    host.appendChild(wrap);
    // шапка снега ложится на стеклянную «пилюлю» шапки и появляется вместе с ней
    var glass = header && header.querySelector('.s-header__glass');
    var cap = glass ? FS.el('<span class="ny-cap" aria-hidden="true"></span>') : null;
    if (cap) glass.appendChild(cap);

    function draw() {
      if (!wrap.parentNode) return;
      var W = Math.round(wrap.clientWidth || window.innerWidth);
      if (W === lastW || W < 40) return;
      lastW = W;
      var small = W < 640;
      var spans = Math.max(2, Math.round(W / (small ? 190 : 250)));
      var sw = W / spans;
      var per = FS.clamp(Math.round(sw / (small ? 48 : 62)), 3, 5);
      var y0 = 1, d = 'M0 ' + y0, html = '', n = 0, i, k;
      for (i = 0; i < spans; i++) {
        var sag = (small ? 15 : 20) * (0.82 + 0.36 * frac(i * 0.618 + 0.3));
        var x0 = i * sw, x1 = x0 + sw, cx = x0 + sw / 2, cy = y0 + sag * 2;
        d += ' Q' + r1(cx) + ' ' + r1(cy) + ' ' + r1(x1) + ' ' + y0;
        for (k = 0; k < per; k++) {
          var t = (k + 0.5) / per, u = 1 - t;
          var bx = u * u * x0 + 2 * u * t * cx + t * t * x1;
          var by = u * u * y0 + 2 * u * t * cy + t * t * y0;
          var slope = Math.atan2((cy - y0) * (u - t), sw / 2) * 57.3;
          var rot = slope * 0.5 + (frac(n * 1.37 + 0.2) - 0.5) * 10;
          html += '<i class="ny-bulb" data-c="' + (n % 4) + '" style="left:' + r1(bx) + 'px;top:' + r1(by) + 'px;' +
            '--r:' + r1(rot) + 'deg;--d:' + (-(n % 4) * 0.6) + 's;--b:' + BULBS[n % 4] + '"><b></b></i>';
          n++;
        }
      }
      garland.innerHTML =
        '<svg class="ny-garland__wire" width="' + W + '" height="64" viewBox="0 0 ' + W + ' 64" focusable="false">' +
        '<path d="' + d + '"/></svg>' + html;
    }
    draw();

    // лампочка лопается искрами и загорается другим цветом
    function onBulb(e) {
      var b = e.target.closest && e.target.closest('.ny-bulb');
      if (!b || b.classList.contains('is-pop')) return;
      var cur = +b.getAttribute('data-c') || 0;
      var next = (cur + 1 + Math.floor(Math.random() * 3)) % 4;
      function recolor() { b.setAttribute('data-c', next); b.style.setProperty('--b', BULBS[next]); }
      if (reducedMotion()) { recolor(); return; }
      if (engine) {
        var r = b.getBoundingClientRect();
        engine.burst(r.left + r.width / 2, r.top + r.height * 0.6, { n: 14, power: 3.4, colors: [BULBS[cur], BULBS[cur], '#ffffff'] });
      }
      b.classList.add('is-pop');
      later(function () {
        recolor();
        b.classList.remove('is-pop');
        b.classList.add('is-back');
        later(function () { b.classList.remove('is-back'); }, 560);
      }, 300);
    }
    wrap.addEventListener('click', onBulb);

    var onResize = FS.debounce(draw, 180);
    window.addEventListener('resize', onResize);
    // шапку перерисовали: возвращаем украшения на место
    var unsub = FS.on('section:render', function (d) {
      if (d && d.id === 'header' && !free && !wrap.parentNode) { header.appendChild(wrap); lastW = -1; draw(); }
    });
    cleanups.push(function () {
      window.removeEventListener('resize', onResize);
      wrap.removeEventListener('click', onBulb);
      unsub();
      drop(wrap);
      drop(cap);
    });
  }

  /* ---------------- шапочка на логотипе ---------------- */
  var HAT =
    '<svg viewBox="0 0 64 56" width="32" height="28" focusable="false">' +
    '<path d="M9 43C10 24 22 8 40 8c9 0 16 6 18 15-5-4-10-4-14-1 4 6 7 13 7 21z" fill="#e2455f"/>' +
    '<path d="M9 43C10 30 16 19 25 13c-5 8-7 18-6 30z" fill="#b82d49"/>' +
    '<rect x="4" y="39" width="50" height="13" rx="6.500" fill="#fff"/>' +
    '<circle cx="58" cy="25" r="6" fill="#fff"/></svg>';
  function buildHat() {
    var brand = FS.qs('.site-header [data-brand]');
    if (!brand) return;
    var hat = FS.el('<span class="ny-hat" aria-hidden="true">' + HAT + '</span>');
    var anchored = window.getComputedStyle(brand).position === 'static';
    if (anchored) brand.classList.add('ny-anchor');
    brand.appendChild(hat);
    cleanups.push(function () {
      drop(hat);
      if (anchored) brand.classList.remove('ny-anchor');
    });
  }

  /* ---------------- подарочный сертификат ---------------- */
  /* ---------------- отсчёт до Нового года (по Москве) ---------------- */
  function buildCountdown() {
    if (!dock) return;
    var el = FS.el(
      '<button class="ny-count" type="button">' +
      '<span class="ny-count__mini">' + FS.icon('clock') + '<span data-mini></span></span>' +
      '<span class="ny-count__full"><span class="ny-count__title">до Нового года</span>' +
      '<span class="ny-count__grid">' +
      '<span><b data-u="d">0</b><i>дн</i></span><span><b data-u="h">00</b><i>ч</i></span>' +
      '<span><b data-u="m">00</b><i>мин</i></span><span><b data-u="s">00</b><i>сек</i></span></span></span>' +
      '<span class="ny-count__happy">' + FS.icon('star') + '<span>С Новым годом!</span></span>' +
      '</button>');
    var cells = {
      d: el.querySelector('[data-u="d"]'), h: el.querySelector('[data-u="h"]'),
      m: el.querySelector('[data-u="m"]'), s: el.querySelector('[data-u="s"]')
    };
    var mini = el.querySelector('[data-mini]');
    var min = window.innerWidth < 720;
    var lastMin = -1;
    // цель фиксируем один раз: полночь 1 января по Москве
    var start = mskNow();
    var happyStart = start.getUTCMonth() === 0 && start.getUTCDate() <= 14;
    var target = Date.UTC(start.getUTCFullYear() + 1, 0, 1) - MSK;

    function put(node, v) { if (node.textContent !== v) node.textContent = v; }
    function sync() {
      el.classList.toggle('is-min', min);
      el.setAttribute('aria-expanded', min ? 'false' : 'true');
    }
    function tick() {
      var left = target - Date.now();
      if (happyStart || left <= 0) {
        if (!el.classList.contains('is-happy')) {
          el.classList.add('is-happy');
          el.setAttribute('aria-label', 'С Новым годом!');
        }
        return;
      }
      var sec = Math.floor(left / 1000);
      var d = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
      put(cells.d, String(d)); put(cells.h, pad(h)); put(cells.m, pad(m)); put(cells.s, pad(s));
      put(mini, d > 0 ? d + ' дн' : (h > 0 ? h + ' ч' : (m > 0 ? m + ' мин' : s + ' сек')));
      if (m !== lastMin) {
        lastMin = m;
        el.setAttribute('aria-label', 'До Нового года: ' + d + ' дн ' + h + ' ч ' + m + ' мин. ' +
          (min ? 'Развернуть отсчёт' : 'Свернуть отсчёт'));
      }
    }
    function onClick() {
      if (el.classList.contains('is-happy')) return;
      min = !min;
      lastMin = -1;
      sync(); tick();
    }
    sync(); tick();
    el.addEventListener('click', onClick);
    dock.appendChild(el);
    var timer = setInterval(tick, 1000);
    cleanups.push(function () {
      clearInterval(timer);
      el.removeEventListener('click', onClick);
      drop(el);
    });
  }

  /* ---------------- поздравление: один раз за сессию ---------------- */
  var greeted = false;
  function greet(initial) {
    var text = cfg.greeting;
    if (!text || greeted) return;
    var el = null, cancelled = false, hideTimer = 0, closing = null;
    function show() {
      if (cancelled || greeted) return;
      greeted = true;
      el = FS.el(
        '<div class="ny-greet" role="status" data-noprint>' +
        '<span class="ny-greet__ico" aria-hidden="true">' + FS.icon('snow') + '</span>' +
        '<p class="ny-greet__text">' + FS.esc(text) + '</p>' +
        '<button class="ny-greet__close" type="button" aria-label="Закрыть">' + FS.icon('close') + '</button></div>');
      el.querySelector('.ny-greet__close').addEventListener('click', hide);
      document.body.appendChild(el);
      later(function () { el.classList.add('is-in'); }, 40);
      later(hide, 7500);
    }
    function hide() {
      if (!el) return;
      closing = el; el = null;
      closing.classList.remove('is-in');
      hideTimer = setTimeout(function () { drop(closing); closing = null; }, reducedMotion() ? 0 : 520);
    }
    if (initial) afterIntro(function () { if (!cancelled) later(show, 1400); });
    else later(show, reducedMotion() ? 100 : 950);
    cleanups.push(function () {
      cancelled = true;
      clearTimeout(hideTimer);
      drop(el);
      drop(closing);
    });
  }

  /* ---------------- салют при включении ---------------- */
  function salute() {
    var o = origin(), W = window.innerWidth, H = window.innerHeight;
    engine.burst(o.x, o.y, { n: 30, power: 7.5, up: true });
    later(function () { if (engine) engine.burst(W * 0.3, H * 0.34, { n: 30, power: 5.2 }); }, 380);
    later(function () { if (engine) engine.burst(W * 0.7, H * 0.26, { n: 34, power: 5.6 }); }, 640);
  }

  /* ---------------- canvas: снег, искры, след курсора ---------------- */
  /** Мягкая точка: core — доля плотной середины; light — вариант для светлого фона. */
  function dotSprite(core, light) {
    var c = document.createElement('canvas');
    c.width = c.height = 64;
    var g = c.getContext('2d');
    var gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    if (light) {
      gr.addColorStop(0, 'rgba(126,168,232,.95)');
      gr.addColorStop(core, 'rgba(134,176,238,.85)');
      gr.addColorStop(1, 'rgba(150,190,245,0)');
    } else {
      gr.addColorStop(0, 'rgba(255,255,255,1)');
      gr.addColorStop(core, 'rgba(255,255,255,.96)');
      gr.addColorStop(Math.min(0.97, core + (1 - core) * 0.45), 'rgba(190,220,255,.4)');
      gr.addColorStop(1, 'rgba(170,205,250,0)');
    }
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    return c;
  }
  /** Настоящая шестилучевая снежинка (два рисунка, для тёмного и светлого фона). */
  function hexSprite(kind, light) {
    var c = document.createElement('canvas');
    c.width = c.height = 96;
    var g = c.getContext('2d'), i;
    g.translate(48, 48);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.strokeStyle = light ? '#86b0ee' : '#ffffff';
    g.shadowColor = light ? 'rgba(96,150,230,.5)' : 'rgba(96,150,230,.95)';
    g.shadowBlur = light ? 3 : 7;
    g.lineWidth = kind ? 3 : 3.4;
    for (i = 0; i < 6; i++) {
      g.rotate(Math.PI / 3);
      g.beginPath();
      g.moveTo(0, 0); g.lineTo(0, -37);
      if (kind) {
        g.moveTo(0, -15); g.lineTo(-8, -23); g.moveTo(0, -15); g.lineTo(8, -23);
        g.moveTo(0, -26); g.lineTo(-6, -32); g.moveTo(0, -26); g.lineTo(6, -32);
      } else {
        g.moveTo(0, -22); g.lineTo(-10, -32); g.moveTo(0, -22); g.lineTo(10, -32);
        g.moveTo(-6.500, -11); g.lineTo(6.500, -11);
      }
      g.stroke();
    }
    return c;
  }

  function startEngine() {
    if (reducedMotion()) return null;
    var cv = document.createElement('canvas');
    var ctx = cv.getContext && cv.getContext('2d');
    if (!ctx) return null;
    cv.className = 'ny-snow';
    cv.setAttribute('aria-hidden', 'true');
    cv.setAttribute('data-noprint', '');
    document.body.appendChild(cv);

    var W = 0, H = 0, dpr = 1;
    var dots = [], hexes = [], parts = [];
    var raf = 0, last = 0, time = 0;
    var wind = 0, push = 0, sv = 0, sy = window.pageYOffset || 0;
    var mx = null, my = 0, trail = 0;
    // три слоя глубины: дальний мелкий и резкий, ближний крупный и размытый;
    // второй набор (синеватый) рисуется поверх светлых секций, где белый снег не виден
    var CORE = [0.5, 0.34, 0.08];
    var spr = [CORE.map(function (k) { return dotSprite(k, false); }), CORE.map(function (k) { return dotSprite(k, true); })];
    var hexSpr = [[hexSprite(0, false), hexSprite(1, false)], [hexSprite(0, true), hexSprite(1, true)]];
    var bands = [], bandEls = [], bandAge = 1e9, findAge = 1e9, baseLight = 1;
    // качество: если кадры идут медленно, снижаем плотность пикселей и число снежинок
    var quality = 2, DPR_CAP = [1, 1.5, 2], COUNT_K = [0.55, 0.8, 1], slowSum = 0, slowN = -30;
    var WIND_K = [0.35, 0.65, 1], SCROLL_K = [0.05, 0.14, 0.3];

    function flake(fresh) {
      var u = Math.random(), z = u < 0.5 ? 0 : (u < 0.82 ? 1 : 2);
      var f = {
        z: z, x: Math.random() * W, y: fresh ? Math.random() * H : -24,
        r: [1.1 + Math.random() * 0.9, 1.9 + Math.random() * 1.4, 3.8 + Math.random() * 3][z],
        vy: [0.3 + Math.random() * 0.25, 0.6 + Math.random() * 0.4, 1.05 + Math.random() * 0.6][z],
        a: [0.62, 0.84, 0.6][z] * (0.75 + Math.random() * 0.25),
        sa: 0.2 + Math.random() * 0.55, sf: 0.0006 + Math.random() * 0.0012, ph: Math.random() * 6.283,
        hex: -1, rot: 0, vr: 0
      };
      if (z > 0 && Math.random() < (z === 2 ? 0.5 : 0.1)) {
        f.hex = Math.random() < 0.5 ? 0 : 1;
        f.r = z === 2 ? 7 + Math.random() * 6 : 4.5 + Math.random() * 2;
        f.a = z === 2 ? 0.92 : 0.8;
        f.rot = Math.random() * 6.283;
        f.vr = (Math.random() - 0.5) * 0.024;
        f.vy *= 0.8;
      }
      return f;
    }

    function fit(force) {
      var w = window.innerWidth, h = cv.clientHeight || window.innerHeight;
      // адресная строка телефона меняет высоту при прокрутке: холст из-за этого не трогаем
      if (!force && w === W && Math.abs(h - H) < 90) return;
      W = w; H = h;
      dpr = Math.min(window.devicePixelRatio || 1, DPR_CAP[quality]);
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
      var n = Math.round(FS.clamp(Math.round(W * H / (W < 720 ? 6800 : 10500)), 28, W < 720 ? 70 : 200) * COUNT_K[quality]);
      while (dots.length + hexes.length > n) { if (dots.length > hexes.length * 5) dots.pop(); else hexes.pop(); }
      while (dots.length + hexes.length < n) { var f = flake(true); (f.hex < 0 ? dots : hexes).push(f); }
    }

    /** Полосы секций на экране: [верх, низ, светлая?]. Секции идут во всю ширину, хватает координаты y. */
    function scanBands(refind) {
      var i, r;
      if (refind) {
        findAge = 0;
        bandEls = FS.qsa('[data-section][data-tone]');
        var bg = window.getComputedStyle(document.body).backgroundColor.match(/\d+/g) || [255, 255, 255];
        baseLight = (+bg[0] * 0.3 + +bg[1] * 0.59 + +bg[2] * 0.11) > 128 ? 1 : 0;
      }
      bands.length = 0;
      for (i = 0; i < bandEls.length; i++) {
        if (bandEls[i].classList.contains('site-header')) continue;
        r = bandEls[i].getBoundingClientRect();
        if (r.height > 0 && r.bottom > 0 && r.top < H) bands.push(r.top, r.bottom, bandEls[i].getAttribute('data-tone') === 'dusk' || bandEls[i].classList.contains('ny-gift') ? 0 : 1);
      }
    }
    function lightAt(y) {
      for (var i = 0; i < bands.length; i += 3) if (y >= bands[i] && y < bands[i + 1]) return bands[i + 2];
      return baseLight;
    }

    function move(f, dt) {
      f.y += f.vy * dt - sv * SCROLL_K[f.z];
      f.x += (wind * WIND_K[f.z] + Math.sin(time * f.sf + f.ph) * f.sa) * dt;
      var m = f.r * 2 + 6;
      if (f.y > H + m) { f.y = -m; f.x = Math.random() * W; }
      else if (f.y < -m - 30) { f.y = H + m; f.x = Math.random() * W; }
      if (f.x > W + m) f.x = -m; else if (f.x < -m) f.x = W + m;
    }

    function step(now) {
      raf = requestAnimationFrame(step);
      var dt = last ? Math.min(now - last, 48) / 16.667 : 1;
      if (last && quality > 0) {
        // первые кадры после запуска не считаем: там переход и вставка блоков
        if (slowN >= 0) slowSum += Math.min(now - last, 100);
        if (++slowN >= 50) {
          if (slowSum / slowN > 23) { quality--; fit(true); }
          slowSum = 0; slowN = 0;
        }
      }
      last = now;
      time += dt * 16.667;
      // скорость прокрутки: снег «отстаёт» от страницы, ближний слой сильнее
      var s = window.pageYOffset || 0;
      var ds = FS.clamp(s - sy, -80, 80);
      sy = s;
      sv += (ds - sv) * 0.35;
      bandAge += dt; findAge += dt;
      if (ds !== 0 || bandAge > 30) { scanBands(findAge > 150); bandAge = 0; }
      // ветер: медленное дыхание плюс толчки от движения мыши
      push *= Math.pow(0.955, dt);
      wind += ((Math.sin(time * 0.00031) * 0.32 + push) - wind) * Math.min(1, 0.06 * dt);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      var i, f, p, q, R;
      for (i = 0; i < dots.length; i++) {
        f = dots[i];
        move(f, dt);
        R = f.r * 2;
        ctx.globalAlpha = f.a;
        ctx.drawImage(spr[lightAt(f.y)][f.z], f.x - R, f.y - R, R * 2, R * 2);
      }
      for (i = 0; i < hexes.length; i++) {
        f = hexes[i];
        move(f, dt);
        f.rot += f.vr * dt;
        var c = Math.cos(f.rot) * dpr, sn = Math.sin(f.rot) * dpr;
        ctx.setTransform(c, sn, -sn, c, f.x * dpr, f.y * dpr);
        ctx.globalAlpha = f.a;
        ctx.drawImage(hexSpr[lightAt(f.y)][f.hex], -f.r, -f.r, f.r * 2, f.r * 2);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (parts.length) {
        ctx.lineCap = 'round';
        var drag = Math.pow(0.955, dt);
        for (i = parts.length - 1; i >= 0; i--) {
          p = parts[i];
          p.life += dt;
          if (p.life >= p.max) { parts.splice(i, 1); continue; }
          q = 1 - p.life / p.max;
          if (p.k === 0) {           // искра салюта
            p.vx *= drag;
            p.vy = p.vy * drag + 0.085 * dt;
            p.x += p.vx * dt; p.y += p.vy * dt;
            ctx.globalAlpha = q * (0.7 + Math.random() * 0.3);
            ctx.strokeStyle = p.c;
            ctx.lineWidth = p.s * (0.45 + 0.55 * q);
            ctx.beginPath();
            ctx.moveTo(p.x - p.vx * 2.4, p.y - p.vy * 2.4);
            ctx.lineTo(p.x, p.y);
            ctx.stroke();
          } else {                   // снежинка из-под курсора
            p.x += (p.vx + wind * 0.5) * dt; p.y += p.vy * dt;
            ctx.globalAlpha = q * 0.9;
            R = p.s * 2;
            ctx.drawImage(spr[lightAt(p.y)][1], p.x - R, p.y - R, R * 2, R * 2);
          }
        }
      }
      ctx.globalAlpha = 1;
    }

    function burst(x, y, o) {
      o = o || {};
      if (parts.length > 420) return;
      var n = o.n || 18, colors = o.colors || SPARKS, i, a, sp;
      for (i = 0; i < n; i++) {
        a = o.up ? -Math.PI / 2 + (Math.random() - 0.5) * 2.3 : Math.random() * 6.283;
        sp = (o.power || 4) * (0.3 + Math.random() * 0.8);
        parts.push({
          k: 0, x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (o.lift || 0),
          life: 0, max: 34 + Math.random() * 30, s: 1.3 + Math.random() * 1.7,
          c: colors[Math.floor(Math.random() * colors.length)]
        });
      }
    }

    function onMove(e) {
      if (mx != null) {
        var dx = e.clientX - mx, dy = e.clientY - my;
        push = FS.clamp(push + dx * 0.01, -3.2, 3.2);
        trail += Math.sqrt(dx * dx + dy * dy);
        if (trail > 36 && !FS.touch && parts.length < 300) {
          trail = 0;
          parts.push({
            k: 1, x: e.clientX + (Math.random() - 0.5) * 12, y: e.clientY + 8 + Math.random() * 8,
            vx: (Math.random() - 0.5) * 0.6, vy: 0.35 + Math.random() * 0.5,
            life: 0, max: 38 + Math.random() * 24, s: 1.1 + Math.random() * 1.7
          });
        }
      }
      mx = e.clientX; my = e.clientY;
    }
    // искры из-под главных кнопок
    function onClick(e) {
      var b = e.target && e.target.closest && e.target.closest('.btn--sunset');
      if (!b) return;
      var x = e.clientX, y = e.clientY;
      if (!x && !y) { var r = b.getBoundingClientRect(); x = r.left + r.width / 2; y = r.top + r.height / 2; }
      burst(x, y, { n: 20, power: 4.6, lift: 1.2 });
    }
    function onVis() {
      if (document.hidden) { cancelAnimationFrame(raf); raf = 0; }
      else if (!raf) { last = 0; slowSum = 0; slowN = -10; sy = window.pageYOffset || 0; raf = requestAnimationFrame(step); }
    }
    var onResize = FS.throttleRAF(function () { if (cv.parentNode) fit(false); });

    fit(true);
    window.addEventListener('mousemove', onMove, { passive: true });
    window.addEventListener('resize', onResize);
    document.addEventListener('click', onClick, true);
    document.addEventListener('visibilitychange', onVis);
    if (!document.hidden) raf = requestAnimationFrame(step);

    return {
      burst: burst,
      destroy: function () {
        cancelAnimationFrame(raf); raf = 0;
        window.removeEventListener('mousemove', onMove, { passive: true });
        window.removeEventListener('resize', onResize);
        document.removeEventListener('click', onClick, true);
        document.removeEventListener('visibilitychange', onVis);
        dots.length = hexes.length = parts.length = 0;
        drop(cv);
      }
    };
  }

  /* ---------------- запуск ---------------- */
  function init(c) {
    if (inited) return;
    inited = true;
    cfg = (c && c.theme && c.theme.newYear) || {};
    mode = ['button', 'on', 'auto', 'off'].indexOf(cfg.mode) !== -1 ? cfg.mode : 'button';
    if (mode === 'off') { root.classList.remove('ny'); return; }

    var showToggle = cfg.showToggle !== false;
    var def = mode === 'on' || (mode === 'auto' && inSeason(mskNow()));
    // без кнопки посетитель не может включить режим сам, но его отказ от снега уважаем
    want = def;

    buildDock(showToggle);
    if (want) apply(true, true); else root.classList.remove('ny');


    if (motionQuery && motionQuery.addEventListener) {
      motionQuery.addEventListener('change', function () {
        if (reducedMotion()) {
          cancelTransition();
          apply(want, true);
        }
        syncEngine();
      });
    }
  }

  FS.whenReady(init);
})();
