/* =========================================================================
   чувствуй / feel self — движок эффектов (FS.fx) и прелоадер
   Владелец файла: effects. Секции только расставляют атрибуты:
   data-reveal, data-reveal-delay, data-reveal-group, data-split, data-magnetic,
   data-tilt (+ data-tilt-max), data-parallax, data-count, data-cursor.
   Скрытие включается только классом html.fx-ready, поэтому при любой ошибке
   движка контент остаётся видимым.
   ========================================================================= */
(function () {
  'use strict';

  var win = window, doc = document, root = doc.documentElement;
  var FS = win.FS || {};
  var gsap = win.gsap || null;

  function mq(q) { try { return !!(win.matchMedia && win.matchMedia(q).matches); } catch (e) { return false; } }
  function now() { return win.performance && performance.now ? performance.now() : Date.now(); }
  function num(v, d) { var n = parseFloat(v); return isFinite(n) ? n : d; }
  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
  function on(name, fn) { if (FS.on) FS.on(name, fn); }
  function emit(name, detail) { if (FS.emit) FS.emit(name, detail); }
  function make(html) { var t = doc.createElement('div'); t.innerHTML = html; return t.firstElementChild; }
  function inDoc(n) { return !!n && doc.documentElement.contains(n); }
  function rafThrottle(fn) {
    var q = false;
    return function () { if (q) return; q = true; requestAnimationFrame(function () { q = false; fn(); }); };
  }
  function warn(what, e) { try { console.error('[FS.fx] ' + what, e); } catch (err) {} }

  var reduced = FS.reduced != null ? !!FS.reduced : mq('(prefers-reduced-motion: reduce)');
  var fine = mq('(hover: hover) and (pointer: fine)');
  var coarse = FS.touch != null ? !!FS.touch : !fine;
  var hasTranslate = 'translate' in root.style;

  var fx = { enabled: false, introDone: false, scan: scan, refresh: refresh };
  FS.fx = fx;

  /* =======================================================================
     0. Общий цикл кадров: работает, только пока кому-то нужен, и стоит при document.hidden
     ======================================================================= */
  var tasks = [], rafId = 0, lastT = 0;
  function frame(t) {
    rafId = 0;
    var dt = lastT ? Math.min(64, t - lastT) : 16.7, busy = false, i;
    lastT = t;
    for (i = tasks.length - 1; i >= 0; i--) {
      try { if (tasks[i].run(dt, t)) busy = true; }
      catch (e) { var dead = tasks.splice(i, 1)[0]; warn('task failed', e); try { if (dead.fail) dead.fail(); } catch (e2) {} }
    }
    if (busy && !doc.hidden) rafId = requestAnimationFrame(frame); else lastT = 0;
  }
  function kick() { if (!rafId && !doc.hidden && tasks.length) rafId = requestAnimationFrame(frame); }
  function addTask(run, fail) { var t = { run: run, fail: fail }; tasks.push(t); return t; }
  function dropTask(t) { var i = tasks.indexOf(t); if (i !== -1) tasks.splice(i, 1); }
  function ease(k, dt) { return 1 - Math.pow(1 - k, dt / 16.7); }   // сглаживание, не зависящее от частоты кадров

  /* =======================================================================
     1. Прелоадер и событие intro:done
     ======================================================================= */
  function initIntro() {
    var pre = doc.getElementById('preloader');
    var leaving = false, finished = false;
    // отсчёт от первой отрисовки: прелоадер виден с неё, а не с загрузки скриптов
    var t0 = now();
    try {
      var paints = performance.getEntriesByType('paint');
      if (paints && paints.length) t0 = Math.min(t0, paints[0].startTime);
    } catch (e) {}
    var minMs = !pre ? 0 : (reduced ? 0 : 500);
    var maxMs = 3500;
    var okReady = !!FS.ready, okFonts = !pre;

    function elapsed() { return now() - t0; }
    function check() { if (okReady && okFonts && !leaving) setTimeout(leave, Math.max(0, minMs - elapsed())); }

    function finish() {
      if (finished) return;
      finished = true;
      fx.introDone = true;
      root.classList.add('intro-done');
      emit('intro:done');
      try { flushQueue(); kick(); } catch (e) { warn('intro flush failed', e); }
    }
    function remove() { if (pre && pre.parentNode) pre.parentNode.removeChild(pre); }
    function leave() {
      if (leaving) return;
      leaving = true;
      if (!pre || !pre.parentNode) { finish(); return; }
      try {
        // масштаб, при котором круг закрывает самый дальний угол экрана
        var sun = pre.querySelector('.preloader__sun');
        if (sun && !reduced) {
          var r = sun.getBoundingClientRect();
          var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
          var far = Math.sqrt(Math.pow(Math.max(cx, win.innerWidth - cx), 2) + Math.pow(Math.max(cy, win.innerHeight - cy), 2));
          pre.style.setProperty('--pl-scale', (far * 2 / Math.max(1, r.width) * 1.4).toFixed(2));
        }
      } catch (e) {}
      pre.classList.add('is-leaving');
      // событие шлём, когда экран уже прозрачен, и чуть позже убираем узел
      setTimeout(finish, reduced ? 0 : 480);
      setTimeout(remove, reduced ? 0 : 700);
    }

    if (!okReady) on('ready', function () { okReady = true; check(); });
    if (!okFonts) {
      var fontsOk = function () { okFonts = true; check(); };
      try {
        if (doc.fonts && doc.fonts.ready && doc.fonts.ready.then) doc.fonts.ready.then(fontsOk, fontsOk);
        else fontsOk();
      } catch (e) { fontsOk(); }
    }
    check();
    // потолок: уходим в любом случае, даже если контент или шрифты так и не пришли
    setTimeout(leave, Math.max(0, maxMs - elapsed()));
  }

  /* =======================================================================
     2. Появления: data-reveal, data-reveal-group, data-split, data-count
     ======================================================================= */
  var REVEAL_TYPES = { up: 1, fade: 1, scale: 1, left: 1, right: 1, clip: 1 };
  var items = new WeakMap();      // элемент -> запись
  var pending = new Set();        // записи, которые ещё не показаны до конца
  var queue = [];                 // вошли в экран, ждут показа
  var io = null, flushId = 0;
  var narrow = mq('(max-width: 767px)');

  /* ---- data-split: слова в масках ---- */
  var splitSeen = new WeakMap();  // элемент -> {wrap, shown}
  function splitText(el) {
    if (el.querySelector('a, button, input, select, textarea, [tabindex]')) return null;
    var pre = /^pre/.test(getComputedStyle(el).whiteSpace);
    var wrap = doc.createElement('span');
    wrap.className = 'fx-sp';
    wrap.setAttribute('aria-hidden', 'true');
    var words = [], label = '';
    (function walk(src, dst) {
      Array.prototype.slice.call(src.childNodes).forEach(function (n) {
        if (n.nodeType === 3) {
          // делим по обычным пробелам; неразрывный пробел оставляет слова в одной маске
          n.nodeValue.split(/([ \t\n\r\f]+)/).forEach(function (part) {
            if (!part) return;
            if (/^[ \t\n\r\f]+$/.test(part)) {
              dst.appendChild(doc.createTextNode(pre && /\n/.test(part) ? '\n' : ' '));
              label += ' ';
              return;
            }
            var w = doc.createElement('span'), wi = doc.createElement('span');
            w.className = 'fx-w'; wi.className = 'fx-wi';
            wi.textContent = part;
            w.appendChild(wi); dst.appendChild(w);
            words.push(wi);
            label += part;
          });
        } else if (n.nodeType === 1) {
          if (n.tagName === 'BR') { dst.appendChild(n); label += ' '; }
          else if (n.classList.contains('sr-only')) { /* служебный текст для скринридера оставляем на месте */ }
          else if (!n.textContent.trim()) { dst.appendChild(n); }
          else { var c = n.cloneNode(false); dst.appendChild(c); walk(n, c); }
        }
      });
    })(el, wrap);
    label = label.replace(/\s+/g, ' ').trim();
    if (!words.length || !label) return null;
    // исходные узлы убираем (иначе текст заголовка показывался бы дважды), служебные sr-only оставляем
    Array.prototype.slice.call(el.childNodes).forEach(function (n) {
      if (n.nodeType === 1 && n.classList.contains('sr-only')) return;
      el.removeChild(n);
    });
    el.appendChild(wrap);
    // исходный текст для скринридеров: у заголовков через aria-label, у прочих тегов скрытой копией
    if (/^H[1-6]$/.test(el.tagName) || el.hasAttribute('role')) {
      if (!el.hasAttribute('aria-label') || el.hasAttribute('data-fx-label')) {
        el.setAttribute('aria-label', label);
        el.setAttribute('data-fx-label', '');
      }
    } else if (!el.querySelector('.sr-only')) {
      var sr = doc.createElement('span');
      sr.className = 'sr-only fx-sr';
      sr.textContent = label;
      el.insertBefore(sr, wrap);
    }
    return { wrap: wrap, words: words };
  }
  /* секция переписала текст заголовка: делим заново и показываем сразу */
  function resplit(el) {
    var st = splitSeen.get(el);
    if (!st || st.busy || (st.wrap && st.wrap.parentNode === el)) return;
    st.busy = true;
    try {
      var old = el.querySelector('.fx-sr');
      if (old && old.parentNode) old.parentNode.removeChild(old);
      var res = splitText(el);
      st.wrap = res ? res.wrap : null;
      var item = items.get(el);
      if (item) {
        item.words = res ? res.words : null;
        if (item.started && !item.visDone) forceShow(item);
      }
    } catch (e) { warn('resplit failed', e); }
    st.busy = false;
  }

  /* ---- data-count: число набегает от нуля, остальной текст и разряды сохраняются ---- */
  var NUM_RE = /\d{1,3}(?:[    ]\d{3})+(?:[.,]\d+)?|\d+(?:[.,]\d+)?/g;
  function numToken(m) {
    var dec = /[.,](\d+)$/.exec(m);
    var intStr = dec ? m.slice(0, dec.index) : m;
    var sep = /\D/.exec(intStr);
    var digits = intStr.replace(/\D/g, '');
    return {
      value: parseFloat(digits + (dec ? '.' + dec[1] : '')) || 0,
      dec: dec ? dec[1].length : 0,
      decSep: dec ? dec[0].charAt(0) : '',
      sep: sep ? sep[0] : '',
      pad: digits.length > 1 && digits.charAt(0) === '0' ? digits.length : 0,
      text: m
    };
  }
  function numFormat(tok, p) {
    if (p >= 1) return tok.text;
    var parts = (tok.value * p).toFixed(tok.dec).split('.');
    var s = parts[0];
    while (s.length < tok.pad) s = '0' + s;
    if (tok.sep) s = s.replace(/\B(?=(\d{3})+(?!\d))/g, tok.sep);
    return s + (tok.dec ? tok.decSep + parts[1] : '');
  }
  function prepCount(el) {
    // пустой элемент с числом в самом атрибуте: data-count="1500"
    if (!/\d/.test(el.textContent) && /\d/.test(el.getAttribute('data-count') || '')) el.textContent = el.getAttribute('data-count');
    var nodes = [], maxVal = 0, n;
    var walker = doc.createTreeWalker(el, 4, null, false);   // 4 = NodeFilter.SHOW_TEXT
    while ((n = walker.nextNode())) {
      if (!/\d/.test(n.nodeValue)) continue;
      if (n.parentNode && n.parentNode.closest && n.parentNode.closest('.sr-only')) continue;
      var src = n.nodeValue, parts = [], last = 0, m;
      NUM_RE.lastIndex = 0;
      while ((m = NUM_RE.exec(src))) {
        if (m.index > last) parts.push(src.slice(last, m.index));
        var tok = numToken(m[0]);
        maxVal = Math.max(maxVal, tok.value);
        parts.push(tok);
        last = m.index + m[0].length;
      }
      if (last < src.length) parts.push(src.slice(last));
      nodes.push({ node: n, text: src, parts: parts, last: src });
    }
    if (!nodes.length || !maxVal) return null;
    var c = { el: el, nodes: nodes, done: false, tween: null,
      dur: clamp(1.1 + Math.log(maxVal + 1) / Math.LN10 * 0.22, 1.2, 2.2) };
    el.classList.add('fx-count');
    countWrite(c, 0);
    return c;
  }
  /** Записать промежуточное значение. Если текст узла кто-то изменил, этот узел больше не трогаем. */
  function countWrite(c, p) {
    c.nodes.forEach(function (e) {
      if (e.dead) return;
      if (!inDoc(e.node) || e.node.nodeValue !== e.last) { e.dead = true; return; }
      var s = '';
      if (p >= 1) s = e.text;
      else e.parts.forEach(function (part) { s += typeof part === 'string' ? part : numFormat(part, p); });
      if (s !== e.last) { e.node.nodeValue = s; e.last = s; }
    });
  }
  function countEnd(c) {
    if (!c || c.done) return;
    c.done = true;
    if (c.tween) { try { c.tween.kill(); } catch (e) {} c.tween = null; }
    countWrite(c, 1);
    c.el.classList.remove('fx-count');
  }

  /* ---- регистрация ---- */
  function registerReveal(el) {
    if (items.has(el)) return;
    var hasReveal = el.hasAttribute('data-reveal');
    var hasSplit = el.hasAttribute('data-split');
    var hasCount = el.hasAttribute('data-count');
    if (!hasReveal && !hasSplit && !hasCount) return;
    var item = {
      el: el, type: '', words: null, count: null, group: null, step: 0,
      delay: Math.max(0, num(el.getAttribute('data-reveal-delay'), 0)),
      hasDelay: el.hasAttribute('data-reveal-delay'),
      queued: false, started: false, visDone: false, done: false, seenAt: 0, dueAt: 0
    };
    items.set(el, item);
    if (hasReveal && el.classList.contains('is-in')) hasReveal = false;   // уже показан кем-то другим
    if (hasReveal) {
      var type = (el.getAttribute('data-reveal') || 'up').trim().toLowerCase();
      item.type = REVEAL_TYPES[type] ? type : 'up';
    }
    if (hasSplit) {
      var res = null;
      try { res = splitText(el); } catch (e) { warn('split failed', e); }
      splitSeen.set(el, { wrap: res ? res.wrap : null, busy: false });
      if (res) { item.words = res.words; el.classList.add('fx-split'); }
      else if (!item.type) { item.type = 'up'; el.classList.add('fx-hide'); }   // делить нельзя: просто появление
    }
    if (hasCount) {
      try { item.count = prepCount(el); } catch (e) { warn('count failed', e); }
    }
    if (!item.type && !item.words && !item.count) { item.done = true; return; }
    var g = el.parentElement && el.parentElement.closest ? el.parentElement.closest('[data-reveal-group]') : null;
    if (g) { item.group = g; item.step = clamp(num(g.getAttribute('data-reveal-group'), 0.09), 0, 0.5); }
    pending.add(item);
    io.observe(el);
  }

  function onIntersect(entries) {
    var t = now();
    entries.forEach(function (en) {
      if (!en.isIntersecting) return;
      var item = items.get(en.target);
      io.unobserve(en.target);
      if (item) enqueue(item, t);
    });
    scheduleFlush();
  }
  function enqueue(item, t) {
    if (item.queued || item.done) return;
    item.queued = true;
    if (!item.seenAt) item.seenAt = t || now();
    queue.push(item);
  }
  function scheduleFlush() {
    if (!fx.introDone || flushId || !queue.length) return;
    flushId = setTimeout(flushQueue, 0);
  }
  /** Показать всё, что вошло в экран одновременно: группы каскадом, одиночные с лёгким сдвигом по порядку. */
  function flushQueue() {
    flushId = 0;
    if (!fx.enabled || !queue.length) return;
    var batch = queue.splice(0).filter(function (it) { return !it.started && !it.done && inDoc(it.el); });
    batch.sort(function (a, b) { return a.el.compareDocumentPosition(b.el) & 2 ? 1 : -1; });
    var groups = [], loose = [];
    batch.forEach(function (it) {
      if (!it.group) { loose.push(it); return; }
      var rec = null, i;
      for (i = 0; i < groups.length; i++) if (groups[i].g === it.group) { rec = groups[i]; break; }
      if (!rec) { rec = { g: it.group, list: [] }; groups.push(rec); }
      rec.list.push(it);
    });
    groups.forEach(function (rec) {
      var n = rec.list.length, step = n > 1 ? Math.min(rec.list[0].step, 0.8 / (n - 1)) : 0;
      rec.list.forEach(function (it, i) { play(it, it.delay + i * step); });
    });
    var auto = loose.filter(function (it) { return !it.hasDelay; });
    var aStep = auto.length > 1 ? Math.min(0.07, 0.35 / (auto.length - 1)) : 0;
    loose.forEach(function (it) { play(it, it.hasDelay ? it.delay : auto.indexOf(it) * aStep); });
  }

  function play(item, delay) {
    if (item.started || item.done) return;
    item.started = true;
    try {
      var vis = 0;
      if (item.words) vis = playSplit(item, delay);
      else if (item.type) vis = playReveal(item, delay);
      else item.visDone = true;
      var cnt = 0;
      if (item.count && !item.count.done) cnt = playCount(item, delay + (item.type || item.words ? 0.12 : 0));
      // срок, после которого страховка считает анимацию зависшей
      item.dueAt = now() + (delay + Math.max(vis, cnt)) * 1000 + 2500;
      settle(item);
    } catch (e) { warn('play failed', e); forceShow(item); }
  }
  function playReveal(item, delay) {
    var el = item.el, type = item.type, d = narrow ? 24 : 34;
    var from = null, to = { duration: 0.9, ease: 'expo.out', delay: delay };
    if (type === 'scale') { from = { scale: 0.94 }; to.scale = 1; }
    else if (type === 'left') { from = { x: -(d + 4) }; to.x = 0; }
    else if (type === 'right') { from = { x: d + 4 }; to.x = 0; }
    else if (type === 'clip') { from = { clipPath: 'inset(0% 0% 100% 0%)' }; to.clipPath = 'inset(0% 0% 0% 0%)'; to.duration = 1; to.ease = 'power3.out'; }
    else if (type !== 'fade') { from = { y: d }; to.y = 0; }
    el.classList.add('fx-anim');
    var done = function () { visEnd(item); };
    if (type === 'clip') {
      to.onComplete = done;
      gsap.fromTo(el, from, to);
    } else {
      // прозрачность идёт короче и мягче, чем смещение
      var fade = { opacity: 1, duration: type === 'fade' ? 0.8 : 0.6, ease: 'power2.out', delay: delay };
      if (from) to.onComplete = done; else fade.onComplete = done;
      gsap.fromTo(el, { opacity: 0 }, fade);
      if (from) gsap.fromTo(el, from, to);
    }
    el.classList.add('is-in');
    el.classList.add('fx-in');
    return to.duration;
  }
  function playSplit(item, delay) {
    var el = item.el;
    var words = item.words.filter(inDoc);
    if (!words.length) { markIn(el); visEnd(item); return 0; }
    var n = words.length, step = n > 1 ? Math.min(0.065, 0.55 / (n - 1)) : 0;
    gsap.fromTo(words, { yPercent: 112 }, {
      yPercent: 0, duration: 0.95, ease: 'expo.out', stagger: step, delay: delay,
      onComplete: function () { visEnd(item); }
    });
    markIn(el);
    return 0.95 + step * (n - 1);
  }
  function playCount(item, delay) {
    var c = item.count, st = { p: 0 };
    c.tween = gsap.to(st, {
      p: 1, duration: c.dur, delay: delay, ease: 'power2.out',
      onUpdate: function () { countWrite(c, st.p); },
      onComplete: function () { c.tween = null; countEnd(c); settle(item); }
    });
    return c.dur;
  }
  function markIn(el) {
    if (el.hasAttribute('data-reveal')) el.classList.add('is-in');
    el.classList.add('fx-in');
  }
  /** Видимая часть анимации закончилась: убираем инлайновые стили, чтобы не мешать hover и наклону. */
  function visEnd(item) {
    if (item.visDone) return;
    item.visDone = true;
    var el = item.el;
    try {
      if (item.words) gsap.set(item.words.filter(inDoc), { clearProps: 'transform' });
      if (item.type) gsap.set(el, { clearProps: 'opacity,transform,clipPath' });
    } catch (e) {}
    markIn(el);
    el.classList.remove('fx-anim');
    el.classList.add('fx-done');
    settle(item);
  }
  function settle(item) {
    if (item.done || !item.visDone || (item.count && !item.count.done)) return;
    item.done = true;
    pending.delete(item);
  }
  /** Показать немедленно, без анимации (страховка и аварийные случаи). */
  function forceShow(item) {
    var el = item.el;
    item.started = true;
    try { if (io) io.unobserve(el); } catch (e) {}
    try {
      if (gsap) {
        gsap.killTweensOf(el);
        if (item.words) gsap.killTweensOf(item.words);
      }
    } catch (e) {}
    try { countEnd(item.count); } catch (e) {}
    item.visDone = false;
    visEnd(item);
    item.done = true;
    pending.delete(item);
  }
  function inViewport(el) {
    var r = el.getBoundingClientRect();
    return (r.width > 0 || r.height > 0) && r.bottom > 0 && r.top < win.innerHeight && r.right > 0 && r.left < win.innerWidth;
  }
  /** Страховка: ничто не должно оставаться скрытым дольше 4 секунд после входа в экран. */
  function watchdog() {
    if (doc.hidden || !fx.enabled) return;
    try {
      scan(doc);   // на случай узлов, добавленных мимо наблюдателя
      var t = now();
      pending.forEach(function (item) {
        if (!inDoc(item.el)) { pending.delete(item); return; }
        if (item.started) { if (item.dueAt && t > item.dueAt) forceShow(item); return; }
        if (!inViewport(item.el)) { if (!item.queued) item.seenAt = 0; return; }
        if (!item.seenAt) item.seenAt = t;
        if (t - item.seenAt > 4000) forceShow(item);
      });
    } catch (e) { warn('watchdog failed', e); }
  }
  /** Низ страницы: элементы у самого края не дотягивают до порога наблюдателя, показываем их сами. */
  function revealAtBottom() {
    if (!fx.enabled || !pending.size) return;
    var sh = Math.max(doc.body ? doc.body.scrollHeight : 0, root.scrollHeight);
    if (win.innerHeight + win.pageYOffset < sh - 4) return;
    var t = now(), any = false;
    pending.forEach(function (item) {
      if (item.queued || item.started || !inViewport(item.el)) return;
      try { io.unobserve(item.el); } catch (e) {}
      enqueue(item, t);
      any = true;
    });
    if (any) scheduleFlush();
  }
  /** Аварийное отключение: всё показать и больше ничего не прятать. */
  function disableReveal() {
    fx.enabled = false;
    root.classList.remove('fx-ready');
    try { pending.forEach(function (item) { forceShow(item); }); } catch (e) {}
    pending.clear();
    queue.length = 0;
  }

  /* =======================================================================
     3. Эффекты указателя: магнит, наклон с бликом, курсор, ореол
     ======================================================================= */
  var P = { x: -100, y: -100, seen: false, target: null };

  /* Убрать одно свойство из transition элемента на время эффекта (остальные переходы живут). */
  var COMMON = ['opacity', 'color', 'background-color', 'border-color', 'box-shadow', 'filter', 'transform', 'translate'];
  function splitList(s) { return String(s || '').split(/,(?![^(]*\))/).map(function (x) { return x.trim(); }); }
  function stripTransition(el, prop) {
    var cs = getComputedStyle(el);
    var props = splitList(cs.transitionProperty), durs = splitList(cs.transitionDuration);
    var fns = splitList(cs.transitionTimingFunction), dels = splitList(cs.transitionDelay);
    var hit = false, out = [];
    props.forEach(function (p, i) {
      var d = durs[i % durs.length] || '0s';
      if (!(parseFloat(d) > 0)) return;
      var tail = ' ' + d + ' ' + (fns[i % fns.length] || 'ease') + ' ' + (dels[i % dels.length] || '0s');
      if (p === prop) { hit = true; return; }
      if (p === 'all') {
        hit = true;
        COMMON.forEach(function (q) { if (q !== prop) out.push(q + tail); });
        return;
      }
      out.push(p + tail);
    });
    if (!hit) return null;
    var prev = el.style.transition;
    el.style.transition = out.length ? out.join(', ') : 'none';
    return function () { el.style.transition = prev; };
  }
  function isMouse(e) { return !e.pointerType || e.pointerType === 'mouse'; }

  /* ---- data-magnetic: смещение свойством translate, поэтому transform кнопки не задет ---- */
  var magSeen = new WeakSet(), magLive = [], magTask = null;
  function bindMagnetic(el) {
    if (magSeen.has(el) || !hasTranslate) return;
    magSeen.add(el);
    var st = { el: el, x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, on: false, live: false, restore: null,
      k: clamp(num(el.getAttribute('data-magnetic'), 0.3), 0.05, 1) };
    function aim(e) {
      var r = el.getBoundingClientRect();
      st.tx = (e.clientX - (r.left - st.x + r.width / 2)) * st.k;
      st.ty = (e.clientY - (r.top - st.y + r.height / 2)) * st.k;
    }
    el.addEventListener('pointerenter', function (e) {
      if (!isMouse(e)) return;
      st.on = true;
      if (!st.live) { st.live = true; st.restore = stripTransition(el, 'translate'); magLive.push(st); }
      aim(e); kick();
    });
    el.addEventListener('pointermove', function (e) { if (st.on) { aim(e); kick(); } }, { passive: true });
    el.addEventListener('pointerleave', function () { if (st.on) { st.on = false; st.tx = st.ty = 0; kick(); } });
  }
  function runMagnetic(dt) {
    var f = dt / 16.7, damp = Math.pow(0.7, f), busy = false, i, st;
    for (i = magLive.length - 1; i >= 0; i--) {
      st = magLive[i];
      st.vx = (st.vx + (st.tx - st.x) * 0.14 * f) * damp;
      st.vy = (st.vy + (st.ty - st.y) * 0.14 * f) * damp;
      st.x += st.vx * f; st.y += st.vy * f;
      var still = Math.abs(st.tx - st.x) < 0.05 && Math.abs(st.ty - st.y) < 0.05 && Math.abs(st.vx) < 0.05 && Math.abs(st.vy) < 0.05;
      if (still && !st.on) {
        st.x = st.y = st.vx = st.vy = 0;
        st.el.style.translate = '';
        if (st.restore) { st.restore(); st.restore = null; }
        st.live = false;
        magLive.splice(i, 1);
        continue;
      }
      st.el.style.translate = st.x.toFixed(2) + 'px ' + st.y.toFixed(2) + 'px';
      if (!still) busy = true;
    }
    return busy;
  }

  /* ---- data-tilt: наклон и блик ---- */
  var tiltSeen = new WeakSet(), tiltLive = [];
  function ensureGlare(st) {
    var el = st.el;
    if (st.noGlare) return;
    if (st.glare && st.glare.parentNode === el) return;
    // блик добавляем, только если лишний узел не сдвигает вёрстку карточки
    var w = el.offsetWidth, h = el.offsetHeight, sh = el.scrollHeight;
    var rel = getComputedStyle(el).position === 'static';
    var g = make('<span class="fx-glare" aria-hidden="true"><i></i></span>');
    if (rel) el.classList.add('fx-tilt-rel');
    el.appendChild(g);
    if (el.offsetWidth !== w || el.offsetHeight !== h || el.scrollHeight !== sh) {
      el.removeChild(g);
      if (rel) el.classList.remove('fx-tilt-rel');
      st.noGlare = true; st.glare = st.blob = null;
      return;
    }
    st.glare = g; st.blob = g.firstChild;
  }
  function bindTilt(el) {
    if (tiltSeen.has(el)) return;
    tiltSeen.add(el);
    var st = { el: el, rx: 0, ry: 0, trx: 0, tryy: 0, gx: 0, gy: 0, on: false, live: false, restore: null,
      base: '', prev: '', glare: null, blob: null, noGlare: false };
    function aim(e) {
      var r = el.getBoundingClientRect();
      if (!r.width || !r.height) return;
      var max = clamp(num(el.getAttribute('data-tilt-max'), 8), 0, 25);
      var px = clamp((e.clientX - r.left) / r.width, 0, 1), py = clamp((e.clientY - r.top) / r.height, 0, 1);
      st.trx = (0.5 - py) * 2 * max;
      st.tryy = (px - 0.5) * 2 * max;
      st.gx = px * el.offsetWidth; st.gy = py * el.offsetHeight;
    }
    el.addEventListener('pointerenter', function (e) {
      if (!isMouse(e) || el.classList.contains('fx-anim')) return;
      st.on = true;
      if (!st.live) {
        st.live = true;
        var t = getComputedStyle(el).transform;
        st.base = t && t !== 'none' ? ' ' + t : '';
        st.prev = el.style.transform;
        st.restore = stripTransition(el, 'transform');
        tiltLive.push(st);
      }
      try { ensureGlare(st); } catch (err) { st.noGlare = true; }
      el.classList.add('fx-tilting');
      aim(e); kick();
    });
    el.addEventListener('pointermove', function (e) { if (st.on) { aim(e); kick(); } }, { passive: true });
    el.addEventListener('pointerleave', function () {
      if (!st.on) return;
      st.on = false; st.trx = st.tryy = 0;
      el.classList.remove('fx-tilting');
      kick();
    });
  }
  function runTilt(dt) {
    var k = ease(0.14, dt), busy = false, i, st;
    for (i = tiltLive.length - 1; i >= 0; i--) {
      st = tiltLive[i];
      st.rx += (st.trx - st.rx) * k; st.ry += (st.tryy - st.ry) * k;
      var still = Math.abs(st.trx - st.rx) < 0.02 && Math.abs(st.tryy - st.ry) < 0.02;
      if (still && !st.on) {
        st.rx = st.ry = 0;
        st.el.style.transform = st.prev;
        if (st.restore) { st.restore(); st.restore = null; }
        st.live = false;
        tiltLive.splice(i, 1);
        continue;
      }
      st.el.style.transform = 'perspective(900px) rotateX(' + st.rx.toFixed(2) + 'deg) rotateY(' + st.ry.toFixed(2) + 'deg)' + st.base;
      if (st.blob && st.on) st.blob.style.transform = 'translate3d(' + st.gx.toFixed(1) + 'px,' + st.gy.toFixed(1) + 'px,0)';
      if (!still) busy = true;
    }
    return busy;
  }

  /* ---- кастомный курсор ---- */
  var NATIVE = 'input, textarea, select, option, iframe, [contenteditable]';
  var LINKS = 'a[href], button:not([disabled]), [role="button"], [role="tab"], [role="link"], label, summary, [data-book], [tabindex="0"]';
  var cur = null;
  function cursorState(t) {
    if (!t || !t.closest) return { s: 'idle' };
    if (t.closest(NATIVE)) return { s: 'native' };
    var link = t.closest(LINKS), c = t.closest('[data-cursor]');
    if (c && !(link && link !== c && c.contains(link))) {
      var label = (c.getAttribute('data-cursor') || '').trim();
      return label ? { s: 'label', label: label.slice(0, 24) } : { s: 'big' };
    }
    return { s: link ? 'link' : 'idle' };
  }
  function initCursor() {
    if (!fine || reduced || !doc.body) return;
    var box = make('<div class="fx-cursor" aria-hidden="true"><div class="fx-cursor__dot"><i></i></div>' +
      '<div class="fx-cursor__ring"><i></i></div><div class="fx-cursor__badge"><i></i></div></div>');
    var dot = box.children[0], ring = box.children[1], badge = box.children[2], text = badge.firstChild;
    doc.body.appendChild(box);
    cur = { box: box, x: 0, y: 0, on: false, state: 'idle', label: '', inside: false, hidden: false, tick: 0, misses: 0, task: null };

    function setState(st) {
      if (st.s === cur.state && (st.label || '') === cur.label) return;
      cur.state = st.s; cur.label = st.label || '';
      box.classList.toggle('is-link', st.s === 'link');
      box.classList.toggle('is-big', st.s === 'big');
      box.classList.toggle('is-label', st.s === 'label');
      if (st.s === 'label') text.textContent = cur.label;
      show();
    }
    function show() {
      var vis = cur.inside && cur.state !== 'native' && !cur.hidden;
      if (vis === cur.on) return;
      cur.on = vis;
      box.classList.toggle('is-on', vis);
      if (vis) { cur.x = P.x; cur.y = P.y; kick(); }
    }
    cur.setState = setState;
    cur.show = show;
    cur.off = function () {
      // отключение: возвращаем обычный курсор и убираем свои узлы
      root.classList.remove('fx-cursor-on');
      if (box.parentNode) box.parentNode.removeChild(box);
      if (cur && cur.task) dropTask(cur.task);
      cur = null;
    };
    cur.task = addTask(function (dt, t) {
      if (!cur) return false;
      cur.tick = t; cur.misses = 0;
      if (!cur.on) return false;
      var k = ease(0.2, dt);
      cur.x += (P.x - cur.x) * k; cur.y += (P.y - cur.y) * k;
      dot.style.transform = 'translate3d(' + P.x.toFixed(1) + 'px,' + P.y.toFixed(1) + 'px,0)';
      ring.style.transform = badge.style.transform = 'translate3d(' + cur.x.toFixed(1) + 'px,' + cur.y.toFixed(1) + 'px,0)';
      return Math.abs(P.x - cur.x) > 0.1 || Math.abs(P.y - cur.y) > 0.1;
    }, function () { if (cur) cur.off(); });

    doc.addEventListener('mouseover', function (e) { if (cur) cur.setState(cursorState(e.target)); }, { passive: true });
    doc.addEventListener('mousedown', function () { if (cur) box.classList.add('is-down'); }, { passive: true });
    doc.addEventListener('mouseup', function () { if (cur) box.classList.remove('is-down'); }, { passive: true });
    root.addEventListener('mouseleave', function () { if (cur) { cur.inside = false; cur.show(); } });
    win.addEventListener('blur', function () { if (cur) { box.classList.remove('is-down'); } });
    // касание на гибридном устройстве: свой курсор прячем до следующего движения мыши
    doc.addEventListener('touchstart', function () { if (cur) { cur.hidden = true; cur.show(); } }, { passive: true });
  }
  function cursorMove(e) {
    if (!cur) return;
    cur.inside = true; cur.hidden = false;
    // если кадры перестали приходить, а мышь двигается, возвращаем системный курсор
    if (cur.tick && !doc.hidden && now() - cur.tick > 1500) { if (++cur.misses > 30) { cur.off(); return; } }
    if (!root.classList.contains('fx-cursor-on') && fx.introDone) {
      cur.setState(cursorState(e.target));
      root.classList.add('fx-cursor-on');
    }
    if (fx.introDone) cur.show();
  }

  /* ---- ореол-солнце в тёмных секциях ---- */
  var halo = null;
  function initHalo() {
    if (!fine || reduced || !doc.body) return;
    var el = make('<div class="fx-halo" aria-hidden="true"></div>');
    doc.body.appendChild(el);
    halo = { el: el, x: 0, y: 0, o: 0, to: 0 };
    addTask(function (dt) {
      if (!halo || !P.seen) return false;
      var t = P.target && P.target.closest ? P.target.closest('[data-tone]') : null, to = 0;
      if (t && t.getAttribute('data-tone') === 'dusk' && !t.closest('.modal')) {
        // у границы секции ореол гаснет, чтобы не заходить на соседний светлый фон
        var r = t.getBoundingClientRect();
        to = clamp(Math.min(P.y - r.top, r.bottom - P.y) / 240, 0, 1);
      }
      halo.to = to;
      if (halo.o < 0.01 && to > 0) { halo.x = P.x; halo.y = P.y; }
      if (halo.o < 0.004 && to === 0) { if (halo.o) { halo.o = 0; el.style.opacity = '0'; } return false; }
      var k = ease(0.09, dt);
      halo.x += (P.x - halo.x) * k; halo.y += (P.y - halo.y) * k;
      halo.o += (to - halo.o) * ease(0.07, dt);
      el.style.transform = 'translate3d(' + halo.x.toFixed(1) + 'px,' + halo.y.toFixed(1) + 'px,0)';
      el.style.opacity = halo.o.toFixed(3);
      return Math.abs(P.x - halo.x) > 0.3 || Math.abs(P.y - halo.y) > 0.3 || Math.abs(to - halo.o) > 0.004;
    }, function () { if (el.parentNode) el.parentNode.removeChild(el); halo = null; });
  }

  function initPointer() {
    if (reduced) return;
    addTask(runMagnetic);
    addTask(runTilt);
    try { initCursor(); } catch (e) { warn('cursor failed', e); if (cur) cur.off(); }
    try { initHalo(); } catch (e) { warn('halo failed', e); }
    win.addEventListener('pointermove', function (e) {
      if (!isMouse(e)) return;
      P.x = e.clientX; P.y = e.clientY; P.target = e.target; P.seen = true;
      try { cursorMove(e); } catch (err) { if (cur) cur.off(); }
      kick();
    }, { passive: true });
  }

  /* =======================================================================
     4. Параллакс, прогресс чтения, якоря, зерно
     ======================================================================= */
  /* ---- data-parallax: смещение свойством translate, не спорит с transform и появлением ---- */
  var parSeen = new WeakMap(), parLive = new Set(), parIO = null;
  function bindParallax(el) {
    if (parSeen.has(el) || !hasTranslate || !parIO) return;
    var sp = clamp(num(el.getAttribute('data-parallax'), 0.15), -1, 1);
    var it = { el: el, speed: sp * (coarse ? 0.6 : 1), y: 0, mode: 0 };
    parSeen.set(el, it);
    if (sp) parIO.observe(el);
  }
  function updateParallax() {
    if (!parLive.size) return;
    var vh = win.innerHeight, sy = win.pageYOffset, reads = [];
    parLive.forEach(function (it) {
      if (!inDoc(it.el)) { parLive.delete(it); return; }
      var r = it.el.getBoundingClientRect();
      reads.push({ it: it, top: r.top - it.y, h: r.height });
    });
    reads.forEach(function (a) {
      var it = a.it;
      // элемент первого экрана едет от нуля; остальные считаются от середины окна
      if (!it.mode) it.mode = a.top + sy < vh ? 1 : 2;
      var y = it.mode === 1 ? sy * it.speed : -((a.top + a.h / 2) - vh / 2) * it.speed;
      y = Math.round(y * 10) / 10;
      if (y !== it.y) { it.y = y; it.el.style.translate = '0px ' + y + 'px'; }
    });
  }

  /* ---- линия прогресса чтения ---- */
  var prog = null;
  function initProgress() {
    if (!doc.body) return;
    var el = make('<div class="fx-progress" aria-hidden="true"><i></i></div>');
    doc.body.appendChild(el);
    prog = { el: el, bar: el.firstChild, p: -1 };
  }
  function updateProgress() {
    if (!prog) return;
    var max = Math.max(doc.body.scrollHeight, root.scrollHeight) - win.innerHeight;
    var p = max > 40 ? clamp(win.pageYOffset / max, 0, 1) : 0;
    p = Math.round(p * 1000) / 1000;
    if (p === prog.p) return;
    prog.p = p;
    // две встречные сдвижки: полоса растёт слева, а сам градиент стоит на месте
    prog.el.style.transform = 'translate3d(' + (-(1 - p) * 100).toFixed(2) + '%,0,0)';
    prog.bar.style.transform = 'translate3d(' + ((1 - p) * 100).toFixed(2) + '%,0,0)';
    prog.el.classList.toggle('is-on', p > 0.004);
  }

  var onScroll = rafThrottle(function () {
    try { updateParallax(); updateProgress(); revealAtBottom(); } catch (e) { warn('scroll failed', e); }
  });

  /* ---- якорные ссылки: плавно, с отступом под шапку (scroll-padding-top из base.css), с переносом фокуса ---- */
  function samePage(a) {
    var norm = function (p) { return String(p || '').replace(/index\.html?$/i, ''); };
    return a.protocol === location.protocol && a.host === location.host &&
      norm(a.pathname) === norm(location.pathname) && a.search === location.search;
  }
  var anchorRun = 0;
  function initAnchors() {
    doc.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (!a || !a.hash || a.hash.length < 2 || a.hasAttribute('download')) return;
      if (a.target && a.target !== '_self') return;
      if (!samePage(a)) return;
      var id;
      try { id = decodeURIComponent(a.hash.slice(1)); } catch (err) { return; }
      var target = doc.getElementById(id);
      if (!target || target.hidden) return;
      e.preventDefault();
      var run = ++anchorRun;
      var go = function () { target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' }); };
      go();
      try { if (location.hash !== a.hash) history.pushState(null, '', a.hash); } catch (err) {}
      // фокус уходит на цель, чтобы клавиатура и скринридер продолжили с нужного места
      try {
        if (!/^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(target.tagName) && !target.hasAttribute('tabindex')) {
          target.setAttribute('tabindex', '-1');
          target.setAttribute('data-fx-anchor', '');
        }
        target.focus({ preventScroll: true });
      } catch (err) {}
      if (reduced) return;
      // докрутка: пока ехали, высота страницы могла измениться (картинки, раскрытия)
      var lastY = win.pageYOffset, calm = 0, tries = 0, stop = false;
      var cancel = function () { stop = true; };
      ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach(function (n) { win.addEventListener(n, cancel, { passive: true, once: true }); });
      var timer = setInterval(function () {
        if (stop || run !== anchorRun || ++tries > 40) { clearInterval(timer); return; }
        var y = win.pageYOffset;
        calm = Math.abs(y - lastY) < 1 ? calm + 1 : 0;
        lastY = y;
        if (calm >= 2) { clearInterval(timer); if (inDoc(target)) go(); }
      }, 110);
    });
  }

  function initGrain() {
    if (!fine || !doc.body) return;   // на телефонах зерно не видно, а слой лишний
    doc.body.appendChild(make('<div class="fx-grain" aria-hidden="true"></div>'));
  }

  /* =======================================================================
     5. FS.fx.scan / FS.fx.refresh
     ======================================================================= */
  var SEL = '[data-reveal],[data-split],[data-count],[data-magnetic],[data-tilt],[data-parallax]';
  function register(el) {
    if (fx.enabled) registerReveal(el);
    if (reduced) return;
    if (el.hasAttribute('data-magnetic')) bindMagnetic(el);
    if (el.hasAttribute('data-tilt')) bindTilt(el);
    if (el.hasAttribute('data-parallax')) bindParallax(el);
  }
  /** Обработать новые узлы внутри root (или во всём документе). Повторный вызов безопасен. */
  function scan(rootEl) {
    try {
      var r = rootEl && rootEl.querySelectorAll ? rootEl : doc;
      var list = Array.prototype.slice.call(r.querySelectorAll(SEL));
      if (r !== doc && r.matches && r.matches(SEL)) list.unshift(r);
      for (var i = 0; i < list.length; i++) {
        try { register(list[i]); } catch (e) { warn('register failed', e); }
      }
    } catch (e) { warn('scan failed', e); }
  }
  var stTimer = 0, lastH = 0;
  /** Пересчитать после изменения высоты страницы. */
  function refresh() {
    try {
      parSeen && parLive.forEach(function (it) { it.mode = it.mode === 1 && win.pageYOffset < 2 ? 0 : it.mode; });
      updateParallax(); updateProgress(); revealAtBottom();
    } catch (e) { warn('refresh failed', e); }
    // ScrollTrigger пересчитываем один раз на пачку вызовов и только если им кто-то пользуется
    clearTimeout(stTimer);
    stTimer = setTimeout(function () {
      try {
        var ST = win.ScrollTrigger;
        if (ST && ST.getAll && ST.getAll().length) ST.refresh(true);
        lastH = root.scrollHeight;
      } catch (e) { warn('ScrollTrigger refresh failed', e); }
    }, 120);
  }

  /* =======================================================================
     6. Запуск
     ======================================================================= */
  function initEngine() {
    if (!('IntersectionObserver' in win)) return;
    if (!reduced && hasTranslate) {
      parIO = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          var it = parSeen.get(en.target);
          if (!it) return;
          if (en.isIntersecting) parLive.add(it); else parLive.delete(it);
        });
        updateParallax();
      }, { rootMargin: '25% 0px 25% 0px' });
    }
    // прятать контент можно, только если есть чем его показать
    if (reduced || !gsap || typeof gsap.fromTo !== 'function') return;
    io = new IntersectionObserver(onIntersect, { rootMargin: '0px 0px -6% 0px', threshold: 0 });
    fx.enabled = true;
    root.classList.add('fx-ready');
    setInterval(watchdog, 1000);
  }

  function initObserver() {
    if (!('MutationObserver' in win) || !doc.body) return;
    var timer = 0;
    new MutationObserver(function (records) {
      var need = false, i, j, rec, n;
      for (i = 0; i < records.length; i++) {
        rec = records[i];
        if (splitSeen.has(rec.target)) resplit(rec.target);
        for (j = 0; j < rec.addedNodes.length; j++) {
          n = rec.addedNodes[j];
          if (n.nodeType === 1 && !(typeof n.className === 'string' && /(^|\s)fx-/.test(n.className))) need = true;
        }
      }
      if (need && !timer) timer = setTimeout(function () { timer = 0; scan(doc); }, 60);
    }).observe(doc.body, { childList: true, subtree: true });
  }

  try { initEngine(); } catch (e) { warn('engine failed', e); disableReveal(); }
  try { initPointer(); } catch (e) { warn('pointer failed', e); }
  try { initProgress(); initAnchors(); initGrain(); } catch (e) { warn('extras failed', e); }
  try { initObserver(); } catch (e) { warn('observer failed', e); }

  on('section:render', function (d) { if (d && d.el) scan(d.el); });
  on('ready', function () { scan(doc); refresh(); });
  scan(doc);

  win.addEventListener('scroll', onScroll, { passive: true });
  win.addEventListener('resize', rafThrottle(function () {
    narrow = mq('(max-width: 767px)');
    parLive.forEach(function (it) { it.mode = 0; });
    try { updateParallax(); updateProgress(); } catch (e) {}
  }));
  win.addEventListener('load', function () { refresh(); });
  doc.addEventListener('visibilitychange', function () {
    if (doc.hidden) { if (rafId) { cancelAnimationFrame(rafId); rafId = 0; } lastT = 0; }
    else { kick(); onScroll(); }
  });
  // высота страницы изменилась сама (картинки, шрифты, раскрытия): пересчитываем
  if ('ResizeObserver' in win && doc.body) {
    try {
      new ResizeObserver(function () {
        var h = root.scrollHeight;
        if (Math.abs(h - lastH) < 2) return;
        lastH = h;
        refresh();
      }).observe(doc.body);
    } catch (e) {}
  }

  try { initIntro(); } catch (e) {
    warn('intro failed', e);
    var p = doc.getElementById('preloader');
    if (p && p.parentNode) p.parentNode.removeChild(p);
    fx.introDone = true;
    emit('intro:done');
    try { flushQueue(); } catch (e2) {}
  }
})();
