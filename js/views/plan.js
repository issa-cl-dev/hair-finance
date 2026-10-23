/* ==========================================================================
   Hair Finance — План выхода
   Дата свободы · бюджет на долги (ползунок «что если») · два темпа (минимум / по Аркаду) · очерёдность (своя, кнопками
   «выше / ниже») · ближайший шаг · динамика долга · маршрут из шести шагов.
   ========================================================================== */
(function (FT) {
  'use strict';

  const { esc, money, today: todayFn, addMonths } = FT.u;
  const { sel: S, plan: P, icon, charts: C, fx, v, ui, store } = FT;
  const st = () => store.get();
  const plan = { title: 'План' };
  const local = { budget: 0, moved: '' };
  const num = (n) => esc(money(n, { decimals: 0 }));

  const monthsWord = (n) => FT.u.plural(n, ['месяц', 'месяца', 'месяцев']);
  const ymLabel = (months, now) => FT.u.monthName(P.payoffYM(months, now));

  /* Метод (лавина / снежный ком / по-вавилонски) с экрана убран: он менял только порядок и почти не влиял на результат.
     Вместо него — своя очерёдность: кого закрываем первым, решаете вы (по умолчанию — дорогой долг первым). */
  const compute = (s, now, budget) => {
    const debts = S.activeDebts(s);
    const order = P.order(s);
    const sel = P.simulate(debts, budget, 'order', 600, order);
    const paces = P.paces(s, now).map((p) => ({ ...p, sim: P.simulate(debts, p.amount, 'order', 600, order) }));
    return { debts, order, sel, paces };
  };

  /* ---------- «живые» области (обновляются при движении ползунка) ---------- */
  const resultBlock = (s, now, c) => {
    const sel = c.sel;
    if (!sel.feasible) {
      return `<h2 class="card__title" style="margin-bottom:14px">Дата свободы</h2>
        <p class="neg" style="font-size:20px;font-weight:400;letter-spacing:-.02em;max-width:22ch">При таком платеже долг не уменьшается</p>
        <p class="muted" style="margin-top:10px;max-width:40ch">Платёж меньше начисляемых процентов. Увеличьте сумму на ползунке — и появится реальная дата.</p>`;
    }
    const interestNote = sel.interest > 0 ? `Переплата по процентам — около <b class="sensitive">${num(sel.interest)}</b>.` : 'Без переплаты по процентам.';
    return `<h2 class="card__title" style="margin-bottom:14px">Свободны от долгов через</h2>
      ${fx.hero(sel.months, { key: 'plan-months', size: 'xl', unit: monthsWord(sel.months), plain: `${sel.months} ${monthsWord(sel.months)}`, sensitive: false })}
      <p class="plan-date">${esc(ymLabel(sel.months, now))}${sel.months >= 12 ? ` · ${esc(FT.u.fmtMonths(sel.months))}` : ''}</p>
      <p class="muted" style="margin-top:6px;max-width:44ch">${interestNote} Порядок — по вашей очерёдности ниже.</p>`;
  };

  const whatIf = (s, now, c, budget) => {
    const minSum = S.debtTotals(s).minSum;
    const income = S.baselineIncome(s, now);
    const obs = S.obligationsMonthly(s);
    const delta = Math.max(500, Math.round((budget * 0.1) / 500) * 500);
    const alt = P.simulate(c.debts, budget + delta, 'order', 600, c.order);
    const lines = [];
    if (c.sel.feasible && alt.feasible) {
      const faster = c.sel.months - alt.months;
      const saved = c.sel.interest - alt.interest;
      lines.push(`<b>Если добавить ${num(delta)} в месяц</b>: ${faster > 0 ? `быстрее на ${faster} ${monthsWord(faster)}` : 'срок почти не изменится'}${saved > 1 ? `, меньше процентов на ${num(saved)}` : ''}.`);
    } else if (!c.sel.feasible && alt.feasible) {
      lines.push(`<b>Если платить ${num(budget + delta)}</b> — долги начнут уменьшаться и закроются через ${FT.u.fmtMonths(alt.months)}.`);
    }
    if (income > 0) {
      const r = (obs + budget) / income;
      lines.push(`С обязательствами это <b>${Math.round(r * 100)}%</b> дохода${r > 0.6 ? ' — тесно, оставьте запас на жизнь.' : r > 0.45 ? ' — напряжённо, но реально.' : ' — комфортно.'}`);
    }
    if (budget < minSum + 1) lines.push('Это минимум: меньше платить нельзя, иначе начнётся просрочка.');
    return lines.map((l) => `<p>${l}</p>`).join('') || '<p class="muted">Добавьте долги — и здесь появится расчёт «что если».</p>';
  };

  /* ---------- три темпа: сколько платить в месяц ---------- */
  const paceBlock = (s, now, c, budget) => {
    if (!c.paces.length) return '';
    const income = S.baselineIncome(s, now);
    return `<div class="section-head"><h2 class="card__title">Сколько платить в месяц</h2><span class="card__sub">темп меняет сумму и срок — выберите или двигайте ползунок</span></div>
      <div class="methods paces" role="group" aria-label="Темп погашения">${c.paces.map((p) => {
    const sim = p.sim;
    const sel = Math.abs(p.amount - budget) < 1;
    return `<button type="button" class="mcard pcard${sel ? ' is-selected' : ''}" data-action="plan-pace" data-id="${p.id}" data-amount="${p.amount}" aria-pressed="${sel}">
      <span class="mcard__top"><b>${esc(p.name)}</b>${p.id === 'ark' ? '<span class="pill pill--lime">Правило Аркада</span>' : sel ? '<span class="pill">Выбрано</span>' : ''}</span>
      <span class="pcard__sum num sensitive">${num(p.amount)}<small> в месяц</small></span>
      <span class="mcard__short">${esc(p.short)}</span>
      <span class="mcard__stats">
        <span><em>Свободны через</em><b class="num">${sim.feasible ? esc(FT.u.fmtMonths(sim.months)) : 'не гасится'}</b></span>
        <span><em>Дата</em><b>${sim.feasible ? esc(ymLabel(sim.months, now)) : '—'}</b></span>
        <span><em>Проценты</em><b class="num sensitive">${sim.feasible ? num(sim.interest) : '—'}</b></span>
        ${income > 0 && p.left != null ? `<span><em>«Себе» — в Сундук</em><b class="num sensitive">${p.self > 0 ? num(p.self) : 'на паузе'}</b></span>
        <span><em>Остаётся сверх «себе»</em><b class="num sensitive">${num(p.left)}</b></span>` : ''}
      </span>
    </button>`;
  }).join('')}</div>`;
  };

  /* Состав долга сейчас: колесо по остатку каждого долга + уже погашенное. Как менялся бы долг при разных платежах — в «темпах» ниже. */
  const chartBlock = (s) => {
    const dt = S.debtTotals(s);
    return `<div class="card__head"><div><h2 class="card__title">Долги сейчас</h2><span class="card__sub">сколько осталось выплатить</span></div></div>
      ${C.donut(S.activeDebts(s).map((d) => ({ label: d.name, value: d.balance })).concat({ label: 'Уже погашено', value: dt.principalAll * dt.paidShare, color: 'var(--d-rest)' }),
        { center: money(dt.total, { decimals: 0 }), sub: `осталось · погашено ${Math.round(dt.paidShare * 100)}%`, label: 'Остаток по долгам' })}`;
  };

  /* ---------- очерёдность: кого закрываем первым ---------- */
  const orderBlock = (s, now, c) => {
    if (c.order.length < 2) return '';   // долг один — очерёдность не нужна, карточку не показываем
    const closes = new Map(c.sel.order.map((o) => [o.id, o.month]));
    const custom = P.customOrder(s);
    const rows = c.order.map((id, i) => {
      const d = c.debts.find((x) => x.id === id);
      const paid = d.principal > 0 ? 1 - d.balance / d.principal : 0;
      const month = closes.get(id);
      return `<li class="order__row${local.moved === id ? ' is-moved' : ''}" data-id="${id}"><span class="order__n">${i + 1}</span>
        <span class="order__main"><b>${esc(d.name)}</b><span class="muted">${month ? `закроется в ${esc(ymLabel(month, now).toLowerCase())}` : 'при таком платеже не гасится'}</span>
        <span class="bar bar--sm" style="--p:${Math.max(0, Math.min(1, paid)).toFixed(3)}"><span class="bar__fill"></span></span></span>
        <span class="order__amt num sensitive">${num(d.balance)}</span>
        <span class="order__move">
          <button type="button" class="icon-btn icon-btn--sm" data-action="plan-move" data-id="${id}" data-dir="up" aria-label="Выше: ${esc(d.name)}"${i === 0 ? ' disabled' : ''}>${icon('chev-u')}</button>
          <button type="button" class="icon-btn icon-btn--sm" data-action="plan-move" data-id="${id}" data-dir="down" aria-label="Ниже: ${esc(d.name)}"${i === c.order.length - 1 ? ' disabled' : ''}>${icon('chev-d')}</button>
        </span></li>`;
    });
    local.moved = '';
    const note = custom ? 'Порядок ваш. Всё, что сверх минимальных платежей, идёт в первый долг списка.'
        : 'Порядок по умолчанию: самый дорогой долг первым — так меньше переплата. Кнопки справа меняют его.';
    return `<div class="card__head"><div><h2 class="card__title">Очерёдность</h2><span class="card__sub">кого закрываем первым — решаете вы</span></div>
        ${custom ? `<button type="button" class="link-btn" data-action="plan-order-reset" aria-label="Вернуть порядок, который советует Аркад">${icon('repeat', { size: 14 })}Сбросить</button>` : ''}</div>
      <p class="faint order__note">${note}</p>
      ${v.sbox('order', rows.length, 5, `<ol class="order">${rows.join('')}</ol>`, '.order__row')}`;
  };

  /* ---------- статичные блоки ---------- */
  const nextCard = (s, now) => {
    const n = P.nextStep(s, now);
    const btn = n.action
      ? (n.action.href ? `<a class="btn btn--ink" href="${n.action.href}">${esc(n.action.label)}</a>` : `<button class="btn btn--ink" data-action="${n.action.act}"${n.action.id ? ` data-id="${n.action.id}"` : ''}${n.action.amount > 0 ? ` data-amount="${n.action.amount}"` : ''}>${esc(n.action.label)}</button>`) : '';
    return `<section class="card card--next t-next" style="--i:3" aria-labelledby="h-next">
      <span class="next__icon">${icon(n.icon)}</span>
      <div class="next__text"><span class="label">Ближайший шаг</span><h2 id="h-next">${esc(n.title)}</h2><p>${esc(n.text)}</p></div>
      ${btn}
    </section>`;
  };

  const roadmap = (s, now) => {
    const steps = P.roadmap(s, now);
    return `<section class="card t-road" style="--i:7" aria-labelledby="h-road">
      <div class="card__head"><h2 class="card__title" id="h-road">Маршрут к спокойствию</h2><span class="card__sub">${steps.filter((x) => x.done).length} из ${steps.length}</span></div>
      <ol class="road">${steps.map((x) => `<li class="road__step is-${x.state}"${x.state === 'current' ? ' aria-current="step"' : ''}>
        <span class="road__dot">${x.state === 'done' ? icon('check') : icon(x.icon)}</span>
        <div class="road__body"><b>${esc(x.title)}${x.skipped ? ' <span class="faint" style="font-weight:400">— долгов нет</span>' : ''}</b><p>${esc(x.text)}</p>
          ${x.state === 'current' ? `<div class="bar bar--sm" style="--p:${x.progress.toFixed(3)};margin-top:10px;max-width:320px"><span class="bar__fill"></span></div>` : ''}</div>
      </li>`).join('')}</ol>
    </section>`;
  };

  /* ---------- экран ---------- */
  plan.render = (s) => {
    const now = todayFn();
    const dt = S.debtTotals(s);
    local.budget = P.budget(s, now);
    const head = `<header class="page-head" style="--i:0"><h1 class="page-title">План выхода</h1>
      <p class="page-sub">Не «как справиться со всем сразу», а один понятный порядок: что платить, сколько и в каком порядке.</p></header>`;

    if (!dt.count) {
      return `<div class="page plan">${head}
        <section class="card card--tone-save t-hero" style="--i:1"><h2 class="card__title" style="margin-bottom:14px">${icon('sprout')}${s.debts.length ? 'Все долги закрыты' : 'Долгов нет'}</h2>
          <p class="plan-date" style="margin-top:0">${s.debts.length ? 'Вы свободны. Теперь золото работает на вас.' : 'Это хорошая стартовая позиция.'}</p>
          <p class="muted" style="margin-top:8px;max-width:52ch">Если появятся долги — добавьте их в «Нагрузке», и я рассчитаю даты, порядок и сравню методы.</p></section>
        ${nextCard(s, now)}${roadmap(s, now)}</div>`;
    }

    const c = compute(s, now, local.budget);
    const minSum = dt.minSum;
    const income = S.baselineIncome(s, now);
    const ark = P.arkadBudget(s, now);
    const max = Math.max(500, Math.ceil(Math.max(minSum * 2.5, income * 0.45, local.budget * 1.4, minSum + 1000) / 500) * 500);
    const step = max > 20000 ? 500 : 100;
    const sMin = Math.floor(minSum / step) * step;     // «круглое» начало шкалы; ниже минимума всё равно не опускаемся
    const fill = ((local.budget - sMin) / (max - sMin || 1)) * 100;
    return `<div class="page plan">${head}
      <section class="card card--tone-balance t-hero" style="--i:1">
        <div class="plan-hero">
          <div id="pl-res">${resultBlock(s, now, c)}</div>
          <div class="plan-ctl">
            <div class="between"><label class="label" for="pl-budget">Платить на долги в месяц</label><b class="num sensitive" id="pl-bval" style="font-size:22px;font-weight:400">${num(local.budget)}</b></div>
            <input type="range" id="pl-budget" min="${sMin}" max="${max}" step="${step}" data-floor="${minSum}" value="${local.budget}" style="--fill:${Math.max(0, Math.min(100, fill)).toFixed(1)}%" aria-describedby="pl-whatif">
            <div class="plan-marks"><span>минимум ${num(minSum)}</span><button type="button" class="link-btn" data-action="plan-arkad">${icon('gem', { size: 14 })}По Аркаду: ${num(ark)}</button></div>
            <div class="well" id="pl-whatif" aria-live="polite">${whatIf(s, now, c, local.budget)}</div>
          </div>
        </div>
      </section>
      ${c.paces.length ? `<section class="t-paces" style="--i:2" id="pl-paces" aria-label="Темпы">${paceBlock(s, now, c, local.budget)}</section>` : ''}
      ${c.order.length > 1 ? `<section class="card t-order" style="--i:3" id="pl-order">${orderBlock(s, now, c)}</section>` : ''}
      ${nextCard(s, now)}
      <section class="card t-chart" style="--i:5" id="pl-chart">${chartBlock(s, now, c, local.budget)}</section>
      ${roadmap(s, now)}
    </div>`;
  };

  plan.mount = (root, ctx) => {
    fx.run(root, { fromZero: ctx.entering });
    C.bind(root);
    const range = root.querySelector('#pl-budget');
    if (!range) return;
    const refresh = () => {
      const s = st(), now = todayFn();
      const c = compute(s, now, local.budget);
      ['#pl-res', '#pl-whatif', '#pl-order', '#pl-paces'].forEach((q) => { const el = root.querySelector(q); if (el) ui.hold(el); });
      root.querySelector('#pl-res').innerHTML = resultBlock(s, now, c);
      root.querySelector('#pl-whatif').innerHTML = whatIf(s, now, c, local.budget);
      const pc = root.querySelector('#pl-paces');
      if (pc) pc.innerHTML = paceBlock(s, now, c, local.budget);
      const ord = root.querySelector('#pl-order');
      if (ord) { ord.innerHTML = orderBlock(s, now, c); v.fitBoxes(ord); }
      root.querySelector('#pl-bval').textContent = money(local.budget, { decimals: 0 });
      // перерисованные области без вступительной анимации
      root.querySelectorAll('#pl-order .bar__fill').forEach((el) => { el.style.animation = 'none'; });
      fx.run(root.querySelector('#pl-res'));
    };
    let t = 0;
    range.addEventListener('input', () => {
      local.budget = Math.max(Number(range.value), Number(range.dataset.floor));
      const f = ((range.value - range.min) / (range.max - range.min || 1)) * 100;
      range.style.setProperty('--fill', `${f}%`);
      cancelAnimationFrame(t);
      t = requestAnimationFrame(refresh);
    });
    range.addEventListener('change', () => store.setSettings({ debtPace: 'own', debtBudget: local.budget }));
  };

  ui.on('plan-arkad', () => store.setSettings({ debtPace: 'ark', debtBudget: 0 }));
  /* выбор темпа: «Минимум» следует за суммой обязательных платежей, «По Аркаду» — за доходом; своя сумма — ползунком */
  ui.on('plan-pace', (el) => store.setSettings({ debtPace: el.dataset.id === 'min' ? 'min' : 'ark', debtBudget: 0 }));
  /* очерёдность: кнопки «выше / ниже» меняют порядок погашения; результат (даты, график) пересчитывается сразу */
  ui.on('plan-move', (el) => {
    const ids = P.order(st());
    const i = ids.indexOf(el.dataset.id), j = i + (el.dataset.dir === 'up' ? -1 : 1);
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    local.moved = el.dataset.id;
    store.setSettings({ debtOrder: ids });
  });
  ui.on('plan-order-reset', () => store.setSettings({ debtOrder: [] }));

  FT.views.plan = plan;
})(window.FT = window.FT || {});
