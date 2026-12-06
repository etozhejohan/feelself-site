/* Публичные контакты и маршрут до студии. */
(function () {
  'use strict';

  var FS = window.FS;

  function linkRow({ href, label, value, main }) {
    return '<li><a class="s-contacts__link' + (main ? ' is-main' : '') + '" href="' + FS.esc(href) + '" target="_blank" rel="noopener noreferrer">' +
      '<span class="s-contacts__link-icon">' + FS.icon('tg') + '</span>' +
      '<span class="s-contacts__link-text"><span class="s-contacts__link-label">' + FS.esc(label) + '</span>' +
      '<span class="s-contacts__link-value">' + FS.esc(value) + '</span></span>' +
      '<span class="s-contacts__link-arrow">' + FS.icon('arrow-up-right') + '</span>' +
      '</a></li>';
  }

  function mapArt() {
    return '<div class="s-contacts__map-art" aria-hidden="true">' +
      '<svg viewBox="0 0 800 420" preserveAspectRatio="xMidYMid slice" focusable="false">' +
        '<g class="s-contacts__map-blocks">' +
          '<rect x="38" y="46" width="150" height="92" rx="18"/><rect x="226" y="30" width="118" height="70" rx="18"/>' +
          '<rect x="560" y="52" width="170" height="84" rx="18"/><rect x="60" y="268" width="128" height="104" rx="18"/>' +
          '<rect x="246" y="300" width="160" height="104" rx="18"/><rect x="596" y="262" width="150" height="110" rx="18"/>' +
        '</g>' +
        '<g class="s-contacts__map-roads">' +
          '<path d="M-20 200 C 160 176, 300 232, 420 204 S 680 150, 820 196"/>' +
          '<path d="M206 -20 C 214 110, 196 250, 222 440"/>' +
          '<path d="M520 -20 C 506 120, 566 260, 548 440"/>' +
          '<path d="M-20 76 C 120 110, 260 120, 380 96"/>' +
          '<path d="M420 300 C 520 274, 660 300, 820 268"/>' +
        '</g>' +
        '<path class="s-contacts__map-way" d="M118 392 C 150 300, 214 262, 222 208 S 330 196, 400 190"/>' +
      '</svg>' +
    '</div>';
  }

  FS.section('contacts', function (el, content) {
    var contacts = content.contacts;
    var telegram = contacts.telegram.replace(/^@/, '');
    var channel = contacts.channel.replace(/^@/, '');
    var address = contacts.address;
    var links = [
      { href: FS.tg(telegram), label: 'Записаться или задать вопрос', value: '@' + telegram, main: true },
      { href: 'https://t.me/s/' + encodeURIComponent(channel), label: 'Канал студии', value: 'Расписание и новости' }
    ];
    var map = 'https://yandex.ru/maps/?text=' + encodeURIComponent(address);

    el.innerHTML =
      '<div class="s-contacts__decor" aria-hidden="true"></div>' +
      '<div class="container s-contacts__wrap">' +
        '<div class="s__head s-contacts__head">' +
          '<h2 class="h1" data-split>Приходи знакомиться</h2>' +
        '</div>' +
        '<div class="s-contacts__grid">' +
          '<ul class="s-contacts__links" aria-label="Студия в Telegram">' + links.map(linkRow).join('') + '</ul>' +
          '<div class="s-contacts__map">' +
            mapArt() +
            '<span class="s-contacts__pin" aria-hidden="true">' + FS.icon('pin') + '</span>' +
            '<address class="s-contacts__address">' + FS.esc(address) + '</address>' +
            '<a class="btn btn--ghost s-contacts__map-open" href="' + FS.esc(map) + '" target="_blank" rel="noopener noreferrer">' +
              FS.icon('external') + '<span>Открыть в Яндекс Картах</span>' +
            '</a>' +
          '</div>' +
        '</div>' +
      '</div>';
  });
})();
