/* ==========================================================================
   Hair Finance — общие куски экранов: строки операций и платежей, пустые состояния
   ========================================================================== */
(function (FT) {
  'use strict';

  const { esc, money } = FT.u;
  const icon = FT.icon;
  const v = {};
  FT.views = FT.views || {};

  /** Ссылка в тексте на другой раздел — только если он есть в этой версии (в Mini нет Плана, Аналитики, Заметок). */
  v.screenLink = (screen, label) => (FT.mode.has(screen) ? ` <a class="inline-link" href="#/${screen}">${esc(label)}</a>` : '');

  v.empty = ({ icon: ic = 'sprout', title, text, actions = '' }) =>
    `<div class="empty"><span class="empty__icon">${icon(ic)}</span><b>${esc(title)}</b><p>${esc(text)}</p>${actions ? `<div class="cluster" style="justify-content:center">${actions}</div>` : ''}</div>`;

  /** Число у заголовка раздела — маленьким индексом над последней буквой («Мои цели²»). */
  v.count = (n, forms) => (n ? `<sup class="title-count" title="${esc(FT.u.n(n, forms))}"><span class="sr-only">, </span>${n}</sup>` : '');
  /** Человек попросил меньше движения — переключаем без анимации. */
  v.calm = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  /** Таблетка переключателя едет к нажатой кнопке сразу, не дожидаясь перерисовки экрана. */
  v.pressSeg = (btn) => {
    const seg = btn.closest('.segmented');
    if (!seg) return;
    seg.querySelectorAll('[aria-pressed]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    seg.dispatchEvent(new Event('change'));
  };

  /** Строка операции в истории. */
  /** « · за сентябрь» — платёж внесён позже и закрыл просроченный месяц. */
  const forMonth = (t) => (t.forYm && t.forYm !== t.date.slice(0, 7) ? ` · за ${FT.u.monthOnly(t.forYm).toLowerCase()}` : '');

  /** Строка операции. today — если передан и дата операции позже, строка «запланированная»: приглушённая, с датой. */
  v.txRow = (t, st, k, today) => {
    const cats = FT.cats;
    let ic = 'tag', tone = '', title = t.note || cats.name(t.category, st), sub = cats.name(t.category, st), amount, cls = '';
    if (t.type === 'income') {
      ic = 'arrow-in'; tone = 'pos'; title = t.note || cats.name(t.category, st);
      amount = money(t.amount, { sign: true }); cls = 'pos';
    } else if (t.type === 'expense') {
      ic = cats.icon(t.category, st);
      sub = t.obligationId ? `${cats.name(t.category, st)} · обязательство${forMonth(t)}` : cats.name(t.category, st);
      amount = money(-t.amount);
    } else if (t.type === 'save') {
      const g = t.goalId && st.goals.find((x) => x.id === t.goalId);
      ic = g ? 'flag' : 'gem'; tone = 'lime'; title = g ? `На цель «${g.name}»` : 'В накопления'; sub = t.fromOpening ? 'Было отложено до цели · в Сундуке' : g ? 'Цель · накопления' : t.parentId ? 'Себе первым' : (t.note || 'Накопления');
      amount = t.fromOpening ? money(t.amount) : money(-t.amount); cls = 'faint';   // «было отложено» с баланса не уходило
    } else if (t.type === 'unsave') {
      const g = t.goalId && st.goals.find((x) => x.id === t.goalId);
      ic = g ? 'flag' : 'gem'; tone = 'lime'; title = g ? `Из цели «${g.name}»` : 'Из накоплений'; sub = g && t.note ? t.note : 'Накопления';
      amount = money(t.amount, { sign: true }); cls = 'pos';
    } else {
      const d = t.debtId && st.debts.find((x) => x.id === t.debtId);
      ic = 'card'; tone = 'warn'; title = d ? d.name : 'Платёж по долгу'; sub = 'Платёж по долгу' + forMonth(t) + (t.overpay > 0 ? ` · сверх остатка ${money(t.overpay, { decimals: 0 })}` : '') + (t.note ? ` · ${t.note}` : '');
      amount = money(-t.amount);
    }
    const planned = today != null && t.date > today;
    if (planned) sub = `${FT.u.fmtDay(t.date)} · ${sub}`;
    return `<button type="button" class="row${planned ? ' row--planned' : ''}" data-action="open-tx" data-id="${t.id}"${k != null ? ` style="--k:${k}"` : ''}>`
      + `<span class="row__icon${tone ? ` row__icon--${tone}` : ''}">${icon(ic)}</span>`
      + `<span class="row__main"><span class="row__title" style="display:block">${esc(title)}</span><span class="row__sub" style="display:block">${esc(sub)}</span></span>`
      + `<span class="row__side"><span class="row__amount num sensitive ${cls}">${esc(amount)}</span></span></button>`;
  };

  /** Строка ближайшего платежа с кнопкой «Оплатить». */
  v.occRow = (o, st, today) => {
    const cats = FT.cats;
    const when = FT.u.relDays(o.date, today);
    const ic = o.kind === 'debt' ? 'card' : cats.icon(o.category, st);
    const tone = o.overdue ? 'neg' : o.kind === 'debt' ? 'warn' : '';
    const partial = o.remaining < o.amount - 0.005;
    return `<div class="row row--pay">`
      + `<span class="row__icon${tone ? ` row__icon--${tone}` : ''}">${icon(ic)}</span>`
      + `<span class="row__main"><span class="row__title" style="display:block">${esc(o.name)}</span>`
      + `<span class="row__sub ${o.overdue ? 'neg' : ''}" style="display:block">${esc(when)} · ${esc(FT.u.fmtShort(o.date))}${o.kind === 'debt' ? ' · долг' : ''}${o.targetRemaining > o.remaining + 0.5 ? ` · по плану ${esc(money(o.targetRemaining, { decimals: 0 }))}` : ''}</span>`
      + (o.overdue ? `<button type="button" class="link-btn link-btn--sm" data-action="skip-occ" data-kind="${o.kind}" data-id="${o.id}" data-ym="${o.ym}" aria-label="Не платил: ${esc(o.name)}, пропустить платёж">Пропустить</button>` : '')
      + `</span>`
      + `<span class="row__side row__side--pay"><span class="row__amtbox"><span class="row__amount num sensitive" style="display:block">${esc(money(o.remaining, { decimals: 0 }))}</span>${partial ? '<span class="faint" style="font-size:12px;display:block">остаток платежа</span>' : ''}</span>`
      + `<button type="button" class="btn btn--sm" data-action="pay-occ" data-kind="${o.kind}" data-id="${o.id}" data-ym="${o.ym || ''}" aria-label="Оплатить: ${esc(o.name)}">Оплатить</button></span></div>`;
  };

  /* ---------- списки с собственной прокруткой ----------
     Карточка со списком не растёт вместе с данными: видны первые rows строк и краешек следующей, остальное — прокруткой
     внутри списка. Сверху и снизу — мягкое затухание, снизу — «Ещё N». Окно считается по настоящим размерам строк
     (u.boxHeight) и пересчитывается при смене размера экрана. Если строк не больше rows — это обычный список. */
  /** Сенсорный экран (телефон, планшет): вложенная прокрутка списков отключена — список лежит в самой странице. */
  v.touch = () => !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  /* Вложенный список с собственной прокруткой на телефоне давал «просадки кадров»: маска по краям, слушатели touchmove, которым
     нужен JS на каждый сдвиг пальца, и «стыковка» с прокруткой страницы. На сенсорных экранах всё это не нужно: страница
     листается одним жестом, строки вне экрана не рисуются (content-visibility), длинную историю подгружаем кнопкой. */
  v.sbox = (key, count, rows, html, unit = '.row') => (count <= rows || v.touch() ? html
    : `<div class="sbox" data-sbox="${key}" data-rows="${rows}" data-unit="${unit}">`
      + `<div class="sbox__view" tabindex="0" role="region" aria-label="Список, листается">${html}</div>`
      + `<button type="button" class="sbox__more" data-action="sbox-more" tabindex="-1" hidden></button></div>`);

  const viewOf = (box) => box.firstElementChild;
  const paint = (box) => {
    const view = viewOf(box);
    const max = view.scrollHeight - view.clientHeight;
    const more = box.querySelector('.sbox__more');
    const scrolls = box.classList.contains('is-scroll') && max > 2;
    box.classList.toggle('can-up', scrolls && view.scrollTop > 2);
    box.classList.toggle('can-down', scrolls && view.scrollTop < max - 2);
    if (!more) return;
    const n = scrolls && view.scrollTop < max - 2 ? FT.u.boxBelow(box._tops || [], view.scrollTop, view.clientHeight) : 0;
    // вызывается на каждом шаге прокрутки: кнопку трогаем, только когда число изменилось —
    // иначе браузер пересчитывал страницу в каждом кадре и список «подтормаживал» (особенно на телефоне)
    if (more._n === n) return;
    more._n = n;
    more.hidden = n === 0;
    if (n) more.innerHTML = `Ещё ${n}${icon('chev-d', { size: 14 })}`;
  };
  const fit = (box) => {
    const view = viewOf(box);
    if (!view._hand) { view._hand = true; view.addEventListener('touchmove', onTouchMove, { passive: false }); view.addEventListener('wheel', onWheel, { passive: false }); }
    view.style.maxHeight = 'none';
    const units = [...view.querySelectorAll(box.dataset.unit || '.row')];
    const tops = units.map((el) => el.offsetTop);
    const h = FT.u.boxHeight(tops, units.map((el) => el.offsetHeight), +box.dataset.rows || 5, Math.max(260, window.innerHeight * 0.68));
    box._tops = tops;
    box.classList.toggle('is-scroll', h != null);
    view.style.maxHeight = h != null ? `${h}px` : '';
    paint(box);
  };
  /** Подогнать окна всех списков внутри root (после отрисовки, смены размера, загрузки шрифтов). */
  v.fitBoxes = (root = document) => root.querySelectorAll('.sbox').forEach(fit);
  /** Положение прокрутки внутри списков — чтобы перерисовка не бросала их наверх. */
  v.boxScroll = (root = document) => {
    const m = {};
    root.querySelectorAll('.sbox[data-sbox]').forEach((b) => { m[b.dataset.sbox] = viewOf(b).scrollTop; });
    return m;
  };
  const skip = new Set();
  /** Список начали листать «с нуля» (сменили фильтр) — положение запоминать не надо. */
  v.boxReset = (...keys) => keys.forEach((k) => skip.add(k));
  v.boxRestore = (root, m) => {
    root.querySelectorAll('.sbox[data-sbox]').forEach((b) => {
      const k = b.dataset.sbox;
      if (!skip.has(k) && m && m[k]) { viewOf(b).scrollTop = m[k]; paint(b); }
    });
    skip.clear();
  };
  document.addEventListener('scroll', (e) => {
    const t = e.target;
    if (t && t.classList && t.classList.contains('sbox__view')) paint(t.parentElement);
  }, { capture: true, passive: true });
  let fitTimer = 0;
  window.addEventListener('resize', () => { clearTimeout(fitTimer); fitTimer = setTimeout(() => v.fitBoxes(), 120); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => v.fitBoxes());
  /* Плавная докрутка вручную, а не CSS smooth: в Safari / WebView-Telegram smooth-прокрутка внутри контейнера
     иногда «замирает» на полпути до следующего касания — список оставался приподнятым. */
  const tween = (el, to, ms = 340) => {
    const from = el.scrollTop;
    if (Math.abs(to - from) < 2 || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) { el.scrollTop = to; return; }
    const t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / ms);
      el.scrollTop = from + (to - from) * (1 - Math.pow(1 - k, 3));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  FT.ui.on('sbox-more', (el) => {
    const view = viewOf(el.parentElement);
    tween(view, Math.min(view.scrollHeight - view.clientHeight, view.scrollTop + view.clientHeight * 0.85));
  });

  /* ---------- «стыковка» прокрутки списка и страницы ----------
     Список листается внутри карточки. Но как только он дошёл до края, палец (колесо мыши) продолжает листать САМУ СТРАНИЦУ —
     без отрыва пальца и повторного жеста, в обе стороны. Браузеры передают прокрутку наружу только в начале жеста, поэтому
     на краю мы подхватываем её сами (с «инерцией» после отпускания пальца). */
  const outer = document.getElementById('scroller');
  const canScroll = (view, dy) => (dy > 0 ? view.scrollTop > 0.5 : view.scrollTop < view.scrollHeight - view.clientHeight - 0.5);   // dy > 0: контент едет вниз
  let fling = 0;
  const stopFling = () => { cancelAnimationFrame(fling); fling = 0; };
  const startFling = (v0) => {
    stopFling();
    let v = Math.max(-4, Math.min(4, v0));   // не быстрее ~4 px/мс: длинный «пролёт» пугает
    let last = performance.now();
    const step = (now) => {
      const dt = Math.min(48, now - last); last = now;
      outer.scrollTop -= v * dt;
      v *= Math.pow(0.94, dt / 16);
      if (Math.abs(v) > 0.03) fling = requestAnimationFrame(step); else fling = 0;
    };
    fling = requestAnimationFrame(step);
  };
  let touch = null;
  document.addEventListener('touchstart', (e) => {
    stopFling();
    const view = e.target.closest && e.target.closest('.sbox__view');
    touch = view && e.touches.length === 1 ? { view, y: e.touches[0].clientY, t: e.timeStamp, v: 0, handed: false } : null;
  }, { passive: true });
  /* Слушатели touchmove/wheel с preventDefault вешаем только на сами списки (в fit): неактивный слушатель на документе
     заставлял бы браузер ждать JS при каждом жесте по всей странице. */
  const onTouchMove = (e) => {
    if (!touch || touch.view !== e.currentTarget) return;
    const y = e.touches[0].clientY, dy = y - touch.y, dt = Math.max(1, e.timeStamp - touch.t);
    touch.y = y; touch.t = e.timeStamp;
    touch.v = 0.75 * touch.v + 0.25 * (dy / dt);
    if (dy === 0 || canScroll(touch.view, dy)) { touch.handed = false; return; }     // список ещё может листаться сам
    touch.handed = true;
    if (e.cancelable) e.preventDefault();
    outer.scrollTop -= dy;
  };
  const onWheel = (e) => {
    if (e.ctrlKey) return;
    const view = e.currentTarget;
    const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    if (canScroll(view, -delta)) return;
    e.preventDefault();
    outer.scrollTop += delta;
  };
  const endTouch = () => { if (touch && touch.handed && Math.abs(touch.v) > 0.2) startFling(touch.v); touch = null; };
  document.addEventListener('touchend', endTouch, { passive: true });
  document.addEventListener('touchcancel', endTouch, { passive: true });

  /** Строка ожидаемого дохода (день выплаты) с кнопкой «Записать». */
  v.incomeRow = (e, today) => {
    const ago = FT.u.diffDays(e.date, today);
    const when = e.missed ? (ago === 1 ? 'ждали вчера' : `ждали ${ago} ${FT.u.plural(ago, ['день', 'дня', 'дней'])} назад`) : FT.u.relDays(e.date, today);
    return `<div class="row row--pay">`
      + `<span class="row__icon row__icon--pos">${icon('arrow-in')}</span>`
      + `<span class="row__main"><span class="row__title" style="display:block">${esc(e.title)}</span>`
      + `<span class="row__sub ${e.missed ? 'warn' : ''}" style="display:block">${esc(when)} · ${esc(FT.u.fmtShort(e.date))} · доход</span></span>`
      + `<span class="row__side row__side--pay"><span class="row__amtbox"><span class="row__amount num sensitive pos" style="display:block">+${esc(money(e.remaining, { decimals: 0 }))}</span></span>`
      + `<button type="button" class="btn btn--sm" data-action="income-event" data-id="${e.date}" aria-label="Записать доход: ${esc(e.title)}">Записать</button></span></div>`;
  };

  v.signed = (n) => (n > 0 ? 'pos' : n < 0 ? 'neg' : '');

  FT.v = v;

  /* общие действия строк */
  FT.ui.on('open-tx', (el) => FT.forms.tx(el.dataset.id));
  FT.ui.on('pay-occ', (el) => (el.dataset.kind === 'debt' ? FT.forms.payDebt(el.dataset.id, el.dataset.ym) : FT.forms.payObligation(el.dataset.id, el.dataset.ym)));
  FT.ui.on('skip-occ', (el) => {
    const { kind, id, ym } = el.dataset;
    const name = (kind === 'debt' ? FT.store.get().debts : FT.store.get().obligations).find((x) => x.id === id);
    FT.ui.undoable(`Пропущено: ${name ? name.name : 'платёж'}, ${FT.u.monthOnly(ym).toLowerCase()}`, () => FT.store.skipOccurrence({ kind, id, ym }));
  });
})(window.FT = window.FT || {});
