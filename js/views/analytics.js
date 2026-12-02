/* ==========================================================================
   Hair Finance — Аналитика
   Показатели · «пробоины» · что происходит · категории · поток за 6 месяцев ·
   правило Аркада по месяцам · как копить · семь правил кошелька.
   ========================================================================== */
(function (FT) {
  'use strict';

  const { esc, money, today: todayFn, ym: ymOf, addMonths } = FT.u;
  const { sel: S, cats, icon, charts: C, fx, v, ui, store } = FT;
  const st = () => store.get();
  const analytics = { title: 'Аналитика' };
  const num = (n) => esc(money(n, { decimals: 0 }));
  const pct = (x) => `${Math.round(x * 100)}%`;

  /* ---------- показатели ---------- */
  const kpis = (s, now, leaks) => {
    const recent = S.recentMonths(s, now);
    const inc = recent.reduce((a, m) => a + m.income, 0);
    const rate = inc > 0 ? recent.reduce((a, m) => a + m.saved, 0) / inc : 0;
    const needs = S.monthlyNeeds(s, now);
    const cover = needs > 0 ? Math.max(0, S.savings(s, now)) / needs : 0;
    const ratio = S.loadRatio(s, now);
    const leakSum = leaks.reduce((a, l) => a + l.amount, 0);
    const target = s.settings.saveRate / 100;
    // плитки — того же вида, что на Главной (иконка в мягком круге, название, пояснение, значение, плашка)
    const tile = (tone, ic, label, sub, valHtml, pillHtml) => `<div class="kpi kpi--${tone}">`
      + `<span class="kpi__head"><span class="kpi__icon" aria-hidden="true">${icon(ic)}</span><span class="kpi__titles"><span class="kpi__title">${label}</span><span class="kpi__sub">${sub}</span></span></span>`
      + `<span class="kpi__foot"><b class="kpi__value num">${valHtml}</b>${pillHtml.replace('class="pill', 'class="pill kpi__pill')}</span></div>`;
    return `<div class="kpis kpis--4" style="--i:1" role="group" aria-label="Главные показатели">
      ${tile('debt', 'flame', 'Утекает в месяц', 'незаметные траты', `<span class="sensitive">${num(leakSum)}</span>`, leaks.length ? `<span class="pill pill--warn">${FT.u.n(leaks.length, ['пробоина', 'пробоины', 'пробоин'])}</span>` : `<span class="pill pill--pos">${icon('check')}нет</span>`)}
      ${tile('save', 'percent', 'Норма сбережений', 'за последние месяцы', pct(rate), `<span class="pill ${rate >= target - 0.005 ? 'pill--pos' : 'pill--warn'}">цель ${s.settings.saveRate}%</span>`)}
      ${tile('bal', 'shield', 'Запас', 'месяцев обязательной жизни', `${cover.toFixed(1).replace('.', ',')}<small> мес.</small>`, `<span class="pill ${cover >= s.settings.bufferMonths ? 'pill--pos' : cover >= 1 ? 'pill--warn' : 'pill--neg'}">цель ${s.settings.bufferMonths}</span>`)}
      ${tile('day', 'scale', 'Нагрузка', 'платежи от дохода', ratio == null ? '—' : pct(ratio), `<span class="pill ${ratio == null ? '' : ratio <= 0.3 ? 'pill--pos' : ratio <= 0.5 ? 'pill--warn' : 'pill--neg'}">${ratio == null ? 'нужен доход' : ratio <= 0.3 ? 'спокойно' : ratio <= 0.5 ? 'тесновато' : 'опасно'}</span>`)}
    </div>`;
  };

  /* ---------- пробоины ---------- */
  const leaksCard = (s, leaks) => {
    const max = Math.max(1, ...leaks.map((l) => l.amount));
    return `<section class="card t-leaks" style="--i:5" aria-labelledby="h-leaks">
      <div class="card__head"><div><h2 class="card__title" id="h-leaks">Пробоины</h2><span class="card__sub">куда деньги утекают незаметно</span></div></div>
      ${leaks.length ? v.sbox('leaks', leaks.length, 4, `<ul class="leaks">${leaks.map((l) => `<li class="leak"><span class="row__icon row__icon--warn">${icon(l.icon)}</span>
        <div class="leak__main"><div class="between"><b>${esc(l.title)}</b><b class="num sensitive neg">${num(l.amount)}<small class="faint" style="font-weight:400">/мес</small></b></div>
        <p class="muted">${esc(l.hint)}</p>
        <div class="bar bar--sm bar--warn" style="--p:${(l.amount / max).toFixed(3)}"><span class="bar__fill"></span></div></div></li>`).join('')}</ul>`, '.leak')
    : v.empty({ icon: 'shield', title: 'Крупных пробоин не видно', text: S.hasData(s) ? 'Расходы идут в привычном русле, подписки и проценты под контролем. Так держать.' : 'Добавьте расходы за пару недель — и аналитика найдёт, где утекают деньги.' })}
    </section>`;
  };

  /* ---------- что происходит ---------- */
  const insightsCard = (s, now) => {
    const items = S.insights(s, now);
    const act = (a) => (!a ? '' : a.href ? `<a class="btn btn--sm" href="${a.href}">${esc(a.label)}</a>` : `<button class="btn btn--sm" data-action="${esc(a.act || 'save')}"${a.id ? ` data-id="${esc(a.id)}"` : ''}>${esc(a.label)}</button>`);
    return `<section class="card t-ins" style="--i:6" aria-labelledby="h-ins">
      <div class="card__head"><h2 class="card__title" id="h-ins">Что происходит</h2></div>
      ${items.length ? v.sbox('ins', items.length, 5, `<ul class="ins">${items.map((i) => `<li class="ins__item ins--${i.tone}"><span class="ins__icon">${icon(i.icon)}</span><div class="ins__main"><b>${esc(i.title)}</b><p>${esc(i.text)}</p>${act(i.action)}</div></li>`).join('')}</ul>`, '.ins__item')
    : v.empty({ icon: 'sparkle', title: 'Пока тихо', text: 'Когда появятся данные — здесь будут короткие выводы и подсказки.' })}
    </section>`;
  };

  /* ---------- денежный поток: хватит ли денег до каждой выплаты ---------- */
  const cashflowCard = (s, now) => {
    const dm = FT.u.fmtShort;
    if (!S.incomeSources(s).length) {
      return `<section class="card t-cf" style="--i:6" aria-labelledby="h-cf">
        <div class="card__head"><div><h2 class="card__title" id="h-cf">Прогноз на месяц</h2><span class="card__sub">хватит ли денег до каждой выплаты</span></div></div>
        ${v.empty({ icon: 'calendar', title: 'Добавьте источники дохода', text: 'Если деньги приходят из нескольких мест или в разные числа — укажите каждый источник, и я покажу месяц вперёд: что придёт, что спишется и где самая низкая точка.', actions: '<a class="btn btn--sm btn--lime" href="#/settings">Указать источники</a>' })}
      </section>`;
    }
    const cf = S.cashflow(s, now);
    const verdict = cf.gap
      ? `<div class="gnote gnote--warn">${icon('alert')}<span>${esc(dm(cf.gap))} баланс уходит ниже нуля (до <b class="num sensitive">${num(cf.min.value)}</b>), не хватает <b class="num sensitive">${num(cf.shortfall)}</b>. ${cf.relief ? `Деньги придут ${esc(dm(cf.relief.date))} — <b class="num sensitive">+${num(cf.relief.amount)}</b>. Всё, что приходит раньше, уже учтено.` : 'Ближайших поступлений в записях нет.'}</span></div>`
      : `<div class="gnote gnote--good">${icon('check')}<span>Баланс не уходит в минус. Самая низкая точка — <b class="num sensitive">${num(cf.min.value)}</b> (${esc(dm(cf.min.date))}); ожидаемые поступления уже учтены.</span></div>`;
    const rows = cf.events.map((e) => {
      const ic = e.icon || (e.type === 'in' ? 'arrow-in' : e.kind === 'debt' ? 'card' : cats.icon(e.category, s));
      return `<div class="row cf-row"><span class="row__icon${e.type === 'in' ? ' row__icon--pos' : e.overdue ? ' row__icon--neg' : ''}">${icon(ic)}</span>
        <span class="row__main"><span class="row__title" style="display:block">${esc(e.name)}</span><span class="row__sub" style="display:block">${esc(FT.u.relDays(e.date, now))} · ${esc(dm(e.date))}${e.planned ? ' · запланировано' : ''}</span></span>
        <span class="row__side"><span class="row__amount num sensitive ${e.type === 'in' ? 'pos' : ''}" style="display:block">${e.type === 'in' ? '+' : '−'}${num(e.amount)}</span><span class="faint num sensitive${e.balance < 0 ? ' neg' : ''}" style="font-size:12px">остаток ${num(e.balance)}</span></span></div>`;
    });
    return `<section class="card t-cf" style="--i:6" aria-labelledby="h-cf">
      <div class="card__head"><div><h2 class="card__title" id="h-cf">Прогноз на месяц</h2><span class="card__sub">до ${esc(dm(FT.u.addDays(cf.end, -1)))} · обычные траты не учтены</span></div></div>
      <div class="cf-start"><span class="label">Сейчас на балансе</span><b class="num sensitive ${v.signed(cf.start)}">${num(cf.start)}</b></div>
      ${rows.length ? v.sbox('cf', rows.length, 6, `<div class="list">${rows.join('')}</div>`) : '<p class="muted">В ближайшее время платежей и поступлений нет.</p>'}
      <div style="margin-top:16px">${verdict}</div>
    </section>`;
  };

  /* ---------- откуда приходят деньги ---------- */
  const sourcesCard = (s, now) => {
    const list = S.incomeSources(s).slice().sort((a, b) => b.amount - a.amount);
    if (!list.length) return '';
    const total = S.incomeMonthly(s);
    const evs = S.incomeEvents(s, now).filter((e) => e.date.startsWith(ymOf(now)));
    const expected = evs.reduce((a, e) => a + e.amount, 0);
    const got = evs.reduce((a, e) => a + Math.min(e.received, e.amount), 0);
    return `<section class="card t-src" style="--i:6" aria-labelledby="h-src">
      <div class="card__head"><div><h2 class="card__title" id="h-src">Откуда приходят деньги</h2><span class="card__sub"><span class="num sensitive">${num(total)}</span> в месяц · ${FT.u.n(list.length, ['источник', 'источника', 'источников'])}</span></div>
        <a class="link-btn" href="#/settings" aria-label="Изменить источники дохода">Изменить${icon('chev-r')}</a></div>
      ${expected > 0 ? `<div class="bar-row" style="margin-bottom:20px"><div class="bar-row__top"><span class="label">Получено в этом месяце</span><b class="num sensitive">${num(got)} <span class="faint" style="font-weight:400">из ${num(expected)}</span></b></div>
        <div class="bar bar--pos" style="--p:${Math.min(1, got / expected).toFixed(3)}"><span class="bar__fill"></span></div></div>` : ''}
      ${v.sbox('src', list.length, 6, `<ul class="srcs">${list.map((x) => `<li class="src"><div class="between"><b>${esc(x.name)}</b><b class="num sensitive pos">+${num(x.amount)}</b></div>
        <div class="between"><span class="faint" style="font-size:13px">${x.day}-го числа</span><span class="faint num" style="font-size:13px">${Math.round((x.amount / total) * 100)}%</span></div>
        <div class="bar bar--sm bar--pos" style="--p:${(x.amount / total).toFixed(3)}"><span class="bar__fill"></span></div></li>`).join('')}</ul>`, '.src')}
    </section>`;
  };

  /* ---------- категории ---------- */
  const catsCard = (s, now) => {
    const cur = ymOf(now);
    const list = S.categoryPace(s, now);
    const hasPrev = list.some((c) => c.avg > 0);
    const total = list.reduce((a, c) => a + c.amount, 0);
    // значок у категории — темп месяца к обычному (среднее за три прошлых), если заметно отличается
    const chip = (d) => (d == null || Math.abs(d) < 0.1 ? '' : `${d > 0 ? '+' : '−'}${Math.abs(Math.round(d * 100))}%`);
    return `<section class="card t-cats" style="--i:7" aria-labelledby="h-cats">
      <div class="card__head"><div><h2 class="card__title" id="h-cats">Куда уходят деньги</h2><span class="card__sub">${esc(FT.u.monthName(cur))} · без платежей по долгам</span></div>${total ? `<b class="num sensitive">${num(total)}</b>` : ''}</div>
      ${list.length ? `${C.donut(list.map((c) => ({ label: cats.name(c.id, s), value: c.amount, badge: chip(c.delta) })), { center: money(total, { decimals: 0 }), sub: 'расходы месяца', label: 'Расходы месяца по категориям' })}${hasPrev ? '<p class="faint" style="margin-top:12px;font-size:12.5px">Процент рядом с названием — темп этого месяца по сравнению с обычным (среднее за три прошлых).</p>' : ''}`
    : v.empty({ icon: 'cart', title: 'Расходов пока нет', text: 'Запишите покупки этого месяца — увидите, на что уходит больше всего.' })}
    </section>`;
  };

  /* ---------- итог за 6 месяцев ---------- */
  const cashCard = (s, now) => {
    const cur = ymOf(now);
    const series = S.monthlySeries(s, cur, 6);
    const has = series.some((m) => m.income > 0 || m.expense > 0);
    const totals = series.reduce((a, m) => ({ i: a.i + m.income, e: a.e + m.expense, s: a.s + m.saved }), { i: 0, e: 0, s: 0 });
    return `<section class="card t-cash" style="--i:8" aria-labelledby="h-cash">
      <div class="card__head"><div><h2 class="card__title" id="h-cash">Доходы и расходы за полгода</h2><span class="card__sub">последние 6 месяцев</span></div></div>
      ${has ? `${C.donut([
      { label: 'Потрачено', value: totals.e, color: 'var(--d2)' },
      { label: 'Отложено', value: totals.s, color: 'var(--d3)' },
      { label: 'Осталось', value: Math.max(0, totals.i - totals.e - totals.s), color: 'var(--d1)' },
    ], { center: money(totals.i, { decimals: 0 }), sub: 'заработано за полгода', label: 'Куда ушёл доход за полгода' })}
        <div class="flow-sum" style="margin:18px 0 0"><div><span class="label">Заработано</span><b class="num sensitive pos" style="font-size:19px;font-weight:400">${num(totals.i)}</b></div><div><span class="label">Потрачено</span><b class="num sensitive" style="font-size:19px;font-weight:400">${num(totals.e)}</b></div><div><span class="label">Отложено</span><b class="num sensitive" style="font-size:19px;font-weight:400">${num(totals.s)}</b></div></div>`
    : v.empty({ icon: 'chart', title: 'Истории пока нет', text: 'Через месяц здесь появится картина вашего денежного потока.' })}
    </section>`;
  };

  /* ---------- Аркад по месяцам ---------- */
  const babylonCard = (s, now) => {
    const cur = ymOf(now);
    const months = S.monthlySeries(s, cur, 4).reverse();
    const rate = s.settings.saveRate;
    const rows = months.filter((m) => m.income > 0).map((m) => {
      const base = m.income;
      const w = (x) => Math.max(0, Math.min(100, (x / base) * 100));
      const rest = Math.max(0, 100 - w(m.living) - w(m.debtPaid) - w(m.saved));
      const okSave = m.saved >= base * rate / 100 - 1;
      const okLive = m.living <= base * 0.7 + 1;
      return `<li class="bab"><span class="bab__m">${esc(FT.u.monthOnly(m.ym))}</span>
        <div class="stackbar stackbar--sm" role="img" aria-label="Жизнь ${Math.round(w(m.living))}%, долги ${Math.round(w(m.debtPaid))}%, себе ${Math.round(w(m.saved))}%">
          <span style="flex:${w(m.living)};background:${okLive ? 'var(--ink)' : 'var(--warn-fill)'}"></span><span style="flex:${w(m.debtPaid)};background:var(--slate)"></span><span style="flex:${w(m.saved)};background:var(--pos-fill)"></span><span style="flex:${rest};background:var(--well-dim)"></span></div>
        <span class="bab__v num ${okSave ? 'pos' : 'warn'}">${okSave ? icon('check', { size: 14, cls: 'inl' }) : ''}себе ${Math.round(w(m.saved))}%</span></li>`;
    }).join('');
    return `<section class="card t-bab" style="--i:9" aria-labelledby="h-bab">
      <div class="card__head"><div><h2 class="card__title" id="h-bab">Правило Аркада</h2><span class="card__sub">как каждый месяц делился доход</span></div></div>
      ${rows ? `<div class="flow-legend" style="margin-bottom:14px"><span><i style="background:var(--ink)"></i>Жизнь (цель 70%)</span><span><i style="background:var(--slate)"></i>Долги (20%)</span><span><i style="background:var(--pos-fill)"></i>Себе (${rate}%)</span></div><ul class="babs">${rows}</ul>
        <p class="faint" style="margin-top:14px;font-size:12.5px">Пустая часть полосы — деньги, которые остались на балансе. Оранжевая «Жизнь» — расходы выше 70% дохода.</p>`
    : v.empty({ icon: 'gem', title: 'Нужен хотя бы один доход', text: 'Как только запишете доход — покажу, как он разделился между жизнью, долгами и вами.' })}
    </section>`;
  };

  /* ---------- как копить ---------- */
  const howCard = (s, now, leaks) => {
    const income = S.baselineIncome(s, now);
    const rate = s.settings.saveRate;
    const tips = [];
    if (income > 0) {
      const m = (income * rate) / 100;
      tips.push({ icon: 'gem', title: `Платите себе первым: ${money(m, { decimals: 0 })} в месяц`, text: `За год — ${money(m * 12, { decimals: 0 })}. Переводите в день получения дохода, до первой траты: что не лежит на балансе, то не потратишь.` });
    }
    const top = leaks.find((l) => l.kind !== 'interest');
    if (top) tips.push({ icon: top.icon, title: `Закройте пробоину: ${top.title.toLowerCase()}`, text: `Сократите на треть — вернётся ${money(top.amount / 3, { decimals: 0 })} в месяц и ${money((top.amount / 3) * 12, { decimals: 0 })} в год.` });
    const needs = S.monthlyNeeds(s, now);
    const goal = needs * s.settings.bufferMonths;
    const sav = S.savings(s, now);
    if (needs > 0 && sav < goal && income > 0) {
      const months = Math.ceil((goal - sav) / Math.max(1, (income * rate) / 100));
      tips.push({ icon: 'shield', title: `Запас на ${s.settings.bufferMonths} мес.: ещё ${money(goal - sav, { decimals: 0 })}`, text: `Откладывая ${rate}% дохода, вы соберёте его примерно за ${FT.u.fmtMonths(months)}.` });
    }
    tips.push({ icon: 'repeat', title: 'Сделайте это привычкой', text: 'В день зарплаты — сначала «Отложить», потом всё остальное. Привычка важнее суммы: начните хоть с малого.' });
    return `<section class="card t-how" style="--i:10" aria-labelledby="h-how">
      <div class="card__head"><div><h2 class="card__title" id="h-how">Как копить</h2><span class="card__sub">конкретные шаги для ваших цифр</span></div><button class="btn btn--sm btn--lime" data-action="save">${icon('gem')}Отложить</button></div>
      <ul class="ins">${tips.map((t) => `<li class="ins__item ins--info"><span class="ins__icon">${icon(t.icon)}</span><div class="ins__main"><b>${esc(t.title)}</b><p>${esc(t.text)}</p></div></li>`).join('')}</ul>
    </section>`;
  };

  /* ---------- семь правил ---------- */
  const curesCard = (s, now) => {
    const list = S.cures(s, now);
    const done = list.filter((x) => x.done).length;
    return `<section class="card t-cures" style="--i:11" aria-labelledby="h-cures">
      <div class="card__head"><div><h2 class="card__title" id="h-cures">Чтобы не вернуться в точку тревоги</h2><span class="card__sub">семь правил тугого кошелька из «Богатейшего человека в Вавилоне»</span></div><b class="num">${done} из 7</b></div>
      <div class="bar bar--pos" style="--p:${(done / 7).toFixed(3)};margin-bottom:18px"><span class="bar__fill"></span></div>
      <ul class="cures">${list.map((x) => `<li class="cure${x.done ? ' is-done' : ''}"><span class="cure__mark">${x.done ? icon('check') : ''}</span><div><b>${esc(x.title)}</b><p>${esc(x.text)}</p></div></li>`).join('')}</ul>
    </section>`;
  };

  /* ---------- Mini: черновик из трёх карточек (обсуждаем, на сайт пока не выкладываем) ---------- */
  const LEVEL = { calm: ['pos', 'Спокойно'], steady: ['', 'Ровно'], attention: ['warn', 'Стоит присмотреться'] };
  const demoCats = (s, now) => {
    const cur = ymOf(now);
    const list = S.categoryBreakdown(s, cur, now);
    const total = list.reduce((a, c) => a + c.amount, 0);
    return `<section class="card t-demo-cats" style="--i:1" aria-labelledby="h-dcats">
      <div class="card__head"><div><h2 class="card__title" id="h-dcats">Траты по категориям</h2><span class="card__sub">${esc(FT.u.monthName(cur))} · без платежей по долгам</span></div></div>
      ${list.length ? C.donut(list.map((c) => ({ label: cats.name(c.id, s), value: c.amount })), { center: money(total, { decimals: 0 }), sub: 'всего трат', label: 'Траты месяца по категориям' })
    : v.empty({ icon: 'cart', title: 'Трат в этом месяце пока нет', text: 'Запишите покупку — колесо покажет, на что ушло и сколько всего.' })}
    </section>`;
  };
  const demoMonth = (s, now) => {
    const P = FT.plans;
    const G = FT.goals;
    const sm = P.summary(s, now);
    const planned = P.active(s).filter((p) => P.when(p, now).key === 'now');
    const gp = G.plan(s, now);
    const goals = gp.items.filter((it) => !it.collected);
    const goalSum = gp.totalMonthly;
    const together = sm.nowTotal + goalSum;
    const review = S.monthReview(s, now);
    const rowPlan = (p) => `<div class="row"><span class="row__icon">${icon('list')}</span>
      <span class="row__main"><span class="row__title" style="display:block">${esc(p.name)}</span><span class="row__sub" style="display:block">${p.important ? 'важно · ' : ''}запланировано</span></span>
      <span class="row__side"><span class="row__amount num sensitive">${esc(money(p.price || 0, { decimals: 0 }))}</span></span></div>`;
    const rowGoal = (it) => `<div class="row"><span class="row__icon">${icon('flag')}</span>
      <span class="row__main"><span class="row__title" style="display:block">${esc(it.goal.name)}</span><span class="row__sub" style="display:block">${it.paidNow > 0.5 ? `уже отложено ${esc(money(it.paidNow, { decimals: 0 }))}` : 'в этом месяце ещё не откладывали'}</span></span>
      <span class="row__side"><span class="row__amount num sensitive">${esc(money(it.monthly, { decimals: 0 }))}</span></span></div>`;
    const fitNote = review.months && review.usualLeft > 0
      ? (together <= review.usualLeft + 0.5
        ? `Вместе это ${esc(money(together, { decimals: 0 }))} — влезает в привычный остаток ${esc(money(review.usualLeft, { decimals: 0 }))}.`
        : `Вместе это ${esc(money(together, { decimals: 0 }))}. Привычный остаток после трат — ${esc(money(review.usualLeft, { decimals: 0 }))}, поэтому часть покупок спокойнее сдвинуть.`)
      : '';
    const empty = !planned.length && !goals.length;
    return `<section class="card t-demo-month" style="--i:2" aria-labelledby="h-dmonth">
      <div class="card__head"><div><h2 class="card__title" id="h-dmonth">Покупки и цели</h2><span class="card__sub">${esc(FT.u.monthName(ymOf(now)))}</span></div></div>
      <div class="facts">
        <div class="well"><span class="label">Покупки по плану</span><b class="num sensitive">${planned.length ? esc(money(sm.nowTotal, { decimals: 0 })) : '—'}</b><small class="faint">${planned.length ? `${FT.u.n(planned.length, ['покупка', 'покупки', 'покупок'])}${sm.boughtCount ? ` · куплено ${esc(money(sm.boughtSum, { decimals: 0 }))}` : ''}` : 'на этот месяц ничего не назначено'}</small></div>
        <div class="well"><span class="label">Взносы в цели</span><b class="num sensitive">${goals.length ? esc(money(goalSum, { decimals: 0 })) : '—'}</b><small class="faint">${goals.length ? `${FT.u.n(goals.length, ['цель', 'цели', 'целей'])} · в месяц` : 'активных целей нет'}</small></div>
      </div>
      ${empty ? v.empty({ icon: 'flag', title: 'Пока нечего сравнивать', text: 'Добавьте покупку в «Планы» или цель — здесь будет, сколько они занимают в этом месяце.' })
    : `<div class="list" style="margin-top:18px">${planned.map(rowPlan).join('')}${goals.map(rowGoal).join('')}</div>${fitNote ? `<p class="faint" style="margin-top:14px;font-size:13.5px">${fitNote}</p>` : ''}`}
    </section>`;
  };
  const demoScore = (s, now) => {
    const r = S.monthReview(s, now);
    const lv = r.level ? LEVEL[r.level] : null;
    const early = +now.slice(8, 10) < 7;
    let advice;
    if (!r.months) advice = 'Нужен хотя бы один прошлый месяц с записями — тогда скажу, какой остаток для вас обычный.';
    else if (r.income <= 0 && r.usualIncome > 0) advice = 'Доход этого месяца ещё не записан, поэтому остаток пока ниже привычного. Оценка сдвинется, когда появится зарплата.';
    else if (r.left > r.zoneHigh + 0.5 && r.usualLeft > 0) advice = `Остаток выше привычной зоны. Лишнее спокойно отложить себе: обычно после трат остаётся около ${money(r.usualLeft, { decimals: 0 })}.`;
    else if (!r.inZone && r.left < r.zoneLow) advice = `Остаток ниже привычного. По прошлым месяцам комфортно оставлять около ${money(r.usualLeft, { decimals: 0 })}, сейчас после трат — ${money(r.left, { decimals: 0 })}.`;
    else advice = `Остаток в комфортной зоне: от ${money(r.zoneLow, { decimals: 0 })} до ${money(r.zoneHigh, { decimals: 0 })}. Так можно продолжать.`;
    if (r.score == null) {
      return `<section class="card t-demo-score" style="--i:3" aria-labelledby="h-dscore">
        <div class="card__head"><div><h2 class="card__title" id="h-dscore">Оценка месяца</h2></div></div>
        ${v.empty({ icon: 'chart', title: 'Оценке нужна история', text: advice })}
      </section>`;
    }
    const lines = `<ul class="score-lines">
          <li><span>Обычные траты</span><b class="num sensitive">${esc(money(r.usualSpend, { decimals: 0 }))}</b><small>среднее за ${FT.u.n(r.months, ['прошлый месяц', 'прошлых месяца', 'прошлых месяцев'])}</small></li>
          <li><span>В этом месяце</span><b class="num sensitive">${esc(money(r.spend, { decimals: 0 }))}</b><small>уже записано</small></li>
          <li><span>Рекомендуемый остаток</span><b class="num sensitive">${esc(money(r.usualLeft, { decimals: 0 }))}</b><small>доход минус обычные траты</small></li>
          <li><span>Комфортная зона</span><b class="num sensitive">${esc(money(r.zoneLow, { decimals: 0 }))} – ${esc(money(r.zoneHigh, { decimals: 0 }))}</b><small>сейчас остаток ${esc(money(r.left, { decimals: 0 }))}</small></li>
        </ul>`;
    return `<div class="demo-score-split">
      <section class="card t-demo-score" style="--i:3" aria-labelledby="h-dscore">
        <div class="card__head"><div><h2 class="card__title" id="h-dscore">Оценка месяца</h2><span class="card__sub">траты и остаток</span></div></div>
        <div class="score"><b class="score__n num">${r.score}</b><span class="score__of">из 100</span>${lv ? `<span class="pill${lv[0] ? ` pill--${lv[0]}` : ''}">${lv[1]}</span>` : ''}</div>
        <p class="score-advice">${esc(advice)}</p>
        ${early ? '<p class="faint" style="margin-top:8px;font-size:13px">Месяц только начался — баллы ещё черновые.</p>' : ''}
        <p class="faint" style="margin-top:10px;font-size:12.5px">Черновик: 50 баллов, если траты не выше обычных, и 50, если остаток не ниже обычного.</p>
      </section>
      <section class="card t-demo-score" style="--i:4" aria-labelledby="h-dzone">
        <div class="card__head"><div><h2 class="card__title" id="h-dzone">Комфортная зона</h2><span class="card__sub">по прошлым месяцам</span></div></div>
        ${lines}
      </section>
    </div>`;
  };
  const demoRender = (s) => {
    const now = todayFn();
    return `<div class="page analytics analytics--demo">
      <header class="page-head" style="--i:0"><h1 class="page-title">Аналитика</h1>
        <p class="page-sub">Черновик: траты, планы с целями и оценка остатка. Посмотрим вместе и поправим, если что-то звучит не так.</p></header>
      <div class="demo-main">
        ${demoCats(s, now)}
        ${demoScore(s, now)}
      </div>
      ${demoMonth(s, now)}
    </div>`;
  };

  analytics.render = (s) => {
    if (FT.mode.isMinimum()) return demoRender(s);
    const now = todayFn();
    const leaks = S.leaks(s, now);
    return `<div class="page analytics">
      <header class="page-head" style="--i:0"><h1 class="page-title">Аналитика</h1>
        <p class="page-sub">Где у вас пробоины, как копить и что сделать, чтобы не вернуться к тревоге.</p></header>
      ${kpis(s, now, leaks)}
      ${leaksCard(s, leaks)}
      ${insightsCard(s, now)}
      ${cashflowCard(s, now)}
      ${sourcesCard(s, now)}
      ${catsCard(s, now)}
      ${cashCard(s, now)}
      ${babylonCard(s, now)}
      ${howCard(s, now, leaks)}
      ${curesCard(s, now)}
    </div>`;
  };
  analytics.mount = (root, ctx) => { fx.run(root, { fromZero: ctx.entering }); C.bind(root); };

  FT.views.analytics = analytics;
})(window.FT = window.FT || {});
