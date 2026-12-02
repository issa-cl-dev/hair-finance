/* ==========================================================================
   Hair Finance — экран «Планы»: ближайшие покупки по категориям.
   Наверху — сколько всего и что из этого по карману сейчас; ниже — список по категориям.
   Расчёты — js/plans.js, формы — js/planforms.js.
   ========================================================================== */
(function (FT) {
  'use strict';

  const { esc, money, today: todayFn } = FT.u;
  const { plans: P, cats, icon, fx, v, ui, store } = FT;
  const st = () => store.get();
  const plansView = { title: 'Планы' };
  const local = { filter: 'all', cat: 'all', anim: '' };
  const num = (n) => esc(money(n, { decimals: 0 }));
  const rerender = () => FT.app.render({ animate: false });
  const FILTERS = [['all', 'Все'], ['now', 'Этот месяц'], ['bought', 'Куплено']];

  /* ---------- верхняя карточка: сумма, бюджет, что по карману ---------- */
  const budgetText = (b) => (b.manual
    ? `Свой бюджет: ${num(b.amount)} в месяц, осталось ${num(b.left)}`
    : `Свободно до ${esc(FT.u.fmtDay(b.until))}: ${num(b.left)}`);

  const topCard = (s, now) => {
    const sm = P.summary(s, now);
    const fit = sm.fit;
    const share = sm.total > 0 ? Math.min(1, fit.fitSum / sm.total) : 0;
    let state = 'Укажите цены — посчитаю, что по карману';
    if (sm.total > 0) {
      if (share >= 0.9999) state = 'Всё по карману уже сейчас';
      else if (fit.fitCount) state = `По карману сейчас ${fit.fitCount} из ${sm.count - sm.unpriced} на ${num(fit.fitSum)}`;
      else state = 'Пока не по карману — дождитесь дохода';
    }
    const countText = sm.count ? FT.u.n(sm.count, ['покупка', 'покупки', 'покупок']) : 'Список пуст';
    return `<section class="card t-psum" style="--i:1" aria-labelledby="h-psum">
      <div class="ghero">
        <div class="ghero__main">
          <h2 class="card__title" id="h-psum">${icon('list')}Ближайшие покупки</h2>
          ${fx.hero(sm.total, { key: 'plans-total', size: 'xl' })}
          <p class="label">${countText}${sm.unpriced ? ` · без цены: ${sm.unpriced}` : ''}</p>
          <div class="psum__fit">
            <span class="bar${share >= 0.9999 ? ' bar--pos' : ''}" style="--p:${share.toFixed(3)}" role="img" aria-label="По карману ${Math.round(share * 100)}%"><span class="bar__fill"></span></span>
            <span class="psum__state">${state}</span>
          </div>
        </div>
        <div class="ghero__side">
          <div class="facts">
            <div class="well well--dim"><span class="label">В этом месяце</span><b class="num sensitive">${sm.nowCount ? num(sm.nowTotal) : '—'}</b><small class="faint block">${sm.nowCount ? FT.u.n(sm.nowCount, ['покупка', 'покупки', 'покупок']) : 'ничего не запланировано'}</small></div>
            <div class="well well--dim"><span class="label">Уже куплено</span><b class="num sensitive">${sm.boughtCount ? num(sm.boughtSum) : '—'}</b><small class="faint block">${sm.boughtCount ? 'в этом месяце' : 'в этом месяце пока ничего'}</small></div>
          </div>
          <div class="psum__budget">
            <span class="muted">${budgetText(fit.budget)}</span>
            <button type="button" class="link-btn" data-action="plans-budget">${icon('pencil', { size: 14 })}${fit.budget.manual ? 'Изменить бюджет' : 'Задать свой бюджет'}</button>
          </div>
        </div>
      </div>
    </section>`;
  };

  /* ---------- строки списка ---------- */
  const STATUS = { fits: 'по карману', later: 'после дохода', noprice: 'без цены' };

  const planRow = (p, s, now, fit, k) => {
    if (p.status === 'bought') {
      const c = cats.get(p.category, s);
      const diff = p.price > 0 && Math.abs(p.price - p.spent) >= 1;
      return `<button type="button" class="row pdone" data-action="plan-open" data-id="${p.id}" style="--k:${k}">
        <span class="row__icon row__icon--pos">${icon('check')}</span>
        <span class="row__main"><span class="row__title">${esc(p.name)}</span><span class="row__sub">${esc(c.name)} · куплено ${esc(p.doneAt ? FT.u.fmtShort(p.doneAt) : '')}</span></span>
        <span class="row__side"><span class="row__amount num sensitive">${num(p.spent)}</span>${diff ? `<span class="pdone__plan num sensitive">план ${num(p.price)}</span>` : ''}</span>
      </button>`;
    }
    const w = P.when(p, now);
    const status = fit.status[p.id] || 'noprice';
    const sub = [p.important ? 'важно' : '', w.label, STATUS[status]].filter(Boolean).join(' · ');
    return `<div class="prow" style="--k:${k}">
      <button type="button" class="row prow__main prow--${status}" data-action="plan-open" data-id="${p.id}">
        <span class="prow__dot" aria-hidden="true"></span>
        <span class="row__main"><span class="row__title" style="display:block">${esc(p.name)}</span><span class="row__sub" style="display:block">${esc(sub)}</span></span>
        <span class="row__side"><span class="row__amount num sensitive">${p.price > 0 ? num(p.price) : '—'}</span></span>
      </button>
      <button type="button" class="prow__buy" data-action="plan-buy" data-id="${p.id}" aria-label="Куплено: ${esc(p.name)}">${icon('check')}</button>
    </div>`;
  };

  const groupBlock = (g, s, now, fit, counter) => `<div class="day-label"><span>${esc(cats.name(g.category, s))} · ${g.items.length}</span>${g.total > 0 ? `<span class="num sensitive">${num(g.total)}</span>` : ''}</div>
      <div class="list">${g.items.map((p) => planRow(p, s, now, fit, Math.min(counter.k++, 8))).join('')}</div>`;

  /* ---------- карточка со списком ---------- */
  const intro = () => `<div class="empty">
      <span class="empty__icon">${icon('list')}</span><b>Запишите, что собираетесь купить</b>
      <p>Небольшие покупки ближайших месяцев — с ценой и сроком. Hair Finance покажет, что по карману уже сейчас, а что — после дохода.</p>
      <div class="cluster" style="justify-content:center"><button class="btn btn--sm btn--ink" data-action="plan-new">${icon('plus')}Добавить покупку</button></div>
      <div class="chips" style="justify-content:center;margin-top:6px">${P.EXAMPLES.map((e) => `<button type="button" class="chip--btn" data-action="plan-preset" data-name="${esc(e.name)}" data-price="${e.price}" data-category="${e.category}">${esc(e.name)}</button>`).join('')}</div>
    </div>`;

  const listCard = (s, now) => {
    const cur = FT.u.ym(now);
    const fit = P.fit(s, now);
    const active = P.active(s);
    const bought = P.bought(s);
    const inNow = active.filter((p) => P.when(p, now).key === 'now');
    const cnt = { all: active.length, now: inNow.length, bought: bought.length };
    const base = local.filter === 'bought' ? bought : local.filter === 'now' ? inNow : active;
    const catIds = [...new Set(base.map((p) => p.category))];
    if (local.cat !== 'all' && !catIds.includes(local.cat)) local.cat = 'all';
    const list = base.filter((p) => local.cat === 'all' || p.category === local.cat);

    const seg = `<div class="segmented" data-seg="plans-filter" role="group" aria-label="Что показать">${FILTERS.map(([k, l]) => `<button type="button" data-action="plans-filter" data-f="${k}" aria-pressed="${local.filter === k}">${l}<span class="seg-count">${cnt[k]}</span></button>`).join('')}</div>`;
    const chips = catIds.length > 1 ? `<div class="chips chips--scroll" data-hs="plans" role="group" aria-label="Категории" style="margin-top:14px">
        <button type="button" class="chip--btn" data-action="plans-cat" data-c="all" aria-pressed="${local.cat === 'all'}">Все</button>
        ${catIds.map((id) => `<button type="button" class="chip--btn" data-action="plans-cat" data-c="${esc(id)}" aria-pressed="${local.cat === id}">${icon(cats.icon(id, s), { size: 16 })}${esc(cats.name(id, s))}</button>`).join('')}
      </div>` : '';

    let body;
    const counter = { k: 0 };
    if (!active.length && !bought.length) body = intro();
    else if (!list.length) {
      body = v.empty({
        icon: local.filter === 'bought' ? 'check' : 'list',
        title: local.filter === 'bought' ? 'Купленного пока нет' : local.filter === 'now' ? `На ${FT.u.monthIn(cur)} ничего не запланировано` : 'Здесь пусто',
        text: local.filter === 'bought' ? 'Нажмите ✓ у покупки, когда купите, — она переедет сюда, а расход запишется сам.' : 'Добавьте покупку кнопкой «Добавить» вверху.',
      });
    } else if (local.filter === 'bought') body = `<div class="list">${list.map((p) => planRow(p, s, now, fit, Math.min(counter.k++, 8))).join('')}</div>`;
    else body = P.groups(s, now, list).map((g) => groupBlock(g, s, now, fit, counter)).join('');

    const anim = local.anim;
    local.anim = '';

    return `<section class="card t-plist" style="--i:2" aria-labelledby="h-plist">
      <div class="card__head"><h2 class="card__title" id="h-plist">Мои планы${v.count(active.length, ['покупка', 'покупки', 'покупок'])}</h2></div>
      ${active.length || bought.length ? `<div class="flow-tools plan-tools">${seg}</div>${chips}` : ''}
      <div class="plan-body${anim ? ` plan-body--in-${anim}` : ''}">${list.length > 6 ? v.sbox('plans', list.length, 6, body) : body}</div>
    </section>`;
  };

  /* ---------- экран ---------- */
  plansView.render = (s) => {
    const now = todayFn();
    return `<div class="page plans">
      <header class="page-head page-head--row" style="--i:0"><h1 class="page-title">Планы</h1>
        <p class="page-sub">Небольшие покупки, которые вас ждут: по категориям, с ценой и сроком. Видно, что по карману уже сейчас.</p>
        <button class="btn btn--ink head-add" data-action="plan-new" aria-label="Добавить покупку">${icon('plus')}Добавить</button></header>
      ${topCard(s, now)}
      ${listCard(s, now)}
    </div>`;
  };
  plansView.mount = (root, ctx) => fx.run(root, { fromZero: ctx.entering });

  /* ---------- подробности покупки ---------- */
  plansView.open = (id) => {
    const s = st();
    const p = s.plans.find((x) => x.id === id);
    if (!p) return;
    const now = todayFn();
    const c = cats.get(p.category, s);
    if (p.status === 'bought') {
      ui.sheet.open({
        title: p.name,
        body: `<div class="stack">
          <div class="tx-hero"><b class="num sensitive">${num(p.spent)}</b><span class="pill pill--pos">${icon('check')}Куплено ${esc(p.doneAt ? FT.u.fmtDay(p.doneAt) : '')}</span></div>
          <div class="well well--dim"><div class="kv"><span>Категория</span><b>${esc(c.name)}</b></div>${p.price > 0 ? `<div class="kv"><span>Планировали</span><b class="num sensitive">${num(p.price)}</b></div>` : ''}<div class="kv"><span>Расход в истории</span><b>${p.txId ? 'записан' : 'не записывали'}</b></div></div>
        </div>`,
        footer: `<button class="btn btn--block btn--ghost" data-action="plan-reopen" data-id="${p.id}">${icon('repeat')}Вернуть в планы</button>`,
      });
      return;
    }
    const fit = P.fit(s, now);
    const status = fit.status[p.id];
    const w = P.when(p, now);
    const note = status === 'fits' ? 'По карману уже сейчас — бюджет это выдержит.'
      : status === 'later' ? `Пока не по карману: свободно ${num(fit.budget.left)}, а покупки раньше в очереди забирают часть. Станет свободнее после дохода.`
        : 'Укажите цену — посчитаю, по карману ли это сейчас.';
    ui.sheet.open({
      title: p.name,
      body: `<div class="stack">
        <div class="tx-hero"><b class="num sensitive">${p.price > 0 ? num(p.price) : 'Цена не указана'}</b>${p.important ? `<span class="pill pill--warn">${icon('flame')}Важно</span>` : ''}</div>
        <div class="well well--dim">
          <div class="kv"><span>Категория</span><b>${esc(c.name)}</b></div>
          <div class="kv"><span>Когда</span><b>${esc(w.label)}</b></div>
          ${p.note ? `<div class="kv"><span>Заметка</span><b>${esc(p.note)}</b></div>` : ''}
        </div>
        <p class="gnote${status === 'later' ? ' gnote--warn' : ''}">${icon(status === 'fits' ? 'check' : 'info')}<span>${note}</span></p>
        <button type="button" class="link-btn" style="justify-self:start" data-action="plan-star" data-id="${p.id}">${icon('flame')}${p.important ? 'Снять «важно»' : 'Отметить как важное'}</button>
      </div>`,
      footer: `<button class="btn btn--block btn--ink" data-action="plan-buy" data-id="${p.id}">${icon('check')}Куплено</button><button class="btn btn--block btn--ghost" data-action="plan-edit" data-id="${p.id}">${icon('pencil')}Изменить</button>`,
    });
  };

  /* ---------- действия ---------- */
  ui.on('plan-open', (el) => plansView.open(el.dataset.id));
  /* Смена фильтра или категории: таблетка едет сразу, список чуть сдвигается и въезжает новый. */
  let slideToken = 0;
  const pressChip = (btn) => {
    btn.parentElement.querySelectorAll('[aria-pressed]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
  };
  const slideSwitch = (el, from, to, apply) => {
    apply();
    v.boxReset('plans');
    const card = el.closest('.t-plist');
    const body = card && card.querySelector('.plan-body');
    if (!body || v.calm() || from === to) { rerender(); return; }
    const dir = to > from ? 'r' : 'l';
    if (el.closest('.segmented')) v.pressSeg(el);
    else pressChip(el);
    body.classList.add(`plan-body--out-${dir}`);
    const t = ++slideToken;
    setTimeout(() => { if (t !== slideToken) return; local.anim = dir; rerender(); }, 110);
  };
  const tabIdx = (el, sel) => [...el.parentElement.querySelectorAll(sel)].indexOf(el);
  ui.on('plans-filter', (el) => {
    if (el.dataset.f === local.filter) return;
    const from = tabIdx(el.closest('.segmented').querySelector('[aria-pressed="true"]') || el, '[data-f]');
    slideSwitch(el, from, tabIdx(el, '[data-f]'), () => { local.filter = el.dataset.f; local.cat = 'all'; });
  });
  ui.on('plans-cat', (el) => {
    if (el.dataset.c === local.cat) return;
    const from = tabIdx(el.parentElement.querySelector('[aria-pressed="true"]') || el, '[data-c]');
    slideSwitch(el, from, tabIdx(el, '[data-c]'), () => { local.cat = el.dataset.c; });
  });

  FT.views.plans = plansView;
})(window.FT = window.FT || {});
