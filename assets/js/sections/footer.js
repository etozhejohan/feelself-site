/* =========================================================================
   Подвал: навигация, контакты, крупный логотип
   с закатным «солнцем», которое плавно идёт за курсором.
   ========================================================================= */
(function () {
  'use strict';

  var FS = window.FS;
  if (!FS || !FS.section) return;

  function str(v) { return String(v == null ? '' : v).trim(); }
  /** Только http(s)-ссылки из контента. */
  function safeLink(u) { u = str(u); return /^https?:\/\//i.test(u) ? u : ''; }
  function col(title, body, cls) {
    if (!body) return '';
    return '<div class="s-footer__col ' + (cls || '') + '" data-reveal><h2 class="s-footer__h">' + FS.esc(title) + '</h2>' + body + '</div>';
  }
  function item(href, inner, ext, label) {
    return '<li><a class="s-footer__a" href="' + FS.esc(href) + '"' + (ext ? ' target="_blank" rel="noopener noreferrer"' : '') +
      (label ? ' aria-label="' + FS.esc(label) + '"' : '') + '>' + inner + '</a></li>';
  }

  FS.section('footer', function (el, c) {
    c = c || {};
    var site = c.site || {};
    var nav = c.nav || {};
    var ct = c.contacts || {};
    var hiddenIds = c.sections && Array.isArray(c.sections.hidden) ? c.sections.hidden : [];
    var isHome = FS.page() === 'home';
    var brand = str(site.name) || 'чувствуй';

    /* ---------- навигация ---------- */
    var navHtml = (Array.isArray(nav.links) ? nav.links : []).filter(function (l) {
      if (!l || !l.label || !l.target) return false;
      if (hiddenIds.indexOf(String(l.target)) !== -1) return false;
      return !(isHome && !document.getElementById(String(l.target)));
    }).map(function (l) {
      return item(FS.href(l.target), '<span>' + FS.esc(l.label) + '</span>');
    }).join('');
    if (navHtml) navHtml = '<ul class="s-footer__list s-footer__list--nav">' + navHtml + '</ul>';

    /* ---------- контакты: только заполненное ---------- */
    var cHtml = '';
    var address = str(ct.address), mapLink = safeLink(ct.mapLink);
    var tgName = str(ct.telegram).replace(/^@/, ''), chName = str(ct.channel).replace(/^@/, '');
    if (address) {
      cHtml += mapLink
        ? item(mapLink, FS.icon('pin') + '<span>' + FS.esc(address) + '</span>', true, address + ', открыть на карте')
        : '<li><span class="s-footer__a s-footer__a--text">' + FS.icon('pin') + '<span>' + FS.esc(address) + '</span></span></li>';
    }
    if (tgName) cHtml += item(FS.tg(tgName), FS.icon('tg') + '<span>@' + FS.esc(tgName) + '<small>запись в телеграме</small></span>', true);
    if (chName) cHtml += item('https://t.me/s/' + chName, FS.icon('tg') + '<span>@' + FS.esc(chName) + '<small>канал студии</small></span>', true);
    if (cHtml) cHtml = '<ul class="s-footer__list">' + cHtml + '</ul>';

    /* ---------- вводная колонка ---------- */
    var descriptor = str(site.descriptor), nameEn = str(site.nameEn);
    var intro = (descriptor || nameEn)
      ? '<div class="s-footer__col s-footer__col--intro" data-reveal>' +
        (descriptor ? '<p class="s-footer__desc">' + FS.esc(descriptor) + '</p>' : '') +
        (nameEn ? '<p class="s-footer__en">' + FS.esc(nameEn) + '</p>' : '') +
        '</div>'
      : '';

    el.classList.add('s-footer');
    el.innerHTML =
      '<div class="container">' +
        '<div class="s-footer__cols' + (intro ? '' : ' s-footer__cols--nointro') + '" data-reveal-group>' +
          intro +
          col('Навигация', navHtml, 's-footer__col--nav') +
          col('Контакты', cHtml) +
        '</div>' +
        '<div class="s-footer__bar">' +
          '<p class="s-footer__copy">Демонстрационный сайт</p>' +
          '<div class="s-footer__tools">' +
            '<button class="s-footer__top" type="button">' + FS.icon('arrow') + '<span>Наверх</span></button>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="s-footer__giant" aria-hidden="true">' +
        '<span class="s-footer__word">' + FS.esc(brand) + '</span>' +
        '<span class="s-footer__tint"><span class="s-footer__sun"><span class="s-footer__sun-in"></span></span></span>' +
      '</div>';

    /* ---------- «Наверх» ---------- */
    var topBtn = el.querySelector('.s-footer__top');
    topBtn.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: FS.reduced ? 'auto' : 'smooth' });
    });

    /* ---------- слово во всю ширину: подгоняем кегль под фактическую ширину ---------- */
    var giant = el.querySelector('.s-footer__giant');
    var word = el.querySelector('.s-footer__word');
    var sun = el.querySelector('.s-footer__sun');
    var gw = 0, gh = 0;
    function fit() {
      var cs = window.getComputedStyle(giant);
      var avail = giant.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      var fs = parseFloat(window.getComputedStyle(word).fontSize);
      var w = word.getBoundingClientRect().width;
      if (avail > 0 && fs > 0 && w > 0) {
        var next = Math.floor(fs * avail / w * 100) / 100;
        if (Math.abs(next - fs) > .5) giant.style.setProperty('--fit', next + 'px');
      }
      gw = giant.clientWidth; gh = giant.clientHeight;
      place();
    }

    /* ---------- закатное пятно идёт за курсором (только transform) ---------- */
    var cur = { x: .32, y: .62 }, tgt = { x: .32, y: .62 }, raf = 0, px = 0, py = 0, pending = false;
    function place() {
      if (!gw) return;
      sun.style.transform = 'translate3d(' + (cur.x * gw).toFixed(1) + 'px,' + (cur.y * gh).toFixed(1) + 'px,0)';
    }
    function tick() {
      raf = 0;
      if (pending) {
        pending = false;
        var r = giant.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          tgt.x = FS.clamp((px - r.left) / r.width, 0, 1);
          tgt.y = FS.clamp((py - r.top) / r.height, -.6, 1.2);
        }
      }
      cur.x = FS.lerp(cur.x, tgt.x, .075);
      cur.y = FS.lerp(cur.y, tgt.y, .075);
      place();
      if (Math.abs(tgt.x - cur.x) > .0008 || Math.abs(tgt.y - cur.y) > .0008) raf = requestAnimationFrame(tick);
    }
    if (!FS.reduced) {
      var onPointer = function (e) {
        px = e.clientX; py = e.clientY; pending = true;
        if (!raf) raf = requestAnimationFrame(tick);
      };
      el.addEventListener('pointermove', onPointer, { passive: true });
      el.addEventListener('pointerdown', onPointer, { passive: true });
    }

    // дрейф пятна на тач-экранах идёт только пока подвал на экране
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        entries.forEach(function (e) { el.classList.toggle('is-live', e.isIntersecting); });
      }, { threshold: 0 }).observe(giant);
    } else {
      el.classList.add('is-live');
    }

    if ('ResizeObserver' in window) new ResizeObserver(FS.throttleRAF(fit)).observe(giant);
    else window.addEventListener('resize', FS.debounce(fit, 150));
    if (document.fonts && document.fonts.ready && document.fonts.ready.then) document.fonts.ready.then(fit);
    fit();
  });
})();
