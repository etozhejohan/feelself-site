/* =========================================================================
   чувствуй / feel self — ядро публичного сайта
   Глобальный объект window.FS. Обычный скрипт (не ES-модуль), чтобы сайт
   открывался и по двойному клику (file://) в демо-режиме.
   Владелец файла: ядро. Секции этот файл не редактируют.
   ========================================================================= */
(function () {
  'use strict';

  var FS = (window.FS = window.FS || {});
  var listeners = {};
  var sections = {};

  FS.version = '1.0.0';
  FS.mode = 'demo';
  FS.content = null;
  FS.base = document.documentElement.getAttribute('data-base') || '';
  FS.page = function () { return (document.body && document.body.getAttribute('data-page')) || 'home'; };
  FS.reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  FS.touch = !!(window.matchMedia && window.matchMedia('(hover: none), (pointer: coarse)').matches);
  FS.days = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  FS.daysFull = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];

  /* ---------------- события ---------------- */
  FS.on = function (name, fn) { (listeners[name] = listeners[name] || []).push(fn); return function () { FS.off(name, fn); }; };
  FS.off = function (name, fn) { listeners[name] = (listeners[name] || []).filter(function (f) { return f !== fn; }); };
  FS.emit = function (name, detail) {
    (listeners[name] || []).slice().forEach(function (fn) {
      try { fn(detail); } catch (e) { console.error('[FS] listener "' + name + '" failed', e); }
    });
  };

  /* ---------------- утилиты ---------------- */
  FS.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  };
  /** Текст с переносами строк -> абзацы <p> (экранировано). */
  FS.paragraphs = function (text) {
    return String(text || '').split(/\n{2,}/).map(function (p) {
      return '<p>' + FS.esc(p.trim()).replace(/\n/g, '<br>') + '</p>';
    }).join('');
  };
  FS.qs = function (sel, root) { return (root || document).querySelector(sel); };
  FS.qsa = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  FS.el = function (html) { var t = document.createElement('template'); t.innerHTML = String(html).trim(); return t.content.firstElementChild; };
  FS.uid = function (p) { return (p || 'id') + Math.random().toString(36).slice(2, 9); };
  FS.clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  FS.lerp = function (a, b, t) { return a + (b - a) * t; };
  FS.clone = function (o) { return JSON.parse(JSON.stringify(o == null ? null : o)); };
  FS.isObj = function (o) { return !!o && typeof o === 'object' && !Array.isArray(o); };
  /** Глубокое слияние: объекты сливаются, массивы и примитивы из b заменяют a. */
  FS.merge = function (a, b) {
    if (!FS.isObj(a) || !FS.isObj(b)) return b === undefined ? a : b;
    var out = {};
    Object.keys(a).forEach(function (k) { out[k] = a[k]; });
    Object.keys(b).forEach(function (k) { out[k] = FS.isObj(a[k]) && FS.isObj(b[k]) ? FS.merge(a[k], b[k]) : b[k]; });
    return out;
  };
  FS.debounce = function (fn, ms) { var t; return function () { var a = arguments, c = this; clearTimeout(t); t = setTimeout(function () { fn.apply(c, a); }, ms || 150); }; };
  FS.throttleRAF = function (fn) { var q = false; return function () { var a = arguments, c = this; if (q) return; q = true; requestAnimationFrame(function () { q = false; fn.apply(c, a); }); }; };
  /* ---------------- ссылки и медиа ---------------- */
  /** Ссылка на секцию главной страницы: на главной "#id", на остальных "index.html#id". */
  FS.href = function (target) { return (FS.page() === 'home' ? '' : FS.base + 'index.html') + '#' + target; };
  FS.tg = function (username) { return 'https://t.me/' + String(username || '').replace(/^@/, ''); };
  /** Путь к файлу: абсолютные (http, data:, blob:, /) не трогаем, относительные считаем от корня сайта. */
  FS.url = function (src) {
    src = String(src == null ? '' : src).trim();
    if (!src) return '';
    if (/^(https?:|blob:|data:image\/|data:video\/|\/)/i.test(src)) return src;
    if (/^[a-z][a-z0-9+.-]*:/i.test(src)) return '';          // javascript: и прочие схемы не пропускаем
    return FS.base + src;
  };
  FS.scrollTo = function (id) {
    var el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: FS.reduced ? 'auto' : 'smooth', block: 'start' });
  };
  FS.price = function (v) {
    var s = String(v == null ? '' : v);
    return /^\d+$/.test(s) ? s.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') : s;
  };

  /* ---------------- иконки (stroke, 24x24) ---------------- */
  var I = {
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    'arrow-up-right': '<path d="M7 17L17 7M8 7h9v9"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    menu: '<path d="M4 8h16M4 16h16"/>',
    play: '<path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none"/>',
    pause: '<path d="M8 5v14M16 5v14"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    star: '<path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9 6.8 19.6l1-5.8-4.2-4.1 5.8-.8z" fill="currentColor" stroke="none"/>',
    pin: '<path d="M12 21s7-6.2 7-11.5A7 7 0 005 9.500C5 14.800 12 21 12 21z"/><circle cx="12" cy="9.500" r="2.500"/>',
    clock: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7.500V12l3 2"/>',
    phone: '<path d="M6.500 3.500h3l1.500 4-2 1.500a12 12 0 006 6l1.500-2 4 1.500v3a2 2 0 01-2.200 2A17 17 0 014.500 5.700a2 2 0 012-2.200z"/>',
    mail: '<rect x="3.500" y="5.500" width="17" height="13" rx="2.500"/><path d="M4 7l8 6 8-6"/>',
    tg: '<path d="M20.500 4.500L3.500 11l5 2 2 6 3-4 4.500 3.500z"/><path d="M8.500 13l7-5"/>',
    vk: '<path d="M3.500 7.500c.3 5.500 3.300 9 8.300 9h.7v-3.200c1.900.2 3.200 1.600 3.800 3.200h2.700c-.7-2.400-2.400-3.800-3.500-4.300 1.100-.6 2.600-2.200 3-4.700H16c-.5 2-1.900 3.700-3.500 3.900V7.500H10v6.800c-1.600-.4-3.500-2.300-3.600-6.800z" fill="currentColor" stroke="none"/>',
    photo: '<rect x="3.500" y="5" width="17" height="14" rx="3"/><circle cx="9" cy="10.500" r="1.800"/><path d="M4 17l5-4.500 4 3.500 2.500-2 4.500 4"/>',
    video: '<rect x="3.500" y="5.500" width="12.500" height="13" rx="3"/><path d="M16 10.500l4.500-2.500v8L16 13.500"/>',
    user: '<circle cx="12" cy="8.500" r="3.700"/><path d="M4.500 20c.8-3.600 3.800-5.500 7.500-5.500s6.700 1.900 7.500 5.500"/>',
    users: '<circle cx="9" cy="9" r="3.200"/><path d="M3 19c.6-3 2.900-4.600 6-4.600s5.400 1.600 6 4.600"/><path d="M15.500 6.200a3 3 0 010 5.600M17.500 14.600c2 .5 3.200 2 3.600 4.400"/>',
    calendar: '<rect x="4" y="5.500" width="16" height="14.500" rx="3"/><path d="M4 10h16M8.500 3.500v4M15.500 3.500v4"/>',
    'chevron-left': '<path d="M14.500 5.500L8 12l6.500 6.500"/>',
    'chevron-right': '<path d="M9.500 5.500L16 12l-6.500 6.500"/>',
    'chevron-down': '<path d="M5.500 9.500L12 16l6.500-6.500"/>',
    heart: '<path d="M12 20s-7.500-4.500-7.500-10A4.300 4.300 0 0112 7.300 4.300 4.300 0 0119.500 10c0 5.500-7.500 10-7.500 10z"/>',
    snow: '<path d="M12 2.500v19M3.800 7.200l16.400 9.600M3.800 16.800l16.400-9.600M9.500 4.500L12 7l2.500-2.500M9.500 19.500L12 17l2.500 2.500"/>',
    gift: '<rect x="4" y="10" width="16" height="10.500" rx="2"/><path d="M3 7h18v3H3zM12 7v13.500M12 7c-1.500-3.500-5.500-3.500-5 0M12 7c1.500-3.500 5.500-3.500 5 0"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.500v2.500M12 19v2.500M2.500 12H5M19 12h2.500M5.300 5.300l1.800 1.800M16.900 16.900l1.800 1.800M5.300 18.700l1.800-1.800M16.900 7.100l1.800-1.800"/>',
    leaf: '<path d="M5 19c0-9 5-14 14.500-14.500C19.500 14 14 19 5 19z"/><path d="M5 19l8-8"/>',
    child: '<circle cx="12" cy="6.500" r="2.800"/><path d="M6 11.500c2 1.300 4 1.800 6 1.800s4-.5 6-1.800M12 13.300V17l-2.500 4M12 17l2.500 4"/>',
    info: '<circle cx="12" cy="12" r="8.500"/><path d="M12 11v5.500M12 7.700v.2"/>',
    external: '<path d="M10 5.500H6.500a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2V14M13.500 4.500h6v6M19.500 4.500L11 13"/>'
  };
  FS.icon = function (name, cls) {
    return '<svg class="icon ' + (cls || '') + '" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + (I[name] || '') + '</svg>';
  };

  /* ---------------- заглушки и картинки ---------------- */
  /** Заглушка вместо фото/видео. seed — любое число/строка (стабильный вариант цвета). */
  FS.ph = function (seed, label, iconName) {
    var s = String(seed == null ? 0 : seed), n = 0, i;
    for (i = 0; i < s.length; i++) n = (n * 31 + s.charCodeAt(i)) % 997;
    return '<div class="ph ph--' + ((n % 6) + 1) + '" role="img" aria-label="' + FS.esc(label || 'Здесь появится фото') + '">' +
      '<div class="ph__inner">' + FS.icon(iconName || 'photo') + '<span>' + FS.esc(label || 'Здесь появится фото') + '</span></div></div>';
  };
  /** <img> если есть src, иначе заглушка. opts: {cls, seed, label, icon, eager} */
  FS.img = function (src, alt, opts) {
    opts = opts || {};
    if (!src) return FS.ph(opts.seed || alt, opts.label || alt || 'Здесь появится фото', opts.icon);
    return '<img class="' + (opts.cls || '') + '" src="' + FS.esc(FS.url(src)) + '" alt="' + FS.esc(alt || '') + '" ' +
      (opts.eager ? '' : 'loading="lazy" ') + 'decoding="async">';
  };

  /* ---------------- секции ---------------- */
  /** Регистрация секции: FS.section('hero', function (el, content, FS) { el.innerHTML = ... }) */
  FS.section = function (id, render) { sections[id] = render; };
  FS.sectionEl = function (id) {
    return document.querySelector('[data-section="' + id + '"]');
  };
  function renderSection(id) {
    var el = FS.sectionEl(id), fn = sections[id];
    if (!el || !fn) return;
    var hidden = ((FS.content.sections || {}).hidden || []).indexOf(id) !== -1;
    if (hidden) { el.hidden = true; return; }
    try {
      fn(el, FS.content, FS);
      el.classList.add('is-rendered');
      FS.emit('section:render', { id: id, el: el });
    } catch (e) {
      console.error('[FS] section "' + id + '" failed to render', e);
      el.setAttribute('data-render-error', '1');
    }
  }
  function applyOrder() {
    var main = document.getElementById('main');
    var order = (FS.content.sections || {}).order;
    if (!main || !Array.isArray(order)) return;
    order.forEach(function (id) {
      var el = FS.sectionEl(id);
      if (el && el.parentNode === main) main.appendChild(el);
    });
  }
  function applySeo() {
    if (FS.page() !== 'home') return;
    var s = FS.content.site || {};
    if (s.seoTitle) document.title = s.seoTitle;
    var d = document.querySelector('meta[name="description"]');
    if (d && s.seoDescription) d.setAttribute('content', s.seoDescription);
  }

  var booted = false;
  FS.ready = false;
  /** Запуск: отрисовать все зарегистрированные секции. Вызывается один раз в конце страницы. */
  FS.boot = function () {
    if (booted) return; booted = true;
    document.documentElement.classList.add('js');
    FS.content = window.FS_DEFAULT_CONTENT || {};
    document.documentElement.setAttribute('data-mode', FS.mode);
    FS.emit('content', FS.content);
    applySeo();
    applyOrder();
    Object.keys(sections).forEach(renderSection);
    FS.ready = true;
    document.documentElement.classList.add('is-ready');
    FS.emit('ready', FS.content);
    if (location.hash.length > 1) {
      requestAnimationFrame(function () {
        var target = document.getElementById(location.hash.slice(1));
        if (target) target.scrollIntoView({ behavior: 'instant' });
      });
    }
  };
  /** Выполнить fn, когда контент готов (сразу, если уже готов). */
  FS.whenReady = function (fn) { if (FS.ready) fn(FS.content); else FS.on('ready', fn); };

  /* ---------------- модальное окно ---------------- */
  var modalStack = [];
  FS.modal = {
    /** opts: {title, content (string|Node), className, tone ('silk'|'haze'|'dusk'), label, onClose} -> {el, dialog, body, close} */
    open: function (opts) {
      opts = opts || {};
      var prevFocus = document.activeElement;
      var background = Array.from(document.body.children).filter(function (node) {
        return !node.inert && !/^(SCRIPT|STYLE)$/.test(node.tagName);
      });
      var el = FS.el(
        '<div class="modal ' + (opts.className || '') + '" role="dialog" aria-modal="true"' +
        (opts.title ? ' aria-label="' + FS.esc(opts.title) + '"' : (opts.label ? ' aria-label="' + FS.esc(opts.label) + '"' : '')) + '>' +
        '<div class="modal__backdrop" data-close></div>' +
        '<div class="modal__dialog" data-tone="' + (opts.tone || 'silk') + '" tabindex="-1">' +
        '<button class="modal__close" type="button" data-close aria-label="Закрыть">' + FS.icon('close') + '</button>' +
        (opts.title ? '<h2 class="h3 modal__title">' + FS.esc(opts.title) + '</h2>' : '') +
        '<div class="modal__body"></div></div></div>');
      var dialog = el.querySelector('.modal__dialog');
      var body = el.querySelector('.modal__body');
      if (opts.content instanceof Node) body.appendChild(opts.content); else body.innerHTML = opts.content || '';
      document.body.appendChild(el);
      document.body.classList.add('is-locked');
      background.forEach(function (node) { node.inert = true; });
      var closed = false;
      function close() {
        if (closed) return; closed = true;
        el.classList.remove('is-open');
        document.removeEventListener('keydown', onKey, true);
        modalStack = modalStack.filter(function (m) { return m !== api; });
        setTimeout(function () {
          if (el.parentNode) el.parentNode.removeChild(el);
          background.forEach(function (node) { node.inert = false; });
          if (!modalStack.length) document.body.classList.remove('is-locked');
          try { if (prevFocus && prevFocus.focus) prevFocus.focus(); } catch (e) {}
          if (opts.onClose) opts.onClose();
          FS.emit('modal:close', api);
        }, FS.reduced ? 0 : 420);
      }
      function onKey(e) {
        if (modalStack[modalStack.length - 1] !== api) return;
        if (e.key === 'Escape') { e.preventDefault(); close(); return; }
        if (e.key !== 'Tab') return;
        var f = FS.qsa('a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), iframe, video, [tabindex]:not([tabindex="-1"])', dialog)
          .filter(function (n) { return n.offsetParent !== null; });
        if (!f.length) { e.preventDefault(); dialog.focus(); return; }
        var first = f[0], last = f[f.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === dialog)) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
      el.addEventListener('click', function (e) { if (e.target.closest('[data-close]')) close(); });
      document.addEventListener('keydown', onKey, true);
      var api = { el: el, dialog: dialog, body: body, close: close };
      modalStack.push(api);
      requestAnimationFrame(function () { requestAnimationFrame(function () { el.classList.add('is-open'); }); });
      setTimeout(function () {
        var auto = dialog.querySelector('[autofocus]');
        try { (auto || dialog).focus({ preventScroll: true }); } catch (e) {}
      }, 60);
      FS.emit('modal:open', api);
      return api;
    },
    closeAll: function () { modalStack.slice().forEach(function (m) { m.close(); }); }
  };

  /* ---------------- запись на занятие ----------------
     Настоящую реализацию задаёт модуль booking.js (переопределяет FS.openBooking).
     Любой элемент с [data-book] открывает запись;
     data-book-direction="aero" и data-book-topic="..." передаются как предзаполнение. */
  FS.openBooking = function () {
    FS.scrollTo('contacts');
  };
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented) return;
    var b = e.target.closest && e.target.closest('[data-book]');
    if (!b) return;
    e.preventDefault();
    FS.openBooking({
      direction: b.getAttribute('data-book-direction') || '',
      topic: b.getAttribute('data-book-topic') || '',
      slot: b.getAttribute('data-book-slot') || '',
      trigger: b,
      group: b.getAttribute('data-book-group') || ''
    });
  });

  /* ---------------- новогодний режим: состояние (оформление — в newyear.js) ---------------- */
  FS.isNY = function () { return document.documentElement.classList.contains('ny'); };
})();
