/* Запись на занятие через публичный контакт студии. */
(function () {
  'use strict';

  var FS = window.FS;
  var current;
  var mobile = window.matchMedia('(max-width: 640px)');

  function open(prefill) {
    if (!FS.ready) {
      FS.whenReady(function () { open(prefill); });
      return null;
    }
    if (current) return current;

    var context = prefill || {};
    var directions = (FS.content.directions || {}).items || [];
    var direction = directions.find(function (item) { return item.id === context.direction; });
    var details = [
      { label: 'Направление', value: direction && direction.title },
      { label: 'Время в демо', value: context.slot },
      { label: 'Тема', value: context.topic },
      { label: 'Группа', value: !direction && context.group === 'kids' ? 'Для детей' : '' }
    ].filter(function (detail) { return detail.value; });
    var descriptionId = FS.uid('booking-help');
    var contact = FS.tg(FS.content.contacts.telegram);
    var summary = details.length
      ? '<dl class="s-booking__details">' +
          details.map(function (detail) {
            return '<div><dt>' + FS.esc(detail.label) + '</dt><dd>' + FS.esc(detail.value) + '</dd></div>';
          }).join('') +
        '</dl>'
      : '';

    current = FS.modal.open({
      title: 'Запись на занятие',
      content:
        '<p class="s-booking__lead" id="' + descriptionId + '">Чтобы уточнить свободное время и записаться, напиши студии в Telegram.</p>' +
        summary +
        '<a class="btn btn--sunset btn--block" href="' + FS.esc(contact) + '" target="_blank" rel="noopener noreferrer">' +
          FS.icon('tg') + '<span>Открыть Telegram</span>' +
        '</a>',
      className: 's-booking',
      tone: 'silk',
      onClose: function () { current = null; }
    });
    current.el.setAttribute('aria-describedby', descriptionId);
    return current;
  }

  FS.openBooking = open;
  FS.Booking = { open: open };

  function initFloat(content) {
    if (FS.page() !== 'home' || !('IntersectionObserver' in window)) return;

    var root = document.documentElement;
    var contact = FS.tg(content.contacts.telegram);
    var floatEl = FS.el(
      '<div class="s-booking-float" data-noprint>' +
        '<button class="btn btn--sunset s-booking-float__btn" type="button" data-book aria-haspopup="dialog">' +
          FS.icon('calendar') + '<span>Записаться</span>' +
        '</button>' +
        '<a class="s-booking-float__tg" href="' + FS.esc(contact) + '" target="_blank" rel="noopener noreferrer" aria-label="Открыть Telegram студии">' +
          FS.icon('tg') +
        '</a>' +
      '</div>'
    );
    document.body.appendChild(floatEl);

    var seen = { hero: true, contacts: false, footer: false };
    function update() {
      var show = !seen.hero && !seen.contacts && !seen.footer;
      // Кнопка остаётся в документе под модальным окном для возврата фокуса.
      floatEl.classList.toggle('is-visible', show);
      root.style.setProperty('--float-bottom', (show && mobile.matches ? floatEl.offsetHeight : 0) + 'px');
    }
    function watch(name, margin) {
      var target = FS.sectionEl(name);
      if (!target || target.hidden) {
        seen[name] = false;
        return;
      }
      new IntersectionObserver(function (entries) {
        seen[name] = entries[entries.length - 1].isIntersecting;
        update();
      }, { rootMargin: margin }).observe(target);
    }

    watch('hero', '-35% 0px 0px 0px');
    watch('contacts', '0px 0px -18% 0px');
    watch('footer', '0px');
    window.addEventListener('resize', FS.throttleRAF(update));
    update();
  }

  FS.whenReady(initFloat);
})();
