/* =========================================================================
   Шапка сайта: логотип, навигация, кнопка записи, мобильное меню.
   Состояния: прозрачная над hero -> стеклянная «пилюля» после прокрутки,
   прячется при скролле вниз, возвращается при скролле вверх.
   ========================================================================= */
(function () {
  'use strict';

  var FS = window.FS;
  if (!FS || !FS.section) return;

  var COMPACT_MQ = '(max-width: 959.98px)';
  var FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

  /** Только http(s)-ссылки из контента (защита от javascript: и подобного). */
  function safeLink(u) {
    u = String(u || '').trim();
    return /^https?:\/\//i.test(u) ? u : '';
  }

  FS.section('header', function (el, c) {
    c = c || {};
    var site = c.site || {};
    var nav = c.nav || {};
    var contacts = c.contacts || {};
    var isHome = FS.page() === 'home';
    var hiddenIds = c.sections && Array.isArray(c.sections.hidden) ? c.sections.hidden : [];
    var brand = site.name || 'чувствуй';
    var cta = nav.cta || 'Записаться';
    var menuId = 's-header-menu';

    // ссылки: только заполненные, без скрытых и несуществующих разделов
    var links = (Array.isArray(nav.links) ? nav.links : []).filter(function (l) {
      if (!l || !l.label || !l.target) return false;
      var t = String(l.target);
      if (hiddenIds.indexOf(t) !== -1) return false;
      if (isHome && !document.getElementById(t)) return false;
      return true;
    });

    /* ---------- разметка ---------- */
    var deskLinks = links.map(function (l) {
      return '<li><a class="s-header__link" href="' + FS.esc(FS.href(l.target)) + '" data-target="' + FS.esc(l.target) + '">' +
        FS.esc(l.label) + '</a></li>';
    }).join('');

    var mobLinks = links.map(function (l, i) {
      return '<li class="s-header__mitem" style="--i:' + i + '"><a class="s-header__mlink" href="' + FS.esc(FS.href(l.target)) +
        '" data-target="' + FS.esc(l.target) + '">' + FS.esc(l.label) + '</a></li>';
    }).join('');

    var tgName = String(contacts.telegram || '').replace(/^@/, '').trim();
    var address = String(contacts.address || '').trim();
    var mapLink = safeLink(contacts.mapLink);
    var mContacts = '';
    if (tgName) {
      mContacts += '<a class="s-header__mcontact" href="' + FS.esc(FS.tg(tgName)) + '" target="_blank" rel="noopener noreferrer" aria-label="Написать в телеграм @' +
        FS.esc(tgName) + '">' + FS.icon('tg') + '<span>@' + FS.esc(tgName) + '</span></a>';
    }
    if (address) {
      mContacts += mapLink
        ? '<a class="s-header__mcontact" href="' + FS.esc(mapLink) + '" target="_blank" rel="noopener noreferrer">' + FS.icon('pin') + '<span>' + FS.esc(address) + '</span></a>'
        : '<a class="s-header__mcontact" href="' + FS.esc(FS.href('contacts')) + '">' + FS.icon('pin') + '<span>' + FS.esc(address) + '</span></a>';
    }

    el.classList.add('s-header');
    el.innerHTML =
      '<div class="s-header__bar">' +
        '<span class="s-header__glass" aria-hidden="true"></span>' +
        '<a class="s-header__brand" href="' + FS.esc(isHome ? '#' : FS.base + 'index.html') + '" aria-label="' + FS.esc(brand) + ', на главную">' +
          '<span class="s-header__word" data-brand>' + FS.esc(brand) + '</span>' +
          '<span class="s-header__sun" aria-hidden="true"></span>' +
        '</a>' +
        (links.length
          ? '<nav class="s-header__nav" aria-label="Разделы сайта"><ul class="s-header__list">' + deskLinks + '</ul>' +
            '<span class="s-header__dot" aria-hidden="true"></span></nav>'
          : '') +
        '<div class="s-header__side">' +
          '<button class="btn btn--sunset btn--small s-header__cta" type="button" data-book data-magnetic>' + FS.esc(cta) + '</button>' +
          '<button class="s-header__burger" type="button" aria-expanded="false" aria-controls="' + menuId + '" aria-label="Открыть меню">' +
            '<span></span><span></span></button>' +
        '</div>' +
      '</div>' +
      '<div class="s-header__menu" id="' + menuId + '" data-tone="dusk" aria-hidden="true" inert>' +
        '<div class="s-header__menu-bg" aria-hidden="true"><span class="s-header__blob"></span><span class="s-header__blob s-header__blob--2"></span></div>' +
        '<div class="s-header__menu-scroll">' +
          (links.length ? '<nav aria-label="Меню"><ul class="s-header__mlist">' + mobLinks + '</ul></nav>' : '') +
          '<div class="s-header__mfoot" style="--i:' + links.length + '">' +
            (mContacts ? '<div class="s-header__mcontacts">' + mContacts + '</div>' : '') +
            '<button class="btn btn--sunset btn--block s-header__mcta" type="button" data-book>' + FS.esc(cta) + '</button>' +
          '</div>' +
        '</div>' +
      '</div>';

    var root = document.documentElement;
    var bar = el.querySelector('.s-header__bar');
    var brandEl = el.querySelector('.s-header__brand');
    var navEl = el.querySelector('.s-header__nav');
    var dot = el.querySelector('.s-header__dot');
    var sideEl = el.querySelector('.s-header__side');
    var burger = el.querySelector('.s-header__burger');
    var menu = el.querySelector('.s-header__menu');
    var menuScroll = el.querySelector('.s-header__menu-scroll');
    var deskA = FS.qsa('.s-header__link', el);
    var mobA = FS.qsa('.s-header__mlink', el);

    /* ---------- тон под шапкой: над тёмной секцией текст светлый ---------- */
    var main = document.getElementById('main');
    var footer = document.getElementById('site-footer');
    var toneEls = [];
    if (main) {
      if (main.hasAttribute('data-tone')) toneEls.push(main);
      Array.prototype.forEach.call(main.children, function (n) {
        if (n.hasAttribute('data-tone') && hiddenIds.indexOf(n.getAttribute('data-section')) === -1) toneEls.push(n);
      });
    }
    if (footer && footer.hasAttribute('data-tone')) toneEls.push(footer);

    // первый видимый блок страницы: если он не тёмный (или это не главная), шапка сразу «сплошная»
    var firstTone = '';
    if (main) {
      Array.prototype.some.call(main.children, function (n) {
        if (n.hidden || hiddenIds.indexOf(n.getAttribute('data-section')) !== -1) return false;
        firstTone = n.getAttribute('data-tone') || main.getAttribute('data-tone') || '';
        return true;
      });
    }
    var solid = !(isHome && firstTone === 'dusk');
    var overDark = !solid;
    var menuOpen = false;

    el.classList.toggle('is-solid', solid);
    function paintTone() { el.classList.toggle('is-dark', overDark || menuOpen); }
    paintTone();

    if ('IntersectionObserver' in window && toneEls.length) {
      var toneOn = toneEls.map(function () { return false; });
      var toneSeen = false;
      // «линия» на уровне шапки: какая секция её пересекает, тот тон и берём
      var toneIO = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          var i = toneEls.indexOf(e.target);
          if (i !== -1) toneOn[i] = e.isIntersecting;
        });
        var cur = null;
        toneOn.forEach(function (on, i) { if (on && !cur) cur = toneEls[i]; });
        if (!cur && !toneSeen) return;      // до первого пересечения оставляем исходное состояние
        toneSeen = true;
        overDark = !!cur && cur.getAttribute('data-tone') === 'dusk';
        paintTone();
      }, { rootMargin: '-5% 0px -94.5% 0px', threshold: 0 });
      toneEls.forEach(function (n) { toneIO.observe(n); });
    }

    /* ---------- высота шапки -> --header-h ---------- */
    function setHeight() {
      var h = el.offsetHeight;
      if (h > 0) root.style.setProperty('--header-h', h + 'px');
    }

    /* ---------- компактный режим (бургер): узкий экран или не помещается навигация ---------- */
    var mq = window.matchMedia ? window.matchMedia(COMPACT_MQ) : null;
    function checkFit() {
      var narrow = mq ? mq.matches : window.innerWidth < 960;
      el.classList.toggle('is-compact', narrow);
      if (!narrow) {
        // считаем по содержимому (стеклянный слой с transform в расчёт не берём)
        var cs = window.getComputedStyle(bar);
        var need = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
        var parts = [brandEl, navEl, sideEl].filter(Boolean);
        parts.forEach(function (n) { need += n.offsetWidth; });
        need += (parseFloat(cs.columnGap) || 0) * (parts.length - 1);
        if (need > bar.clientWidth + 1) el.classList.add('is-compact');
      }
      if (!el.classList.contains('is-compact') && menuOpen) setMenu(false);
    }

    /* ---------- активный раздел и скользящая точка ---------- */
    var activeId = '';
    var hoverLink = null;
    function linkFor(id) {
      for (var i = 0; i < deskA.length; i++) if (deskA[i].getAttribute('data-target') === id) return deskA[i];
      return null;
    }
    function moveDot() {
      if (!dot || !navEl) return;
      var a = hoverLink || linkFor(activeId);
      if (!a || !navEl.offsetWidth) { dot.classList.remove('is-on'); return; }
      var x = a.offsetLeft + a.offsetWidth / 2;
      var fresh = !dot.classList.contains('is-on');
      // первое появление: точка возникает на месте, а не едет от левого края
      if (fresh) dot.style.transition = 'none';
      dot.style.transform = 'translate3d(' + x.toFixed(1) + 'px,0,0)';
      if (fresh) { void dot.offsetWidth; dot.style.transition = ''; }
      dot.classList.add('is-on');
    }
    function setActive(id) {
      if (id === activeId) return;
      activeId = id;
      deskA.concat(mobA).forEach(function (a) {
        var on = !!id && a.getAttribute('data-target') === id;
        a.classList.toggle('is-active', on);
        if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
      });
      moveDot();
    }
    if (navEl) {
      deskA.forEach(function (a) {
        a.addEventListener('mouseenter', function () { hoverLink = a; moveDot(); });
        a.addEventListener('focus', function () { hoverLink = a; moveDot(); });
        a.addEventListener('blur', function () { hoverLink = null; moveDot(); });
      });
      navEl.addEventListener('mouseleave', function () { hoverLink = null; moveDot(); });
    }

    if (isHome && 'IntersectionObserver' in window && links.length) {
      var spyEls = [];
      links.forEach(function (l) {
        var n = document.getElementById(l.target);
        if (n && spyEls.indexOf(n) === -1) spyEls.push(n);
      });
      var spyOn = spyEls.map(function () { return false; });
      // раздел активен, когда пересекает линию чуть выше середины экрана
      var spyIO = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          var i = spyEls.indexOf(e.target);
          if (i !== -1) spyOn[i] = e.isIntersecting;
        });
        var id = '';
        spyOn.forEach(function (on, i) { if (on) id = spyEls[i].id; });
        setActive(id);
      }, { rootMargin: '-42% 0px -57% 0px', threshold: 0 });
      spyEls.forEach(function (n) { spyIO.observe(n); });
    }

    /* ---------- прокрутка: пилюля, прятать/показывать ---------- */
    var lastY = window.pageYOffset || 0;
    var holdUntil = 0;
    function setHidden(v) { el.classList.toggle('is-hidden', v); }
    function onScroll() {
      var y = Math.max(0, window.pageYOffset || 0);
      var d = y - lastY;
      el.classList.toggle('is-scrolled', y > 24);
      if (menuOpen || y < 160 || Date.now() < holdUntil) setHidden(false);
      else if (d > 6) setHidden(true);
      else if (d < -6) setHidden(false);
      if (Math.abs(d) > 6 || y < 160) lastY = y;
    }
    window.addEventListener('scroll', FS.throttleRAF(onScroll), { passive: true });
    // переход по якорной ссылке: пока страница едет к разделу, шапку не прячем
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[href*="#"]');
      if (!a || a.target === '_blank') return;
      holdUntil = Date.now() + 1600;
      setHidden(false);
    });
    // с клавиатуры шапка всегда на виду
    bar.addEventListener('focusin', function () { setHidden(false); });

    /* ---------- мобильное меню ---------- */
    function visibleFocusables() {
      return FS.qsa(FOCUSABLE, el).filter(function (n) {
        return n.getClientRects().length > 0 && window.getComputedStyle(n).visibility !== 'hidden';
      });
    }
    function onKey(e) {
      if (!menuOpen) return;
      if (document.querySelector('.modal')) return;          // поверх открыта модалка: не мешаем ей
      if (e.key === 'Escape' || e.key === 'Esc') { e.preventDefault(); setMenu(false, true); return; }
      if (e.key !== 'Tab') return;
      var f = visibleFocusables();
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1], cur = document.activeElement;
      if (!el.contains(cur)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
      else if (e.shiftKey && cur === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && cur === last) { e.preventDefault(); first.focus(); }
    }
    function setMenu(open, returnFocus) {
      open = !!open;
      if (open === menuOpen) return;
      menuOpen = open;
      el.classList.toggle('is-open', open);
      root.classList.toggle('is-menu-open', open);
      burger.setAttribute('aria-expanded', open ? 'true' : 'false');
      burger.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню');
      menu.setAttribute('aria-hidden', open ? 'false' : 'true');
      menu.inert = !open;
      if (open) {
        setHidden(false);
        if (menuScroll) menuScroll.scrollTop = 0;
        document.body.classList.add('is-locked');
        document.addEventListener('keydown', onKey, true);
      } else {
        if (!document.querySelector('.modal')) document.body.classList.remove('is-locked');
        document.removeEventListener('keydown', onKey, true);
        if (returnFocus) { try { burger.focus({ preventScroll: true }); } catch (e) {} }
      }
      paintTone();
      FS.emit('menu:toggle', { open: open });
    }
    burger.addEventListener('click', function () { setMenu(!menuOpen, menuOpen); });
    // клик по ссылке или кнопке записи закрывает меню (переход и запись отрабатывают дальше сами)
    menu.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('a, [data-book]')) setMenu(false, true);
    });

    /* ---------- логотип: на главной плавно наверх ---------- */
    brandEl.addEventListener('click', function (e) {
      if (menuOpen) setMenu(false);
      if (!isHome) return;
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: FS.reduced ? 'auto' : 'smooth' });
      try { if (location.hash) history.replaceState(null, '', location.pathname + location.search); } catch (err) {}
    });

    /* ---------- пересчёты ---------- */
    function relayout() { checkFit(); setHeight(); moveDot(); }
    if (mq) {
      if (mq.addEventListener) mq.addEventListener('change', relayout);
      else if (mq.addListener) mq.addListener(relayout);
    }
    window.addEventListener('resize', FS.debounce(relayout, 120));
    window.addEventListener('orientationchange', function () { setTimeout(relayout, 200); });
    if (document.fonts && document.fonts.ready && document.fonts.ready.then) document.fonts.ready.then(relayout);

    relayout();
    onScroll();
  });
})();
