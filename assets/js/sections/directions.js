/* =========================================================================
   Секция «Направления»: карточки висят на перекладине и качаются как гамаки.
   Маятник считается простой пружиной на gsap.ticker (затухающие колебания).
   ========================================================================= */
(function () {
  'use strict';

  var FS = window.FS;
  if (!FS || !FS.section) return;

  var HANGS = [38, 92, 58, 78, 44, 104];          // длина нитей, px (ритм подвеса)
  var LEANS = [0, 26, -22, 14, -30, 34];          // наклон складок ткани в рисунке
  var TINTS = ['lilac', 'rose', 'amber', 'river', 'peach', 'sage'];
  var GAIN = 0.02;                                 // сколько град/с даёт 1px прокрутки

  function arr(v) { return Array.isArray(v) ? v : []; }
  function str(v) { return v == null ? '' : String(v).trim(); }
  function groupOf(it) { return it && it.group === 'kids' ? 'kids' : 'adult'; }
  function tintOf(it, i) { return TINTS.indexOf(it.color) !== -1 ? it.color : TINTS[i % TINTS.length]; }

  /* Абстрактный рисунок вместо фото: складки ткани гамака, провисающие дугами. */
  function folds(i) {
    var lean = LEANS[i % LEANS.length], n = 5 + (i % 2), out = '', k, a, b, s;
    for (k = 0; k < n; k++) {
      a = 22 + k * 18; b = 298 - k * 18; s = 170 - k * 25;
      out += '<path' + (k === 0 ? ' class="s-directions__folds-fill"' : '') + ' vector-effect="non-scaling-stroke" d="M' + a + ' -6C' +
        (a + lean) + ' ' + s + ' ' + (b + lean) + ' ' + s + ' ' + b + ' -6"/>';
    }
    return '<svg class="s-directions__folds" viewBox="0 0 320 140" preserveAspectRatio="none" aria-hidden="true" focusable="false">' + out + '</svg>';
  }

  function chips(it, withIcons) {
    var out = '';
    if (str(it.duration)) out += '<li class="chip">' + (withIcons ? FS.icon('clock') : '') + FS.esc(str(it.duration)) + '</li>';
    if (str(it.level)) out += '<li class="chip">' + FS.esc(str(it.level)) + '</li>';
    return out;
  }

  function cardHTML(it, i) {
    var id = str(it.id) || ('d' + i);
    var meta = chips(it, true);
    return '<li class="s-directions__item tint--' + tintOf(it, i) + '" data-group="' + groupOf(it) + '" style="--hang:' + HANGS[i % HANGS.length] + 'px">' +
      '<div class="s-directions__hang" data-reveal="fade" data-reveal-delay="' + ((i % 3) * 0.1).toFixed(1) + '">' +
      '<div class="s-directions__swing">' +
      '<svg class="s-directions__strings" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">' +
      '<path vector-effect="non-scaling-stroke" d="M50 0L20 100M50 0L80 100"/></svg>' +
      '<span class="s-directions__pin" aria-hidden="true"></span>' +
      '<article class="s-directions__card' + (it.image ? ' has-photo' : '') + '" data-tilt data-tilt-max="5" data-cursor="подробнее">' +
      '<div class="s-directions__art">' + (it.image ? FS.img(it.image, str(it.title), { cls: 's-directions__photo' }) : folds(i)) + '</div>' +
      '<span class="s-directions__more" aria-hidden="true">' + FS.icon('plus') + '</span>' +
      '<div class="s-directions__body">' +
      '<h3 class="h3 s-directions__title"><button type="button" class="s-directions__open" data-open="' + FS.esc(id) + '" aria-haspopup="dialog">' +
      FS.esc(str(it.title)) + '</button></h3>' +
      (str(it.short) ? '<p class="small muted s-directions__short">' + FS.esc(str(it.short)) + '</p>' : '') +
      (meta ? '<ul class="s-directions__chips">' + meta + '</ul>' : '') +
      '</div></article></div></div></li>';
  }

  function sampleSlots(content, id) {
    var schedule = content.schedule || {};
    return arr(schedule.items).filter(function (slot) {
      return slot.direction === id && Number.isInteger(slot.day) && slot.day >= 1 && slot.day <= 7 &&
        /^([01]\d|2[0-3]):[0-5]\d$/.test(slot.time);
    }).sort(function (a, b) { return a.day - b.day || a.time.localeCompare(b.time); }).slice(0, 4);
  }

  function detailHTML(it, i, c) {
    var d = c.directions || {}, id = str(it.id);
    var benefits = arr(it.benefits).map(str).filter(Boolean);
    var slots = id ? sampleSlots(c, id) : [];
    var meta = chips(it, true);
    var book = ' data-book' + (id ? ' data-book-direction="' + FS.esc(id) + '"' : '') + ' data-book-group="' + groupOf(it) + '"';
    return '<div class="s-directions__detail tint--' + tintOf(it, i) + '">' +
      '<div class="s-directions__detail-media' + (it.image ? '' : ' is-art') + '">' +
      (it.image ? FS.img(it.image, str(it.title), { cls: 's-directions__detail-img' }) : folds(i)) + '</div>' +
      '<div class="s-directions__detail-main">' +
      '<h2 class="h2 s-directions__detail-title">' + FS.esc(str(it.title)) + '</h2>' +
      (meta ? '<ul class="s-directions__detail-meta">' + meta + '</ul>' : '') +
      (str(it.text) || str(it.short) ? '<div class="prose s-directions__detail-text">' + FS.paragraphs(str(it.text) || str(it.short)) + '</div>' : '') +
      (benefits.length ? '<ul class="s-directions__detail-benefits">' + benefits.map(function (b) {
        return '<li>' + FS.icon('check') + '<span>' + FS.esc(b) + '</span></li>';
      }).join('') + '</ul>' : '') +
      (slots.length ? '<div class="s-directions__detail-next"><h3 class="small">Пример расписания</h3><ul>' +
        slots.map(function (s) {
          var day = FS.days[s.day - 1];
          return '<li><button type="button" class="s-directions__detail-slot"' + book + ' data-book-slot="' + FS.esc(FS.daysFull[s.day - 1] + ', ' + s.time) + '" aria-haspopup="dialog">' +
            '<span class="s-directions__detail-day">' + FS.esc(day) + '</span>' +
            '<span class="s-directions__detail-time">' + FS.esc(s.time) + '</span>' +
            '<span class="s-directions__detail-hall small muted">Демо</span>' +
            '</button></li>';
        }).join('') + '</ul></div>' : '') +
      '<button type="button" class="btn btn--sunset s-directions__detail-cta" aria-haspopup="dialog"' + book + '>' + FS.esc(str(d.cta) || 'Записаться') + '</button>' +
      '</div></div>';
  }

  FS.section('directions', function (el, c) {
    c = c || {};
    var d = c.directions || {};
    var items = arr(d.items).filter(function (it) { return it && str(it.title); });
    var extra = arr(d.extra).map(str).filter(Boolean);
    var title = str(d.title), lead = str(d.lead);
    if (!items.length && !extra.length) { el.hidden = true; return; }

    var has = { adult: false, kids: false };
    items.forEach(function (it) { has[groupOf(it)] = true; });
    var labels = FS.merge({ all: 'Все', adult: 'Взрослым', kids: 'Детям' }, FS.isObj(d.filters) ? d.filters : {});
    var filterHTML = has.adult && has.kids
      ? '<div class="s-directions__filter" role="group" aria-label="Показать направления" data-reveal>' +
        ['all', 'adult', 'kids'].map(function (g) {
          return '<button type="button" class="chip' + (g === 'all' ? ' is-active' : '') + '" data-filter="' + g + '" aria-pressed="' + (g === 'all') + '">' + FS.esc(labels[g]) + '</button>';
        }).join('') + '</div>'
      : '';

    el.innerHTML = '<div class="container">' +
      (title || lead || filterHTML ? '<div class="s__head s-directions__head">' +
        '<div class="s-directions__intro">' +
        (title ? '<h2 class="h2" data-split>' + FS.esc(title) + '</h2>' : '') +
        (lead ? '<p class="lead" data-reveal>' + FS.esc(lead) + '</p>' : '') +
        '</div>' + filterHTML + '</div>' : '') +
      (items.length ? '<div class="s-directions__stage">' +
        '<ul class="s-directions__list">' + items.map(cardHTML).join('') + '</ul>' +
        '<div class="s-directions__progress" aria-hidden="true" hidden><span class="s-directions__thumb"></span></div>' +
        '</div>' : '') +
      (extra.length ? '<div class="s-directions__extra" data-reveal>' +
        (str(d.extraTitle) ? '<h3 class="h3 s-directions__extra-title">' + FS.esc(str(d.extraTitle)) + '</h3>' : '') +
        '<ul class="s-directions__extra-list">' + extra.map(function (t) { return '<li class="chip">' + FS.esc(t) + '</li>'; }).join('') + '</ul>' +
        '</div>' : '') +
      '</div>';

    if (!items.length) return;

    var list = FS.qs('.s-directions__list', el);
    var track = FS.qs('.s-directions__progress', el);
    var thumb = FS.qs('.s-directions__thumb', el);
    var gs = window.gsap;
    var motion = !!gs && !FS.reduced;
    var narrow = window.matchMedia ? window.matchMedia('(max-width: 639.98px)') : { matches: false };

    var cells = FS.qsa('.s-directions__item', list).map(function (li, i) {
      var swing = FS.qs('.s-directions__swing', li);
      var w = 4.5 - HANGS[i % HANGS.length] * 0.012;       // длиннее нить, медленнее качание
      return {
        li: li, i: i, group: li.getAttribute('data-group'), hang: FS.qs('.s-directions__hang', li), card: FS.qs('.s-directions__card', li),
        a: 0, v: 0, w2: w * w, damp: 2 * 0.14 * w, gain: 0.8 + ((i * 37) % 5) * 0.1, sleep: true, seen: false, hoverAt: 0,
        set: motion ? gs.quickSetter(swing, 'rotation', 'deg') : null
      };
    });

    /* ---------- детальное окно ---------- */
    list.addEventListener('click', function (e) {
      var b = e.target.closest('[data-open]');
      if (!b) return;
      var li = b.closest('.s-directions__item'), idx = -1;
      cells.forEach(function (p) { if (p.li === li) idx = p.i; });
      if (idx < 0) return;
      FS.modal.open({ label: str(items[idx].title), className: 'modal--wide', tone: 'silk', content: detailHTML(items[idx], idx, c) });
    });

    // фото не загрузилось: возвращаем рисунок складок
    list.addEventListener('error', function (e) {
      var img = e.target;
      if (!img || !img.classList || !img.classList.contains('s-directions__photo')) return;
      cells.forEach(function (p) {
        if (!p.li.contains(img)) return;
        p.card.classList.remove('has-photo');
        img.parentNode.innerHTML = folds(p.i);
      });
    }, true);

    /* ---------- маятники ---------- */
    var ticking = false, inView = !('IntersectionObserver' in window);
    function maxAngle() { return narrow.matches ? 2.1 : 2.9; }
    function tick(time, delta) {
      var dt = Math.min(delta || 16, 48) / 1000, lim = maxAngle(), alive = false;
      cells.forEach(function (p) {
        if (p.sleep) return;
        p.v += (-p.w2 * p.a - p.damp * p.v) * dt;
        p.a += p.v * dt;
        if (p.a > lim) { p.a = lim; p.v = 0; } else if (p.a < -lim) { p.a = -lim; p.v = 0; }
        if (Math.abs(p.a) < 0.01 && Math.abs(p.v) < 0.04) { p.a = 0; p.v = 0; p.sleep = true; } else alive = true;
        p.set(p.a);
      });
      if (!alive) { gs.ticker.remove(tick); ticking = false; }
    }
    /** Толчок: добавить угловую скорость (град/с). */
    function kick(p, v) {
      if (!motion || p.li.hidden) return;
      p.v = FS.clamp(p.v + v, -11, 11);
      p.sleep = false;
      if (!ticking) { ticking = true; gs.ticker.add(tick); }
    }

    if (motion) {
      // появление: карточка входит в экран и получает первый толчок
      if ('IntersectionObserver' in window) {
        var seenIO = new IntersectionObserver(function (entries) {
          entries.forEach(function (en) {
            if (!en.isIntersecting) return;
            seenIO.unobserve(en.target);
            cells.forEach(function (p) {
              if (p.li !== en.target || p.seen) return;
              p.seen = true;
              setTimeout(function () { kick(p, (p.i % 2 ? -1 : 1) * 9.5); }, 120 + (p.i % 3) * 110);
            });
          });
        }, { threshold: 0.2 });
        cells.forEach(function (p) { seenIO.observe(p.li); });
        new IntersectionObserver(function (entries) { inView = entries[entries.length - 1].isIntersecting; }, { rootMargin: '80px 0px' }).observe(el);
      }

      // прокрутка страницы: карточки слегка относит, как тканью на сквозняке
      var lastY = window.pageYOffset;
      window.addEventListener('scroll', FS.throttleRAF(function () {
        var y = window.pageYOffset, dy = FS.clamp(y - lastY, -90, 90);
        lastY = y;
        if (!inView || !dy) return;
        cells.forEach(function (p) { kick(p, -dy * GAIN * p.gain); });
      }), { passive: true });

      // наведение: толкаем карточку с той стороны, откуда пришёл курсор
      cells.forEach(function (p) {
        p.card.addEventListener('pointerenter', function (e) {
          if (e.pointerType && e.pointerType !== 'mouse') return;
          var now = Date.now();
          if (now - p.hoverAt < 700) return;
          p.hoverAt = now;
          var r = p.card.getBoundingClientRect();
          kick(p, e.clientX < r.left + r.width / 2 ? -6.5 : 6.5);
        });
      });
    }

    /* ---------- лента на телефоне: индикатор и инерция ---------- */
    function updateProgress() {
      var over = list.scrollWidth - list.clientWidth;
      if (over < 8) { track.hidden = true; return; }
      track.hidden = false;
      var tw = track.clientWidth, w = Math.max(36, tw * list.clientWidth / list.scrollWidth);
      thumb.style.width = w + 'px';
      thumb.style.transform = 'translate3d(' + ((tw - w) * FS.clamp(list.scrollLeft / over, 0, 1)).toFixed(1) + 'px,0,0)';
    }
    var lastX = 0;
    list.addEventListener('scroll', FS.throttleRAF(function () {
      var x = list.scrollLeft, dx = FS.clamp(x - lastX, -90, 90);
      lastX = x;
      updateProgress();
      if (dx) cells.forEach(function (p) { kick(p, -dx * GAIN * p.gain); });
    }), { passive: true });
    window.addEventListener('resize', FS.throttleRAF(updateProgress));
    updateProgress();
    setTimeout(updateProgress, 400);

    /* ---------- фильтр ---------- */
    var filter = FS.qs('.s-directions__filter', el);
    var run = 0;
    function relayout() {
      updateProgress();
      if (FS.fx) {
        if (FS.fx.scan) FS.fx.scan(el);
        if (FS.fx.refresh) FS.fx.refresh();
      }
    }
    function applyFilter(g) {
      var my = ++run;
      FS.qsa('[data-filter]', filter).forEach(function (b) {
        var on = b.getAttribute('data-filter') === g;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', String(on));
      });
      var leave = [], enter = [], stay = [];
      cells.forEach(function (p) {
        var show = g === 'all' || p.group === g;
        if (show && p.li.hidden) enter.push(p); else if (show) stay.push(p); else if (!p.li.hidden) leave.push(p);
      });
      function swap() {
        leave.forEach(function (p) { p.li.hidden = true; p.a = 0; p.v = 0; p.sleep = true; if (p.set) p.set(0); });
        enter.forEach(function (p) { p.li.hidden = false; });
        list.scrollLeft = 0; lastX = 0;
      }
      if (!motion) { swap(); relayout(); return; }

      var hangs = cells.map(function (p) { return p.hang; });
      gs.killTweensOf(hangs);
      cells.forEach(function (p) { if (!p.li.hidden) gs.set(p.hang, { opacity: 1, x: 0, y: 0, scale: 1 }); });

      var settled = false;
      function settle() {
        if (settled || my !== run) return;
        settled = true;
        var before = stay.map(function (p) { return p.li.getBoundingClientRect(); });
        swap();
        stay.forEach(function (p, k) {
          var r = p.li.getBoundingClientRect(), dx = before[k].left - r.left, dy = before[k].top - r.top;
          if ((Math.abs(dx) < 1 && Math.abs(dy) < 1) || Math.abs(dx) > window.innerWidth * 1.2) return;
          gs.fromTo(p.hang, { x: dx, y: dy }, { x: 0, y: 0, duration: 0.8, ease: 'power3.out' });
          if (Math.abs(dx) > 1) kick(p, dx > 0 ? -8 : 8);
        });
        enter.forEach(function (p, k) {
          gs.fromTo(p.hang, { opacity: 0, y: -14, scale: 0.97 }, { opacity: 1, y: 0, scale: 1, duration: 0.6, delay: 0.08 + k * 0.07, ease: 'power3.out' });
          setTimeout(function () { if (my === run) kick(p, (k % 2 ? -1 : 1) * 8.5); }, 120 + k * 70);
        });
        relayout();
      }
      if (leave.length) {
        gs.to(leave.map(function (p) { return p.hang; }), { opacity: 0, y: 16, scale: 0.96, duration: 0.26, ease: 'power2.in', stagger: 0.03, onComplete: settle });
      } else settle();
    }
    if (filter) {
      filter.addEventListener('click', function (e) {
        var b = e.target.closest('[data-filter]');
        if (!b || b.classList.contains('is-active')) return;
        applyFilter(b.getAttribute('data-filter'));
      });
    }
  });
})();
