/* ==========================================================================
   Hair Finance — Главная
   Баланс · Долги · Сундук Аркада · Индекс спокойствия · Ближайшие платежи ·
   Доходы и расходы с историей.
   ========================================================================== */
(function (FT) {
  'use strict';

  const { esc, money, today: todayFn, ym: ymOf, addMonths } = FT.u;
  const { sel: S, icon, charts: C, fx, v, ui } = FT;

  /** Индекс спокойствия временно убран с экрана (расчёт и тесты остаются). Вернуть: SHOW_CALM = true. */
  const SHOW_CALM = false;
  const local = { ym: null, filter: 'all', replay: false, replayChart: false, txLimit: 40 };
  /** Сколько операций месяца рисуем (дальше — не нужно: список листается внутри карточки). */
  const TX_CAP = 200;
  /** Сколько строк истории рисуем: на компьютере — всё в окне со своей прокруткой, на телефоне — порциями («Показать ещё»). */
  const txCap = () => (v.touch() ? Math.min(TX_CAP, local.txLimit) : TX_CAP);
  const moreBtn = (total, shown) => (v.touch() && total > shown ? `<button type="button" class="btn btn--block btn--ghost tx-more" data-action="tx-more">Показать ещё ${Math.min(40, total - shown)}</button>` : '');
  const home = { title: 'Главная' };

  const greeting = () => {
    const h = new Date().getHours();
    return h < 5 ? 'Доброй ночи' : h < 12 ? 'Доброе утро' : h < 18 ? 'Добрый день' : 'Добрый вечер';
  };

  /** «до 15-го» (если указаны дни зарплаты) или «до конца месяца». */
  const untilText = (safe) => (safe.kind === 'pay' ? `до ${+safe.until.slice(8, 10)}-го` : 'до конца месяца');
  const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);

  const lede = (st, now) => {
    if (!S.hasData(st) && S.balance(st, now) === 0) return 'Добавьте первые цифры — и тревоги станет заметно меньше.';
    const over = S.overdue(st, now);
    if (over.length) return `Есть просроченные платежи (${over.length}). Давайте начнём с них — это быстро снимет напряжение.`;
    const safe = S.safeToSpend(st, now);
    const next = S.upcoming(st, now, 14)[0];
    const parts = [];
    const until = untilText(safe);
    const m0 = (n) => `<b class="sensitive">${esc(money(n, { decimals: 0 }))}</b>`;
    if (safe.free <= 0) parts.push(`Свободных денег ${until} нет — платежи опережают баланс. Держимся плана.`);
    else if (safe.planPerDay > 0) {
      /* Считаем от обычных трат, на которые вы готовы идти, а не от всего баланса: «22 000 в день» — не совет. */
      if (safe.perDay < safe.planPerDay) parts.push(`${cap(until)} денег хватит на ${m0(safe.perDay)} в день — меньше обычных ${m0(safe.planPerDay)}. Держимся плана.`);
      else parts.push(`${cap(until)} на обычные траты — ${m0(safe.planPerDay)} в день${safe.spare > 0 ? `, и ещё ${m0(safe.spare)} остаётся сверх: разумнее отложить, чем потратить` : ''}.`);
    } else if (safe.perDay > 0) parts.push(`${cap(until)} в запасе до ${m0(safe.perDay)} в день — это потолок. Укажите обычные траты в месяц в «Настройках», и я посчитаю точнее.`);
    if (next) parts.push(`Ближайший платёж — «${esc(next.name)}» ${esc(FT.u.relDays(next.date, now))}.`);
    else parts.push('Ближайшие две недели — без платежей.');
    return parts.join(' ');
  };

  /* ---------- плитки-показатели ----------
     Главное — одним взглядом, сверху и без прокрутки: баланс, долги, накопления. Все суммы — точечным шрифтом, как в Pro.
     Баланс — самая крупная плитка (главное число экрана). В Pro: баланс слева во всю высоту, справа две вытянутые плитки —
     «Долги» и «Сундук Аркада»; «Можно в день» живёт в плитке баланса. В Mini: баланс крупнее, рядом долги и накопления. */
  const kpis = (st, now, cur) => {
    const mini = FT.mode.isMinimum();
    const bal = S.balance(st, now);
    const m = S.monthSummary(st, cur, now);
    const dt = S.debtTotals(st);
    const sav = S.savings(st, now);
    const needs = S.monthlyNeeds(st, now);
    const safe = S.safeToSpend(st, now);
    const m0 = (n) => esc(money(n, { decimals: 0 }));
    const pill = (tone, html) => `<span class="pill pill--${tone} kpi__pill">${html}</span>`;
    const tile = ({ href, tone, ic, title, sub, key, value, size, badge = '', extra = '', cls = '' }) => {
      const tag = href ? 'a' : 'div';
      return `<${tag} class="kpi kpi--${tone}${cls ? ` ${cls}` : ''}"${href ? ` href="${href}"` : ''} data-kpi="${key}">`
        + `<span class="kpi__head"><span class="kpi__icon" aria-hidden="true">${icon(ic)}</span><span class="kpi__titles"><span class="kpi__title">${title}</span><span class="kpi__sub">${sub}</span></span></span>`
        + `<span class="kpi__foot">${fx.hero(value, { key, size })}${badge}${extra}</span></${tag}>`;
    };
    const months = needs > 0 ? sav / needs : 0;
    const wide = mini ? '' : 'kpi--wide';
    const perDay = safe.free > 0
      ? `<span class="kpi__extra">Можно в день <b class="num sensitive">${m0(safe.perDay)}</b> · ${untilText(safe)}</span>`
      : '<span class="kpi__extra">Можно в день: после обязательных платежей пока нечего</span>';
    const tiles = [
      tile({ key: 'balance', tone: 'bal', ic: 'wallet', title: 'Основной баланс', sub: bal < 0 ? 'ниже нуля — поправимо' : 'доступно сейчас', value: bal, size: 'xl', cls: 'kpi--hero',
        badge: m.count ? pill(m.change >= 0 ? 'pos' : 'neg', `${icon(m.change >= 0 ? 'trend' : 'trend-down')}<span class="sensitive">${esc(money(m.change, { sign: true, decimals: 0 }))}</span> за месяц`) : '',
        extra: mini ? '' : perDay }),
      tile({ key: 'debt-total', href: '#/load', tone: 'debt', ic: 'card', title: 'Долги', sub: dt.count ? FT.u.n(dt.count, ['долг', 'долга', 'долгов']) : 'пока без долгов', value: dt.total, size: mini ? 'sm' : 'md', cls: wide,
        badge: dt.count ? pill('slate', `погашено ${Math.round(dt.paidShare * 100)}%`) : pill('pos', `${icon('check')}нет`) }),
      tile({ key: 'savings', tone: 'save', ic: 'gem', title: mini ? 'Накопления' : 'Сундук Аркада', sub: needs > 0 ? `запас на ${String(months.toFixed(1)).replace('.', ',')} мес.` : 'ваша подушка', value: sav, size: mini ? 'sm' : 'md', cls: wide,
        badge: pill('lime', `${st.settings.saveRate}% себе`) }),
    ];
    return `<div class="kpis kpis--${mini ? 'mini' : 'pro'}" style="--i:1" role="group" aria-label="Главные показатели">${tiles.join('')}</div>`;
  };

  /* ---------- плитки ---------- */
  const balanceCard = (st, now, cur) => {
    const bal = S.balance(st, now);
    const safe = S.safeToSpend(st, now);
    const net = S.netWorth(st, now);
    const hasAny = S.hasData(st) || bal !== 0;
    const note = bal < 0
      ? 'Минус — не приговор, а просто цифра. С ней можно работать: загляните в «План» — там первый шаг.'
      : !hasAny ? 'Укажите стартовую сумму в настройках или добавьте первый доход.'
        : (safe.reserved > 0 ? `Доступно сейчас. ${cap(untilText(safe))} впереди платежи на <b class="sensitive">${esc(money(safe.reserved, { decimals: 0 }))}</b>.` : `Доступно сейчас. Обязательные платежи ${safe.kind === 'pay' ? untilText(safe) : 'месяца'} закрыты.`)
          + (safe.spare != null && safe.spare > 0 ? ` Сверх обычных трат свободно <b class="sensitive">${esc(money(safe.spare, { decimals: 0 }))}</b>.` : '');
    return `<section class="card card--tone-balance t-bal" style="--i:1" aria-labelledby="h-bal">
      <div class="card__head"><h2 class="card__title" id="h-bal">Обзор баланса</h2></div>
      <div class="bal__main"><p class="bal__note">${note}</p></div>
      ${C.donut(bal > 0 ? [
      { label: 'Впереди платежи', value: Math.min(bal, safe.reserved), color: 'var(--d2)' },
      { label: 'На обычные траты', value: safe.spare != null ? Math.max(0, Math.min(safe.free, safe.living)) : 0, color: 'var(--d1)' },
      { label: safe.spare != null ? 'Свободно сверх' : 'Свободно', value: Math.max(0, safe.spare != null ? safe.spare : safe.free), color: 'var(--d3)' },
    ] : [], { center: money(bal, { decimals: 0 }), sub: 'на балансе', label: 'Из чего состоит баланс' })}
      <div class="bal__stats">
        <div class="well"><span class="label">Чистая позиция</span><b class="num sensitive ${v.signed(net)}">${esc(money(net, { decimals: 0 }))}</b><small class="faint">баланс + накопления − долги</small></div>
        <div class="well"><span class="label">Впереди платежи</span><b class="num sensitive">${esc(money(safe.reserved, { decimals: 0 }))}</b><small class="faint">${safe.reserved > 0 ? `${untilText(safe)} · обязательные` : 'всё оплачено'}</small></div>
      </div>
    </section>`;
  };

  const saveCard = (st, now, cur) => {
    const sav = S.savings(st, now);
    const needs = S.monthlyNeeds(st, now);
    const bab = S.babylon(st, cur, now);
    const months = needs > 0 ? sav / needs : 0;
    const hasIncome = bab.income > 0;
    const gap = Math.max(0, bab.target.save - bab.actual.save);
    const rate = st.settings.saveRate;
    const debtLabel = bab.hasDebts ? 'Долги' : 'Рост';
    const forGoals = FT.goals.totalSaved(st, now);
    const well = hasIncome
      ? `<div class="well__info"><span class="label">Отложено в этом месяце</span><b class="num sensitive">${esc(money(bab.actual.save, { decimals: 0 }))} <span class="faint" style="font-weight:400">из ${esc(money(bab.target.save, { decimals: 0 }))}</span></b></div>
         <div class="well__act">${gap > 0.5 ? `<button class="btn btn--sm btn--lime" data-action="save-gap">${icon('plus')}Заплатить себе ${esc(money(gap, { decimals: 0 }))}</button>` : `<p class="pos" style="font-size:13.5px;font-weight:500">${icon('check', { size: 14, cls: 'inl' })} Правило Аркада соблюдено</p>`}</div>`
      : `<p class="muted" style="font-size:13.5px">Как только появится доход, покажу, как разложить его по Аркаду: ${rate}% — себе, 70% — на жизнь, остальное — кредиторам.</p>`;
    return `<section class="card card--tone-save t-save" style="--i:3" aria-labelledby="h-save">
      <div class="card__head"><h2 class="card__title" id="h-save">${icon('gem')}Правило Аркада</h2><div class="card__tools"><span class="pill pill--lime">${rate}% себе</span></div></div>
      <div class="scard">
        <div class="scard__main"><p class="label">${needs > 0 ? `Запас на <b>${String(months.toFixed(1)).replace('.', ',')}</b> ${months >= 1 && months < 1.05 ? 'месяц' : 'мес.'} обязательной жизни` : 'Накопления — ваша защита от тревоги'}</p>
          ${forGoals > 0 ? `<p class="label">Из них закреплено за целями: <b class="sensitive">${esc(money(Math.min(sav, forGoals), { decimals: 0 }))}</b></p>` : ''}</div>
        ${C.donut(hasIncome ? [
      { label: 'Жизнь', value: bab.actual.living, color: 'var(--d1)' },
      { label: debtLabel, value: bab.actual.debt, color: 'var(--d2)' },
      { label: 'Себе', value: bab.actual.save, color: 'var(--d3)' },
      { label: 'Ещё не распределено', value: Math.max(0, bab.income - bab.actual.living - bab.actual.debt - bab.actual.save), color: 'var(--d-rest)' },
    ] : [], { center: money(bab.income, { decimals: 0 }), sub: 'доход месяца', label: 'Как разошёлся доход месяца' })}
        <div class="well scard__well">${well}</div>
      </div>
    </section>`;
  };

  const LEVEL = { alert: 'alert', attention: 'attention', steady: 'steady', calm: 'calm' };
  const calmCard = (st, now) => {
    const c = S.calm(st, now);
    const parts = c ? c.parts : [{ max: 30, ratio: 0, tone: 'neg' }, { max: 30, ratio: 0, tone: 'neg' }, { max: 20, ratio: 0, tone: 'neg' }, { max: 20, ratio: 0, tone: 'neg' }];
    return `<section class="card card--tone-calm t-calm" style="--i:4" data-level="${c ? LEVEL[c.level.id] : 'none'}" aria-labelledby="h-calm">
      <div class="card__head"><h2 class="card__title" id="h-calm">Индекс спокойствия</h2><div class="card__tools"><button class="icon-btn icon-btn--sm" data-action="calm-info" aria-label="Из чего складывается индекс">${icon('info')}</button></div></div>
      ${C.donut(c ? c.parts.map((p, i) => ({ label: p.label, value: p.score, color: `var(--d${i + 1})` })).concat({ label: 'До 100 не хватает', value: Math.max(0, 100 - c.score), color: 'var(--d-rest)' }) : [],
      { center: c ? `${c.score} из 100` : '', sub: c ? c.level.label : '', label: 'Из чего складывается индекс спокойствия', fmt: (n) => `${Math.round(n)} б.` })}
      ${c ? `<ul class="calm-parts">${c.parts.map((p) => `<li><span class="calm-parts__name">${esc(p.label)}</span><span class="bar bar--sm bar--${p.tone}" style="--p:${p.ratio.toFixed(3)}"><span class="bar__fill"></span></span><span class="num faint">${Math.round(p.score)}/${p.max}</span></li>`).join('')}</ul>`
    : '<p class="muted" style="margin-top:12px;font-size:14px;text-align:center">Добавьте долги, обязательства или доходы — индекс покажет, насколько спокойно ваше положение.</p>'}
    </section>`;
  };

  /* «Ближайшие платежи» + ожидаемые поступления (если заданы источники дохода): всё по датам, доход — зелёной строкой */
  const upcomingCard = (st, now) => {
    const pays = S.upcoming(st, now, 14).map((o) => ({ date: o.date, html: v.occRow(o, st, now), pay: true }));
    const incomes = S.incomeEvents(st, now).filter((e) => !e.done && (e.missed || e.date <= FT.u.addDays(now, 14)))
      .map((e) => ({ date: e.date, html: v.incomeRow(e, now), pay: false }));
    const all = pays.concat(incomes).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.pay ? 1 : -1)));
    const shown = all.slice(0, FT.mode.isMinimum() ? 4 : 5);
    const title = incomes.length ? 'Платежи и поступления' : 'Ближайшие платежи';
    return `<section class="card t-up" style="--i:5" aria-labelledby="h-up">
      <div class="card__head"><h2 class="card__title" id="h-up">${title}</h2><a class="link-btn" href="#/load" aria-label="Все платежи">Все<span class="hide-sm">&nbsp;платежи</span>${icon('chev-r')}</a></div>
      ${shown.length ? `<div class="list">${shown.map((x) => x.html).join('')}</div>${all.length > shown.length ? `<p class="faint" style="margin-top:10px;font-size:13px">И ещё ${all.length - shown.length} в ближайшие две недели</p>` : ''}`
    : v.empty({ icon: 'check', title: 'Две недели без платежей', text: st.obligations.length + st.debts.length ? 'Всё оплачено — можно выдохнуть.' : 'Добавьте обязательства и долги — напомню, когда пора платить.', actions: st.obligations.length + st.debts.length ? '' : '<a class="btn btn--sm" href="#/load">Открыть «Нагрузку»</a>' })}
    </section>`;
  };

  /* ---------- цели ---------- */
  const goalsCard = (st, now) => {
    const G = FT.goals;
    const p = G.plan(st, now);
    const live = p.items.filter((i) => !i.collected && !i.overdue);
    const shown = p.items.slice(0, 3);
    const ov = { ok: ['pos', 'Всё вписывается'], tight: ['warn', 'Впритык'], over: ['warn', 'Не всё вписывается'] }[p.overall];
    const wishes = st.wishes.filter((w) => w.status === 'wish');
    const earned = wishes.filter((w) => FT.wishes.state(st, w) === 'earned').length;
    const wishLink = wishes.length ? `<button type="button" class="link-btn wish-link" data-action="open-wishes">${icon('gift')}Хотелки: ${wishes.length}${earned ? ` · заслужено ${earned}` : ''}${icon('chev-r')}</button>` : '';
    const row = (it, k) => `<button type="button" class="row" data-action="goal-open" data-id="${it.id}"${k != null ? ` style="--k:${k}"` : ''}>
        <span class="row__icon${it.collected ? ' row__icon--pos' : ''}">${icon(it.collected ? 'check' : G.type(it.goal.type).icon)}</span>
        <span class="row__main"><span class="row__title" style="display:block">${esc(it.goal.name)}</span>
          <span class="row__sub" style="display:block">${it.collected ? 'Собрано — осталось исполнить' : it.overdue ? 'Срок прошёл' : `${esc(money(it.saved, { decimals: 0 }))} из ${esc(money(it.goal.target, { decimals: 0 }))}`}</span>
          <span class="bar bar--sm${it.collected ? ' bar--pos' : ''}" style="--p:${it.progress.toFixed(3)};margin-top:8px"><span class="bar__fill"></span></span></span>
        <span class="row__side"><span class="row__amount num sensitive" style="display:block">${it.collected || it.overdue ? '' : esc(money(it.monthly, { decimals: 0 }))}</span><span class="faint" style="font-size:12px">${it.collected || it.overdue ? '' : 'в месяц'}</span></span>
      </button>`;
    return `<section class="card t-goals" style="--i:6" aria-labelledby="h-goals">
      <div class="card__head card__head--goals">
        <div class="gh__main"><h2 class="card__title" id="h-goals">${icon('flag')}Цели</h2>
          <span class="card__sub">${live.length ? `<span class="sensitive">${esc(money(p.totalMonthly, { decimals: 0 }))}</span> в месяц на ${FT.u.n(live.length, ['цель', 'цели', 'целей'])}` : p.items.length ? 'Всё собрано или требует нового срока' : 'Мечта с датой — уже план'}</span>
          ${ov ? `<span class="pill pill--${ov[0]} only-sm">${ov[1]}</span>` : ''}</div>
        <div class="gh__side">${ov ? `<span class="pill pill--${ov[0]} hide-sm">${ov[1]}</span>` : ''}<a class="link-btn" href="#/goals" aria-label="Все цели">Все цели${icon('chev-r')}</a></div></div>
      ${shown.length ? `<div class="list list--cols">${shown.map((it, k) => row(it, k)).join('')}</div>${p.items.length > shown.length ? `<p class="faint" style="margin-top:10px;font-size:13px">И ещё ${p.items.length - shown.length} в разделе «Цели»</p>` : ''}`
    : v.empty({ icon: 'flag', title: 'Поставьте первую цель', text: 'Название, сумма и срок — а сколько откладывать каждый месяц, посчитаю сам.', actions: `<button class="btn btn--sm btn--lime" data-action="goal-new">${icon('plus')}Поставить цель</button>` })}
      ${wishLink ? `<div class="goals-foot">${wishLink}</div>` : ''}
    </section>`;
  };

  const FILTERS = [['all', 'Все'], ['income', 'Доходы'], ['expense', 'Расходы'], ['save', 'Накопления']];
  const byFilter = (t) => local.filter === 'all'
    || (local.filter === 'income' && t.type === 'income')
    || (local.filter === 'expense' && (t.type === 'expense' || t.type === 'debt_payment'))
    || (local.filter === 'save' && (t.type === 'save' || t.type === 'unsave'));
  /** «и запланировано: +50 000 · −3 000» — операции этого месяца с будущей датой, в итог они войдут в свой день. */
  const plannedNote = (txs) => {
    const p = S.summarize(txs);
    const parts = [p.income > 0 ? money(p.income, { sign: true, decimals: 0 }) : '', p.expense > 0 ? money(-p.expense, { decimals: 0 }) : ''].filter(Boolean);
    return parts.length ? `<p class="flow-planned faint">И запланировано: <span class="num sensitive">${esc(parts.join(' · '))}</span> — войдёт в итог в свой день</p>` : '';
  };
  /* Mini: «Последние операции» — только список этого месяца и кнопки «Доход/Расход», без графика, фильтров и месяцев */
  const recentCard = (st, now, cur) => {
    const full = S.plannedTx(st, now).slice(0, 20).concat(S.monthTx(st, cur, now));
    const list = full.slice(0, v.touch() ? txCap() : 60);
    let k = 0;
    return `<section class="card t-flow t-recent" style="--i:4" aria-labelledby="h-flow">
      <div class="card__head"><h2 class="card__title" id="h-flow">Последние операции</h2>
        <div class="card__tools"><button class="icon-btn icon-btn--sm" data-action="qa-income" aria-label="Записать доход">${icon('plus')}</button><button class="icon-btn icon-btn--sm" data-action="qa-expense" aria-label="Записать расход">${icon('minus')}</button></div></div>
      <div class="tx-list">${list.length ? v.sbox('tx', list.length, 3, `<div class="list">${list.map((t) => v.txRow(t, st, Math.min(k++, 8), now)).join('')}</div>`) + moreBtn(full.length, list.length)
    : v.empty({ icon: 'receipt', title: 'Записей пока нет', text: 'Запишите доход или первую покупку — баланс посчитается сам.', actions: `<button class="btn btn--sm btn--lime" data-action="qa-income">${icon('plus')}Доход</button><button class="btn btn--sm btn--ink" data-action="qa-expense">${icon('minus')}Расход</button>` })}</div>
    </section>`;
  };

  const flowCard = (st, now, cur) => {
    if (FT.mode.isMinimum()) return recentCard(st, now, cur);
    if (!local.ym || local.ym > cur) local.ym = cur;
    const ym = local.ym;
    const m = S.monthSummary(st, ym, now);
    const all = S.monthTx(st, ym, now);
    const list = all.filter(byFilter);
    // запланированные (дата позже сегодня) — отдельной группой сверху, только у текущего месяца: вперёд месяцы не листаются
    const plannedAll = ym === cur ? S.plannedTx(st, now) : [];
    const planned = plannedAll.filter(byFilter).slice(0, txCap());
    const shown = list.slice(0, Math.max(0, txCap() - planned.length));
    const groups = [];
    shown.forEach((t) => {
      const g = groups[groups.length - 1];
      if (g && g.date === t.date) g.items.push(t); else groups.push({ date: t.date, items: [t] });
    });
    let k = 0;
    return `<section class="card t-flow" style="--i:7" aria-labelledby="h-flow">
      <div class="card__head">
        <h2 class="card__title" id="h-flow">Доходы и расходы</h2>
        <div class="card__tools"><div class="month-switch"><button class="icon-btn icon-btn--sm" data-action="home-prev" aria-label="Предыдущий месяц">${icon('chev-l')}</button><span class="month-switch__label" aria-live="polite">${esc(FT.u.monthName(ym))}</span><button class="icon-btn icon-btn--sm" data-action="home-next" aria-label="Следующий месяц" ${ym >= cur ? 'disabled' : ''}>${icon('chev-r')}</button></div></div>
      </div>
      <div class="flow-sum">
        <div><span class="label">Доходы</span><b class="big num sensitive pos">${esc(money(m.income, { decimals: 0 }))}</b></div>
        <div><span class="label">Расходы</span><b class="big num sensitive">${esc(money(m.expense, { decimals: 0 }))}</b></div>
        <div><span class="label">Доходы − расходы</span><b class="big num sensitive ${v.signed(m.net)}">${esc(money(m.net, { sign: true, decimals: 0 }))}</b>
          ${m.saved - m.unsaved > 0.5 ? `<small class="faint">из них отложено себе <span class="num sensitive">${esc(money(m.saved - m.unsaved, { decimals: 0 }))}</span></small>` : ''}</div>
      </div>
      ${plannedNote(plannedAll.filter((t) => t.date.startsWith(ym)))}
      ${all.length ? `<div class="flow-wrap">${C.donut(S.categoryBreakdown(st, ym, now).map((x) => ({ label: FT.cats.name(x.id, st), value: x.amount })),
        { center: money(m.expense, { decimals: 0 }), sub: `расходы · ${FT.u.monthName(ym).toLowerCase()}`, label: `Расходы за ${FT.u.monthName(ym)} по категориям` })}</div>` : ''}
      <div class="flow-tools">
        <div class="segmented" data-seg="home-filter" role="group" aria-label="Фильтр операций">${FILTERS.map(([k, l]) => `<button type="button" data-action="home-filter" data-f="${k}" aria-pressed="${local.filter === k}">${l}</button>`).join('')}</div>
        ${all.length + plannedAll.length ? `<div class="cluster"><button class="btn btn--sm btn--lime" data-action="qa-income">${icon('plus')}Доход</button><button class="btn btn--sm btn--ink" data-action="qa-expense">${icon('minus')}Расход</button></div>` : ''}
      </div>
      <div class="tx-list${local.replay ? ' replay' : ''}">
        ${groups.length + planned.length ? v.sbox('tx', shown.length + planned.length, 6,
    (planned.length ? `<div class="day-label day-label--planned"><span>Запланировано</span><span>в баланс — в свой день</span></div><div class="list">${planned.map((t) => v.txRow(t, st, Math.min(k++, 8), now)).join('')}</div>` : '')
    + groups.map((g) => `<div class="day-label"><span>${esc(FT.u.dayHeading(g.date, now))}</span></div><div class="list">${g.items.map((t) => v.txRow(t, st, Math.min(k++, 8))).join('')}</div>`).join(''))
    : v.empty({ icon: 'receipt', title: all.length + plannedAll.length ? 'В этом разделе пусто' : `В ${FT.u.monthIn(ym)} записей нет`, text: all.length + plannedAll.length ? 'Попробуйте другой фильтр.' : 'Запишите доход или первую покупку — и история начнёт строиться.', actions: all.length + plannedAll.length ? '' : `<button class="btn btn--sm btn--lime" data-action="qa-income">${icon('plus')}Доход</button><button class="btn btn--sm btn--ink" data-action="qa-expense">${icon('minus')}Расход</button>` })}
      </div>
      ${v.touch() ? moreBtn(list.length, shown.length) : (list.length > shown.length ? `<p class="faint" style="margin-top:12px;font-size:13px">Показаны последние ${TX_CAP} из ${list.length}. Остальные — в другом месяце или под другим фильтром.</p>` : '')}
    </section>`;
  };

  /* ---------- экран ---------- */
  home.render = (st) => {
    const now = todayFn();
    const cur = ymOf(now);
    const name = st.settings.userName || FT.tg.firstName();
    return `<div class="page home${FT.mode.isMinimum() ? ' home--mini' : ''}${SHOW_CALM ? '' : ' home--nocalm'}${st.settings.demo ? ' home--demo' : ''}">
      <header class="page-head home-head" style="--i:0">
        <h1 class="page-title">${esc(greeting())}${name ? `, ${esc(name)}` : ''}</h1>
        <p class="page-sub">${lede(st, now)}</p>
      </header>
      ${st.settings.demo ? `<div class="gnote demo-note">${icon('info')}<span>Вы смотрите демо-данные: операции, долги и цели — примеры. <button type="button" class="inline-link" data-action="demo-clear">Убрать демо и начать с нуля</button></span></div>` : ''}
      ${kpis(st, now, cur)}
      ${FT.mode.isMinimum() ? `${upcomingCard(st, now)}
      ${flowCard(st, now, cur)}` : `${balanceCard(st, now, cur)}
      ${upcomingCard(st, now)}
      ${SHOW_CALM ? calmCard(st, now) : ''}
      ${flowCard(st, now, cur)}
      ${goalsCard(st, now)}
      ${saveCard(st, now, cur)}`}
    </div>`;
  };

  home.mount = (root, ctx) => {
    local.replay = false;
    local.replayChart = false;
    fx.run(root, { fromZero: ctx.entering });
    C.bind(root);
  };

  /* ---------- действия ---------- */
  const rerender = () => FT.app.render({ animate: false });
  /* Месяц и фильтр меняют только карточку «Доходы и расходы» — остальную страницу не трогаем.
     Раньше перерисовывалась вся главная, и это было заметно как «зависание». */
  const replaceFlow = () => {
    const old = document.querySelector('#view .t-flow');
    if (!old) { rerender(); return; }
    const now = todayFn();
    const tpl = document.createElement('template');
    tpl.innerHTML = flowCard(FT.store.get(), now, ymOf(now)).trim();
    const el = tpl.content.firstElementChild;
    el.classList.add('no-anim');
    el.style.animation = 'none';
    ui.tip.hide();
    const oldH = old.offsetHeight;
    const hs = ui.hscrollState(old);
    old.replaceWith(el);
    v.fitBoxes(el);
    ui.hscroll(el, hs);
    // карточка стала короче — уменьшаем плавно, чтобы страница не «проваливалась» вместе с прокруткой
    if (el.offsetHeight < oldH - 8) { el.style.minHeight = `${oldH}px`; void el.offsetHeight; ui.relax(el); }
    C.bind(el);
    ui.segments(el);
    local.replay = false;
    local.replayChart = false;
  };
  ui.on('home-prev', () => { local.ym = addMonths(local.ym || ymOf(todayFn()), -1); local.replay = true; local.replayChart = true; replaceFlow(); });
  ui.on('home-next', () => { const cur = ymOf(todayFn()); if ((local.ym || cur) < cur) { local.ym = addMonths(local.ym, 1); local.replay = true; local.replayChart = true; replaceFlow(); } });
  ui.on('tx-more', () => { local.txLimit += 40; replaceFlow(); });
  ui.on('home-filter', (el) => { local.filter = el.dataset.f; local.replay = true; replaceFlow(); });
  ui.on('save-gap', () => FT.forms.saving());
  ui.on('save', () => FT.forms.saving());
  ui.on('pay-debt', (el) => FT.forms.payDebt(el.dataset.id, undefined, el.dataset.amount ? Number(el.dataset.amount) : undefined));
  ui.on('calm-info', () => {
    const c = S.calm(FT.store.get(), todayFn());
    if (!c) { ui.toast('Сначала добавьте данные — тогда индекс заработает'); return; }
    ui.sheet.open({
      title: `Индекс спокойствия: ${c.score}`,
      body: `<div class="stack">
        <p class="muted">Это не оценка вашей личности — это снимок положения «сегодня». Он собран из четырёх частей, и любую можно улучшить.</p>
        ${c.parts.map((p) => `<div class="stack-sm"><div class="between"><b>${esc(p.label)}</b><span class="num pill pill--${p.tone}">${Math.round(p.score)} из ${p.max}</span></div><div class="bar bar--sm bar--${p.tone}" style="--p:${p.ratio.toFixed(3)}"><span class="bar__fill"></span></div><p class="muted" style="font-size:13.5px">${esc(p.hint)}</p></div>`).join('')}
      </div>`,
    });
  });

  FT.views.home = home;
})(window.FT = window.FT || {});
