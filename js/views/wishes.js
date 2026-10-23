/* ==========================================================================
   Hair Finance — Хотелки (вкладка на странице «Цели»)
   Сводка · фильтры · список по приоритетам с наградами · подробности хотелки.
   ========================================================================== */
(function (FT) {
  'use strict';

  const { esc, money, today: todayFn } = FT.u;
  const { wishes: W, goals: G, cats, icon, fx, v, ui, store } = FT;
  const st = () => store.get();
  const wishView = {};
  const local = { filter: 'all', cat: 'all' };
  const num = (n) => esc(money(n, { decimals: 0 }));
  const rerender = () => FT.app.render({ animate: false });

  const FILTERS = [['all', 'Все'], ['rewards', 'Награды'], ['bought', 'Исполнено']];

  const examples = [
    { name: 'Наушники' }, { name: 'Кроссовки' }, { name: 'Ужин в ресторане' }, { name: 'Массаж' },
  ];

  /* ---------- сводка ---------- */
  const summary = (s, now) => {
    const sm = W.summary(s, now);
    const far = sm.months && sm.months > 60;   // больше пяти лет — цифра теряет смысл, честнее сказать словами
    const time = !sm.total ? 'Укажите цену — посчитаю'
      : far ? 'Больше 5 лет'
        : sm.months ? `≈ ${FT.u.fmtMonths(sm.months)}`
          : sm.free === 0 ? 'Свободных денег пока нет' : 'Укажите доход в настройках';
    const timeNote = far ? `свободных денег после целей мало (${money(sm.free, { decimals: 0 })} в месяц)`
      : sm.months ? `свободных денег после целей (${money(sm.free, { decimals: 0 })} в месяц)`
        : 'если копить без целей и долгов — точнее после дохода';
    return `<section class="card card--tone-balance t-wsum" style="--i:1" aria-labelledby="h-wsum">
      <div class="ghero">
        <div class="ghero__main">
          <h2 class="card__title" id="h-wsum">${icon('gift')}Список хотелок</h2>
          ${fx.hero(sm.total, { key: 'wish-total', size: 'xl' })}
          <p class="label">${sm.count ? `${FT.u.n(sm.count, ['хотелка', 'хотелки', 'хотелок'])}${sm.unpriced ? ` · у ${sm.unpriced} цена не указана` : ''}` : 'Пока ничего нет'}</p>
          ${sm.earned.length ? `<span class="pill pill--lime">${icon('gift')}Заслужено наград: ${sm.earned.length}</span>` : ''}
        </div>
        <div class="ghero__side">
          <div class="facts">
            <div class="well well--dim"><span class="label">Чтобы купить всё</span><b>${esc(time)}</b><small class="faint block">${esc(sm.total ? timeNote : 'сумма всех хотелок с ценой')}</small></div>
            <div class="well well--dim"><span class="label">Уже исполнено</span><b class="num sensitive">${sm.boughtCount ? num(sm.boughtSum) : '—'}</b><small class="faint block">${sm.boughtCount ? FT.u.n(sm.boughtCount, ['хотелка', 'хотелки', 'хотелок']) : 'награды ещё впереди'}</small></div>
          </div>
          <p class="gnote">${icon('clock')}<span>Правило 30 дней: запишите — и подождите. Если через месяц хочется так же сильно, это настоящая хотелка, а не порыв.</span></p>
        </div>
      </div>
    </section>`;
  };

  /* ---------- строки ---------- */
  const row = (w, s, now, k) => {
    const state = W.state(s, w);
    const t = W.trigger(s, w);
    const cat = cats.get(w.category, s);
    const wt = W.waiting(w, now);
    const sub = [cat.name, state === 'bought' ? `исполнено ${FT.u.fmtShort(w.doneAt)}` : wt.matured ? 'проверена временем' : `в списке ${wt.days} ${FT.u.plural(wt.days, ['день', 'дня', 'дней'])}`].join(' · ');
    const reward = t && state !== 'bought'
      ? `<span class="wrow__reward"><span class="bar bar--sm${t.met ? ' bar--pos' : ''}" style="--p:${t.progress.toFixed(3)}"><span class="bar__fill"></span></span><span class="wrow__rlabel">${t.met ? `Награда открыта · ${esc(t.label)}` : esc(t.label)}</span></span>`
      : '';
    const ic = state === 'earned' ? 'gift' : state === 'bought' ? 'check' : cat.icon;
    const tone = state === 'earned' ? ' row__icon--lime' : state === 'bought' ? ' row__icon--pos' : '';
    const side = state === 'locked' ? `<span class="faint wrow__side">${icon('lock', { size: 12, cls: 'inl' })} ${Math.round(t.progress * 100)}%</span>`
      : state === 'earned' ? '<span class="pill pill--lime wrow__pill">Заслужено</span>' : '';
    return `<button type="button" class="row wrow wrow--${state}" data-action="wish-open" data-id="${w.id}" style="--k:${k}">
      <span class="row__icon${tone}">${icon(ic)}</span>
      <span class="row__main"><span class="row__title" style="display:block">${esc(w.name)}</span><span class="row__sub" style="display:block">${esc(sub)}</span>${reward}</span>
      <span class="row__side"><span class="row__amount num sensitive" style="display:block">${state === 'bought' ? num(w.spent || w.price) : w.price > 0 ? num(w.price) : '—'}</span>${side}</span>
    </button>`;
  };

  const group = (title, list, s, now, state) => {
    if (!list.length) return '';
    const total = list.reduce((a, w) => a + w.price, 0);
    return `<div class="day-label"><span>${esc(title)} · ${list.length}</span>${total > 0 ? `<span class="num sensitive">${num(total)}</span>` : ''}</div>
      <div class="list">${list.map((w) => row(w, s, now, Math.min(state.k++, 8))).join('')}</div>`;
  };

  const listCard = (s, now) => {
    const all = s.wishes;
    const active = all.filter((w) => w.status === 'wish');
    const bought = all.filter((w) => w.status === 'bought');
    const withReward = active.filter((w) => W.trigger(s, w));
    const base = local.filter === 'bought' ? bought.slice().sort((a, b) => (a.doneAt < b.doneAt ? 1 : -1))
      : local.filter === 'rewards' ? W.sorted(s, withReward) : W.sorted(s, active);
    const cat = (w) => local.cat === 'all' || w.category === local.cat;
    const list = base.filter(cat);

    const cnt = { all: active.length, rewards: withReward.length, bought: bought.length };
    const seg = `<div class="segmented" data-seg="wish-filter" role="group" aria-label="Что показать">${FILTERS.map(([k, l]) => `<button type="button" data-action="wishes-filter" data-f="${k}" aria-pressed="${local.filter === k}">${l}<span class="seg-count">${cnt[k]}</span></button>`).join('')}</div>`;
    const catIds = [...new Set(base.map((w) => w.category))];
    const chips = catIds.length > 1 ? `<div class="chips chips--scroll" data-hs="wishes" role="group" aria-label="Категории" style="margin-top:14px">
        <button type="button" class="chip--btn" data-action="wishes-cat" data-c="all" aria-pressed="${local.cat === 'all'}">Все</button>
        ${catIds.map((id) => `<button type="button" class="chip--btn" data-action="wishes-cat" data-c="${esc(id)}" aria-pressed="${local.cat === id}">${icon(cats.icon(id, s), { size: 16 })}${esc(cats.name(id, s))}</button>`).join('')}
      </div>` : '';

    const anim = local.anim;
    local.anim = '';
    let body;
    const state = { k: 0 };
    if (local.filter === 'bought') {
      body = list.length ? `<div class="list">${list.map((w) => row(w, s, now, Math.min(state.k++, 8))).join('')}</div>`
        : v.empty({ icon: 'check', title: 'Исполненных хотелок пока нет', text: 'Когда купите что-то из списка, оно появится здесь — с датой и суммой.' });
    } else if (!list.length) {
      body = active.length ? v.empty({ icon: 'gift', title: local.filter === 'rewards' ? 'Наград пока нет' : 'В этой категории пусто', text: local.filter === 'rewards' ? 'Добавьте хотелку и привяжите награду к цели, долгу или этапу — она «откроется», когда вы дойдёте до условия.' : 'Попробуйте другую категорию.' })
        : intro();
    } else {
      const earned = list.filter((x) => W.state(s, x) === 'earned');
      const rest = list.filter((x) => W.state(s, x) !== 'earned');
      body = group('Награда заслужена', earned, s, now, state)
        + W.PRIORITIES.map((p) => group(p.label, rest.filter((x) => x.priority === p.id), s, now, state)).join('');
    }
    return `<section class="card t-wlist" style="--i:2" aria-labelledby="h-wlist">
      <div class="card__head"><h2 class="card__title" id="h-wlist">Мои хотелки${v.count(active.length, ['хотелка', 'хотелки', 'хотелок'])}</h2></div>
      <div class="flow-tools wish-tools">${seg}</div>
      ${chips}
      <div class="wish-body${anim ? ` wish-body--in-${anim}` : ''}">${list.length ? v.sbox('wishes', list.length, 6, body) : body}</div>
    </section>`;
  };

  const intro = () => `<div class="empty">
      <span class="empty__icon">${icon('gift')}</span><b>Выпишите всё, чего хочется</b>
      <p>Цена, категория, приоритет — и награда за достижение: например, «ужин в ресторане, когда закрою микрозайм». Награда откроется сама.</p>
      <div class="cluster" style="justify-content:center"><button class="btn btn--sm btn--lime" data-action="wish-new">${icon('plus')}Добавить хотелку</button></div>
      <div class="chips" style="justify-content:center;margin-top:6px">${examples.map((e) => `<button type="button" class="chip--btn" data-action="wish-preset" data-name="${esc(e.name)}">${esc(e.name)}</button>`).join('')}</div>
    </div>`;

  wishView.sections = (s, now) => `${summary(s, now)}${listCard(s, now)}`;
  wishView.count = (s) => s.wishes.filter((w) => w.status === 'wish').length;

  /* ---------- подробности ---------- */
  wishView.open = (id) => {
    const s = st();
    const w = s.wishes.find((x) => x.id === id);
    if (!w) return;
    const now = todayFn();
    const cat = cats.get(w.category, s);
    const state = W.state(s, w);
    const t = W.trigger(s, w);
    const wt = W.waiting(w, now);
    const pr = W.PRIORITY[w.priority];
    const goal = w.goalId && s.goals.find((g) => g.id === w.goalId);
    const sm = W.summary(s, now);

    if (state === 'bought') {
      ui.sheet.open({
        title: w.name,
        body: `<div class="stack">
          <div class="tx-hero"><b class="num sensitive">${num(w.spent || w.price)}</b><span class="pill pill--pos">${icon('check')}Исполнено ${esc(w.doneAt ? FT.u.fmtDay(w.doneAt) : '')}</span></div>
          <div class="well well--dim"><div class="kv"><span>Категория</span><b>${esc(cat.name)}</b></div>${w.price > 0 ? `<div class="kv"><span>Планировали</span><b class="num sensitive">${num(w.price)}</b></div>` : ''}${w.note ? `<div class="kv"><span>Заметка</span><b>${esc(w.note)}</b></div>` : ''}</div>
        </div>`,
        footer: `<button class="btn btn--block btn--ghost" data-action="wish-reopen" data-id="${w.id}">${icon('repeat')}Вернуть в список</button><button class="btn btn--block btn--ghost" data-action="wish-edit" data-id="${w.id}">${icon('pencil')}Изменить</button>`,
      });
      return;
    }

    const rewardBlock = t ? `<div class="well wish-reward-card${t.met ? ' is-met' : ''}">
        <div class="between" style="margin-bottom:10px"><b>${icon(t.met ? 'gift' : 'lock', { size: 18, cls: 'inl' })} ${esc(t.label)}</b><span class="pill${t.met ? ' pill--lime' : ''}">${t.met ? 'Открыта' : `${Math.round(t.progress * 100)}%`}</span></div>
        <div class="bar${t.met ? ' bar--pos' : ''}" style="--p:${t.progress.toFixed(3)}"><span class="bar__fill"></span></div>
        <p class="muted" style="font-size:14px;margin-top:10px">${esc(t.text)}</p>
        ${t.type === 'milestone' ? `<button type="button" class="btn btn--sm ${t.met ? 'btn--ghost' : 'btn--lime'}" style="margin-top:12px" data-action="wish-milestone" data-id="${w.id}">${icon('check')}${t.met ? 'Снять отметку' : 'Этап выполнен'}</button>` : ''}
        ${t.broken ? `<button type="button" class="btn btn--sm" style="margin-top:12px" data-action="wish-edit" data-id="${w.id}">${icon('pencil')}Выбрать другую награду</button>` : ''}
      </div>` : '';

    const monthsNeeded = w.price > 0 && sm.free > 0 ? Math.max(1, Math.ceil(w.price / sm.free)) : 0;
    const afford = monthsNeeded && monthsNeeded <= 60
      ? `Из свободных денег после целей (${money(sm.free, { decimals: 0 })} в месяц) это ≈ ${FT.u.fmtMonths(monthsNeeded)} накопления.`
      : monthsNeeded ? 'Свободных денег после целей сейчас мало — эта хотелка подождёт или станет целью с дальним сроком.' : '';
    const cool = wt.matured ? `В списке ${wt.days} ${FT.u.plural(wt.days, ['день', 'дня', 'дней'])} — хотелка проверена временем.` : `В списке ${wt.days} ${FT.u.plural(wt.days, ['день', 'дня', 'дней'])}. Подождите ещё ${wt.left} — если хочется так же, это настоящая хотелка.`;

    ui.sheet.open({
      title: w.name,
      body: `<div class="stack">
        <div class="tx-hero"><b class="num sensitive">${w.price > 0 ? num(w.price) : 'Цена не указана'}</b><span class="pill${w.priority === 'high' ? ' pill--lime' : ''}">${esc(pr.label)}</span></div>
        <div class="well well--dim">
          <div class="kv"><span>Категория</span><b>${esc(cat.name)}</b></div>
          <div class="kv"><span>В списке</span><b>${wt.days} ${FT.u.plural(wt.days, ['день', 'дня', 'дней'])}</b></div>
          ${w.note ? `<div class="kv"><span>Заметка</span><b>${esc(w.note)}</b></div>` : ''}
          ${goal ? `<div class="kv"><span>Копится в цели</span><b>${esc(goal.name)}</b></div>` : ''}
        </div>
        ${rewardBlock}
        <p class="muted" style="font-size:13.5px">${esc(cool)}${afford ? ` ${esc(afford)}` : ''}</p>
        ${goal ? `<button type="button" class="link-btn" style="justify-self:start" data-action="goal-open" data-id="${goal.id}">${icon('flag')}Открыть цель «${esc(goal.name)}»</button>`
    : w.price > 0 ? `<button type="button" class="link-btn" style="justify-self:start" data-action="wish-goalize" data-id="${w.id}">${icon('flag')}Накопить: сделать целью</button>` : ''}
      </div>`,
      footer: `<button class="btn btn--block ${state === 'earned' ? 'btn--lime' : 'btn--ink'}" data-action="wish-buy" data-id="${w.id}">${icon(state === 'earned' ? 'gift' : 'check')}${state === 'earned' ? 'Награда моя — исполнить' : 'Купил(а) — исполнено'}</button><button class="btn btn--block btn--ghost" data-action="wish-edit" data-id="${w.id}">${icon('pencil')}Изменить</button>`,
    });
  };

  /* ---------- действия ---------- */
  ui.on('wish-open', (el) => wishView.open(el.dataset.id));
  /* Смена фильтра или категории: таблетка едет сразу, список быстро уходит в сторону и въезжает новый — направление по порядку кнопок. */
  let token = 0;
  const slide = (el, from, to, apply) => {
    apply();
    v.boxReset('wishes');
    const body = el.closest('.t-wlist') && el.closest('.t-wlist').querySelector('.wish-body');
    if (!body || v.calm() || from === to) { rerender(); return; }
    const dir = to > from ? 'r' : 'l';
    if (el.closest('.segmented')) v.pressSeg(el);
    else el.parentElement.querySelectorAll('[aria-pressed]').forEach((b) => b.setAttribute('aria-pressed', String(b === el)));
    body.classList.add(`wish-body--out-${dir}`);
    const t = ++token;
    setTimeout(() => { if (t !== token) return; local.anim = dir; rerender(); }, 110);
  };
  const idx = (el, sel) => [...el.parentElement.querySelectorAll(sel)].indexOf(el);
  ui.on('wishes-filter', (el) => {
    if (el.dataset.f === local.filter) return;
    const from = idx(el.closest('.segmented').querySelector('[aria-pressed="true"]') || el, '[data-f]');
    slide(el, from, idx(el, '[data-f]'), () => { local.filter = el.dataset.f; local.cat = 'all'; });
  });
  ui.on('wishes-cat', (el) => {
    if (el.dataset.c === local.cat) return;
    const from = idx(el.parentElement.querySelector('[aria-pressed="true"]') || el, '[data-c]');
    slide(el, from, idx(el, '[data-c]'), () => { local.cat = el.dataset.c; });
  });
  ui.on('open-wishes', () => FT.views.goals.openWishes());

  FT.wishView = wishView;
})(window.FT = window.FT || {});
