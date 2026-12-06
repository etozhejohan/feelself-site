/* Недельный пример: доска для компьютера и вкладки дней для телефона. */
(function () {
  'use strict';

  var FS = window.FS;
  if (!FS || !FS.section) return;

  var WIDE = '(min-width: 960px)';
  var CALENDAR_URL = 'https://t.me/s/feelselfvlz';
  var GROUPS = [['all', 'Все'], ['adult', 'Взрослые'], ['kids', 'Детские']];
  var EMPTY = '<div class="s-schedule__empty" hidden></div>';

  function sessionCount(n) {
    var last = n % 10, tens = n % 100;
    var name = tens >= 11 && tens <= 14 ? 'занятий' : (last === 1 ? 'занятие' : (last >= 2 && last <= 4 ? 'занятия' : 'занятий'));
    return n + ' ' + name;
  }

  FS.section('schedule', function (el, content) {
    var esc = FS.esc;
    var data = content.schedule || {};
    var halls = Array.isArray(data.halls) ? data.halls : [];
    var directions = (content.directions && content.directions.items) || [];
    var hallNames = new Map(halls.map(function (hall) { return [hall.id, hall.name]; }));
    var directionInfo = new Map(directions.map(function (direction) { return [direction.id, direction]; }));
    var items = (data.items || []).filter(function (item) {
      return directionInfo.has(item.direction) && item.day >= 1 && item.day <= 7 && /^([01]\d|2[0-3]):[0-5]\d$/.test(item.time);
    }).slice().sort(function (a, b) { return a.day - b.day || a.time.localeCompare(b.time); });
    var usedDirections = directions.filter(function (direction) {
      return items.some(function (item) { return item.direction === direction.id; });
    });
    var uid = FS.uid('sch');
    var boardId = uid + '-board';
    var panelId = uid + '-panel';
    var media = window.matchMedia(WIDE);
    var state = { hall: '', group: 'all', directions: new Set(), day: 1 };

    function tint(spec) {
      return /^[a-z]+$/.test(spec.color || '') ? ' tint--' + spec.color : '';
    }

    function hallTabs() {
      if (halls.length < 2) return '';
      return '<div class="s-schedule__halls-scroll"><div class="s-schedule__halls" role="tablist" aria-label="Залы">' +
        '<span class="s-schedule__ink" aria-hidden="true"></span>' +
        [{ id: '', name: 'Все залы' }].concat(halls).map(function (hall, index) {
          return '<button type="button" class="s-schedule__hall" role="tab" id="' + uid + '-h' + index +
            '" data-hall="' + esc(hall.id) + '" aria-controls="' + boardId + '" aria-selected="' + (index === 0) +
            '" tabindex="' + (index === 0 ? 0 : -1) + '"><span class="s-schedule__hall-name">' + esc(hall.name) + '</span></button>';
        }).join('') + '</div></div>';
    }

    function filterButtons() {
      return '<div class="s-schedule__filters">' +
        '<div class="s-schedule__chips" role="group" aria-label="Возрастная группа">' + GROUPS.map(function (group) {
          return '<button type="button" class="chip s-schedule__chip" data-group="' + group[0] +
            '" aria-pressed="' + (group[0] === 'all') + '">' + group[1] + '</button>';
        }).join('') + '</div>' +
        '<div class="s-schedule__chips" role="group" aria-label="Направления">' + usedDirections.map(function (direction) {
          return '<button type="button" class="chip s-schedule__chip' + tint(direction) + '" data-dir="' + esc(direction.id) +
            '" aria-pressed="false"><i class="s-schedule__dot" aria-hidden="true"></i>' + esc(direction.title) + '</button>';
        }).join('') +
        '<button type="button" class="s-schedule__reset small" data-reset>Сбросить фильтры</button></div></div>';
    }

    function previewPanel() {
      var gradientId = uid + '-gradient';
      return '<aside class="s-schedule__next" data-tone="dusk" data-reveal aria-label="Актуальное расписание">' +
        '<div class="s-schedule__ring" aria-hidden="true"><svg viewBox="0 0 120 120" focusable="false"><defs><linearGradient id="' +
        gradientId + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style="stop-color:var(--c-amber)"/>' +
        '<stop offset=".55" style="stop-color:var(--c-rose)"/><stop offset="1" style="stop-color:var(--c-lilac)"/></linearGradient></defs>' +
        '<circle class="s-schedule__ring-track" cx="60" cy="60" r="53"/><circle class="s-schedule__ring-arc" cx="60" cy="60" r="53" pathLength="100" stroke="url(#' +
        gradientId + ')"/></svg><span class="s-schedule__sun"><i></i></span><span class="s-schedule__ring-in">' + FS.icon('clock') +
        '</span></div><div class="s-schedule__next-body"><p class="s-schedule__next-when">Актуальное расписание</p>' +
        '<p class="small muted">В канале студии есть дни, время и ближайшие анонсы.</p>' +
        '<a class="btn btn--sunset btn--small s-schedule__schedule-link" href="' + CALENDAR_URL + '" target="_blank" rel="noopener noreferrer">Канал студии ' +
        FS.icon('arrow') + '</a></div></aside>';
    }

    el.innerHTML = '<div class="container"><div class="s-schedule__top"><header class="s__head">' +
      '<h2 class="h2" data-split>' + esc(data.title || 'Расписание') + '</h2>' +
      '<p class="lead" data-reveal>' + esc(data.lead || 'Демонстрационное расписание. Выбери направление или зал, чтобы посмотреть пример недели.') +
      '</p></header>' + previewPanel() + '</div>' +
      (items.length ? '<div class="s-schedule__controls" data-reveal>' + hallTabs() + filterButtons() + '</div>' +
        '<p class="sr-only" data-result role="status"></p><div class="s-schedule__board" id="' + boardId + '"' +
        (halls.length > 1 ? ' role="tabpanel" aria-labelledby="' + uid + '-h0"' : '') + ' data-reveal></div>' :
        '<p class="s-schedule__empty">Смотри расписание в канале студии.</p>') + '</div>';

    if (!items.length) return;

    var board = el.querySelector('.s-schedule__board');
    var result = el.querySelector('[data-result]');
    var hallList = el.querySelector('.s-schedule__halls');
    var groupButtons = FS.qsa('[data-group]', el);
    var directionButtons = FS.qsa('[data-dir]', el);
    var resetButton = el.querySelector('[data-reset]');
    var refreshEffects = FS.debounce(function () { if (FS.fx && FS.fx.refresh) FS.fx.refresh(); }, 180);

    function mode() { return media.matches ? 'week' : 'day'; }

    function scopedItems() {
      return items.filter(function (item) {
        return (!state.hall || item.hall === state.hall) && (state.group === 'all' || item.group === state.group);
      });
    }

    function visibleItems() {
      return scopedItems().filter(function (item) {
        return !state.directions.size || state.directions.has(item.direction);
      });
    }

    function card(item) {
      var direction = directionInfo.get(item.direction);
      var slot = FS.daysFull[item.day - 1] + ', ' + item.time;
      var hall = state.hall ? '' : hallNames.get(item.hall);
      var duration = Number(item.duration) > 0 ? Number(item.duration) + ' мин' : '';
      return '<li class="s-schedule__item"><button type="button" class="s-schedule__card' + tint(direction) +
        '" data-book data-book-direction="' + esc(item.direction) + '" data-book-slot="' + esc(slot) +
        '" data-book-group="' + (item.group === 'kids' ? 'kids' : 'adult') + '">' +
        '<span class="s-schedule__time">' + esc(item.time) + '</span><span class="s-schedule__info">' +
        '<span class="s-schedule__name"><i class="s-schedule__dot" aria-hidden="true"></i><span>' + esc(direction.title) + '</span></span>' +
        (hall ? '<span class="s-schedule__meta">' + esc(hall) + '</span>' : '') +
        (item.group === 'kids' ? '<span class="s-schedule__kids">' + FS.icon('child') + 'детская группа</span>' : '') +
        '</span><span class="s-schedule__foot"><span class="s-schedule__dur">' + (duration ? FS.icon('clock') + duration : '') +
        '</span><span class="s-schedule__cta"><span>Уточнить</span>' + FS.icon('arrow') + '</span></span>' +
        '<span class="sr-only">Пример расписания, ' + esc(FS.daysFull[item.day - 1]) + '</span></button></li>';
    }

    function weekMarkup() {
      return '<div class="s-schedule__week">' + FS.days.map(function (day, index) {
        return '<div class="s-schedule__col" role="group" aria-label="' + esc(FS.daysFull[index]) + '">' +
          '<p class="s-schedule__colhead"><span class="s-schedule__colname">' + esc(day) +
          '</span></p><ul class="s-schedule__list"></ul></div>';
      }).join('') + '</div>' + EMPTY;
    }

    function dayMarkup() {
      return '<div class="s-schedule__days" role="tablist" aria-label="День недели">' +
        '<span class="s-schedule__ink" aria-hidden="true"></span>' + FS.days.map(function (day, index) {
          var number = index + 1;
          return '<button type="button" class="s-schedule__day" role="tab" data-day="' + number +
            '" id="' + uid + '-d' + number + '" aria-controls="' + panelId + '" aria-selected="false" tabindex="-1">' +
            '<span>' + esc(day) + '</span><span class="s-schedule__dots" aria-hidden="true"></span></button>';
        }).join('') + '</div><div class="s-schedule__panel" id="' + panelId + '" role="tabpanel">' +
        '<div class="s-schedule__dayhead"></div><ul class="s-schedule__list"></ul>' + EMPTY + '</div>';
    }

    function moveInk(tabs) {
      var selected = tabs && tabs.querySelector('[aria-selected="true"]');
      if (!selected || !selected.offsetWidth) return;
      var ink = tabs.querySelector('.s-schedule__ink');
      ink.style.width = selected.offsetWidth + 'px';
      ink.style.height = selected.offsetHeight + 'px';
      ink.style.transform = 'translate(' + selected.offsetLeft + 'px,' + selected.offsetTop + 'px)';
      ink.classList.add('is-on');
    }

    function setTabCurrent(tab, selected) {
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
    }

    function fillWeek(byDay, hasItems) {
      FS.qsa('.s-schedule__col', board).forEach(function (column, index) {
        column.querySelector('.s-schedule__list').innerHTML = byDay[index].map(card).join('') ||
          '<li class="s-schedule__none tiny muted">Нет примеров</li>';
      });
      board.querySelector('.s-schedule__week').hidden = !hasItems;
    }

    function fillDay(byDay) {
      var classes = byDay[state.day - 1];
      FS.qsa('[data-day]', board).forEach(function (tab, index) {
        var visibleDirections = Array.from(new Set(byDay[index].map(function (item) { return item.direction; })));
        tab.querySelector('.s-schedule__dots').innerHTML = visibleDirections.slice(0, 3).map(function (id) {
          return '<i class="' + tint(directionInfo.get(id)).trim() + '"></i>';
        }).join('');
        setTabCurrent(tab, index + 1 === state.day);
        tab.setAttribute('aria-label', FS.days[index] + ', ' + FS.daysFull[index] + ', ' + sessionCount(byDay[index].length));
      });
      var panel = document.getElementById(panelId);
      panel.setAttribute('aria-labelledby', uid + '-d' + state.day);
      panel.querySelector('.s-schedule__dayhead').innerHTML = '<h3 class="h3">' + esc(FS.daysFull[state.day - 1]) +
        '</h3><span class="small muted">' + (classes.length ? sessionCount(classes.length) : 'Нет примеров') + '</span>';
      var list = panel.querySelector('.s-schedule__list');
      list.innerHTML = classes.map(card).join('');
      list.hidden = !classes.length;
      moveInk(board.querySelector('.s-schedule__days'));
      return classes.length;
    }

    function syncFilters(scope) {
      if (hallList) {
        FS.qsa('[data-hall]', hallList).forEach(function (tab) {
          var selected = tab.getAttribute('data-hall') === state.hall;
          setTabCurrent(tab, selected);
          if (selected) board.setAttribute('aria-labelledby', tab.id);
        });
        moveInk(hallList);
      }
      groupButtons.forEach(function (button) {
        button.setAttribute('aria-pressed', String(button.getAttribute('data-group') === state.group));
      });
      var available = new Set(scope.map(function (item) { return item.direction; }));
      directionButtons.forEach(function (button) {
        var id = button.getAttribute('data-dir');
        button.setAttribute('aria-pressed', String(state.directions.has(id)));
        button.disabled = !available.has(id);
      });
      resetButton.setAttribute('aria-disabled', String(!state.hall && state.group === 'all' && !state.directions.size));
    }

    function fill() {
      var scope = scopedItems();
      var list = visibleItems();
      var byDay = [[], [], [], [], [], [], []];
      list.forEach(function (item) { byDay[item.day - 1].push(item); });
      var hasVisible = list.length;
      if (mode() === 'week') fillWeek(byDay, hasVisible);
      else hasVisible = fillDay(byDay);
      var empty = board.querySelector('.s-schedule__empty');
      empty.hidden = !!hasVisible;
      if (!hasVisible) {
        empty.innerHTML = FS.icon('leaf') + (list.length ?
          '<p>На этот день в примере нет занятий. Выбери другой день недели.</p>' :
          '<p>Для этих фильтров нет примеров. Можно выбрать другой зал или сбросить фильтры.</p>');
      }
      syncFilters(scope);
      result.textContent = 'Пример расписания. ' + (mode() === 'week' ? 'Неделя' : FS.daysFull[state.day - 1]) + ', ' + sessionCount(hasVisible) + '.';
      refreshEffects();
    }

    function clearIncompatible() {
      var scope = scopedItems();
      state.directions.forEach(function (id) {
        if (!scope.some(function (item) { return item.direction === id; })) state.directions.delete(id);
      });
    }

    function firstMatchingDay() {
      var match = visibleItems()[0];
      if (match) state.day = match.day;
    }

    function activate(tab) {
      if (tab.hasAttribute('data-hall')) {
        state.hall = tab.getAttribute('data-hall');
        clearIncompatible();
        firstMatchingDay();
        fill();
      } else {
        state.day = Number(tab.getAttribute('data-day'));
        fill();
      }
    }

    el.addEventListener('click', function (event) {
      var control = event.target.closest('[role="tab"], [data-group], [data-dir], [data-reset]');
      if (!control || !el.contains(control)) return;
      if (control.getAttribute('role') === 'tab') {
        activate(control);
        return;
      }
      if (control.hasAttribute('data-group')) {
        state.group = control.getAttribute('data-group');
        clearIncompatible();
      } else if (control.hasAttribute('data-dir')) {
        var id = control.getAttribute('data-dir');
        if (state.directions.has(id)) state.directions.delete(id);
        else state.directions.add(id);
      } else {
        if (control.getAttribute('aria-disabled') === 'true') return;
        state.hall = '';
        state.group = 'all';
        state.directions.clear();
      }
      firstMatchingDay();
      fill();
    });

    el.addEventListener('keydown', function (event) {
      var tab = event.target.closest('[role="tab"]');
      if (!tab) return;
      var tabs = FS.qsa('[role="tab"]', tab.parentNode);
      var index = tabs.indexOf(tab);
      if (event.key === 'ArrowRight') index = (index + 1) % tabs.length;
      else if (event.key === 'ArrowLeft') index = (index - 1 + tabs.length) % tabs.length;
      else if (event.key === 'Home') index = 0;
      else if (event.key === 'End') index = tabs.length - 1;
      else return;
      event.preventDefault();
      tabs[index].focus();
      activate(tabs[index]);
    });

    var touch = null;
    board.addEventListener('touchstart', function (event) {
      touch = mode() === 'day' && event.touches.length === 1 && event.target.closest('.s-schedule__panel') ?
        event.touches[0] : null;
    }, { passive: true });
    board.addEventListener('touchend', function (event) {
      if (!touch || !event.changedTouches.length) return;
      var dx = event.changedTouches[0].clientX - touch.clientX;
      var dy = event.changedTouches[0].clientY - touch.clientY;
      touch = null;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.6) {
        state.day = (state.day - 1 + (dx < 0 ? 1 : -1) + 7) % 7 + 1;
        fill();
      }
    }, { passive: true });
    board.addEventListener('touchcancel', function () { touch = null; }, { passive: true });

    function buildBoard() {
      board.dataset.mode = mode();
      board.innerHTML = mode() === 'week' ? weekMarkup() : dayMarkup();
      fill();
    }

    media.addEventListener('change', buildBoard);
    var refreshInk = FS.throttleRAF(function () {
      moveInk(hallList);
      moveInk(board.querySelector('.s-schedule__days'));
    });
    window.addEventListener('resize', refreshInk);
    if (document.fonts) document.fonts.ready.then(refreshInk);

    FS.on('schedule:filter', function (filters) {
      if (!filters) return;
      var direction = filters.direction;
      if (filters.hall === '' || hallNames.has(filters.hall)) state.hall = filters.hall;
      if (GROUPS.some(function (group) { return group[0] === filters.group; })) state.group = filters.group;
      if (directionInfo.has(direction)) {
        // Переход из карточки направления сбрасывает несовместимые фильтры.
        if (!scopedItems().some(function (item) { return item.direction === direction; })) {
          state.hall = '';
          state.group = 'all';
        }
        state.directions = new Set([direction]);
      }
      clearIncompatible();
      firstMatchingDay();
      fill();
    });

    buildBoard();
  });
})();
