/* =========================================================================
   Секция «Фотогалерея» (id gallery)
   Идея: шёлковая лента, которую можно тянуть. Она едет по инерции, фото
   слегка наклоняются по ходу движения, внутри карточек лёгкий параллакс.
   Клик по фото открывает просмотр с плавным увеличением из миниатюры (FLIP).
   ========================================================================= */
(function () {
  'use strict';

  var FS = window.FS;
  if (!FS || !FS.section) return;

  var EMPTY = 'Здесь появится фото';
  var DRAG_PX = 6;            // порог: дальше это уже перетаскивание, а не клик
  var TWO_ROWS_AFTER = 12;    // больше 12 фото: две ленты навстречу друг другу
  var TAU_GLIDE = 340;        // «длина» инерции, мс
  var SKEW_K = 2.4;           // градусов наклона на 1 px/мс скорости
  var SKEW_MAX = 5.5;
  var PARALLAX = 0.07;        // доля ширины карточки (запас картинки 8% с каждой стороны)
  var DRIFT = 0.018;          // px/мс, медленный ход двух лент
  var INTRO = 150;            // px, откуда лента «приезжает» при первом показе

  // ритм ленты: высокое, широкое, квадрат; края чередуются
  var SHAPES = [
    ['tall', 'top'], ['wide', 'bottom'], ['square', 'top'],
    ['tall', 'top'], ['wide', 'top'], ['square', 'bottom']
  ];

  function str(v) { return typeof v === 'string' ? v.trim() : (v == null ? '' : String(v)); }
  function now() { return window.performance && performance.now ? performance.now() : Date.now(); }
  function rectOf(node) { var r = node.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }
  function lerpRect(a, b, t) {
    return { x: FS.lerp(a.x, b.x, t), y: FS.lerp(a.y, b.y, t), w: FS.lerp(a.w, b.w, t), h: FS.lerp(a.h, b.h, t) };
  }
  function easeOut(t) { return 1 - Math.pow(1 - t, 4); }
  function easeOutSoft(t) { return 1 - Math.pow(1 - t, 3); }
  function focusQuiet(node) { try { node.focus({ preventScroll: true }); } catch (e) { try { node.focus(); } catch (e2) {} } }

  /** Маленький твин на rAF: step(eased 0..1), done(). */
  function tween(ms, ease, step, done) {
    var t0 = now(), raf = 0, dead = false;   // время идёт с момента запуска: на слабом устройстве твин догоняет, а не отстаёт
    function frame() {
      if (dead) return;
      var p = ms > 0 ? FS.clamp((now() - t0) / ms, 0, 1) : 1;
      step(ease(p));
      if (p < 1) raf = requestAnimationFrame(frame);
      else if (done) done();
    }
    raf = requestAnimationFrame(frame);
    return { kill: function () { dead = true; cancelAnimationFrame(raf); } };
  }

  /* ---------------------------------------------------------------------
     Лента: перетаскивание, инерция, наклон, параллакс
     --------------------------------------------------------------------- */
  function createRibbon(vp, o) {
    var track = FS.qs('.s-gallery__track', vp);
    var ms = FS.qsa('.s-gallery__cell', track).map(function (cell) {
      return { cell: cell, card: FS.qs('.s-gallery__card', cell), media: FS.qs('.s-gallery__media', cell), left: 0, w: 0, on: false, primed: false };
    });
    var calm = FS.reduced;
    var s = {
      x: 0, px: 0, target: 0, min: 0, vpW: 0, trackW: 0,
      vel: 0, skew: 0, tau: TAU_GLIDE, dragging: false, raf: 0, last: 0,
      drift: calm ? 0 : (o.drift || 0), idleUntil: 0, hover: false, focus: false,
      inView: false, near: !('IntersectionObserver' in window), pending: !calm && ('IntersectionObserver' in window),
      rx: null, rskew: null, suppressUntil: 0, placed: false
    };
    var p = null;

    function bound(v) { return FS.clamp(v, s.min, 0); }

    function measure() {
      s.vpW = vp.clientWidth;
      s.trackW = track.offsetWidth;
      s.min = Math.min(0, s.vpW - s.trackW);
      ms.forEach(function (m) { m.left = m.cell.offsetLeft; m.w = m.cell.offsetWidth; });
      if (s.pending) {
        // до первого показа лента стоит чуть в стороне, чтобы потом мягко приехать
        s.x = s.target = o.fromEnd ? s.min - INTRO : INTRO;
      } else if (!s.placed) {
        s.x = s.target = o.fromEnd ? s.min : 0;   // вторая лента стартует с конца
      } else if (!s.dragging) {
        s.target = bound(s.target); s.x = bound(s.x);
      }
      s.placed = true;
      s.px = s.x;
      vp.classList.toggle('is-static', s.min >= 0);
      render(true);
    }

    function render(force) {
      if (!force && s.rx === s.x && s.rskew === s.skew) return;
      s.rx = s.x; s.rskew = s.skew;
      track.style.transform = 'translate3d(' + s.x.toFixed(2) + 'px,0,0)';
      var i, m, l, r, c;
      for (i = 0; i < ms.length; i++) {
        m = ms[i]; l = m.left + s.x; r = l + m.w;
        // соседние картинки подгружаем заранее, чтобы при протяжке не было пустых ячеек
        if (!m.primed && s.near && r > -s.vpW && l < s.vpW * 2) {
          m.primed = true;
          var im = m.media.querySelector('img');
          if (im && im.loading === 'lazy') im.loading = 'eager';
        }
        if (r > -60 && l < s.vpW + 60) {
          if (!m.on) { m.on = true; m.cell.classList.add('is-on'); }   // слой только у видимых карточек
          if (!calm) {
            c = FS.clamp((l + m.w / 2 - s.vpW / 2) / (s.vpW / 2 + m.w / 2), -1, 1);
            m.card.style.transform = s.skew ? 'skewX(' + s.skew.toFixed(3) + 'deg)' : '';
            m.media.style.transform = 'translate3d(' + (-c * m.w * PARALLAX).toFixed(2) + 'px,0,0)';
          }
        } else if (m.on) {
          m.on = false;
          m.cell.classList.remove('is-on');
          m.card.style.transform = '';
        }
      }
      if (o.onMove) o.onMove(s.min < 0 ? FS.clamp(s.x / s.min, 0, 1) : 0, s.trackW ? Math.min(1, s.vpW / s.trackW) : 1, s.min < 0);
    }

    function alive() { return !!s.drift && s.inView && !document.hidden; }
    function drifting(t) { return alive() && !s.hover && !(s.focus && o.byKeys()) && !o.isPaused() && t > s.idleUntil && s.min < 0; }

    function tick(t) {
      s.raf = 0;
      var dt = s.last ? Math.min(250, Math.max(1, t - s.last)) : 16;   // честное время: при редких кадрах лента не замедляется
      s.last = t;
      if (!s.dragging) {
        if (drifting(t)) {
          s.tau = TAU_GLIDE;
          s.target += s.drift * Math.min(dt, 48);
          if (s.target <= s.min) { s.target = s.min; s.drift = Math.abs(s.drift); }
          else if (s.target >= 0) { s.target = 0; s.drift = -Math.abs(s.drift); }
        }
        if (calm) s.x = s.target;
        else {
          var d = s.target - s.x, step = d * (1 - Math.exp(-dt / s.tau)), least = Math.min(Math.abs(d), 0.012 * dt);
          s.x += Math.abs(step) < least ? (d < 0 ? -least : least) : step;   // хвост не тянется бесконечно
        }
        if (Math.abs(s.target - s.x) < 0.15) s.x = s.target;
      }
      var inst = (s.x - s.px) / dt;
      s.px = s.x;
      s.vel += (inst - s.vel) * Math.min(1, dt / 70);
      if (Math.abs(s.vel) < 0.002) s.vel = 0;
      var want = calm ? 0 : FS.clamp(s.vel * SKEW_K, -SKEW_MAX, SKEW_MAX);
      s.skew += (want - s.skew) * Math.min(1, dt / 110);
      if (Math.abs(s.skew) < 0.01 && Math.abs(want) < 0.01) s.skew = 0;
      render(false);
      if (s.dragging || s.x !== s.target || s.skew !== 0 || s.vel !== 0 || alive()) start();
      else s.last = 0;
    }
    function start() { if (!s.raf) s.raf = requestAnimationFrame(tick); }

    function glideTo(x, tau, instant) {
      s.pending = false;
      s.target = bound(x);
      s.tau = tau || TAU_GLIDE;
      if (instant || calm) { s.x = s.px = s.target; s.vel = 0; s.skew = 0; render(true); }
      start();
    }

    /* ----- указатель: мышь и палец ----- */
    vp.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      // лента ещё едет: касание её ловит, а не открывает фото
      if (Math.abs(s.vel) > 0.12) s.suppressUntil = now() + 400;
      s.idleUntil = now() + 4000;
      if (s.min >= 0) { p = null; return; }
      s.pending = false;
      s.target = s.x;   // остановить текущий ход
      p = { id: e.pointerId, type: e.pointerType, x0: e.clientX, y0: e.clientY, sx: s.x, off: 0, moved: false, samples: [{ t: e.timeStamp, x: e.clientX }] };
    });
    vp.addEventListener('pointermove', function (e) {
      if (!p || e.pointerId !== p.id) return;
      var dx = e.clientX - p.x0, dy = e.clientY - p.y0;
      if (!p.moved) {
        if (Math.abs(dx) < DRAG_PX && Math.abs(dy) < DRAG_PX) return;
        // палец пошёл по вертикали: это прокрутка страницы, не мешаем
        if (p.type !== 'mouse' && Math.abs(dy) > Math.abs(dx)) { p = null; return; }
        p.moved = true; p.off = dx;
        s.dragging = true;
        vp.classList.add('is-dragging');
        try { vp.setPointerCapture(p.id); } catch (err) {}
      }
      var nx = p.sx + dx - p.off;
      if (nx > 0) nx *= 0.35;                                   // резинка у краёв
      else if (nx < s.min) nx = s.min + (nx - s.min) * 0.35;
      s.x = s.target = nx;
      p.samples.push({ t: e.timeStamp, x: e.clientX });
      if (p.samples.length > 8) p.samples.shift();
      start();
    });
    function release(e, cancelled) {
      if (!p || e.pointerId !== p.id) return;
      var g = p; p = null;
      if (!g.moved) return;
      s.dragging = false;
      vp.classList.remove('is-dragging');
      try { vp.releasePointerCapture(g.id); } catch (err) {}
      s.suppressUntil = now() + 350;
      s.idleUntil = now() + 4000;
      var v = 0, a = g.samples, lastS = a[a.length - 1], i;
      if (!cancelled && e.timeStamp - lastS.t < 90) {
        for (i = 0; i < a.length; i++) if (lastS.t - a[i].t <= 110) break;
        if (i < a.length - 1 && lastS.t > a[i].t) v = (lastS.x - a[i].x) / (lastS.t - a[i].t);
      }
      v = calm ? 0 : FS.clamp(v, -4, 4);   // без анимаций лента остаётся там, где отпустили
      s.tau = TAU_GLIDE;
      s.target = bound(s.x + v * TAU_GLIDE);
      if (calm) s.x = s.target;
      start();
    }
    vp.addEventListener('pointerup', function (e) { release(e, false); });
    vp.addEventListener('pointercancel', function (e) { release(e, true); });
    // после перетаскивания клик по карточке не считается
    vp.addEventListener('click', function (e) {
      if (now() < s.suppressUntil) { e.preventDefault(); e.stopPropagation(); }
    }, true);
    vp.addEventListener('dragstart', function (e) { e.preventDefault(); });
    // горизонтальный жест тачпада двигает ленту; вертикальное колесо не трогаем
    vp.addEventListener('wheel', function (e) {
      if (s.min >= 0 || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      s.idleUntil = now() + 4000;
      glideTo(s.target - e.deltaX * (e.deltaMode === 1 ? 32 : 1), 130);
    }, { passive: false });
    // браузер при фокусе может сам прокрутить скрытый контейнер: возвращаем на место
    vp.addEventListener('scroll', function () { if (vp.scrollLeft) vp.scrollLeft = 0; if (vp.scrollTop) vp.scrollTop = 0; });
    vp.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') s.hover = true; });
    vp.addEventListener('pointerleave', function () { s.hover = false; });
    vp.addEventListener('focusin', function () { s.focus = true; });
    vp.addEventListener('focusout', function () { s.focus = false; });

    /* ----- видимость: приезд ленты и пауза вне экрана ----- */
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (en) {
        s.inView = en[0].isIntersecting;
        if (s.inView) {
          if (s.pending) glideTo(o.fromEnd ? s.min : 0, 520);
          start();
        }
      }, { threshold: 0.12 }).observe(vp);
      var nearIO = new IntersectionObserver(function (en) {
        if (!en[0].isIntersecting) return;
        s.near = true; nearIO.disconnect(); render(true);
      }, { rootMargin: '70% 0px' });
      nearIO.observe(vp);
    } else {
      s.inView = true;
    }
    document.addEventListener('visibilitychange', function () { if (!document.hidden) start(); });
    if ('ResizeObserver' in window) new ResizeObserver(FS.throttleRAF(measure)).observe(vp);
    else window.addEventListener('resize', FS.throttleRAF(measure));

    measure();

    return {
      vp: vp,
      measure: measure,
      /** Поставить карточку k по центру (мягко или сразу). */
      reveal: function (k, instant) {
        var m = ms[k];
        if (!m) return;
        s.idleUntil = now() + 4000;
        glideTo(-(m.left + m.w / 2 - s.vpW / 2), 380, instant);
      },
      nudge: function (dir) {
        s.idleUntil = now() + 4000;
        glideTo(s.target - dir * Math.max(240, s.vpW * 0.72), 420);
      },
      wake: start
    };
  }

  /* ---------------------------------------------------------------------
     Секция
     --------------------------------------------------------------------- */
  FS.section('gallery', function (el, c) {
    var g = (c && c.gallery) || {};
    var raw = Array.isArray(g.items) ? g.items.filter(function (it) { return it && typeof it === 'object'; }) : [];
    if (!raw.length) { el.hidden = true; return; }

    var items = raw.map(function (it, i) {
      return {
        id: it.id != null && it.id !== '' ? String(it.id) : 'g' + (i + 1),
        src: str(it.src), alt: str(it.alt), caption: str(it.caption),
        ar: 0, broken: false, pre: false
      };
    });
    var n = items.length;
    var two = n > TWO_ROWS_AFTER;
    var rows = two ? [items.slice(0, Math.ceil(n / 2)), items.slice(Math.ceil(n / 2))] : [items];
    var title = str(g.title), lead = str(g.lead);
    var lbOpen = false, byKeys = false;

    function cellHTML(it, gi, k, rowIndex) {
      var sh = n === 1 ? ['solo', 'top'] : SHAPES[(k + rowIndex * 2) % SHAPES.length];
      var name = it.caption || it.alt || 'Иллюстрация';
      return '<li class="s-gallery__cell s-gallery__cell--' + sh[0] + ' s-gallery__cell--' + sh[1] + '">' +
        '<button class="s-gallery__card" type="button" data-i="' + gi + '" tabindex="' + (gi === 0 ? '0' : '-1') + '" data-cursor="тяни" aria-haspopup="dialog" aria-label="' + FS.esc(name + ', открыть крупно') + '">' +
        '<span class="s-gallery__media">' +
        FS.img(it.src, it.alt || it.caption, { cls: 's-gallery__img', seed: it.id, label: it.caption || EMPTY, icon: 'photo' }) +
        '</span>' +
        (it.src && it.caption ? '<span class="s-gallery__cap" aria-hidden="true">' + FS.esc(it.caption) + '</span>' : '') +
        '</button></li>';
    }

    var gi = 0;
    var ribbonsHTML = rows.map(function (row, ri) {
      return '<div class="s-gallery__vp" data-cursor="тяни">' +
        '<ul class="s-gallery__track" role="list">' +
        row.map(function (it, k) { return cellHTML(it, gi++, k, ri); }).join('') +
        '</ul></div>';
    }).join('');

    el.innerHTML =
      ((title || lead) ? '<div class="container"><header class="s__head">' +
        (title ? '<h2 class="h2" data-split>' + FS.esc(title) + '</h2>' : '') +
        (lead ? '<p class="lead" data-reveal data-reveal-delay="0.1">' + FS.esc(lead) + '</p>' : '') +
        '</header></div>' : '') +
      '<div class="s-gallery__ribbons' + (two ? ' s-gallery__ribbons--two' : '') + '" role="group" aria-label="' + FS.esc((title || 'Иллюстрации') + ': лента, листается стрелками') + '" data-reveal="fade">' +
      ribbonsHTML + '</div>' +
      (two ? '' : '<div class="container"><div class="s-gallery__foot" hidden>' +
        '<div class="s-gallery__progress" aria-hidden="true"><span class="s-gallery__bar"></span></div>' +
        '<div class="s-gallery__nav">' +
        '<button class="s-gallery__arrow" type="button" data-dir="-1" aria-label="Листать ленту назад">' + FS.icon('chevron-left') + '</button>' +
        '<button class="s-gallery__arrow" type="button" data-dir="1" aria-label="Листать ленту вперёд">' + FS.icon('chevron-right') + '</button>' +
        '</div></div></div>');

    var root = FS.qs('.s-gallery__ribbons', el);
    var foot = FS.qs('.s-gallery__foot', el);
    var bar = FS.qs('.s-gallery__bar', el);
    var arrows = FS.qsa('.s-gallery__arrow', el);
    if (FS.reduced) root.classList.add('is-calm');

    /* ----- ленты ----- */
    var ribbons = FS.qsa('.s-gallery__vp', root).map(function (vp, ri) {
      var cells = FS.qsa('.s-gallery__cell', vp);
      rows[ri].forEach(function (it, k) {
        it.row = ri; it.local = k; it.cell = cells[k];
        it.card = FS.qs('.s-gallery__card', cells[k]);
        it.media = FS.qs('.s-gallery__media', cells[k]);
      });
      return createRibbon(vp, {
        drift: two ? (ri === 0 ? -DRIFT : DRIFT) : 0,
        fromEnd: two && ri === 1,
        isPaused: function () { return lbOpen; },
        byKeys: function () { return byKeys; },
        onMove: two ? null : function (prog, part, movable) {
          if (!foot) return;
          if (foot.hidden === movable) foot.hidden = !movable;
          if (!movable) return;
          bar.style.transform = 'translateX(' + (prog * (1 - part) * 100).toFixed(2) + '%) scaleX(' + part.toFixed(4) + ')';
          arrows[0].disabled = prog <= 0.001;
          arrows[1].disabled = prog >= 0.999;
        }
      });
    });
    items.forEach(function (it) { it.ribbon = ribbons[it.row]; });
    // подсказка «тяни» у курсора нужна только там, где лента правда длиннее экрана
    ribbons.forEach(function (r) {
      if (!r.vp.classList.contains('is-static')) return;
      r.vp.removeAttribute('data-cursor');
      FS.qsa('[data-cursor]', r.vp).forEach(function (node) { node.removeAttribute('data-cursor'); });
    });

    /* ----- картинки: плавное проявление, пропорции, запасная заглушка ----- */
    items.forEach(function (it) {
      var img = it.media.querySelector('img');
      if (!img) return;
      img.draggable = false;
      function ok() {
        if (!img.naturalWidth) return bad();
        it.ar = img.naturalWidth / img.naturalHeight;
        img.classList.add('is-loaded');
      }
      function bad() {
        it.broken = true;
        it.media.innerHTML = FS.ph(it.id, it.caption || EMPTY, 'photo');
        var cap = FS.qs('.s-gallery__cap', it.card);
        if (cap) cap.parentNode.removeChild(cap);
      }
      if (img.complete && img.naturalWidth) ok();
      else { img.addEventListener('load', ok); img.addEventListener('error', bad); }
    });

    /* ----- стрелки под лентой ----- */
    arrows.forEach(function (b) {
      b.addEventListener('click', function () { ribbons[0].nudge(+b.getAttribute('data-dir')); });
    });

    /* ----- клавиатура: одна остановка Tab, стрелки ходят по фото и двигают ленту ----- */
    function setCurrent(i) { items.forEach(function (it, k) { it.card.tabIndex = k === i ? 0 : -1; }); }
    function focusItem(i) {
      i = FS.clamp(i, 0, n - 1);
      setCurrent(i);
      focusQuiet(items[i].card);
      items[i].ribbon.reveal(items[i].local);
    }
    function indexOf(node) {
      var card = node && node.closest ? node.closest('.s-gallery__card') : null;
      return card ? +card.getAttribute('data-i') : -1;
    }
    // byKeys: человек ходит по странице с клавиатуры (тогда лента под фокусом не уезжает сама)
    document.addEventListener('keydown', function (e) { if (/^(Tab|Arrow|Home|End)/.test(e.key || '')) byKeys = true; }, true);
    ['pointerdown', 'wheel', 'touchstart'].forEach(function (name) {
      document.addEventListener(name, function () { byKeys = false; }, { capture: true, passive: true });
    });
    root.addEventListener('keydown', function (e) {
      var i = indexOf(e.target);
      if (i < 0) return;
      var to = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : null;
      if (to === null) return;
      e.preventDefault();
      focusItem(to);
    });
    root.addEventListener('focusin', function (e) {
      var i = indexOf(e.target);
      if (i < 0) return;
      setCurrent(i);
      if (byKeys && !lbOpen) items[i].ribbon.reveal(items[i].local);
    });
    root.addEventListener('click', function (e) {
      var i = indexOf(e.target);
      if (i >= 0) openLightbox(i);
    });

    /* -------------------------------------------------------------------
       Просмотр фото (на FS.modal: ловушка фокуса, блокировка скролла, Esc)
       ------------------------------------------------------------------- */
    /** Где сейчас миниатюра: R рамка карточки, I сама картинка (с учётом обрезки cover), r радиус. */
    function sourceRects(it) {
      var R = rectOf(it.cell);
      var node = it.media.firstElementChild;
      var I = node ? rectOf(node) : R;
      if (node && node.tagName === 'IMG' && it.ar && I.h) {
        var w = I.w, h = I.h;
        if (w / h > it.ar) h = w / it.ar; else w = h * it.ar;
        I = { x: I.x + (I.w - w) / 2, y: I.y + (I.h - h) / 2, w: w, h: h };
      }
      return { R: R, I: I, r: parseFloat(getComputedStyle(it.card).borderTopLeftRadius) || 0 };
    }
    /** Рамка стоит на конечном месте F; трансформами показываем её как R, а картинку внутри как I. */
    function flipSetter(frame, inner, F) {
      return function (R, I, r) {
        var ox = Math.max(0.001, R.w / F.w), oy = Math.max(0.001, R.h / F.h);
        frame.style.transform = 'translate3d(' + (R.x + R.w / 2 - F.x - F.w / 2).toFixed(2) + 'px,' + (R.y + R.h / 2 - F.y - F.h / 2).toFixed(2) + 'px,0) scale(' + ox.toFixed(5) + ',' + oy.toFixed(5) + ')';
        inner.style.transform = 'translate3d(' + ((I.x + I.w / 2 - R.x - R.w / 2) / ox).toFixed(2) + 'px,' + ((I.y + I.h / 2 - R.y - R.h / 2) / oy).toFixed(2) + 'px,0) scale(' + (I.w / F.w / ox).toFixed(5) + ',' + (I.h / F.h / oy).toFixed(5) + ')';
        frame.style.borderRadius = (r / ox).toFixed(2) + 'px / ' + (r / oy).toFixed(2) + 'px';
      };
    }

    function openLightbox(start) {
      if (lbOpen) return;
      lbOpen = true;
      var cur = start, slide = null, flip = null, closing = false, swipe = null, quietUntil = 0;

      var stage = FS.el('<div class="s-gallery-lb__stage">' +
        '<div class="s-gallery-lb__area"></div>' +
        (n > 1 ? '<button class="s-gallery-lb__arrow s-gallery-lb__arrow--prev" type="button" aria-label="Предыдущая иллюстрация">' + FS.icon('chevron-left') + '</button>' +
          '<button class="s-gallery-lb__arrow s-gallery-lb__arrow--next" type="button" aria-label="Следующая иллюстрация">' + FS.icon('chevron-right') + '</button>' : '') +
        '<div class="s-gallery-lb__bar">' +
        '<p class="s-gallery-lb__cap"><span class="s-gallery-lb__title"></span><span class="s-gallery-lb__note"></span></p>' +
        '<p class="s-gallery-lb__count" aria-live="polite"></p>' +
        '</div></div>');
      var area = FS.qs('.s-gallery-lb__area', stage);
      var capTitle = FS.qs('.s-gallery-lb__title', stage);
      var capNote = FS.qs('.s-gallery-lb__note', stage);
      var count = FS.qs('.s-gallery-lb__count', stage);

      // фокус после закрытия возвращаем сами (без прокрутки страницы), поэтому модалке его не оставляем
      if (document.activeElement && el.contains(document.activeElement)) { try { document.activeElement.blur(); } catch (e) {} }
      var api = FS.modal.open({
        label: title || 'Иллюстрации', tone: 'dusk', content: stage,
        className: 'modal--media modal--wide s-gallery-lb',
        onClose: cleanup
      });

      function isPh(it) { return !it.src || it.broken; }
      function lift(i, on) { items[i].cell.classList.toggle('is-lifted', on); }

      function makeSlide(i) {
        var it = items[i];
        var node = FS.el('<div class="s-gallery-lb__slide"><div class="s-gallery-lb__frame"><div class="s-gallery-lb__inner"></div></div></div>');
        var sl = { i: i, el: node, frame: node.firstChild, inner: node.firstChild.firstChild, ph: null, w0: 0, h0: 0, refit: false };
        function usePh() {
          // та же заглушка, только крупно: раскладываем в размере миниатюры и масштабируем
          sl.w0 = it.media.offsetWidth || 300; sl.h0 = it.media.offsetHeight || 400;
          sl.ph = FS.el('<div class="s-gallery-lb__ph">' + FS.ph(it.id, it.caption || EMPTY, 'photo') + '</div>');
          sl.ph.style.width = sl.w0 + 'px'; sl.ph.style.height = sl.h0 + 'px';
          sl.inner.innerHTML = '';
          sl.inner.appendChild(sl.ph);
        }
        if (isPh(it)) usePh();
        else {
          var img = new Image();
          img.className = 's-gallery-lb__img';
          img.alt = it.alt || it.caption;
          img.decoding = 'async';
          img.draggable = false;
          img.onload = function () {
            if (!img.naturalWidth) return;
            var ar = img.naturalWidth / img.naturalHeight;
            if (Math.abs(ar - it.ar) < 0.001) return;
            it.ar = ar;
            if (flip) sl.refit = true; else fit(sl);
          };
          img.onerror = function () { it.broken = true; usePh(); if (sl === slide) { if (flip) sl.refit = true; else fit(sl); ui(); } };
          img.src = FS.url(it.src);
          sl.inner.appendChild(img);
        }
        return sl;
      }
      /** Вписать рамку в свободное место, сохранив родные пропорции фото. */
      function fit(sl) {
        var it = items[sl.i];
        var aw = area.clientWidth, ah = area.clientHeight;
        var ar = sl.ph ? sl.w0 / sl.h0 : (it.ar || (it.cell.offsetWidth / it.cell.offsetHeight));
        if (!(ar > 0)) ar = 1;
        var w = Math.min(aw, ah * ar), h = w / ar;
        sl.frame.style.width = Math.round(w) + 'px';
        sl.frame.style.height = Math.round(h) + 'px';
        if (sl.ph) sl.ph.style.transform = 'scale(' + (Math.round(w) / sl.w0).toFixed(5) + ',' + (Math.round(h) / sl.h0).toFixed(5) + ')';
      }
      function clearFlip(sl) {
        sl.frame.style.transform = ''; sl.inner.style.transform = ''; sl.frame.style.borderRadius = '';
        if (sl.refit) { sl.refit = false; fit(sl); }
      }
      function stopFlip() { if (flip) { flip.kill(); flip = null; if (slide) clearFlip(slide); } }

      function ui() {
        var it = items[cur], ph = isPh(it);
        capTitle.textContent = it.caption;
        capNote.textContent = ph ? EMPTY : '';
        capTitle.hidden = !it.caption;
        capNote.hidden = !ph;
        count.textContent = (cur + 1) + ' / ' + n;
        count.hidden = n < 2;
        // соседние фото грузим заранее
        [cur - 1, cur + 1].forEach(function (k) {
          var nb = items[(k + n) % n];
          if (nb.src && !nb.broken && !nb.pre) { nb.pre = true; var im = new Image(); im.decoding = 'async'; im.src = FS.url(nb.src); }
        });
      }

      /* ----- открытие: фото вырастает из миниатюры ----- */
      slide = makeSlide(cur);
      area.appendChild(slide.el);
      fit(slide);
      ui();
      if (!FS.reduced) {
        var from = sourceRects(items[cur]);
        var F = rectOf(slide.frame);
        var r1 = parseFloat(getComputedStyle(slide.frame).borderTopLeftRadius) || 0;
        var set = flipSetter(slide.frame, slide.inner, F);
        set(from.R, from.I, from.r);
        flip = tween(560, easeOut, function (e) {
          set(lerpRect(from.R, F, e), lerpRect(from.I, F, e), FS.lerp(from.r, r1, e));
        }, function () { flip = null; clearFlip(slide); });
      }
      lift(cur, true);
      items[cur].ribbon.reveal(items[cur].local);   // пока фото открыто, лента подъезжает к нему

      /* ----- листание ----- */
      function go(dir, fromX) {
        if (n < 2 || closing) return;
        stopFlip();
        var old = slide, aw = area.clientWidth;
        lift(cur, false);
        cur = (cur + dir + n) % n;
        lift(cur, true);
        items[cur].ribbon.reveal(items[cur].local, true);
        slide = makeSlide(cur);
        area.appendChild(slide.el);
        fit(slide);
        ui();
        if (FS.reduced) { area.removeChild(old.el); return; }
        var shift = Math.min(160, aw * 0.3);
        slide.el.style.transition = 'none';
        slide.el.style.opacity = '0';
        slide.el.style.transform = 'translate3d(' + (dir * shift) + 'px,0,0)';
        old.el.style.transition = 'none';
        if (fromX) old.el.style.transform = 'translate3d(' + fromX + 'px,0,0)';
        void slide.el.offsetWidth;   // зафиксировать стартовое положение
        slide.el.style.transition = ''; slide.el.style.opacity = ''; slide.el.style.transform = '';
        old.el.style.transition = '';
        old.el.style.opacity = '0';
        old.el.style.transform = 'translate3d(' + (-dir * shift + (fromX || 0)) + 'px,0,0)';
        setTimeout(function () { if (old.el.parentNode) old.el.parentNode.removeChild(old.el); }, 460);
      }

      /* ----- закрытие: фото возвращается в свою миниатюру ----- */
      function exit() {
        if (closing) return;
        closing = true;
        var sl = slide, it = items[cur];
        if (flip) { flip.kill(); flip = null; }
        if (FS.reduced) { lift(cur, false); return; }
        var aR = rectOf(sl.frame), aI = rectOf(sl.inner);
        sl.el.style.transition = 'none'; sl.el.style.transform = ''; sl.el.style.opacity = '';
        sl.frame.style.transform = ''; sl.inner.style.transform = ''; sl.frame.style.borderRadius = '';
        var F2 = rectOf(sl.frame);
        var r0 = parseFloat(getComputedStyle(sl.frame).borderTopLeftRadius) || 0;
        var set2 = flipSetter(sl.frame, sl.inner, F2);
        set2(aR, aI, r0);
        flip = tween(370, easeOutSoft, function (e) {
          var to = sourceRects(it);   // лента может ещё ехать, цель берём каждый кадр
          set2(lerpRect(aR, to.R, e), lerpRect(aI, to.I, e), FS.lerp(r0, to.r, e));
        }, function () {
          flip = null;
          sl.el.style.visibility = 'hidden';
          lift(cur, false);
        });
      }
      // модалку закрывают Esc, крестик и фон: ловим момент, когда она начала закрываться
      var mo = null, opened = false;
      if ('MutationObserver' in window) {
        mo = new MutationObserver(function () {
          if (opened && !api.el.classList.contains('is-open')) exit();
          else if (api.el.classList.contains('is-open')) opened = true;
        });
        mo.observe(api.el, { attributes: true, attributeFilter: ['class'] });
      }
      function close() { exit(); api.close(); }

      function cleanup() {
        if (mo) mo.disconnect();
        if (flip) { flip.kill(); flip = null; }
        document.removeEventListener('keydown', onKey);
        window.removeEventListener('resize', onResize);
        items.forEach(function (it) { it.cell.classList.remove('is-lifted'); });
        lbOpen = false;
        // фокус возвращаем на то фото, на котором остановились
        setCurrent(cur);
        focusQuiet(items[cur].card);
        ribbons.forEach(function (r) { r.wake(); });
      }

      /* ----- управление ----- */
      function onKey(e) {
        if (closing) return;
        if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
        else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
      }
      var onResize = FS.throttleRAF(function () { if (slide && !closing) { stopFlip(); fit(slide); } });
      document.addEventListener('keydown', onKey);
      window.addEventListener('resize', onResize);

      stage.addEventListener('click', function (e) {
        if (now() < quietUntil) return;
        var b = e.target.closest('.s-gallery-lb__arrow');
        if (b) { go(b.classList.contains('s-gallery-lb__arrow--next') ? 1 : -1); return; }
        // клик мимо фото закрывает просмотр
        if (!e.target.closest('.s-gallery-lb__frame, .s-gallery-lb__bar')) close();
      });

      // свайпы: в стороны листаем, вниз закрываем
      stage.addEventListener('pointerdown', function (e) {
        if (closing || (e.pointerType === 'mouse' && e.button !== 0) || e.target.closest('button')) return;
        swipe = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: e.timeStamp, mode: '', dx: 0, dy: 0 };
      });
      stage.addEventListener('pointermove', function (e) {
        if (!swipe || e.pointerId !== swipe.id) return;
        var dx = e.clientX - swipe.x0, dy = e.clientY - swipe.y0;
        if (!swipe.mode) {
          if (Math.abs(dx) < DRAG_PX && Math.abs(dy) < DRAG_PX) return;
          swipe.mode = Math.abs(dx) >= Math.abs(dy) ? 'x' : (dy > 0 ? 'y' : 'none');
          stopFlip();
          slide.el.style.transition = 'none';
          try { stage.setPointerCapture(swipe.id); } catch (err) {}
        }
        swipe.dx = dx; swipe.dy = dy;
        if (swipe.mode === 'x') {
          slide.el.style.transform = 'translate3d(' + (n > 1 ? dx : dx * 0.25).toFixed(1) + 'px,0,0)';
        } else if (swipe.mode === 'y') {
          var d = Math.max(0, dy);
          slide.el.style.transform = 'translate3d(0,' + d.toFixed(1) + 'px,0) scale(' + (1 - Math.min(0.18, d / 1400)).toFixed(4) + ')';
        }
      });
      function endSwipe(e, cancelled) {
        if (!swipe || e.pointerId !== swipe.id) return;
        var g = swipe; swipe = null;
        if (!g.mode) return;
        try { stage.releasePointerCapture(g.id); } catch (err) {}
        quietUntil = now() + 350;
        var dt = Math.max(1, e.timeStamp - g.t0);
        var fast = dt < 320;
        slide.el.style.transition = '';
        if (!cancelled && g.mode === 'x' && n > 1 && (Math.abs(g.dx) > Math.min(110, area.clientWidth * 0.22) || (fast && Math.abs(g.dx) > 28))) {
          go(g.dx < 0 ? 1 : -1, g.dx);
        } else if (!cancelled && g.mode === 'y' && (g.dy > 96 || (fast && g.dy > 40))) {
          close();
        } else {
          slide.el.style.transform = '';
        }
      }
      stage.addEventListener('pointerup', function (e) { endSwipe(e, false); });
      stage.addEventListener('pointercancel', function (e) { endSwipe(e, true); });
      stage.addEventListener('dragstart', function (e) { e.preventDefault(); });
    }
  });
})();
