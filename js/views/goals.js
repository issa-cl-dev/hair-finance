/* ==========================================================================
   Hair Finance — Цели
   Сводка (сколько откладывать в месяц на все цели) · откуда берутся свободные деньги ·
   карточки целей с взносом, прогрессом и честной оценкой «влезает ли в бюджет».
   ========================================================================== */
(function (FT) {
  'use strict';

  const { esc, money, today: todayFn } = FT.u;
  const { sel: S, goals: G, icon, fx, v, ui, store } = FT;
  const st = () => store.get();
  const goalsView = { title: 'Цели' };
  const local = { done: false, tab: 'goals' };
  const num = (n) => esc(money(n, { decimals: 0 }));
  const rerender = () => FT.app.render({ animate: false });
  const PALETTE = ['var(--ink)', 'var(--slate)', 'var(--warn-fill)', 'var(--accent-strong)', 'var(--neg-fill)'];

  const pill = (verdict) => {
    const V = G.VERDICT[verdict];
    return `<span class="pill${V.tone ? ` pill--${V.tone}` : ''}">${esc(V.label)}</span>`;
  };
  const OVERALL = {
    ok: { t: 'Всё вписывается в бюджет', c: 'pos', i: 'check' },
    tight: { t: 'Получится, но впритык', c: 'warn', i: 'alert' },
    over: { t: 'Не всё вписывается — сдвиньте сроки', c: 'warn', i: 'alert' },
    unknown: { t: 'Укажите доход — оценю, реально ли', c: '', i: 'info' },
  };
  const when = (it) => (it.overdue
    ? 'срок прошёл'
    : `до ${G.fmtDate(it.goal.deadline)} · ${G.leftText(it.months)}`);

  /* ---------- шапка: сводка ---------- */
  const examples = (s, now) => {
    const needs = S.monthlyNeeds(s, now);
    const cushion = needs > 0 ? Math.round((needs * s.settings.bufferMonths) / 1000) * 1000 : 0;
    // то, что уже лежит в Сундуке и не закреплено за другими целями, — стартовый взнос в подушку
    const free = Math.floor(Math.max(0, S.savings(s, now) - G.totalSaved(s, now)) / 100) * 100;
    return [
      { name: 'iPad', months: 6 },
      { name: 'Поездка', months: 12 },
      { name: 'Ремонт', months: 12 },
      { name: 'Подушка безопасности', months: 12, target: cushion, start: cushion > free ? free : 0 },
    ];
  };

  const intro = (s, now) => `<section class="card card--tone-save t-ghero" style="--i:1" aria-labelledby="h-ghero">
      <div class="ghero ghero--intro">
        <div class="ghero__main">
          <h2 class="card__title" id="h-ghero">${icon('flag')}Мечта с датой — это уже план</h2>
          <p class="ghero__lead">Назовите цель, сумму и срок. Hair Finance посчитает, сколько откладывать каждый месяц, исходя из вашего дохода, обязательств, долгов и обычных трат, — и честно скажет, реально ли это.</p>
          <button class="btn btn--ink" data-action="goal-new">${icon('plus')}Поставить цель</button>
        </div>
        <div class="ghero__side">
          <span class="label">Или начните с готового</span>
          <div class="chips">${examples(s, now).map((e) => `<button type="button" class="chip--btn" data-action="goal-preset" data-name="${esc(e.name)}" data-months="${e.months}"${e.target ? ` data-target="${e.target}"` : ''}${e.start ? ` data-start="${e.start}"` : ''}>${esc(e.name)}</button>`).join('')}</div>
        </div>
      </div>
    </section>`;

  const hero = (s, now, p) => {
    if (!p.items.length) return intro(s, now);
    const c = p.cap;
    const live = p.items.filter((i) => !i.collected && !i.overdue);
    const denom = Math.max(c.surplus, p.totalMonthly) || 1;
    const funded = live.filter((i) => i.planned > 0);
    const seg = (val, bg, label) => (val > 0 ? `<span style="flex:${val};background:${bg}" title="${esc(label)}"></span>` : '');
    const hatch = 'repeating-linear-gradient(135deg, var(--warn-fill) 0 3px, transparent 3px 7px), var(--warn-bg)';
    const ov = OVERALL[p.overall] || OVERALL.unknown;
    const pct = c.surplus > 0 ? Math.round((p.totalMonthly / c.surplus) * 100) : null;
    const next = live[0];
    return `<section class="card card--tone-save t-ghero" style="--i:1" aria-labelledby="h-ghero">
      <div class="ghero">
        <div class="ghero__main">
          <h2 class="card__title" id="h-ghero">${icon('flag')}Откладывать на цели в месяц</h2>
          ${fx.hero(p.totalMonthly, { key: 'goals-month', size: 'xl' })}
          <p class="label">${live.length ? `${FT.u.n(live.length, ['цель', 'цели', 'целей'])}${pct != null ? ` · ${pct}% свободных денег` : ''}` : 'Активных целей нет'}</p>
          ${live.length ? `<span class="pill${ov.c ? ` pill--${ov.c}` : ''}">${icon(ov.i)}${esc(ov.t)}</span>` : ''}
        </div>
        <div class="ghero__side">
          ${c.known && live.length ? `<div class="stackbar" role="img" aria-label="Свободно в месяц ${num(c.surplus)}; на цели ${num(p.totalMonthly)}">
              ${funded.map((i, k) => seg(i.planned / denom, PALETTE[k % PALETTE.length], i.goal.name)).join('')}${seg(p.free / denom, 'var(--pos-fill)', 'Остаётся')}${seg(p.unfunded / denom, hatch, 'Не хватает')}
            </div>
            <div class="stack-legend">
              ${funded.map((i, k) => `<span><i style="background:${PALETTE[k % PALETTE.length]}"></i>${esc(i.goal.name)} <b class="num sensitive">${num(i.planned)}</b></span>`).join('')}
              ${p.free > 0 ? `<span><i style="background:var(--pos-fill)"></i>Остаётся <b class="num sensitive">${num(p.free)}</b></span>` : ''}
              ${p.unfunded > 0 ? `<span><i style="background:var(--warn-fill)"></i>Не хватает <b class="num sensitive">${num(p.unfunded)}</b></span>` : ''}
            </div>` : ''}
          <div class="facts">
            <div class="well well--dim"><span class="label">Собрано на всё</span><b class="num sensitive">${num(p.collected)}<small class="faint"> из ${num(p.needed)}</small></b></div>
            <div class="well well--dim"><span class="label">Ближайшая цель</span><b>${next ? `${esc(next.goal.name)}<small class="faint block">${esc(G.leftText(next.months).replace(/^остал(ось|ся) /, 'через '))}</small>` : '—'}</b></div>
          </div>
        </div>
      </div>
    </section>`;
  };

  /* ---------- откуда берутся свободные деньги ---------- */
  const capCard = (s, now, p, solo) => {
    const c = p.cap;
    const row = (label, value, cls, hint) => `<div class="kv"><span>${label}${hint ? ` <small class="faint">${esc(hint)}</small>` : ''}</span><b class="num sensitive ${cls || ''}">${value}</b></div>`;
    const dear = S.activeDebts(s).filter((d) => d.rate >= 25).sort((a, b) => b.rate - a.rate)[0];
    let body;
    if (!c.known) {
      body = `<p class="muted" style="max-width:46ch">Чтобы понять, сколько можно откладывать, нужен доход. Укажите его в настройках или просто записывайте поступления — я возьму среднее.</p>
        <a class="btn btn--sm" href="#/settings" style="margin-top:14px">${icon('sliders')}Указать доход</a>`;
    } else {
      body = `<div class="cap">
          ${row('Доход в месяц', `+${num(c.income)}`, 'pos', s.settings.monthlyIncome > 0 ? 'из настроек' : 'в среднем по истории')}
          ${row('Обязательства', `−${num(c.obligations)}`)}
          ${c.hasDebts ? row('Платежи по долгам', `−${num(c.debt)}`, '', 'по плану выхода') : ''}
          ${row('Обычные траты', `−${num(c.living)}`, '', { manual: 'указано вами', history: `в среднем за ${c.months} ${FT.u.plural(c.months, ['месяц', 'месяца', 'месяцев'])}`, forecast: 'прогноз по записям этого месяца', rule: 'пока по правилу Аркада: жизнь — 70%' }[c.basis])}
          <hr class="divider">
          ${row(`«Себе» ${s.settings.saveRate}%`, num(c.self), '', 'копится в Сундуке — тоже на цели')}
          ${row('Сверх «себе»', `${c.free < 0 ? '−' : ''}${num(Math.abs(c.free))}`, c.free < 0 ? 'neg' : '', c.hasDebts ? 'как «Остаётся» в Плане' : '')}
          <div class="kv kv--total"><span>Свободно на цели в месяц</span><b class="num sensitive">${num(c.surplus)}</b></div>
        </div>
        <button type="button" class="link-btn cap__edit" data-action="cap-spend">${icon('pencil', { size: 14 })}Указать свои обычные траты</button>
        ${c.raw < 0 ? `<p class="gnote gnote--warn">${icon('alert')}<span>Расходы выше дохода на ${num(-c.raw)} в месяц — откладывать пока не из чего.${v.screenLink('analytics', 'Найти «пробоины»')}</span></p>` : ''}`;
    }
    return `<section class="card t-cap${solo ? ' t-cap--solo' : ''}" style="--i:3" aria-labelledby="h-cap">
      <div class="card__head"><div><h2 class="card__title" id="h-cap">Сколько у вас свободно</h2><span class="card__sub">так считаю взнос в цели</span></div></div>
      ${body}
      <p class="faint cap__note">Свободные деньги делятся между целями по срокам: чем ближе срок, тем раньше цель получает свою долю. Комфортным считаю взнос до 70% свободных денег — остальное оставляю на неожиданности.</p>
      ${dear ? `<p class="gnote">${icon('flame')}<span>Есть дорогой долг «${esc(dear.name)}» под ${String(dear.rate).replace('.', ',')}%. Его закрытие выгоднее накоплений, поэтому цели лучше брать небольшие или с дальним сроком.${v.screenLink('plan', 'План выхода')}</span></p>` : ''}
    </section>`;
  };

  /* ---------- карточка цели ---------- */
  const monthLine = (it) => {
    if (it.collected || it.overdue) return '';
    if (it.toPay <= 0) return '';   // всё внесено — это и так видно по «Собрано … из …» и шкале
    if (it.paidNow > 0) return `<span class="goal__month">Внесено ${num(it.paidNow)} · осталось <b class="num sensitive">${num(it.toPay)}</b></span>`;
    return `<span class="goal__month">В этом месяце внести <b class="num sensitive">${num(it.toPay)}</b></span>`;
  };

  const goalCard = (it, p, i) => {
    const g = it.goal;
    const type = G.type(g.type);
    const adv = G.advice(it, p);
    const note = (it.verdict === 'tight' || it.verdict === 'over' || it.verdict === 'overdue')
      ? `<div class="gnote gnote--warn">${icon('alert')}<span>${esc(adv.short)}${adv.fit ? ` <button type="button" class="inline-link" data-action="goal-fit" data-id="${g.id}" data-date="${adv.fit.date}">Поставить срок: ${esc(G.fmtDate(adv.fit.date))}</button>` : ` <button type="button" class="inline-link" data-action="goal-open" data-id="${g.id}">Подробнее</button>`}</span></div>`
      : '';
    const tone = it.verdict === 'ok' || it.verdict === 'done' ? 'pos' : it.verdict === 'unknown' ? '' : 'warn';
    return `<article class="card goal goal--${it.verdict}" style="--i:${3 + i}">
      <button type="button" class="goal__head" data-action="goal-open" data-id="${g.id}" aria-label="Открыть цель: ${esc(g.name)}">
        <span class="row__icon${tone ? ` row__icon--${tone}` : ''}">${icon(type.icon)}</span>
        <b class="goal__name">${esc(g.name)}</b>
        ${pill(it.verdict)}
        <span class="goal__when">${esc(when(it))}</span>
      </button>
      <div class="goal__nums"><span class="label">${it.collected ? 'Нужная сумма' : 'Откладывать'}</span>
        <b class="goal__big num sensitive">${it.collected ? num(g.target) : num(it.monthly)}${it.collected ? '' : '<small> в месяц</small>'}</b></div>
      <div class="goal__bar">
        <span class="bar${it.collected ? ' bar--pos' : ''}" style="--p:${it.progress.toFixed(3)};--d:${i * 70}" role="img" aria-label="Собрано ${Math.round(it.progress * 100)}%"><span class="bar__fill"></span></span>
        <div class="goal__prog"><span>Собрано <b class="num sensitive">${num(it.saved)}</b> <span class="faint">из ${num(g.target)}</span></span><b class="num">${Math.round(it.progress * 100)}%</b></div>
      </div>
      <div class="goal__foot">
        ${monthLine(it) || '<span></span>'}
        ${it.collected
    ? `<button class="btn btn--sm btn--lime" data-action="goal-done" data-id="${g.id}">${icon('check')}Достигнута</button>`
    : `<button class="btn btn--sm btn--ink" data-action="goal-add" data-id="${g.id}">${icon('plus')}Внести</button>`}
      </div>
      ${note}
    </article>`;
  };

  const doneRow = (g) => `<button type="button" class="row" data-action="goal-open" data-id="${g.id}">
      <span class="row__icon row__icon--pos">${icon('check')}</span>
      <span class="row__main"><span class="row__title" style="display:block">${esc(g.name)}</span><span class="row__sub" style="display:block">Достигнута ${esc(g.doneAt ? FT.u.fmtDay(g.doneAt) : '')}</span></span>
      <span class="row__side"><span class="row__amount num sensitive faint">${num(g.spent || g.target)}</span></span></button>`;

  const goalSections = (s, now, p) => {
    const done = s.goals.filter((g) => g.status === 'done').sort((a, b) => (a.doneAt < b.doneAt ? 1 : -1));
    return `${hero(s, now, p)}
      ${p.items.length ? `<section class="card t-list t-glist" style="--i:2" aria-labelledby="h-glist">
        <div class="card__head"><h2 class="card__title" id="h-glist">Мои цели${v.count(p.items.length, ['активная цель', 'активные цели', 'активных целей'])}</h2></div>
        ${v.sbox('goals', p.items.length, 6, `<div class="goal-grid">${p.items.map((it, i) => goalCard(it, p, i)).join('')}</div>`, '.goal')}
      </section>` : ''}
      ${FT.mode.isMinimum() ? '' : capCard(s, now, p, !p.items.length)}
      ${done.length ? `<section class="card t-gdone" style="--i:4" aria-labelledby="h-gdone">
        <button class="link-btn" data-action="goals-toggle-done" aria-expanded="${local.done}" id="h-gdone">${icon(local.done ? 'chev-u' : 'chev-d')}Достигнутые цели (${done.length})</button>
        ${local.done ? `<div style="margin-top:12px">${v.sbox('gdone', done.length, 5, `<div class="list">${done.map(doneRow).join('')}</div>`)}</div>` : ''}
      </section>` : ''}`;
  };

  /* Страница делится на две вкладки: «Цели» (на что копим) и «Хотелки» (что хочется и за что себя наградить).
     Кнопка «Добавить» живёт в шапке страницы и меняется вместе с вкладкой — всегда на виду, на любом экране. */
  const COPY = {
    goals: { title: 'Цели', sub: 'Назовите мечту и срок — Hair Finance посчитает, сколько откладывать каждый месяц.', add: 'Добавить цель', act: 'goal-new' },
    wishes: { title: 'Хотелки', sub: 'Всё, чего хочется, — с ценой и наградой за достижение. Заработанное открывается само.', add: 'Добавить хотелку', act: 'wish-new' },
  };
  /** Оба варианта подписи в одной ячейке сетки, виден один: заголовок, подпись и кнопка «Добавить» не меняют размер при смене вкладки. */
  const swap = (tab, key) => `<span class="swap">${Object.keys(COPY).map((t) => `<span class="swap__i${t === tab ? ' is-on' : ''}"${t === tab ? '' : ' aria-hidden="true"'}>${COPY[t][key]}</span>`).join('')}</span>`;
  goalsView.render = (s) => {
    const now = todayFn();
    const tab = local.tab === 'wishes' ? 'wishes' : 'goals';
    const c = COPY[tab];
    const p = G.plan(s, now);
    const nG = s.goals.filter((g) => g.status === 'active').length;
    const nW = FT.wishView.count(s);
    const earned = s.wishes.filter((w) => w.status === 'wish' && FT.wishes.state(s, w) === 'earned').length;
    const anim = local.anim;
    local.anim = '';
    return `<div class="page goals${anim ? ` goals--in-${anim}` : ''}">
      <header class="page-head page-head--row" style="--i:0"><h1 class="page-title">${swap(tab, 'title')}</h1>
        <p class="page-sub">${swap(tab, 'sub')}</p>
        <button class="btn btn--ink head-add" data-action="${c.act}" aria-label="${c.add}">${icon('plus')}${swap(tab, 'add')}</button></header>
      <div class="goals-tabs" style="--i:0"><div class="segmented segmented--full" data-seg="goals-tab" role="group" aria-label="Раздел">
        <button type="button" data-action="goals-tab" data-tab="goals" aria-pressed="${tab === 'goals'}">${icon('flag', { size: 16 })}Цели${nG ? `<span class="seg-count">${nG}</span>` : ''}</button>
        <button type="button" data-action="goals-tab" data-tab="wishes" aria-pressed="${tab === 'wishes'}">${icon('gift', { size: 16 })}Хотелки${nW ? `<span class="seg-count">${nW}</span>` : ''}${earned ? '<i class="seg-dot" title="Есть заслуженная награда"></i>' : ''}</button>
      </div></div>
      ${tab === 'wishes' ? FT.wishView.sections(s, now) : goalSections(s, now, p)}
    </div>`;
  };
  goalsView.mount = (root, ctx) => fx.run(root, { fromZero: ctx.entering });

  /* ---------- подробности ---------- */
  const detail = (id) => {
    const s = st();
    const g = s.goals.find((x) => x.id === id);
    if (!g) return;
    const now = todayFn();
    const type = G.type(g.type);
    const moves = s.transactions.filter((t) => t.goalId === id && (t.type === 'save' || t.type === 'unsave')).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt - a.createdAt)).slice(0, 5);
    const history = moves.length ? `<div><div class="label" style="margin-bottom:6px">Последние взносы</div><div class="well well--dim">${moves.map((t) => `<div class="kv"><span>${esc(FT.u.fmtDay(t.date))}</span><b class="num ${t.type === 'save' ? '' : 'faint'}">${t.type === 'save' ? '' : '−'}${num(t.amount)}</b></div>`).join('')}</div></div>` : '';

    if (g.status === 'done') {
      ui.sheet.open({
        title: g.name,
        body: `<div class="stack">
          <div class="tx-hero"><b class="num sensitive">${num(g.spent || g.target)}</b><span class="pill pill--pos">${icon('check')}Достигнута ${esc(g.doneAt ? FT.u.fmtDay(g.doneAt) : '')}</span></div>
          <div class="well well--dim"><div class="kv"><span>Тип</span><b>${esc(type.name)}</b></div><div class="kv"><span>Планировали</span><b class="num">${num(g.target)}</b></div></div>
          ${history}
        </div>`,
        footer: `<button class="btn btn--block btn--ghost" data-action="goal-reopen" data-id="${g.id}">${icon('repeat')}Вернуть в работу</button><button class="btn btn--block btn--ghost" data-action="goal-edit" data-id="${g.id}">${icon('pencil')}Изменить</button>`,
      });
      return;
    }

    const p = G.plan(s, now);
    const it = p.items.find((x) => x.id === id);
    const adv = G.advice(it, p);
    const V = G.VERDICT[it.verdict];
    ui.sheet.open({
      title: g.name,
      body: `<div class="stack">
        ${it.collected ? `<div class="tx-hero"><b class="num sensitive">${num(it.saved)}</b><span class="pill pill--pos">${icon('check')}Нужная сумма собрана</span></div>`
    : `<div class="stack-sm">${fx.hero(it.monthly, { size: 'lg', key: '', unit: `${FT.u.currencySymbol()} в месяц` })}<span class="label">нужно откладывать</span></div>`}
        <div class="bar-row"><div class="bar-row__top"><span class="label">Собрано</span><b class="num sensitive">${Math.round(it.progress * 100)}% · ${num(it.saved)} из ${num(g.target)}</b></div>
          <div class="bar${it.collected ? ' bar--pos' : ''}" style="--p:${it.progress.toFixed(3)}"><span class="bar__fill"></span></div></div>
        <div class="well well--dim">
          <div class="kv"><span>Тип</span><b>${esc(type.name)}</b></div>
          <div class="kv"><span>Осталось собрать</span><b class="num sensitive">${num(it.remaining)}</b></div>
          <div class="kv"><span>Срок</span><b>${it.overdue ? 'прошёл' : `до ${esc(G.fmtDate(g.deadline))}`}</b></div>
          ${it.overdue ? '' : `<div class="kv"><span>Осталось</span><b>${esc(FT.u.fmtMonths(it.months))}</b></div>`}
          ${it.collected || it.overdue ? '' : `<div class="kv"><span>В этом месяце</span><b class="num sensitive">${it.toPay > 0 ? `внести ${num(it.toPay)}` : 'всё внесено'}</b></div>`}
          ${g.startAmount > 0 ? `<div class="kv"><span>Было отложено до цели</span><b class="num sensitive">${num(g.startAmount)}</b></div>` : ''}
        </div>
        ${it.collected ? '' : `<div class="well"><div class="between" style="margin-bottom:8px"><b>Как это вписывается в бюджет</b><span class="pill${V.tone ? ` pill--${V.tone}` : ''}">${esc(V.label)}</span></div><p class="muted" style="font-size:14px">${esc(adv.text)}</p>
          ${adv.fit && it.verdict !== 'ok' ? `<button type="button" class="btn btn--sm btn--lime" style="margin-top:12px" data-action="goal-fit" data-id="${g.id}" data-date="${adv.fit.date}">${icon('calendar')}Поставить срок: ${esc(G.fmtDate(adv.fit.date))}</button>` : ''}</div>`}
        ${history}
        ${it.collected ? '' : `<button type="button" class="link-btn" style="justify-self:start" data-action="goal-done" data-id="${g.id}">${icon('check')}Уже куплено — отметить достигнутой</button>`}
      </div>`,
      footer: `${it.collected
    ? `<button class="btn btn--block btn--lime" data-action="goal-done" data-id="${g.id}">${icon('check')}Цель достигнута</button>`
    : `<button class="btn btn--block btn--ink" data-action="goal-add" data-id="${g.id}">${icon('plus')}Внести в цель</button>`}<button class="btn btn--block btn--ghost" data-action="goal-edit" data-id="${g.id}">${icon('pencil')}Изменить</button>`,
    });
  };

  /* ---------- действия ---------- */
  let tabToken = 0;
  ui.on('goals-tab', (el) => {
    const to = el.dataset.tab === 'wishes' ? 'wishes' : 'goals';
    if (to === local.tab) return;
    local.tab = to;
    const page = el.closest('.goals');
    if (!page || v.calm()) { rerender(); return; }
    const dir = to === 'wishes' ? 'r' : 'l';
    v.pressSeg(el);
    page.classList.add(`goals--out-${dir}`);
    const token = ++tabToken;
    setTimeout(() => { if (token !== tabToken) return; local.anim = dir; rerender(); }, 110);
  });
  /** Открыть вкладку «Хотелки» (с главной, из тоста, из подсказки) и при желании сразу нужную хотелку. */
  goalsView.openWishes = (id) => {
    local.tab = 'wishes';
    if (FT.app.route() !== 'goals') location.hash = '#/goals'; else rerender();
    if (id) setTimeout(() => FT.wishView.open(id), 420);
  };
  ui.on('goal-open', (el) => detail(el.dataset.id));
  ui.on('goal-new', () => FT.forms.goal());
  ui.on('goal-preset', (el) => FT.forms.goal(null, { name: el.dataset.name, months: el.dataset.months, target: Number(el.dataset.target) || 0, start: Number(el.dataset.start) || 0 }));
  ui.on('goals-toggle-done', () => { local.done = !local.done; rerender(); });
  ui.on('goal-reopen', (el) => { store.reopenGoal(el.dataset.id); ui.sheet.close(); ui.toast('Цель снова в работе'); });
  ui.on('goal-fit', (el) => {
    const g = st().goals.find((x) => x.id === el.dataset.id);
    if (!g) return;
    store.upsertGoal({ ...g, deadline: el.dataset.date });
    ui.sheet.close();
    ui.toast(`Срок цели «${g.name}» — до ${G.fmtDate(el.dataset.date)}. Взнос пересчитан`);
  });

  FT.views.goals = goalsView;
})(window.FT = window.FT || {});
