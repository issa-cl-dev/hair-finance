/* ==========================================================================
   Hair Finance — запуск: маршрутизация, шапка, нижняя навигация, перерисовка
   ========================================================================== */
(function (FT) {
  'use strict';

  const { store, ui, u } = FT;
  const icon = FT.icon;
  const $ = (s, r = document) => r.querySelector(s);

  // в Mini — только его разделы; адрес раздела Pro (#/plan и т.п.) там открывает Главную
  const ROUTES = [
    { id: 'home', label: 'Главная', icon: 'home' },
    { id: 'load', label: 'Нагрузка', icon: 'scale' },
    { id: 'plan', label: 'План', icon: 'compass' },
    { id: 'goals', label: 'Цели', icon: 'target' },
    { id: 'plans', label: 'Планы', icon: 'list' },
    { id: 'analytics', label: 'Аналитика', icon: 'chart' },
    { id: 'notes', label: 'Заметки', icon: 'note' },
  ].filter((r) => FT.mode.has(r.id));
  const KNOWN = new Set([...ROUTES.map((r) => r.id), 'settings']);

  const viewEl = $('#view');
  const scroller = $('#scroller');
  let current = 'home';
  let lastScreen = 'home';
  let raf = 0;
  let enterTimer = 0;

  const routeFromHash = () => {
    const id = location.hash.replace(/^#\/?/, '').split(/[?/]/)[0];
    return KNOWN.has(id) ? id : 'home';
  };

  /* ---------- шапка и нижняя панель ---------- */
  const buildChrome = () => {
    const links = ROUTES.map((r) => `<a href="#/${r.id}" data-route="${r.id}">${icon(r.icon)}<span>${r.label}</span></a>`).join('');
    const ind = '<i class="ind" aria-hidden="true"></i>';
    $('#nav').innerHTML = ind + links;
    $('#tabbar').innerHTML = ind + links;
    $('#tabbar').dataset.n = String(ROUTES.length);   // 4 раздела (Mini) — у активного доля шире, см. base.css
    // одна версия (Pro выключен, js/mode.js) — переключатель не нужен
    if (FT.mode.LIST.length < 2) $('#mode-switch').remove();
    else {
      $('#mode-switch').innerHTML = '<i class="ms-thumb" aria-hidden="true"></i>'
        + FT.mode.LIST.map((m) => `<button type="button" data-action="mode-switch" data-mode="${m.id}" aria-pressed="${m.id === FT.mode.id()}">${m.label}</button>`).join('');
      $('#mode-switch').classList.add('has-thumb');
    }
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(() => placeAll(false));
      ro.observe($('#nav')); ro.observe($('#tabbar'));
    }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => placeAll(false));
  };

  /* скользящая «таблетка» активного раздела */
  let indReady = false;
  const placeInd = (box, smooth) => {
    const ind = box && box.querySelector('.ind');
    if (!ind) return;
    const a = box.querySelector('[aria-current="page"]');
    if (!a || !box.offsetWidth) { ind.style.opacity = 0; return; }
    if (!smooth) ind.style.transition = 'none';
    ind.style.opacity = 1;
    ind.style.width = `${a.offsetWidth}px`;
    ind.style.height = `${a.offsetHeight}px`;
    ind.style.transform = `translate(${a.offsetLeft}px, ${a.offsetTop}px)`;
    if (!smooth) { void ind.offsetWidth; ind.style.transition = ''; }
  };
  /* «капля» под выбранной версией: края задаются отступами слева и справа — так каждый край может ехать со своей скоростью */
  const placeThumb = (sw, id) => {
    const b = sw && sw.querySelector(`[data-mode="${id}"]`);
    if (!b || !sw.offsetWidth) return;
    sw.style.setProperty('--ms-l', `${b.offsetLeft}px`);
    sw.style.setProperty('--ms-r', `${sw.clientWidth - b.offsetLeft - b.offsetWidth}px`);
    sw.dataset.on = id;
    // первая расстановка — мгновенно (без «заезда» с краю при открытии), анимация включается после неё
    if (!sw.classList.contains('is-set')) requestAnimationFrame(() => sw.classList.add('is-set'));
  };
  const placeAll = (smooth) => { placeInd($('#nav'), smooth); placeInd($('#tabbar'), smooth); placeThumb($('#mode-switch'), FT.mode.id()); };
  const markNav = () => {
    document.body.dataset.route = current;
    document.querySelectorAll('[data-route]').forEach((a) => {
      if (a.dataset.route === current) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    placeAll(indReady);
    indReady = true;
  };
  /* овал с именем в шапке: имя и фамилия латиницей; в «Настройках» — только первая буква в кружке */
  const profileName = () => {
    const s = store.get().settings;
    const tgu = FT.tg.user || {};
    const first = (s.userName || tgu.first_name || '').trim();
    const last = (s.userName ? (s.lastName || '') : (s.lastName || tgu.last_name || '')).trim();
    return u.latin([first, last].filter(Boolean).join(' ')).replace(/\s+/g, ' ').trim();
  };
  const syncProfile = () => {
    const btn = $('#btn-profile');
    if (!btn) return;
    const name = profileName();
    const nameEl = btn.querySelector('.profile__name');
    const initEl = btn.querySelector('.profile__initial');
    if (nameEl.textContent !== name) nameEl.textContent = name;
    const init = name ? name[0].toUpperCase() : '';
    if (init) { if (initEl.textContent !== init) initEl.textContent = init; } else if (!initEl.querySelector('svg')) initEl.innerHTML = icon('user');
    btn.classList.toggle('profile--anon', !name);
    btn.classList.toggle('profile--mini', current === 'settings');
    btn.setAttribute('aria-label', name ? `${name} — личный кабинет` : 'Личный кабинет');
  };
  ui.on('profile', () => ui.toast('Личный кабинет в разработке', { icon: 'lock', ms: 3200 }));

  const syncTopbar = () => {
    const s = store.get().settings;
    document.body.classList.toggle('amounts-hidden', !!s.hideAmounts);
    syncProfile();
    const eye = $('#btn-eye');
    eye.innerHTML = icon(s.hideAmounts ? 'eye-off' : 'eye');
    eye.setAttribute('aria-label', s.hideAmounts ? 'Показать суммы' : 'Скрыть суммы');
    eye.setAttribute('aria-pressed', String(!!s.hideAmounts));
    const dark = document.documentElement.dataset.theme === 'dark';
    $('#btn-theme').innerHTML = icon(dark ? 'sun' : 'moon');
    $('#btn-theme').setAttribute('aria-label', dark ? 'Светлая тема' : 'Тёмная тема');
  };

  /* ---------- «якорь» при перерисовке ----------
     Когда экран перерисовывается на месте (фильтр, переключатель, смена данных), блок, на который вы сейчас смотрите
     (первый видимый вверху), остаётся на том же месте экрана — а не «уезжает», если выше изменился текст.
     А если страница стала короче, она уменьшается плавно, а не рывком. */
  /* Ключ блока страницы: у карточек одинаковый класс («card t-set»), поэтому берём id / aria-labelledby и порядковый номер среди
     «одинаковых» — иначе после перерисовки экран «возвращался» к первой карточке (в Настройках выбор из списка кидал наверх). */
  const baseKey = (el) => el.id || el.getAttribute('aria-labelledby') || el.className;
  const keysOf = (page) => {
    const seen = {};
    return [...page.children].map((el) => { const b = baseKey(el); seen[b] = (seen[b] || 0) + 1; return `${b}#${seen[b]}`; });
  };
  const pickAnchor = () => {
    const page = viewEl.firstElementChild;
    if (!page) return null;
    const top = scroller.getBoundingClientRect().top;
    const keys = keysOf(page);
    for (let i = 0; i < page.children.length; i++) {
      const r = page.children[i].getBoundingClientRect();
      if (r.bottom > top + 8) return { key: keys[i], offset: r.top - top, h: viewEl.offsetHeight };
    }
    return null;
  };
  const restoreAnchor = (a) => {
    if (!a) return;
    const page = viewEl.firstElementChild;
    if (!page) return;
    const i = keysOf(page).indexOf(a.key);
    if (i < 0) return;
    const delta = page.children[i].getBoundingClientRect().top - scroller.getBoundingClientRect().top - a.offset;
    if (Math.abs(delta) > 1) scroller.scrollTop += delta;
  };
  const softShrink = (oldH) => {
    if (reduced() || !oldH || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches)) return;   // на телефоне — мгновенно (см. ui.relax)
    const nowH = viewEl.offsetHeight;
    if (nowH >= oldH - 8 || scroller.scrollTop < 40) return;
    viewEl.style.transition = 'none';
    viewEl.style.minHeight = `${oldH}px`;
    void viewEl.offsetHeight;
    const sec = Math.min(0.7, 0.28 + (oldH - nowH) / 4000);
    viewEl.style.transition = `min-height ${sec}s cubic-bezier(.4,0,.2,1)`;
    viewEl.style.minHeight = `${nowH}px`;
    setTimeout(() => { viewEl.style.minHeight = ''; viewEl.style.transition = ''; }, sec * 1000 + 80);
  };

  /* Новая строка в списке (добавили операцию, платёж, цель) мягко «проявляется», а не появляется рывком.
     Если новых строк много (сменили фильтр) — это не «добавление», анимацию не включаем. */
  const markFresh = (known) => {
    if (!known || !known.size) return;
    const fresh = [...viewEl.querySelectorAll('.row[data-id]')].filter((el) => !known.has(el.dataset.id));
    if (fresh.length && fresh.length <= 3 && !reduced()) fresh.forEach((el) => el.classList.add('row--new'));
  };

  /* ---------- отрисовка экрана ---------- */
  const render = ({ animate = false, entering = false } = {}) => {
    const view = FT.views[current] || FT.views.home;
    // экран может сохранить то, что человек не успел «закончить» (набранный текст), до того как его перерисуют
    if (view.beforeRender) view.beforeRender();
    const st = store.get();
    FT.ui.tip.hide();
    viewEl.classList.toggle('no-anim', !animate);
    viewEl.classList.toggle('is-entering', animate);
    clearTimeout(enterTimer);
    // анимация входа заканчивается — убираем класс совсем: «залипшая» анимация держит блоки в отдельных слоях, а в них на iPhone едет каретка
    if (animate) enterTimer = setTimeout(() => viewEl.classList.remove('is-entering'), 1400);
    // сохраняем положение внутренних прокруток (лента заметок и т.п.)
    const keep = [...viewEl.querySelectorAll('[data-keep-scroll]')].map((el) => el.scrollTop);
    const anchor = entering ? null : pickAnchor();
    const boxes = entering ? null : FT.v.boxScroll(viewEl);      // положение прокрутки внутри списков и каруселей
    const hs = entering ? null : ui.hscrollState(viewEl);
    const known = entering ? null : new Set([...viewEl.querySelectorAll('.row[data-id]')].map((el) => el.dataset.id));
    viewEl.style.minHeight = '';
    viewEl.innerHTML = view.render(st, { entering });
    viewEl.querySelectorAll('[data-keep-scroll]').forEach((el, i) => { if (keep[i] != null) el.scrollTop = keep[i]; });
    if (view.mount) view.mount(viewEl, { entering });
    ui.segments(viewEl);
    FT.v.fitBoxes(viewEl);
    FT.v.boxRestore(viewEl, boxes);
    ui.hscroll(viewEl, hs);
    markFresh(known);
    if (anchor) { restoreAnchor(anchor); softShrink(anchor.h); }
    document.title = `${view.title} — Hair Finance`;
    markNav();
    syncTopbar();
    syncKbd();
    syncNotice();
  };

  /* ---------- баннер над экраном: «данные не сохраняются» и напоминание про копию ----------
     Сбой записи — важнее всего и виден на любом экране. Напоминание про копию раз в 14 дней — только на Главной:
     в момент показа сразу записываем, когда напоминали, поэтому после перезапуска оно не повторится, а «Позже» просто убирает его. */
  const noticeEl = $('#notice');
  let nudgeActive = false;
  const noticeHtml = (title, text, buttons) => `<div class="gnote gnote--warn">${icon('info')}<span class="gnote__text"><b>${title}</b> ${text}</span>
    <span class="cluster">${buttons.map(([act, label, cls]) => `<button type="button" class="btn btn--sm${cls ? ` ${cls}` : ''}" data-action="${act}">${label}</button>`).join('')}</span></div>`;
  const syncNotice = () => {
    if (!noticeEl) return;
    const st = store.get();
    const now = u.today();
    let html = '';
    const iosTab = /iP(hone|ad|od)/.test(navigator.userAgent) && !navigator.standalone && !(window.matchMedia && matchMedia('(display-mode: standalone)').matches) && !FT.tg.active;
    let a2hsHidden = false;
    try { a2hsHidden = localStorage.getItem('hf:a2hs') === '1' || localStorage.getItem('arkad:a2hs') === '1'; } catch (e) { /* без хранилища — просто покажем */ }
    if (!store.persistent()) {
      html = noticeHtml('Данные не сохраняются.', 'Браузер не даёт записывать на устройство: после закрытия приложения они пропадут. Сохраните копию.', [['set-export', 'Сохранить копию', 'btn--ink']]);
    } else {
      const nudge = FT.sel.backupNudge(st, now);
      if (nudge.pending) store.setSettings({ dataSince: now }, { quiet: true });
      else if (nudge.due && current === 'home' && !nudgeActive) { nudgeActive = true; store.setSettings({ backupNudgeAt: now }, { quiet: true }); }
      if (nudgeActive && current === 'home') {
        html = noticeHtml(nudge.never !== false ? 'Копию данных ещё не делали.' : 'Давно не делали копию.', 'Сохраните её — данные не потеряются, если сменится телефон или очистится кэш Telegram.', [['set-export', 'Сохранить копию', 'btn--ink'], ['backup-later', 'Позже']]);
      }
    }
    if (!html && iosTab && !a2hsHidden && current === 'home') {
      html = noticeHtml('Добавьте Hair Finance на экран «Домой».', 'В Safari iPhone стирает данные сайтов, которыми не пользовались неделю. Кнопка «Поделиться» → «На экран “Домой”» — и данные в безопасности.', [['a2hs-hide', 'Понятно']]);
    }
    if (noticeEl.innerHTML !== html) noticeEl.innerHTML = html;
    noticeEl.hidden = !html;
  };
  ui.on('a2hs-hide', () => { try { localStorage.setItem('hf:a2hs', '1'); } catch (e) { /* не вышло — покажем снова */ } syncNotice(); });
  window.addEventListener('hf:restored', () => ui.toast('Данные вернули из резервной копии на устройстве.', { ms: 7000 }));
  ui.on('backup-later', () => { nudgeActive = false; syncNotice(); });
  document.addEventListener('hf:backup-saved', () => { nudgeActive = false; syncNotice(); });
  window.addEventListener('hf:storage-full', syncNotice);
  window.addEventListener('hf:storage-ok', syncNotice);

  /* переход между разделами: старый экран мягко уходит (0.15 с), таблетка навигации едет,
     новый появляется каскадом. Только opacity/transform — не нагружает телефон. */
  const reduced = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  let routeToken = 0;
  const go = () => {
    const next = routeFromHash();
    const first = !viewEl.firstElementChild;
    const changed = next !== current || first;
    // уходим с экрана — он должен успеть сохранить недописанное (иначе значения из полей пропадали)
    if (changed && !first) { const left = FT.views[current]; if (left && left.leave) left.leave(); }
    if (changed && current !== 'settings' && !first) lastScreen = current;   // с какого экрана пришли в «Настройки» — для сообщения о проблеме
    current = next;
    syncBack();
    if (!changed) return;
    markNav();
    const token = ++routeToken;
    setFabAway(false);
    const swap = () => {
      if (token !== routeToken) return;
      viewEl.classList.remove('is-leaving');
      scroller.scrollTop = 0;
      render({ animate: true, entering: true });
      viewEl.focus({ preventScroll: true });
      syncKbd();   // фокус ушёл с поля на экран — клавиатуры больше нет
    };
    if (first || reduced()) { swap(); return; }
    viewEl.classList.add('is-leaving');
    setTimeout(swap, 150);
  };

  const syncBack = () => {
    if (ui.sheet.isOpen()) return;
    FT.tg.setBack(current !== 'home' ? () => { location.hash = '#/home'; } : null);
  };

  let themeDirty = false;
  const schedule = (state, meta) => {
    if (meta && meta.quiet) return;   // тихое сохранение: экран не трогаем, пока человек печатает
    // тему и цвета Telegram пересчитываем только когда менялись настройки или данные заменили целиком
    if (!meta || meta.settings || meta.replace || meta.reset || meta.restore || meta.reload) themeDirty = true;
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      FT.u.setCurrency(store.get().settings.currency);
      if (themeDirty) { themeDirty = false; FT.theme.apply(); }
      render({ animate: false });
    });
  };

  /* ---------- действия шапки ---------- */
  ui.on('open-add', () => FT.forms.quickAdd());
  // другая версия — другая страница: сначала экран сохраняет недописанное, данные пишутся сразу, без задержки
  /* Переключение версии «перетекает»: передний край капли едет первым и чуть пружинит, задний догоняет —
     и только потом открывается другая страница. При «уменьшении движения» — сразу. */
  let switching = false;
  ui.on('mode-switch', (el) => {
    const to = el.dataset.mode;
    if (switching || to === FT.mode.id()) return;
    switching = true;
    const sw = $('#mode-switch');
    const ids = FT.mode.LIST.map((m) => m.id);
    try { sessionStorage.setItem('hf:keep', '1'); } catch (e) { /* ничего */ }
    sw.classList.remove('to-left', 'to-right');
    sw.classList.add(ids.indexOf(to) > ids.indexOf(FT.mode.id()) ? 'to-right' : 'to-left');
    sw.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === to)));
    placeThumb(sw, to);
    if (FT.tg.haptic) FT.tg.haptic('light');
    const view = FT.views[current];
    if (view && view.leave) view.leave();
    store.flush();
    setTimeout(() => FT.mode.switchTo(to, current), reduced() ? 0 : 420);
  });
  ui.on('toggle-hide', () => store.setSettings({ hideAmounts: !store.get().settings.hideAmounts }));
  let themeBusy = false;
  ui.on('toggle-theme', () => {
    const dark = document.documentElement.dataset.theme === 'dark';
    // Всё делаем СРАЗУ и синхронно: пока идёт «растворение» (View Transition), браузер замораживает
    // отрисовку, и ожидание requestAnimationFrame внутри него вешает страницу на несколько секунд.
    const apply = () => {
      store.setSettings({ theme: dark ? 'light' : 'dark' });
      FT.theme.apply();
      render({ animate: false });
    };
    // новая тема «расходится кругом» от логотипа (View Transitions: на телефоне — iOS 18+ и Chrome; где их нет — переключаем мгновенно)
    if (document.startViewTransition && !reduced()) {
      if (themeBusy) return;   // двойное нажатие во время перехода — не начинаем второй
      themeBusy = true;
      const root = document.documentElement;
      const brand = document.querySelector('.brand');
      const r = brand ? brand.getBoundingClientRect() : { left: 0, top: 0, width: 40, height: 40 };
      const x = r.left + Math.min(r.height, r.width) / 2, y = r.top + r.height / 2;   // центр знака «H» в логотипе
      const reach = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
      const done = () => { root.classList.remove('vt-theme'); themeBusy = false; };
      // стекло — плотное ДО первого снимка (в снимках размытие не рисуется, и то, что под панелью, просвечивало);
      // два кадра — чтобы заливка точно успела отрисоваться. Ждём их до перехода, а не внутри него.
      root.classList.add('vt-theme');
      let started = false;
      const start = () => {
        if (started) return;
        started = true;
        try {
          const t = document.startViewTransition(apply);
          t.ready.then(() => root.animate(
            { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${Math.ceil(reach)}px at ${x}px ${y}px)`] },
            { duration: 520, easing: 'cubic-bezier(.4, 0, .2, 1)', pseudoElement: '::view-transition-new(root)' },
          )).catch(() => { /* переход отменён — тема уже применена */ });
          t.finished.then(done, done);
        } catch (e) { apply(); done(); }
      };
      requestAnimationFrame(() => requestAnimationFrame(start));
      setTimeout(start, 90);   // если кадры не идут (вкладка в фоне) — не ждём их вечно
      return;
    }
    apply();
  });

  /* ---------- экранная клавиатура ----------
     Что делаем, пока открыта клавиатура:
     1) нижняя панель и «+» прячутся (иначе на iOS они «прыгают» при её закрытии);
     2) окно прокрутки и шторка «поднимаются» над клавиатурой (--kb, --vvh из visualViewport) — поле всегда в видимой части;
     3) сфокусированное поле само прокручивается в зону видимости (после появления клавиатуры — она едет ~0,3 с);
     4) документ не двигаем: iOS любит «подкручивать» страницу под поле, из-за чего мигающая линия (каретка) уезжала от текста.
     Класс kbd-open держится ровно пока в фокусе поле: раньше он «залипал», если поле пропадало вместе со шторкой, и панель с «+» исчезали. */
  const TEXTUAL = /^(text|search|email|tel|url|number|password|date|time|datetime-local|month|week|)$/;
  /* Выпадающий список (select) — не поле ввода: экранной клавиатуры у него нет, список выбирается системным окном. Раньше он
     считался «полем», и при выборе прятались нижняя панель и «+», а после закрытия окна они иногда не возвращались. */
  /* Поле с клавиатурой — только настоящее и видимое: поле в закрытой шторке или уже убранное с экрана фокус «держит»,
     но клавиатуры нет — иначе панель с «+» оставалась спрятанной до следующей сверки. */
  const isField = (el) => !!el && ((el.tagName === 'INPUT' && TEXTUAL.test(el.type || '')) || el.tagName === 'TEXTAREA')
    && el.isConnected && el.getClientRects().length > 0;
  const vv = window.visualViewport;
  const rootStyle = document.documentElement.style;
  const keyboardHeight = () => {
    let kb = vv ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0;
    const tg = FT.tg && FT.tg.app;
    if (tg && tg.viewportHeight) kb = Math.max(kb, Math.round(window.innerHeight - tg.viewportHeight));   // Telegram сообщает свою высоту
    return kb > 120 ? kb : 0;                                                                            // меньше — это не клавиатура
  };
  let kbdTimer = 0;
  const syncKbd = () => {
    const open = isField(document.activeElement);
    document.body.classList.toggle('kbd-open', open);
    rootStyle.setProperty('--kb', `${open ? keyboardHeight() : 0}px`);
    rootStyle.setProperty('--vvh', `${vv ? Math.round(vv.height) : window.innerHeight}px`);
    // страховка: пока клавиатура «открыта», раз в секунду сверяемся с реальностью — вдруг поле исчезло молча
    clearInterval(kbdTimer);
    if (open) kbdTimer = setInterval(() => { if (!isField(document.activeElement)) syncKbd(); }, 900);
    else if (window.scrollY) window.scrollTo(0, 0);
  };
  /** Показать поле целиком: прокручиваем ближайший прокручиваемый контейнер (окно шторки или страницу). */
  const reveal = (el) => {
    if (!el || document.activeElement !== el) return;
    const box = el.closest('.sheet__body') || scroller;
    const cr = box.getBoundingClientRect();
    const vTop = vv ? vv.offsetTop : 0, vBot = vv ? vv.offsetTop + vv.height : window.innerHeight;
    const top = Math.max(cr.top, vTop) + 12, bottom = Math.min(cr.bottom, vBot) - 12;
    const r = (el.closest('.field, .setrow') || el).getBoundingClientRect();
    const d = r.bottom > bottom ? r.bottom - bottom : r.top < top ? r.top - top : 0;
    if (d) box.scrollTop += d;
  };
  const revealSoon = (el) => [60, 320, 620].forEach((ms) => setTimeout(() => { syncKbd(); reveal(el); }, ms));
  document.addEventListener('focusin', (e) => { if (isField(e.target)) { syncKbd(); revealSoon(e.target); } });
  document.addEventListener('focusout', () => setTimeout(syncKbd, 120));
  document.addEventListener('pointerdown', () => { if (document.body.classList.contains('kbd-open')) setTimeout(syncKbd, 0); }, { capture: true, passive: true });
  if (vv) {
    let t = 0;
    const onVv = () => { clearTimeout(t); t = setTimeout(() => { syncKbd(); reveal(document.activeElement); }, 40); };
    vv.addEventListener('resize', onVv);
    vv.addEventListener('scroll', () => { if (window.scrollY) window.scrollTo(0, 0); });
  }
  window.addEventListener('scroll', () => { if (window.scrollY) window.scrollTo(0, 0); }, { passive: true });
  window.addEventListener('orientationchange', () => setTimeout(syncKbd, 300));
  /* После поворота экрана iOS (Safari/WebView Telegram) иногда не пересчитывает высоту блоков с переносом строк — текст «слезает».
     Короткий «пинок»: прячем и сразу возвращаем экран — браузер вынужден пересчитать раскладку заново. */
  let relayoutTimer = 0;
  const relayout = () => {
    clearTimeout(relayoutTimer);
    relayoutTimer = setTimeout(() => {
      const v = viewEl;
      const y = scroller.scrollTop;
      v.style.display = 'none';
      void v.offsetHeight;
      v.style.display = '';
      scroller.scrollTop = y;
      placeAll(false);
    }, 250);
  };
  window.addEventListener('orientationchange', relayout);
  window.addEventListener('resize', relayout);
  document.addEventListener('visibilitychange', syncKbd);
  document.addEventListener('hf:sheet-closed', () => setTimeout(syncKbd, 0));
  /* На iPhone у цифровой клавиатуры нет «Готово», а тап по пустому месту сам фокус не снимает — значение «висит»
     в поле и не сохраняется. Снимаем фокус вручную: тап вне поля = «закончил ввод». pointerup не приходит
     при прокрутке, так что прокручивать страницу с открытой клавиатурой по-прежнему можно. */
  document.addEventListener('pointerup', (e) => {
    const a = document.activeElement;
    if (!isField(a)) return;
    if (e.target.closest && e.target.closest('input, textarea, select, label, .field__control, .composer, [contenteditable]')) return;
    a.blur();
  }, { passive: true });

  /* ---------- плавающий «+» ----------
     Прячется, когда страницу листают вниз (чтобы не закрывать текст и кнопки справа), и возвращается при
     прокрутке вверх, у самого верха и в самом низу страницы. */
  let lastY = 0, acc = 0;
  const setFabAway = (v) => { if (document.body.classList.contains('fab-away') !== v) document.body.classList.toggle('fab-away', v); };
  scroller.addEventListener('scroll', () => {
    const y = scroller.scrollTop;
    const d = y - lastY;
    lastY = y;
    if (d * acc < 0) acc = 0;           // направление сменилось — считаем заново
    acc += d;
    const max = scroller.scrollHeight - scroller.clientHeight;
    if (y < 80 || y > max - 24) setFabAway(false);
    else if (acc > 28) setFabAway(true);
    else if (acc < -14) setFabAway(false);
  }, { passive: true });

  /* Нажатие на значок раздела, в котором уже находишься, — прокрутка страницы к началу. */
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[data-route], a.brand');
    if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey) return;
    // повторное нажатие на «Настройки», когда они уже открыты, — обратно на Главную
    if (a.id === 'btn-settings' && current === 'settings') { e.preventDefault(); location.hash = '#/home'; return; }
    const id = a.dataset.route || 'home';
    if (id !== current) return;
    e.preventDefault();
    scroller.scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' });
  });

  /* ---------- отступы под строку состояния и полоску «Домой» ----------
     Значок на экране «Домой» (iPhone): режим «до краёв» включает скрипт в <head>, а в первые мгновения после запуска
     env(safe-area-inset-*) ещё равны нулю. Приложение стартует раньше, шапка вставала под часы и батарею и оставалась
     там до первого касания (iOS не пересчитывает уже посчитанные стили). Поэтому меряем отступы свежим элементом
     несколько раз в первые секунды и при повороте/возврате — и подставляем числами. В Telegram отступы ставит telegram.js. */
  const syncSafeArea = () => {
    if (FT.tg.active || !/viewport-fit=cover/.test(($('#meta-viewport') || {}).content || '')) return;
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;'
      + 'padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
    document.body.appendChild(probe);
    const cs = getComputedStyle(probe);
    const sides = { top: cs.paddingTop, right: cs.paddingRight, bottom: cs.paddingBottom, left: cs.paddingLeft };
    probe.remove();
    const root = document.documentElement.style;
    Object.keys(sides).forEach((k) => { if (root.getPropertyValue(`--safe-${k}`) !== sides[k]) root.setProperty(`--safe-${k}`, sides[k]); });
  };
  const watchSafeArea = () => {
    syncSafeArea();
    [60, 250, 600, 1200, 2500].forEach((ms) => setTimeout(syncSafeArea, ms));
    window.addEventListener('resize', syncSafeArea);
    window.addEventListener('orientationchange', () => setTimeout(syncSafeArea, 300));
    window.addEventListener('pageshow', syncSafeArea);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) syncSafeArea(); });
  };

  /* ---------- старт ---------- */
  const boot = async () => {
    u.setCurrency(store.get().settings.currency);
    try { await FT.tg.boot(); } catch (e) { /* не в Telegram — это нормально */ }
    // приложение всегда открывается на Главной (адрес прошлого раздела остаётся в истории браузера/Telegram и «залипал»);
    // исключение — только что переключили версию Mini ⇄ Pro: тогда остаёмся на том же разделе. Хэш запуска Telegram уже прочитан.
    let keepRoute = false;
    try { keepRoute = sessionStorage.getItem('hf:keep') === '1'; sessionStorage.removeItem('hf:keep'); } catch (e) { /* без sessionStorage — Главная */ }
    if (!keepRoute && routeFromHash() !== 'home') { try { history.replaceState(null, '', `${location.pathname}${location.search}#/home`); } catch (e) { location.hash = '#/home'; } }
    FT.theme.apply();
    watchSafeArea();
    buildChrome();
    store.subscribe(schedule);
    store.subscribe(syncProfile);   // имя в шапке меняется сразу, пока его печатают в Настройках (тихие сохранения экран не перерисовывают)
    window.addEventListener('hashchange', go);
    $('#boot') && $('#boot').remove();
    go();
    scroller.focus({ preventScroll: true });   // на компьютере: стрелки и «пробел» листают сразу
    if (!store.get().settings.onboarded) setTimeout(() => FT.forms.onboarding(), 450);
  };

  FT.app = { render, go: (id) => { location.hash = `#/${id}`; }, syncBack, route: () => current, lastScreen: () => lastScreen };
  /* Не ждём DOMContentLoaded: он наступает только после всех отложенных скриптов, в том числе чужих (счётчик Cloudflare
     на медленной сети тормозил запуск на секунды). app.js стоит в конце <body>, вся разметка выше уже готова. */
  if (document.readyState === 'loading') setTimeout(boot, 0); else boot();
})(window.FT = window.FT || {});
