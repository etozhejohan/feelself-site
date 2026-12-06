/* =========================================================================
   Секция «Частые вопросы» (faq)
   Аккордеон: открыт один вопрос, за ответом разливается тёплое пятно света.
   ========================================================================= */
(function () {
  'use strict';

  var FS = window.FS;
  if (!FS || !FS.section) return;

  var LD_ID = 'ld-faq';

  /** Текст без HTML и лишних пробелов (для JSON-LD и проверок на пустоту). */
  function plain(s) {
    return String(s == null ? '' : s).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function removeLd() {
    var old = document.getElementById(LD_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);
  }

  /** Разметка FAQPage в <head>: помогает поиску показать вопросы в выдаче. */
  function writeLd(items) {
    removeLd();
    var data = {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: items.map(function (it) {
        return {
          '@type': 'Question',
          name: plain(it.q),
          acceptedAnswer: { '@type': 'Answer', text: plain(it.a) }
        };
      })
    };
    var s = document.createElement('script');
    s.type = 'application/ld+json';
    s.id = LD_ID;
    s.textContent = JSON.stringify(data).replace(/</g, '\\u003c');
    document.head.appendChild(s);
  }

  FS.section('faq', function (el, c) {
    var faq = (c && c.faq) || {};
    var contacts = (c && c.contacts) || {};
    var items = (Array.isArray(faq.items) ? faq.items : []).filter(function (it) {
      return it && plain(it.q) && plain(it.a);
    });

    // нет вопросов: секции нет
    if (!items.length) { el.hidden = true; el.innerHTML = ''; removeLd(); return; }
    el.hidden = false;

    var uid = FS.uid('faq');
    var tg = String(contacts.telegram || '').trim();
    var askLabel = faq.askLabel || 'Задать свой вопрос';

    var rows = items.map(function (it, i) {
      var open = i === 0;
      var bid = uid + '-q' + i, pid = uid + '-a' + i;
      return '' +
        '<div class="s-faq__item' + (open ? ' is-open' : '') + '" data-reveal>' +
          // подложка открытой строки: карточка, пятно света и «окно»
          '<span class="s-faq__light" aria-hidden="true">' +
            '<span class="s-faq__glow"></span>' +
            '<span class="s-faq__window"><i></i><i></i><i></i><i></i></span>' +
          '</span>' +
          '<h3 class="s-faq__h">' +
            '<button class="s-faq__q" type="button" id="' + bid + '" aria-expanded="' + (open ? 'true' : 'false') + '" aria-controls="' + pid + '">' +
              '<span class="s-faq__q-text">' + FS.esc(it.q) + '</span>' +
              '<span class="s-faq__sign" aria-hidden="true"><i></i><i></i></span>' +
            '</button>' +
          '</h3>' +
          '<div class="s-faq__panel" id="' + pid + '" role="region" aria-labelledby="' + bid + '">' +
            '<div class="s-faq__panel-inner">' +
              '<div class="s-faq__a prose">' + FS.paragraphs(it.a) + '</div>' +
            '</div>' +
          '</div>' +
        '</div>';
    }).join('');

    el.innerHTML = '' +
      '<div class="container s-faq__grid">' +
        '<div class="s-faq__aside">' +
          '<h2 class="h2 s-faq__title" data-split>' + FS.esc(faq.title || 'Частые вопросы') + '</h2>' +
          (tg
            ? '<a class="btn btn--ghost s-faq__ask" href="' + FS.esc(FS.tg(tg)) + '" target="_blank" rel="noopener" data-magnetic data-reveal>' +
                FS.icon('tg') + '<span>' + FS.esc(askLabel) + '</span></a>'
            : '') +
        '</div>' +
        '<div class="s-faq__list" data-reveal-group>' + rows + '</div>' +
      '</div>';

    var list = FS.qs('.s-faq__list', el);
    var itemEls = FS.qsa('.s-faq__item', list);
    var buttons = FS.qsa('.s-faq__q', list);
    var refreshTimer = null;

    /** Открыть строку idx (или закрыть все, если idx = -1). */
    function setOpen(idx) {
      itemEls.forEach(function (row, i) {
        var on = i === idx;
        row.classList.toggle('is-open', on);
        buttons[i].setAttribute('aria-expanded', on ? 'true' : 'false');
      });
      // высота секции изменилась: после анимации просим движок пересчитать триггеры
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(function () {
        if (FS.fx && FS.fx.refresh) FS.fx.refresh();
      }, FS.reduced ? 30 : 760);
    }

    list.addEventListener('click', function (e) {
      var btn = e.target.closest && e.target.closest('.s-faq__q');
      if (!btn || !list.contains(btn)) return;
      var i = buttons.indexOf(btn);
      var row = itemEls[i];
      // свет «разливается» от места нажатия (с клавиатуры: от значка справа)
      if (e.detail && e.clientX) {
        var r = row.getBoundingClientRect();
        if (r.width) row.style.setProperty('--gx', Math.round(FS.clamp((e.clientX - r.left) / r.width, 0.08, 0.92) * 100) + '%');
      } else {
        row.style.removeProperty('--gx');
      }
      setOpen(row.classList.contains('is-open') ? -1 : i);
    });

    // стрелки вверх/вниз, Home/End: переход между вопросами
    list.addEventListener('keydown', function (e) {
      var btn = e.target.closest && e.target.closest('.s-faq__q');
      if (!btn) return;
      var i = buttons.indexOf(btn), n = buttons.length, next = -1;
      if (e.key === 'ArrowDown') next = (i + 1) % n;
      else if (e.key === 'ArrowUp') next = (i - 1 + n) % n;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = n - 1;
      if (next < 0) return;
      e.preventDefault();
      buttons[next].focus();
    });

    writeLd(items);
  });
})();
