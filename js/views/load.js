/* ==========================================================================
   Hair Finance — Финансовая нагрузка
   Сводка (какую долю дохода забирают платежи) · Долги · Обязательства.
   Всё заполняется вручную, с категориями; тап по строке — подробности.
   ========================================================================== */
(function (FT) {
  'use strict';

  const { esc, money, today: todayFn, round2 } = FT.u;
  const { sel: S, plan: P, cats, icon, charts: C, fx, v, ui, store } = FT;
  const st = () => store.get();
  const load = { title: 'Нагрузка' };
  const local = { debtCat: 'all', obCat: 'all', closed: false };

  const rerender = () => FT.app.render({ animate: false });
  const num = (n) => esc(money(n, { decimals: 0 }));

  /* ---------- сводка ---------- */
  const summary = (s, now) => {
    const dt = S.debtTotals(s);
    const obs = S.obligationsMonthly(s);
    /* Долги — по выбранному темпу плана выхода («Минимум» или «По Аркаду»), а не всегда по минимуму: выбрали платить больше — здесь больше. */
    const debtPay = dt.count ? Math.max(dt.minSum, P.budget(s, now)) : 0;
    const byPlan = debtPay > dt.minSum + 0.5;
    const total = round2(obs + debtPay);
    const income = S.baselineIncome(s, now);
    const ratio = income > 0 ? total / income : null;
    const left = income > 0 ? Math.max(0, income - total) : 0;
    const zone = ratio == null ? null : ratio <= 0.3 ? { t: 'Спокойная зона', c: 'pos' } : ratio <= 0.5 ? { t: 'Тесновато', c: 'warn' } : { t: 'Опасная зона', c: 'neg' };
    const subs = s.obligations.filter((o) => o.active && o.category === 'subs');
    const subsYear = subs.reduce((a, o) => a + S.obMonthly(o) * 12, 0);
    return `<section class="card t-sum" style="--i:1" aria-labelledby="h-sum">
      <div class="sum-grid">
        <div>
          <h2 class="card__title" id="h-sum" style="margin-bottom:14px">Платежи в месяц</h2>
          ${fx.hero(total, { key: 'load-total', size: 'lg' })}
          <p class="label" style="margin-top:18px">${ratio == null
    ? 'Укажите доход в настройках — покажу, какую его долю забирают платежи.'
    : `<b class="num" style="color:var(--text);font-weight:500">${Math.round(ratio * 100)}%</b> от дохода (${num(income)} в месяц)`}</p>
          ${zone ? `<span class="pill pill--${zone.c}" style="margin-top:12px">${icon(zone.c === 'pos' ? 'check' : 'alert')}${zone.t}</span>` : ''}
        </div>
        <div class="sum-side">
          ${C.donut([
            { label: byPlan ? 'Долги по плану' : 'Долги', value: debtPay, color: 'var(--d2)' },
            { label: 'Обязательства', value: obs, color: 'var(--d1)' },
            { label: 'Остаётся от дохода', value: left, color: 'var(--d3)' },
          ], { center: money(total, { decimals: 0 }), sub: income > 0 ? `${Math.round(ratio * 100)}% дохода` : 'платежи в месяц', label: 'Из чего состоят платежи' })}
          ${FT.mode.isMinimum() ? '' : `<div class="facts">
            <div class="well well--dim"><span class="label">Проценты по долгам</span><b class="num sensitive">${num(dt.monthlyInterest)}<small class="faint"> в месяц</small></b></div>
            <div class="well well--dim"><span class="label">Подписки</span><b class="num sensitive">${num(subsYear)}<small class="faint"> в год</small></b></div>
          </div>`}
        </div>
      </div>
    </section>`;
  };

  /* ---------- долги ---------- */
  const catChips = (items, kind, current, action, totalFn) => {
    const ids = [...new Set(items.map((x) => x.category))];
    if (ids.length < 2 || FT.mode.isMinimum()) return '';   // в Mini — без фильтра по категориям: список и так короткий
    return `<div class="chips chips--scroll" data-hs="${kind}" role="group" aria-label="Категории">
      <button type="button" class="chip--btn" data-action="${action}" data-c="all" aria-pressed="${current === 'all'}">Все</button>
      ${ids.map((id) => `<button type="button" class="chip--btn" data-action="${action}" data-c="${esc(id)}" aria-pressed="${current === id}">${icon(cats.icon(id, st()), { size: 16 })}${esc(cats.name(id, st()))}<span class="num faint" style="margin-left:2px">${totalFn(id)}</span></button>`).join('')}
    </div>`;
  };

  /** Платёж в месяц: минимальный, а если выбран темп выше минимума — «по плану X (минимум Y)». */
  const payText = (d, target) => {
    if (!(d.minPayment > 0) && !(target > 0)) return 'без графика';
    const plan = target > d.minPayment + 0.5;
    return plan ? `по плану ${money(target, { decimals: 0 })}/мес${d.minPayment > 0 ? ` (минимум ${money(d.minPayment, { decimals: 0 })})` : ''}` : `${money(d.minPayment, { decimals: 0 })}/мес`;
  };
  const debtRow = (d, now, targets) => {
    const paid = d.principal > 0 ? 1 - d.balance / d.principal : 0;
    const meta = [d.creditor, d.rate > 0 ? `${String(d.rate).replace('.', ',')}%` : '', `${payText(d, targets.get(d.id))}${d.minPayment > 0 && d.dueDay ? `, ${d.dueDay}-го` : ''}`].filter(Boolean).join(' · ');
    return `<button type="button" class="row debt-row" data-action="debt-open" data-id="${d.id}">
      <span class="row__icon row__icon--warn">${icon(cats.icon(d.category, st()))}</span>
      <span class="row__main"><span class="row__title" style="display:block">${esc(d.name)}</span><span class="row__sub" style="display:block">${esc(meta)}</span>
        <span class="bar bar--sm" style="--p:${Math.max(0, Math.min(1, paid)).toFixed(3)};margin-top:8px"><span class="bar__fill"></span></span></span>
      <span class="row__side"><span class="row__amount num sensitive" style="display:block">${num(d.balance)}</span><span class="faint" style="font-size:12px">${Math.round(paid * 100)}% погашено</span></span>
    </button>`;
  };

  const debtsCard = (s, now) => {
    const act = S.activeDebts(s);
    const closed = S.closedDebts(s);
    const dt = S.debtTotals(s);
    const list = act.filter((d) => local.debtCat === 'all' || d.category === local.debtCat).sort((a, b) => b.balance - a.balance);
    const targets = P.targets(s, now);
    return `<section class="card t-debts" style="--i:2" aria-labelledby="h-debts">
      <div class="card__head"><div><h2 class="card__title" id="h-debts">Долги</h2><span class="card__sub num sensitive">${act.length ? `${num(dt.total)} · ${FT.u.n(act.length, ['долг', 'долга', 'долгов'])}` : 'Пока без долгов'}</span></div>
        <button class="btn btn--sm btn--ink" data-action="qa-debt">${icon('plus')}Добавить</button></div>
      ${catChips(act, 'debt', local.debtCat, 'load-debt-cat', (id) => num(act.filter((d) => d.category === id).reduce((a, d) => a + d.balance, 0)))}
      <div style="margin-top:${act.length > 1 ? 14 : 0}px">${list.length
    ? v.sbox('debts', list.length, 5, `<div class="list">${list.map((d) => debtRow(d, now, targets)).join('')}</div>`)
    : `<div class="list">${v.empty({ icon: closed.length ? 'check' : 'sprout', title: closed.length ? 'Все долги закрыты' : 'Долги не добавлены', text: closed.length ? 'Это огромная работа — и она сделана.' : 'Запишите всё, что должны: банку, магазину, другу. Когда долги на виду, их проще победить.', actions: closed.length ? '' : `<button class="btn btn--sm btn--lime" data-action="qa-debt">${icon('plus')}Добавить долг</button>` })}</div>`}
      </div>
      ${closed.length ? `<button class="link-btn" style="margin-top:12px" data-action="toggle-closed" aria-expanded="${local.closed}">${icon(local.closed ? 'chev-u' : 'chev-d')}Закрытые долги (${closed.length})</button>
        ${local.closed ? `<div style="margin-top:8px">${v.sbox('closed', closed.length, 4, `<div class="list">${closed.map((d) => `<button type="button" class="row" data-action="debt-open" data-id="${d.id}"><span class="row__icon row__icon--pos">${icon('check')}</span><span class="row__main"><span class="row__title" style="display:block">${esc(d.name)}</span><span class="row__sub" style="display:block">Погашен</span></span><span class="row__side"><span class="row__amount num faint">${num(d.principal)}</span></span></button>`).join('')}</div>`)}</div>` : ''}` : ''}
    </section>`;
  };

  /* ---------- обязательства ---------- */
  /** occ — первое вхождение этого обязательства из общего списка S.occurrences (считается один раз на весь экран). */
  const obStatus = (o, occ, now) => {
    if (!o.active) return { t: 'Выключено', c: '' };
    if (!occ) return { t: 'Ждёт следующего срока', c: '' };
    if (occ.skipped) return { t: 'Пропущено', c: '' };
    if (occ.partial) return { t: `Осталось ${money(occ.remaining, { decimals: 0 })}`, c: occ.overdue ? 'neg' : 'warn' };
    if (occ.paid) return { t: 'Оплачено', c: 'pos' };
    if (occ.overdue) return { t: FT.u.relDays(occ.date, now), c: 'neg' };
    return { t: FT.u.relDays(occ.date, now), c: occ.date <= FT.u.addDays(now, 3) ? 'warn' : '' };
  };

  const obWhen = (o) => (o.period === 'yearly'
    ? `${o.dueDay} ${['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'][(o.dueMonth || 1) - 1]}, раз в год`
    : `${o.dueDay}-го числа, каждый месяц`);

  const obRow = (o, s, now, firstOcc) => {
    const stt = obStatus(o, firstOcc.get(o.id), now);
    return `<button type="button" class="row${o.active ? '' : ' is-off'}" data-action="ob-open" data-id="${o.id}">
      <span class="row__icon">${icon(cats.icon(o.category, s))}</span>
      <span class="row__main"><span class="row__title" style="display:block">${esc(o.name)}</span><span class="row__sub" style="display:block">${esc(obWhen(o))}</span></span>
      <span class="row__side"><span class="row__amount num sensitive" style="display:block">${num(o.amount)}</span><span class="pill ${stt.c ? `pill--${stt.c}` : ''}" style="margin-top:4px;height:22px;font-size:12px">${esc(stt.t)}</span></span>
    </button>`;
  };

  const obsCard = (s, now) => {
    const list = s.obligations.filter((o) => local.obCat === 'all' || o.category === local.obCat)
      .sort((a, b) => (b.active - a.active) || (a.dueDay - b.dueDay));
    const monthly = S.obligationsMonthly(s);
    const firstOcc = new Map();
    S.occurrences(s, now).forEach((x) => { if (x.kind === 'obligation' && !firstOcc.has(x.id)) firstOcc.set(x.id, x); });
    return `<section class="card t-obs" style="--i:3" aria-labelledby="h-obs">
      <div class="card__head"><div><h2 class="card__title" id="h-obs">Обязательства</h2><span class="card__sub num sensitive">${s.obligations.length ? `${num(monthly)} в месяц · ${num(monthly * 12)} в год` : 'Аренда, связь, подписки…'}</span></div>
        <button class="btn btn--sm btn--ink" data-action="qa-ob">${icon('plus')}Добавить</button></div>
      ${catChips(s.obligations, 'obligation', local.obCat, 'load-ob-cat', (id) => num(s.obligations.filter((o) => o.category === id && o.active).reduce((a, o) => a + S.obMonthly(o), 0)))}
      <div style="margin-top:${s.obligations.length > 1 ? 14 : 0}px">${list.length
    ? v.sbox('obs', list.length, 5, `<div class="list">${list.map((o) => obRow(o, s, now, firstOcc)).join('')}</div>`)
    : `<div class="list">${v.empty({ icon: 'repeat', title: 'Обязательств пока нет', text: 'Квартира, связь, подписки, проезд — всё, что вы платите регулярно. Так видно, сколько «весит» ваш месяц.', actions: `<button class="btn btn--sm btn--lime" data-action="qa-ob">${icon('plus')}Добавить платёж</button>` })}</div>`}
      </div>
    </section>`;
  };

  load.render = (s) => {
    const now = todayFn();
    return `<div class="page load">
      <header class="page-head" style="--i:0"><h1 class="page-title">Финансовая нагрузка</h1>
        <p class="page-sub">Всё, что вы должны и обязаны платить, — на одном экране. Видно целиком — значит, управляемо.</p></header>
      ${summary(s, now)}
      ${debtsCard(s, now)}
      ${obsCard(s, now)}
    </div>`;
  };
  load.mount = (root, ctx) => { fx.run(root, { fromZero: ctx.entering }); C.bind(root); };

  /* ---------- подробности ---------- */
  const debtDetail = (id) => {
    const s = st();
    const d = s.debts.find((x) => x.id === id);
    if (!d) return;
    const paid = d.principal > 0 ? 1 - d.balance / d.principal : 0;
    const pays = s.transactions.filter((t) => t.type === 'debt_payment' && t.debtId === id).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 5);
    const target = P.targets(s, todayFn()).get(id) || 0;
    const sim = Math.max(d.minPayment, target) > 0 && d.balance > 0 ? P.simulate([d], Math.max(d.minPayment, target), 'avalanche') : null;
    const closed = d.balance <= 0.004;
    ui.sheet.open({
      title: d.name,
      body: `<div class="stack">
        ${fx.hero(d.balance, { size: 'lg', key: '' })}
        <div class="bar-row"><div class="bar-row__top"><span class="label">Погашено</span><b class="num">${Math.round(paid * 100)}% · ${num(d.principal - d.balance)} из ${num(d.principal)}</b></div>
          <div class="bar" style="--p:${Math.max(0, Math.min(1, paid)).toFixed(3)}"><span class="bar__fill"></span></div></div>
        <div class="well well--dim">
          <div class="kv"><span>Категория</span><b>${esc(cats.name(d.category, s))}</b></div>
          ${d.creditor ? `<div class="kv"><span>Кому</span><b>${esc(d.creditor)}</b></div>` : ''}
          <div class="kv"><span>Ставка</span><b>${d.rate > 0 ? `${String(d.rate).replace('.', ',')}% годовых` : 'без процентов'}</b></div>
          <div class="kv"><span>Платёж</span><b>${d.minPayment > 0 || target > 0 ? `${esc(payText(d, target))}${d.minPayment > 0 && d.dueDay ? `, ${d.dueDay}-го числа` : ''}` : 'не задан'}</b></div>
          ${d.rate > 0 && !closed ? `<div class="kv"><span>Проценты в месяц</span><b>${num(d.balance * d.rate / 1200)}</b></div>` : ''}
          ${sim ? `<div class="kv"><span>При таком платеже</span><b>${sim.feasible ? `свободны через ${FT.u.fmtMonths(sim.months)}` : 'долг не уменьшится'}</b></div>` : ''}
          ${d.note ? `<div class="kv"><span>Заметка</span><b>${esc(d.note)}</b></div>` : ''}
        </div>
        ${pays.length ? `<div><div class="label" style="margin-bottom:6px">Последние платежи</div><div class="well well--dim">${pays.map((t) => `<div class="kv"><span>${esc(FT.u.fmtDay(t.date))}</span><b class="num">${num(t.amount)}</b></div>`).join('')}</div></div>` : ''}
      </div>`,
      footer: `${closed ? '' : `<button class="btn btn--block btn--ink" data-action="pay-debt" data-id="${d.id}">${icon('card')}Внести платёж</button>`}<button class="btn btn--block btn--ghost" data-action="edit-debt" data-id="${d.id}">${icon('pencil')}Изменить</button>`,
    });
  };

  const obDetail = (id) => {
    const s = st();
    const o = s.obligations.find((x) => x.id === id);
    if (!o) return;
    const now = todayFn();
    const occ = S.occurrences(s, now).find((x) => x.kind === 'obligation' && x.id === id);
    const stt = obStatus(o, occ, now);
    const pays = s.transactions.filter((t) => t.obligationId === id).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 5);
    const paid = S.obligationPaid(s, o, now);
    ui.sheet.open({
      title: o.name,
      body: `<div class="stack">
        <div class="tx-hero"><b class="num sensitive">${num(o.amount)}</b><span class="pill ${stt.c ? `pill--${stt.c}` : ''}">${esc(stt.t)}</span></div>
        <div class="well well--dim">
          <div class="kv"><span>Категория</span><b>${esc(cats.name(o.category, s))}</b></div>
          <div class="kv"><span>Когда</span><b>${esc(obWhen(o))}</b></div>
          <div class="kv"><span>В месяц</span><b class="num">${num(S.obMonthly({ ...o, active: true }))}</b></div>
          <div class="kv"><span>В год</span><b class="num">${num(o.period === 'yearly' ? o.amount : o.amount * 12)}</b></div>
          ${o.note ? `<div class="kv"><span>Заметка</span><b>${esc(o.note)}</b></div>` : ''}
        </div>
        ${pays.length ? `<div><div class="label" style="margin-bottom:6px">История оплат</div><div class="well well--dim">${pays.map((t) => `<div class="kv"><span>${esc(FT.u.fmtDay(t.date))}</span><b class="num">${num(t.amount)}</b></div>`).join('')}</div></div>` : ''}
      </div>`,
      footer: `${o.active && !paid ? `<button class="btn btn--block btn--ink" data-action="pay-ob" data-id="${o.id}">${icon('check')}Оплатить</button>` : ''}<button class="btn btn--block btn--ghost" data-action="edit-ob" data-id="${o.id}">${icon('pencil')}Изменить</button>`,
    });
  };

  /* ---------- действия ---------- */
  ui.on('load-debt-cat', (el) => { local.debtCat = el.dataset.c; v.boxReset('debts'); rerender(); });
  ui.on('load-ob-cat', (el) => { local.obCat = el.dataset.c; v.boxReset('obs'); rerender(); });
  ui.on('toggle-closed', () => { local.closed = !local.closed; rerender(); });
  ui.on('debt-open', (el) => debtDetail(el.dataset.id));
  ui.on('ob-open', (el) => obDetail(el.dataset.id));
  ui.on('edit-debt', (el) => FT.forms.debt(el.dataset.id));
  ui.on('edit-ob', (el) => FT.forms.obligation(el.dataset.id));
  ui.on('pay-ob', (el) => FT.forms.payObligation(el.dataset.id));

  FT.views.load = load;
})(window.FT = window.FT || {});
