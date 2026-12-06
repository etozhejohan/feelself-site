/* =========================================================================
   Секция «Цены»: абонементы-билеты с перфорацией и перламутровым отблеском.
   Появление, наклон (data-tilt) и набегание цифр (data-count) делает движок
   эффектов, здесь только разметка, линия отрыва и отблеск за курсором.
   ========================================================================= */
(function () {
  'use strict';

  var FS = window.FS;
  if (!FS || !FS.section) return;

  function str(v) { return v == null ? '' : String(v).trim(); }

  /* Цена: только цифры (пробелы допустимы) считаем числом, остальное показываем текстом. */
  function parsePrice(raw) {
    var s = str(raw);
    var digits = s.replace(/[\s  ]/g, '');
    if (/^\d+$/.test(digits)) return { num: true, value: digits, text: FS.price(digits) };
    return { num: false, value: '', text: s };
  }

  function priceHtml(item) {
    var p = parsePrice(item.price);
    var unit = str(item.unit);
    if (!p.text) return '';
    var unitHtml = unit ? '<span class="s-prices__unit">' + FS.esc(unit) + '</span>' : '';
    if (!p.num) {
      return '<p class="s-prices__price s-prices__price--text"><span class="s-prices__amount">' + FS.esc(p.text) + unitHtml + '</span></p>';
    }
    /* Для скринридера цена целиком, анимированное число скрыто от него. */
    var count = Number(p.value) > 0 ? ' data-count="' + FS.esc(p.value) + '" data-final="' + FS.esc(p.text) + '"' : '';
    return '<p class="s-prices__price">' +
      '<span class="sr-only">' + FS.esc(p.text + (unit ? ' ' + unit : '')) + '</span>' +
      '<span class="s-prices__amount" aria-hidden="true"><span class="s-prices__num"' + count + '>' + FS.esc(p.text) + '</span>' + unitHtml + '</span></p>';
  }

  function ticketHtml(item, i) {
    var title = str(item.title);
    var badge = str(item.badge);
    var per = str(item.per);
    var cta = str(item.cta) || 'Уточнить стоимость';
    var featured = !!item.featured;
    var features = (Array.isArray(item.features) ? item.features : []).map(str).filter(Boolean);
    var rest = (0.26 + (i % 4) * 0.16).toFixed(2);

    return '<li class="s-prices__item' + (featured ? ' is-featured' : '') + '" data-reveal style="--i:' + i + ';--rest:' + rest + '">' +
      '<article class="s-prices__tilt" data-tilt data-tilt-max="' + (featured ? 7 : 5) + '">' +
        (badge ? '<span class="badge s-prices__badge">' + FS.esc(badge) + '</span>' : '') +
        '<div class="s-prices__ticket">' +
          (featured ? '<span class="s-prices__rim" aria-hidden="true"></span>' : '') +
          '<span class="s-prices__paper" aria-hidden="true"></span>' +
          '<span class="s-prices__holo" aria-hidden="true"></span>' +
          '<div class="s-prices__top">' +
            (title ? '<h3 class="h3 s-prices__title">' + FS.esc(title) + '</h3>' : '') +
            priceHtml(item) +
            (per ? '<p class="s-prices__per small muted">' + FS.esc(per) + '</p>' : '') +
          '</div>' +
          '<div class="s-prices__tear" aria-hidden="true"></div>' +
          '<div class="s-prices__bottom">' +
            (features.length ? '<ul class="s-prices__features">' + features.map(function (f) {
              return '<li>' + FS.icon('check') + '<span>' + FS.esc(f) + '</span></li>';
            }).join('') + '</ul>' : '') +
            '<button class="btn btn--block ' + (featured ? 'btn--sunset' : 'btn--ghost') + ' s-prices__cta" type="button" data-book' +
              (title ? ' data-book-topic="' + FS.esc(title) + '"' : '') + '>' + FS.esc(cta) + '</button>' +
          '</div>' +
        '</div>' +
      '</article>' +
    '</li>';
  }

  /* Вырезы перфорации стоят точно на линии отрыва: её высоту меряем и отдаём в CSS. */
  function syncTear(ticket) {
    var tear = ticket.querySelector('.s-prices__tear');
    if (!tear) return;
    var y = Math.round(tear.offsetTop + tear.offsetHeight / 2);
    if (y > 0 && ticket._tear !== y) { ticket._tear = y; ticket.style.setProperty('--tear', y + 'px'); }
  }

  /* Отблеск за курсором (только мышь и перо; на тач-экранах переливается сам через CSS). */
  function bindHolo(tilt) {
    var ticket = tilt.querySelector('.s-prices__ticket');
    if (!ticket) return;
    var x = 0, y = 0;
    var apply = FS.throttleRAF(function () {
      var r = ticket.getBoundingClientRect();
      if (!r.width || !r.height) return;
      var px = FS.clamp((x - r.left) / r.width, 0, 1);
      var py = FS.clamp((y - r.top) / r.height, 0, 1);
      ticket.style.setProperty('--px', px.toFixed(3));
      ticket.style.setProperty('--hx', Math.round(px * ticket.offsetWidth) + 'px');
      ticket.style.setProperty('--hy', Math.round(py * ticket.offsetHeight) + 'px');
    });
    tilt.addEventListener('pointermove', function (e) {
      if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
      x = e.clientX; y = e.clientY;
      tilt.classList.add('is-pointer');
      apply();
    });
    tilt.addEventListener('pointerleave', function () {
      tilt.classList.remove('is-pointer');
      ticket.style.removeProperty('--px');
    });
  }

  /* Страховка для цены: если после набегания цифр текст отличается от итогового, возвращаем итоговый. */
  function guardCount(node) {
    var finalText = node.getAttribute('data-final');
    if (!finalText || !window.MutationObserver) return;
    var timer;
    new MutationObserver(function () {
      clearTimeout(timer);
      timer = setTimeout(function () {
        if (node.textContent !== finalText) node.textContent = finalText;
      }, 1500);
    }).observe(node, { childList: true, characterData: true, subtree: true });
  }

  /* Лента листается жестом, стрелками и переходом фокуса к кнопкам билетов. */
  function bindRibbon(list, controls) {
    var cells = FS.qsa('.s-prices__item', list);
    var marks = FS.qsa('.s-prices__dot', controls);
    var prev = controls.querySelector('[data-price-prev]');
    var next = controls.querySelector('[data-price-next]');
    var status = controls.querySelector('[data-price-status]');
    var current = 0;

    function sync(index) {
      current = index;
      prev.setAttribute('aria-disabled', String(index === 0));
      next.setAttribute('aria-disabled', String(index === cells.length - 1));
      marks.forEach(function (mark, i) { mark.classList.toggle('is-active', i === index); });
      status.textContent = 'Вариант ' + (index + 1) + ' из ' + cells.length;
    }

    var update = FS.throttleRAF(function () {
      var max = list.scrollWidth - list.clientWidth;
      if (max <= 4) {
        if (current !== 0) sync(0);
        return;
      }
      var offsets = cells.map(function (cell) { return cell.offsetLeft - cells[0].offsetLeft; });
      var nearest = 0;
      offsets.forEach(function (offset, i) {
        if (Math.abs(list.scrollLeft - offset) <= Math.abs(list.scrollLeft - offsets[nearest])) nearest = i;
      });
      var index = list.scrollLeft >= max - 4 ? cells.length - 1 : nearest;
      if (index !== current) sync(index);
    });

    function move(step) {
      var target = FS.clamp(current + step, 0, cells.length - 1);
      if (target === current) return;
      list.scrollTo({
        left: cells[target].offsetLeft - cells[0].offsetLeft,
        behavior: FS.reduced ? 'auto' : 'smooth'
      });
    }

    list.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    prev.addEventListener('click', function () { move(-1); });
    next.addEventListener('click', function () { move(1); });
    sync(0);
    update();
  }

  FS.section('prices', function (el, c, FS) {
    var p = FS.isObj(c && c.prices) ? c.prices : {};
    var title = str(p.title) || 'Цены';
    var lead = str(p.note) || str(p.lead);
    var items = (Array.isArray(p.items) ? p.items : []).filter(function (it) {
      return FS.isObj(it) && (str(it.title) || str(it.price));
    });

    var head = '<header class="s__head s-prices__head">' +
      '<h2 class="h2" data-split>' + FS.esc(title) + '</h2>';

    /* Цен нет: только заголовок и кнопка. */
    if (!items.length) {
      el.innerHTML = '<div class="container s-prices__wrap">' + head + '</header>' +
        '<button class="btn btn--sunset s-prices__ask" type="button" data-book data-book-topic="Стоимость занятий" data-reveal data-magnetic>Узнать стоимость</button>' +
        '</div>';
      return;
    }

    var n = items.length;
    var ribbon = n >= 3;
    var ribbonId = FS.uid('prices');
    el.innerHTML = '<div class="container s-prices__wrap">' +
      head + (lead ? '<p class="lead" data-reveal>' + FS.esc(lead) + '</p>' : '') + '</header>' +
      '<ul id="' + ribbonId + '" class="s-prices__list' + (ribbon ? ' s-prices__list--ribbon' : '') + '" data-n="' + Math.min(n, 8) + '" data-reveal-group>' +
        items.map(ticketHtml).join('') +
      '</ul>' +
      (ribbon ? '<div class="s-prices__controls" role="group" aria-label="Листать варианты занятий">' +
        '<button type="button" class="s-prices__nav" data-price-prev aria-label="Предыдущий вариант" aria-controls="' + ribbonId + '">' + FS.icon('arrow') + '</button>' +
        '<div class="s-prices__dots" aria-hidden="true">' + items.map(function (it, i) {
          return '<span class="s-prices__dot' + (i === 0 ? ' is-active' : '') + '"></span>';
        }).join('') + '</div>' +
        '<span class="sr-only" data-price-status role="status"></span>' +
        '<button type="button" class="s-prices__nav" data-price-next aria-label="Следующий вариант" aria-controls="' + ribbonId + '">' + FS.icon('arrow') + '</button></div>' : '') +
      '</div>';

    var list = el.querySelector('.s-prices__list');
    var tickets = FS.qsa('.s-prices__ticket', el);

    /* линия отрыва: сразу и при любом изменении размеров билета (шрифты, поворот экрана) */
    tickets.forEach(syncTear);
    if (window.ResizeObserver) {
      var ro = new ResizeObserver(function (entries) {
        entries.forEach(function (en) { syncTear(en.target); });
      });
      tickets.forEach(function (t) { ro.observe(t); });
    } else {
      window.addEventListener('resize', FS.throttleRAF(function () { tickets.forEach(syncTear); }));
      window.addEventListener('load', function () { tickets.forEach(syncTear); });
    }

    FS.qsa('[data-final]', el).forEach(guardCount);
    if (!FS.reduced) FS.qsa('.s-prices__tilt', el).forEach(bindHolo);

    var controls = el.querySelector('.s-prices__controls');
    if (controls) bindRibbon(list, controls);

    /* переливы и вращение рамки идут только пока секция на экране и вкладка активна */
    if (FS.reduced) return;
    var visible = !window.IntersectionObserver;
    function setLive() { el.classList.toggle('is-live', visible && !document.hidden); }
    if (window.IntersectionObserver) {
      new IntersectionObserver(function (entries) {
        visible = entries[entries.length - 1].isIntersecting;
        setLive();
      }, { rootMargin: '80px 0px' }).observe(el);
    }
    document.addEventListener('visibilitychange', setLive);
    setLive();
  });
})();
