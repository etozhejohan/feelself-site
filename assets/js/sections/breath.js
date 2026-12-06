/* =========================================================================
   Секция «Минута для себя» (breath): дыхательная практика.
   Сцена: закат над Волгой. Солнце = круг дыхания, вода рисуется на canvas.
   ========================================================================= */
(function () {
  'use strict';

  var FS = window.FS;
  if (!FS || !FS.section) return;

  var S_MIN = 0.6;      // размер солнца на выдохе
  var S_MAX = 1;        // на вдохе
  var S_REST = 0.8;     // в покое
  var MAX_DOTS = 12;    // больше циклов показываем числом
  var AWAY_MS = 2000;   // сколько секция может быть вне экрана до паузы

  /* ---------------- разбор контента ---------------- */
  function num(v, d) {
    var n = parseFloat(String(v == null ? '' : v).replace(',', '.'));
    return isFinite(n) ? n : d;
  }
  function text(v) { return String(v == null ? '' : v).trim(); }
  /** Тип фазы по смыслу подписи: вдох, выдох или удержание. */
  function kindOf(label) {
    var s = String(label || '').toLowerCase();
    if (s.indexOf('выдох') !== -1 || s.indexOf('выдых') !== -1 || /exhale|breathe out/.test(s)) return 'out';
    if (s.indexOf('вдох') !== -1 || s.indexOf('вдых') !== -1 || /inhale|breathe in/.test(s)) return 'in';
    return 'hold';
  }
  function readPhases(list) {
    if (!Array.isArray(list)) return [];
    return list.map(function (p) {
      p = FS.isObj(p) ? p : {};
      var label = text(p.label);
      return { label: label, seconds: Math.min(num(p.seconds, 0), 120), kind: kindOf(label) };
    }).filter(function (p) { return p.seconds > 0; });
  }
  function readCycles(v) {
    var n = Math.round(num(v, 4));
    return FS.clamp(n, 1, 99);
  }
  /** '#ffc857' -> '255,200,87' (для canvas). */
  function rgb(hex, fallback) {
    var m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if (!m) return fallback;
    var h = m[1];
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255);
  }
  function mod(a, n) { return ((a % n) + n) % n; }

  FS.section('breath', function (el, c) {
    var b = FS.isObj(c && c.breath) ? c.breath : {};
    var phases = readPhases(b.phases);
    var cycles = readCycles(b.cycles);
    var canRun = phases.length > 0;
    var T = {
      title: text(b.title),
      lead: text(b.lead),
      start: text(b.button) || 'Начать',
      stop: text(b.stop) || 'Остановить',
      resume: text(b.resume) || 'Продолжить',
      pause: text(b.pause) || 'пауза',
      done: text(b.done),
      cta: text(b.cta) || 'Записаться на пробное',
      note: text(b.disclaimer),
      stopped: 'Практика остановлена'
    };

    /* ---------------- разметка ---------------- */
    var i, dotsHtml = '';
    if (canRun && cycles <= MAX_DOTS) {
      for (i = 0; i < cycles; i++) dotsHtml += '<span class="s-breath__dot"></span>';
      dotsHtml = '<div class="s-breath__dots" aria-hidden="true">' + dotsHtml + '</div>';
    } else if (canRun) {
      dotsHtml = '<div class="s-breath__lap small" aria-hidden="true"></div>';
    }

    el.innerHTML =
      '<div class="s-breath__air">' +
        '<div class="s-breath__sky" aria-hidden="true"></div>' +
        '<div class="s-breath__night" aria-hidden="true"></div>' +
        '<div class="container">' +
          (T.title || T.lead
            ? '<header class="s__head s-breath__head">' +
                (T.title ? '<h2 class="h2" data-split>' + FS.esc(T.title) + '</h2>' : '') +
                (T.lead ? '<p class="lead" data-reveal data-reveal-delay="0.15">' + FS.esc(T.lead) + '</p>' : '') +
              '</header>'
            : '') +
          '<div class="s-breath__stage">' +
            '<div class="s-breath__orb" aria-hidden="true"><span class="s-breath__halo"></span><span class="s-breath__sun"></span></div>' +
            '<svg class="s-breath__ring" viewBox="0 0 100 100" aria-hidden="true" focusable="false">' +
              '<circle class="s-breath__track" cx="50" cy="50" r="48.5"/>' +
              '<g class="s-breath__progs">' +
                '<circle class="s-breath__prog" cx="50" cy="50" r="48.5" pathLength="100"/>' +
                '<circle class="s-breath__prog" cx="50" cy="50" r="48.5" pathLength="100"/>' +
              '</g>' +
            '</svg>' +
            '<div class="s-breath__center" aria-hidden="true">' +
              '<span class="s-breath__labels"><span class="s-breath__label"></span><span class="s-breath__label"></span></span>' +
              '<span class="s-breath__count"></span>' +
            '</div>' +
            '<div class="s-breath__done">' +
              (T.done ? '<p class="h3 s-breath__phrase">' + FS.esc(T.done) + '</p>' : '') +
              '<button class="btn btn--sunset" type="button" data-book data-book-topic="Пробное занятие">' + FS.esc(T.cta) + '</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="s-breath__shore">' +
        '<div class="s-breath__water" aria-hidden="true"><canvas class="s-breath__canvas"></canvas></div>' +
        '<svg class="s-breath__bank" viewBox="0 0 1200 24" preserveAspectRatio="none" aria-hidden="true" focusable="false">' +
          '<path d="M0 24V15c70-5 130 2 210-2 90-5 130-9 215-6 100 4 170 8 270 4 95-4 150-10 240-6 100 4 180 5 265 1v14z"/>' +
        '</svg>' +
        '<div class="container s-breath__panel">' +
          (canRun
            ? '<div class="s-breath__controls" data-reveal>' + dotsHtml +
                '<button class="btn btn--sunset s-breath__btn" type="button"><span class="s-breath__btn-text">' + FS.esc(T.start) + '</span></button>' +
              '</div>'
            : '') +
          (T.note ? '<p class="tiny s-breath__note" data-reveal="fade">' + FS.esc(T.note) + '</p>' : '') +
        '</div>' +
      '</div>' +
      '<p class="sr-only s-breath__live" role="status" aria-live="polite" aria-atomic="true"></p>';

    var q = function (s) { return el.querySelector(s); };
    var sun = q('.s-breath__sun'), halo = q('.s-breath__halo');
    var progs = FS.qsa('.s-breath__prog', el);
    var labels = FS.qsa('.s-breath__label', el), countEl = q('.s-breath__count');
    var btn = q('.s-breath__btn'), btnText = q('.s-breath__btn-text');
    var dots = FS.qsa('.s-breath__dot', el), lap = q('.s-breath__lap');
    var live = q('.s-breath__live');
    var shore = q('.s-breath__shore'), canvas = q('.s-breath__canvas');
    var ctx = canvas.getContext ? canvas.getContext('2d') : null;

    var G = window.gsap || null;
    var motion = !FS.reduced;
    var ease = (G && G.parseEase && G.parseEase('sine.inOut')) || function (p) { return 0.5 - Math.cos(Math.PI * p) / 2; };

    el.classList.toggle('is-still', !motion);

    /* ---------------- состояние ---------------- */
    var st = {
      mode: 'idle',            // idle | settle | run | paused | done
      resumeTo: 'run',
      cycle: 0, phase: 0, t: 0,
      from: S_REST, to: S_REST, scale: S_REST,
      settle: 0, settleDur: 1.1, settleFrom: S_REST, settleTo: S_REST,
      glow: 0.45, glowTo: 0.45,
      sunVis: 1,               // 1 = солнце над водой, 0 = село
      clock: 0, lastCount: -1, rippleAt: 0,
      li: 0, pi: 0
    };
    function active() { return st.mode === 'run' || st.mode === 'settle' || st.mode === 'paused'; }
    function setMode(m) {
      st.mode = m;
      el.setAttribute('data-state', m === 'settle' ? 'run' : m);
    }
    function say(msg) { if (live) live.textContent = msg || ''; }
    function vibrate() {
      if (typeof navigator.vibrate !== 'function') return;
      try { navigator.vibrate(30); } catch (e) { /* не поддерживается */ }
    }

    /* ---------------- мелкие перерисовки ---------------- */
    function showLabel(str) {
      var out = labels[st.li];
      st.li = 1 - st.li;
      var inn = labels[st.li];
      inn.textContent = str;
      if (G && motion) {
        G.killTweensOf(labels);
        G.to(out, { opacity: 0, y: -10, duration: 0.35, ease: 'power2.out' });
        G.fromTo(inn, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.9, ease: 'power3.out' });
      } else {
        out.textContent = '';
        out.style.opacity = 0;
        inn.style.opacity = 1;
      }
    }
    function setCount(v) {
      if (v === st.lastCount) return;
      st.lastCount = v;
      countEl.textContent = v === '' ? '' : String(v);
    }
    function setProg(node, p) {
      node.style.strokeDasharray = (p * 100).toFixed(2) + ' 100';
      node.style.opacity = p < 0.004 ? 0 : 1;
    }
    /** Новая фаза: прошлое кольцо мягко гаснет, новое растёт с нуля. */
    function swapProg() {
      var old = progs[st.pi];
      st.pi = 1 - st.pi;
      var cur = progs[st.pi];
      if (G && motion) {
        G.killTweensOf(cur);
        G.to(old, { opacity: 0, duration: 0.8, ease: 'power1.out', overwrite: true });
      } else {
        old.style.opacity = 0;
      }
      setProg(cur, 0);
    }
    function paintDots() {
      var on = active();
      dots.forEach(function (d, n) {
        d.classList.toggle('is-done', st.mode === 'done' || (on && n < st.cycle));
        d.classList.toggle('is-current', on && n === st.cycle);
      });
      if (lap) lap.textContent = on ? (st.cycle + 1) + ' / ' + cycles : (st.mode === 'done' ? cycles + ' / ' + cycles : '');
    }
    function setButton(str, primary) {
      if (!btn) return;
      btn.classList.toggle('btn--sunset', primary);
      btn.classList.toggle('btn--ghost', !primary);
      if (btnText.textContent === str) return;
      btnText.textContent = str;
      if (G && motion) G.fromTo(btnText, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.55, ease: 'power3.out', overwrite: true });
    }

    /* ---------------- ход практики ---------------- */
    function enterPhase() {
      var ph = phases[st.phase];
      st.t = 0;
      st.from = st.scale;
      st.to = ph.kind === 'in' ? S_MAX : (ph.kind === 'out' ? S_MIN : st.scale);
      st.glowTo = ph.kind === 'hold' ? 1 : (ph.kind === 'in' ? 0.7 : 0.3);
      st.rippleAt = 1.7;
      showLabel(ph.label);
      setCount(Math.ceil(ph.seconds));
      swapProg();
      paintDots();
      say(ph.label);
      vibrate();
      if (motion && ph.kind !== 'hold') ripple(ph.kind === 'in' ? 1 : 0.8);
    }
    /** Следующая фаза; false, если все циклы пройдены. */
    function nextPhase() {
      st.phase++;
      if (st.phase >= phases.length) {
        st.phase = 0;
        st.cycle++;
        if (st.cycle >= cycles) return false;
      }
      enterPhase();
      return true;
    }
    function beginSettle(dur) {
      var first = phases[0].kind;
      st.settle = 0;
      st.settleDur = dur;
      st.settleFrom = st.scale;
      st.settleTo = first === 'in' ? S_MIN : (first === 'out' ? S_MAX : S_REST);
      st.glowTo = 0.4;
      setMode('settle');
    }
    function clearCenter() {
      labels.forEach(function (l) { if (G) G.killTweensOf(l); l.textContent = ''; });
      st.lastCount = -1;
      countEl.textContent = '';
      progs.forEach(function (p) { if (G) G.killTweensOf(p); setProg(p, 0); });
    }
    function start() {
      if (!canRun) return;
      var fromDone = st.mode === 'done';
      st.cycle = 0; st.phase = 0; st.t = 0;
      clearCenter();
      if (motion) {
        beginSettle(fromDone ? 2.2 : 1.1);   // солнце плавно приходит в исходный размер
      } else {
        setMode('run');
        enterPhase();
      }
      paintDots();
      setButton(T.stop, false);
      wake();
    }
    function stop() {
      if (!active()) return;
      setMode('idle');
      st.glowTo = 0.45;
      paintDots();
      setButton(T.start, true);
      say(T.stopped);
      wake();
    }
    function finish() {
      setMode('done');
      st.glowTo = 0;
      paintDots();
      setButton(T.start, false);
      say(T.done);
      wake();
    }
    function pause() {
      if (st.mode !== 'run' && st.mode !== 'settle') return;
      st.resumeTo = st.mode;
      setMode('paused');
      if (st.resumeTo === 'run') { showLabel(T.pause); setCount(''); }
      setButton(T.resume, true);
      say(T.pause);
      wake();
    }
    /** Продолжаем с начала текущей фазы, чтобы вдох или выдох получился целым. */
    function resume() {
      if (st.mode !== 'paused') return;
      setButton(T.stop, false);
      if (st.resumeTo === 'settle') {
        beginSettle(1.1);
      } else {
        setMode('run');
        enterPhase();
      }
      wake();
    }

    /* ---------------- кадр ---------------- */
    function update(dt) {
      st.clock += dt;
      var ph, p, target;

      if (st.mode === 'settle') {
        st.settle += dt;
        p = Math.min(1, st.settle / st.settleDur);
        st.scale = FS.lerp(st.settleFrom, st.settleTo, ease(p));
        if (p >= 1) { setMode('run'); enterPhase(); }
      } else if (st.mode === 'run') {
        ph = phases[st.phase];
        st.t += dt;
        if (st.t >= ph.seconds) {
          var over = st.t - ph.seconds;
          st.scale = st.to;
          if (!nextPhase()) { finish(); return; }
          ph = phases[st.phase];
          st.t = Math.min(over, ph.seconds * 0.5);
        }
        p = st.t / ph.seconds;
        st.scale = FS.lerp(st.from, st.to, ease(p));
        setCount(Math.max(1, Math.ceil(ph.seconds - st.t - 0.0001)));
        if (motion) {
          setProg(progs[st.pi], p);
          // рябь в ритме дыхания: пока идёт вдох или выдох
          if (ph.kind !== 'hold' && st.t >= st.rippleAt && ph.seconds - st.t > 1.2) {
            st.rippleAt += 1.7;
            ripple(0.55);
          }
        }
      } else if (st.mode === 'idle' || st.mode === 'done') {
        // покой: солнце едва заметно дышит само
        target = S_REST + (motion && st.mode === 'idle' ? 0.028 * Math.sin(st.clock * 0.9) : 0);
        st.scale += (target - st.scale) * (1 - Math.exp(-dt * 2.2));
      }

      st.glow += (st.glowTo - st.glow) * (1 - Math.exp(-dt * 2.6));
      st.sunVis += ((st.mode === 'done' ? 0 : 1) - st.sunVis) * (1 - Math.exp(-dt * 1.3));

      if (motion) {
        renderSun();
        drawWater();
      }
    }
    function renderSun() {
      var pulse = 1 + 0.045 * st.glow * Math.sin(st.clock * 1.7);
      sun.style.transform = 'scale(' + st.scale.toFixed(4) + ')';
      halo.style.transform = 'scale(' + (st.scale * pulse).toFixed(4) + ')';
      halo.style.opacity = (0.22 + 0.68 * st.glow).toFixed(3);
    }

    /* ---------------- вода (canvas) ---------------- */
    var W = 0, H = 0, waves = [], glints = [], sparks = [], ripples = [];
    var col = { glint: '255,200,87', glint2: '255,179,138', foam: '247,241,245', wave: '169,140,240' };

    function readColors() {
      var cs = window.getComputedStyle(el);
      col.glint = rgb(cs.getPropertyValue('--breath-glint'), col.glint);
      col.glint2 = rgb(cs.getPropertyValue('--breath-glint-2'), col.glint2);
      col.foam = rgb(cs.getPropertyValue('--breath-foam'), col.foam);
      col.wave = rgb(cs.getPropertyValue('--breath-wave'), col.wave);
    }
    function buildWater() {
      // свой генератор, чтобы картинка не прыгала при изменении размера
      var seed = 11;
      function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
      var n, d;
      waves = [];
      for (n = 0; n < 7; n++) {
        d = (n + 1) / 7.6;
        waves.push({ y: Math.pow(d, 1.6), a: 0.8 + 4.4 * d, k: 0.024 - 0.013 * d, s: 0.45 + 0.35 * rnd(), p: rnd() * 6.283, alpha: 0.07 + 0.1 * d, lw: 0.8 + 1.3 * d });
      }
      glints = [];
      var amb = FS.clamp(Math.round(W / 15), 28, 110);
      for (n = 0; n < amb; n++) {
        glints.push({ y: 0.03 + 0.97 * Math.pow(rnd(), 1.3), x: rnd(), len: 14 + 38 * rnd(), f: 0.3 + 0.8 * rnd(), p: rnd() * 6.283, a: 0.1 + 0.2 * rnd(), v: (rnd() - 0.5) * 7 });
      }
      sparks = [];
      for (n = 0; n < 120; n++) {
        sparks.push({ y: 0.012 + 0.988 * Math.pow(rnd(), 1.5), x: rnd() + rnd() - 1, len: 10 + 30 * rnd(), f: 0.6 + 1.4 * rnd(), p: rnd() * 6.283, a: 0.5 + 0.5 * rnd() });
      }
    }
    function resizeWater() {
      if (!ctx) return;
      var r = shore.getBoundingClientRect();
      var w = Math.round(r.width), h = Math.round(r.height);
      if (!w || !h || (w === W && h === H)) return;
      W = w; H = h;
      var dpr = Math.min(window.devicePixelRatio || 1, W > 1200 ? 1.5 : 2);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      buildWater();
      drawWater();
    }
    function ripple(strength) {
      if (ripples.length > 10) ripples.shift();
      ripples.push({ t0: st.clock, life: 5.2, a: strength });
    }
    function drawWater() {
      if (!ctx || !W) return;
      var t = motion ? st.clock : 2.4;
      var br = FS.clamp((st.scale - S_MIN) / (S_MAX - S_MIN), 0, 1);
      var cx = W / 2, n, o, x, y, s, fl, a, len;

      ctx.clearRect(0, 0, W, H);
      ctx.lineCap = 'round';

      // спокойные длинные волны
      ctx.strokeStyle = 'rgb(' + col.wave + ')';
      for (n = 0; n < waves.length; n++) {
        o = waves[n];
        y = 4 + (H - 8) * o.y;
        ctx.globalAlpha = o.alpha;
        ctx.lineWidth = o.lw;
        ctx.beginPath();
        for (x = -20; x <= W + 20; x += 18) {
          s = y + o.a * Math.sin(x * o.k + t * o.s + o.p) + o.a * 0.35 * Math.sin(x * o.k * 2.7 - t * o.s * 1.3 + o.p * 1.7);
          if (x === -20) ctx.moveTo(x, s); else ctx.lineTo(x, s);
        }
        ctx.stroke();
      }

      // редкие блики по всей воде
      ctx.strokeStyle = 'rgb(' + col.foam + ')';
      for (n = 0; n < glints.length; n++) {
        o = glints[n];
        fl = 0.5 + 0.5 * Math.sin(t * o.f + o.p);
        a = o.a * fl;
        if (a < 0.012) continue;
        s = 0.3 + 0.7 * o.y;
        len = o.len * s;
        x = mod(o.x * W + t * o.v * s, W + 80) - 40;
        y = 3 + (H - 6) * o.y + Math.sin(t * 0.8 + o.p) * 1.6 * s;
        ctx.globalAlpha = a;
        ctx.lineWidth = 0.8 + 1.5 * s;
        ctx.beginPath();
        ctx.moveTo(x - len / 2, y);
        ctx.lineTo(x + len / 2, y);
        ctx.stroke();
      }

      // солнечная дорожка: шире и ярче на вдохе
      if (st.sunVis > 0.01) {
        var pathW = Math.min(W * 0.22, 190);
        var big = FS.clamp(W / 640, 1, 1.6);   // на широком экране блики крупнее
        var power = st.sunVis * (0.5 + 0.5 * br);
        ctx.globalCompositeOperation = 'lighter';
        for (n = 0; n < sparks.length; n++) {
          o = sparks[n];
          fl = 0.5 + 0.5 * Math.sin(t * o.f + o.p);
          a = o.a * (0.2 + 0.8 * fl * fl) * (1 - 0.55 * o.y) * power;
          if (a < 0.012) continue;
          s = 0.3 + 0.7 * o.y;
          len = o.len * s * big;
          x = cx + o.x * (5 + pathW * Math.pow(o.y, 0.8)) * (0.72 + 0.4 * br);
          y = 2 + (H - 4) * o.y + Math.sin(t * 0.9 + o.p) * 1.4 * s;
          ctx.strokeStyle = 'rgb(' + (o.y < 0.42 ? col.glint : col.glint2) + ')';
          ctx.globalAlpha = Math.min(1, a);
          ctx.lineWidth = (1 + 2.2 * s) * (0.6 + 0.4 * big);
          ctx.beginPath();
          ctx.moveTo(x - len / 2, y);
          ctx.lineTo(x + len / 2, y);
          ctx.stroke();
        }
        ctx.globalCompositeOperation = 'source-over';
      }

      // круги по воде от солнца
      if (ripples.length) {
        var aspect = FS.clamp(W / H * 0.6, 1.8, 3.4), age, e, ry;
        ctx.strokeStyle = 'rgb(' + col.foam + ')';
        for (n = ripples.length - 1; n >= 0; n--) {
          o = ripples[n];
          age = (st.clock - o.t0) / o.life;
          if (age >= 1) { ripples.splice(n, 1); continue; }
          e = 1 - Math.pow(1 - age, 2.2);
          ry = 5 + e * H * 1.15;
          a = Math.pow(1 - age, 1.6) * Math.min(1, age * 7) * 0.62 * o.a;
          ctx.globalAlpha = a;
          ctx.lineWidth = 1 + 2.4 * e;
          ctx.beginPath();
          ctx.ellipse(cx, 0, ry * aspect, ry, 0, 0, Math.PI);
          ctx.stroke();
          // второй, тонкий контур чуть позади
          ctx.globalAlpha = a * 0.45;
          ctx.lineWidth = 0.8 + 1.2 * e;
          ctx.beginPath();
          ctx.ellipse(cx, 0, ry * aspect * 0.9, ry * 0.9, 0, 0, Math.PI);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    }

    /* ---------------- цикл кадров: только когда секция видна ---------------- */
    var looping = false, last = 0, rafId = 0, inView = !('IntersectionObserver' in window), awayTimer = 0;
    function needLoop() {
      if (document.hidden || !inView) return false;
      return motion || st.mode === 'run' || st.mode === 'settle';
    }
    function tick() {
      var now = window.performance && performance.now ? performance.now() : Date.now();
      var dt = last ? Math.min((now - last) / 1000, 0.1) : 0;
      last = now;
      update(dt);
    }
    function rafTick() {
      tick();
      if (looping) rafId = window.requestAnimationFrame(rafTick);
    }
    function wake() {
      var need = needLoop();
      if (need && !looping) {
        looping = true;
        last = 0;
        if (G) G.ticker.add(tick); else rafId = window.requestAnimationFrame(rafTick);
      } else if (!need && looping) {
        looping = false;
        if (G) G.ticker.remove(tick); else window.cancelAnimationFrame(rafId);
      }
    }

    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        inView = entries[entries.length - 1].isIntersecting;
        clearTimeout(awayTimer);
        if (!inView) awayTimer = setTimeout(pause, AWAY_MS);   // ушли надолго: пауза
        wake();
      }, { threshold: 0 }).observe(el);
    }
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) pause();
      wake();
    });

    if ('ResizeObserver' in window) new ResizeObserver(FS.throttleRAF(resizeWater)).observe(shore);
    else window.addEventListener('resize', FS.throttleRAF(resizeWater));

    FS.on('ny:change', function () {
      setTimeout(function () { readColors(); if (!looping) drawWater(); }, 60);
    });

    /* ---------------- управление ---------------- */
    if (btn) {
      btn.addEventListener('click', function () {
        if (st.mode === 'paused') resume();
        else if (active()) stop();
        else start();
      });
    }
    el.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && active()) {
        stop();
        if (btn) btn.focus();
      }
    });

    setMode('idle');
    readColors();
    resizeWater();
    wake();
  });
})();
