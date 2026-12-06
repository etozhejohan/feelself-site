/* =========================================================================
   Секция «О студии» (id about).
   Идея секции: фото в форме капли, которая «дышит» (вдох 4 с, выдох 6 с).
   Внизу бегущая строка, скорость и направление зависят от прокрутки.
   ========================================================================= */
(function () {
  'use strict';

  var FS = window.FS;
  if (!FS || !FS.section) return;

  // иконки пунктов по порядку; если в контенте появится поле icon, берём его
  var POINT_ICONS = ['users', 'leaf', 'child', 'user'];
  var KNOWN_ICONS = ['users', 'leaf', 'child', 'user', 'heart', 'sun', 'star', 'clock', 'calendar', 'pin', 'check', 'gift'];

  function str(v) { return v == null ? '' : String(v).trim(); }
  function list(v) { return Array.isArray(v) ? v : []; }

  /* ---------------- разметка блоков ---------------- */
  function photoHtml() {
    return '<figure class="s-about__photo" data-reveal="scale">' +
      '<div class="s-about__float" data-parallax="0.08">' +
      '<span class="s-about__halo" aria-hidden="true"></span>' +
      '<span class="s-about__ring" aria-hidden="true"></span>' +
      '<div class="s-about__drop"><div class="s-about__drop-in"><div class="s-about__media">' +
      FS.img('assets/img/practice-about.webp', 'Два воздушных гамака в мягком вечернем свете', { cls: 's-about__img' }) +
      '</div></div></div>' +
      '<span class="s-about__sun" aria-hidden="true"></span>' +
      '</div><figcaption class="demo-figcaption">Иллюстрация для демо</figcaption></figure>';
  }

  function pointsHtml(points) {
    var rows = list(points).filter(function (p) { return p && (str(p.title) || str(p.text)); });
    if (!rows.length) return '';
    return '<ul class="s-about__points" data-reveal-group>' + rows.map(function (p, i) {
      var icon = KNOWN_ICONS.indexOf(str(p.icon)) !== -1 ? str(p.icon) : POINT_ICONS[i % POINT_ICONS.length];
      return '<li class="s-about__point" data-reveal>' +
        '<span class="s-about__icon" aria-hidden="true">' + FS.icon(icon) + '</span>' +
        (str(p.title) ? '<h3 class="s-about__point-title">' + FS.esc(str(p.title)) + '</h3>' : '') +
        (str(p.text) ? '<p class="s-about__point-text">' + FS.esc(str(p.text)) + '</p>' : '') +
        '</li>';
    }).join('') + '</ul>';
  }

  function statsHtml(stats) {
    var rows = list(stats).filter(function (s) { return s && str(s.value) !== ''; });
    if (!rows.length) return '';
    return '<ul class="s-about__stats" data-reveal-group>' + rows.map(function (s) {
      var value = str(s.value);
      // набегающее число только для обычных чисел, остальное показываем как есть
      var countable = /^\d{1,7}$/.test(value);
      // пробелы в prefix/suffix важны («до », « мин»), поэтому не обрезаем
      var prefix = s.prefix == null ? '' : String(s.prefix);
      var suffix = s.suffix == null ? '' : String(s.suffix);
      return '<li class="s-about__stat" data-reveal>' +
        '<span class="s-about__num">' +
        (prefix ? '<span class="s-about__fix">' + FS.esc(prefix) + '</span>' : '') +
        '<span class="s-about__val"' + (countable ? ' data-count="' + FS.esc(value) + '"' : '') + '>' + FS.esc(value) + '</span>' +
        (suffix ? '<span class="s-about__fix">' + FS.esc(suffix) + '</span>' : '') +
        '</span>' +
        (str(s.label) ? '<span class="s-about__label">' + FS.esc(str(s.label)) + '</span>' : '') +
        '</li>';
    }).join('') + '</ul>';
  }

  function marqueeHtml(words) {
    var items = list(words).map(str).filter(Boolean);
    if (!items.length) return '';
    return '<div class="s-about__marquee" data-reveal="fade"><div class="s-about__track">' +
      '<ul class="s-about__group">' + items.map(function (w) {
        return '<li class="s-about__word">' + FS.esc(w) + '<span class="s-about__dot" aria-hidden="true"></span></li>';
      }).join('') + '</ul></div></div>';
  }

  /* ---------------- дыхание капли ----------------
     Сама анимация в CSS (только transform), здесь лишь пауза вне экрана. */
  function initBreath(figure) {
    if (!figure) return;
    // фото не загрузилось: показываем заглушку, а не пустую каплю
    var img = figure.querySelector('.s-about__img');
    if (img) {
      img.addEventListener('error', function () {
        if (img.parentNode) img.remove();
      });
    }
    if (FS.reduced) return;
    if (!('IntersectionObserver' in window)) { figure.classList.add('is-live'); return; }
    new IntersectionObserver(function (entries) {
      figure.classList.toggle('is-live', entries[entries.length - 1].isIntersecting);
    }, { rootMargin: '80px 0px' }).observe(figure);
  }

  /* ---------------- бегущая строка ---------------- */
  function initMarquee(root) {
    if (!root || FS.reduced) return;                    // «меньше движения»: строка стоит
    var track = root.querySelector('.s-about__track');
    var first = track && track.firstElementChild;
    if (!first) return;

    var groupW = 0;        // ширина одной группы слов
    var viewW = 0;         // ширина видимой области
    var x = 0;             // текущий сдвиг ленты
    var speed = 0;         // текущая скорость, px/с (со знаком)
    var dir = -1;          // -1 влево (листаем вниз), 1 вправо (листаем вверх)
    var vel = 0;           // сглаженная скорость прокрутки, px/с
    var lastT = 0, lastY = 0;
    var visible = false, running = false, rafId = 0;
    var useGsap = !!(window.gsap && window.gsap.ticker);

    // собрать копии группы так, чтобы лента перекрывала экран с запасом
    function build() {
      while (track.children.length > 1) track.removeChild(track.lastChild);
      groupW = first.getBoundingClientRect().width;
      viewW = root.clientWidth;
      if (!groupW) return;
      var n = Math.min(40, Math.ceil(viewW / groupW) + 1);
      for (var i = 0; i < n; i++) {
        var copy = first.cloneNode(true);
        copy.setAttribute('aria-hidden', 'true');
        track.appendChild(copy);
      }
      root.classList.add('is-live');
    }

    function tick() {
      var now = performance.now();
      var dt = Math.min(0.05, (now - lastT) / 1000);
      lastT = now;
      if (dt <= 0 || !groupW) return;

      // скорость прокрутки страницы
      var y = window.pageYOffset || 0;
      vel = FS.lerp(vel, (y - lastY) / dt, 1 - Math.exp(-dt * 8));
      lastY = y;
      if (Math.abs(vel) > 30) dir = vel > 0 ? -1 : 1;

      var base = FS.clamp(viewW * 0.045, 36, 84);          // спокойный ход
      var boost = 1 + Math.min(Math.abs(vel) / 320, 7);                // разгон от прокрутки
      speed = FS.lerp(speed, dir * base * boost, 1 - Math.exp(-dt * 5));

      x = (x + speed * dt) % groupW;
      if (x > 0) x -= groupW;
      track.style.transform = 'translate3d(' + x.toFixed(2) + 'px,0,0)';
    }

    function loop() { tick(); rafId = requestAnimationFrame(loop); }
    function start() {
      if (running || !visible || document.hidden) return;
      running = true;
      lastT = performance.now();
      lastY = window.pageYOffset || 0;
      vel = 0;
      if (useGsap) window.gsap.ticker.add(tick); else rafId = requestAnimationFrame(loop);
    }
    function stop() {
      if (!running) return;
      running = false;
      if (useGsap) window.gsap.ticker.remove(tick); else cancelAnimationFrame(rafId);
    }

    build();
    // ширина меняется после загрузки шрифта и при повороте экрана
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(build).catch(function () {});
    window.addEventListener('resize', FS.debounce(function () {
      if (root.clientWidth !== viewW) build();
    }, 200));

    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        visible = entries[entries.length - 1].isIntersecting;
        if (visible) start(); else stop();
      }, { rootMargin: '60px 0px' }).observe(root);
    } else {
      visible = true;
      start();
    }
    document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); else start(); });
  }

  /* ---------------- отрисовка ---------------- */
  FS.section('about', function (el, c) {
    var a = (c && c.about) || {};
    var title = str(a.title);
    var text = str(a.text);
    var hasIntro = !!(title || text);

    var html = '<div class="container">' +
      '<div class="s-about__grid' + (hasIntro ? '' : ' s-about__grid--solo') + '">' +
      (title ? '<h2 class="h2 s-about__title" data-split>' + FS.esc(title) + '</h2>' : '') +
      photoHtml() +
      (text ? '<div class="prose s-about__text" data-reveal>' + FS.paragraphs(text) + '</div>' : '') +
      '</div>' +
      pointsHtml(a.points) +
      statsHtml(a.stats) +
      '</div>' +
      marqueeHtml(a.marquee);

    el.innerHTML = html;
    el.classList.toggle('s-about--no-marquee', !el.querySelector('.s-about__marquee'));

    initBreath(el.querySelector('.s-about__photo'));
    initMarquee(el.querySelector('.s-about__marquee'));
  });
})();
