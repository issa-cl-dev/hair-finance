/* ==========================================================================
   Hair Finance — планы: небольшие ближайшие покупки
   «Футболка и шорты в зал — 4 000, протеин — 2 000, зимняя обувь — 10 000, пальто — 15 000».
   Это не цель (на неё копят месяцами) и не хотелка (её «заслуживают»): это то, что вы и так собираетесь купить
   в ближайшее время. Планы лежат по категориям (свои категории — «Зал», «Зима» — тоже можно) и всегда под рукой.

   Как это связано с деньгами:
   • бюджет на планы — либо ваша сумма на месяц, либо (по умолчанию) то, что остаётся сверх обычной жизни до дохода
     (тот же расчёт, что «Можно тратить» на Главной: баланс − обязательные платежи − обычные траты);
   • по очереди (сначала со сроком «в этом месяце», важные раньше, затем по сроку) отмечаем, что влезает в бюджет сейчас,
     а что — «после дохода»; дорогая покупка не загораживает дешёвые, которые помещаются;
   • «Куплено» записывает обычный расход (сумму можно поправить) — баланс уменьшается сам, двойного учёта нет.
     Удалили этот расход из истории — план снова в списке; «Вернуть в планы» убирает и записанный расход.
   ========================================================================== */
(function (FT) {
  'use strict';

  const { round2, sum, addMonths, ym } = FT.u;
  const S = FT.sel;
  const P = {};

  /** В какую категорию расходов записать покупку. Свои категории планов — в «Прочее». */
  const EXPENSE_CAT = { p_clothes: 'clothes', p_sport: 'health', p_food: 'food', p_home: 'home', p_tech: 'other', p_care: 'health', p_gift: 'family', p_edu: 'edu', p_other: 'other' };
  P.expenseCategory = (planCat) => EXPENSE_CAT[planCat] || 'other';

  /* ---------- подбор категории по названию ---------- */
  const WORDS = [
    ['p_sport', ['протеин', 'креатин', 'зал(?![а-яё])', 'спорт', 'гантел', 'коврик', 'абонемент', 'тренаж', 'бцаа', 'bcaa', 'гейнер', 'кроссовки для бега', 'форма для']],
    ['p_clothes', ['футболк', 'шорт', 'обув', 'пальто', 'куртк', 'джинс', 'кроссовк', 'ботин', 'сапог', 'шапк', 'шарф', 'перчат', 'худи', 'свитер', 'брюк', 'носк', 'рубашк', 'плать', 'юбк', 'пуховик', 'костюм']],
    ['p_food', ['продукт', 'еда', 'витамин', 'кофе', 'чай', 'вода']],
    ['p_home', ['посуд', 'полотен', 'постел', 'лампа', 'штор', 'пылесос', 'чайник', 'сковород', 'кастрюл', 'бытов', 'мебел', 'матрас', 'подушк', 'утюг', 'порошок', 'ремонт']],
    ['p_tech', ['наушник', 'зарядк', 'кабел', 'телефон', 'чехол', 'ноутбук', 'мышк', 'клавиатур', 'флешк', 'колонк', 'часы', 'планшет']],
    ['p_care', ['аптек', 'лекарств', 'крем', 'шампун', 'стрижк', 'стоматолог', 'врач', 'анализ', 'бритв', 'зубн', 'парфюм', 'косметик']],
    ['p_gift', ['подарок', 'подарк', 'цветы', 'букет']],
    ['p_edu', ['книг', 'курс', 'учеб', 'тетрад', 'канцеляр']],
  ];
  /** Слово с начала (протеин → «протеина»); (?![а-яё]) в конце — только целое слово («зал», но не «залог»). */
  const starts = (w) => new RegExp(`(^|[^a-zа-яё])${w}`);
  P.guessCategory = (name) => {
    const s = String(name || '').toLowerCase();
    if (!s.trim()) return '';
    const hit = WORDS.find(([, words]) => words.some((w) => starts(w).test(s)));
    return hit ? hit[0] : '';
  };

  /* ---------- срок ---------- */
  /** Срок, к которому план «действует»: прошедший месяц (не успели) считается текущим, без срока — в самом конце. */
  const effMonth = (p, cur) => (!p.month ? '9999-99' : p.month < cur ? cur : p.month);
  /** Варианты срока для формы: без срока, этот месяц, следующий и ещё два. */
  P.monthOptions = (now) => {
    const cur = ym(now);
    return [
      { value: cur, label: 'В этом месяце' },
      { value: addMonths(cur, 1), label: 'В следующем' },
      { value: addMonths(cur, 2), label: FT.u.monthOnly(addMonths(cur, 2)) },
      { value: '', label: 'Без срока' },
    ];
  };
  /** key: now (этот месяц или опоздали), next, later, none. */
  P.when = (p, now) => {
    const cur = ym(now);
    if (!p.month) return { key: 'none', label: 'без срока' };
    if (p.month < cur) return { key: 'now', late: true, label: `планировали на ${FT.u.monthOnly(p.month).toLowerCase()}` };
    if (p.month === cur) return { key: 'now', label: 'в этом месяце' };
    if (p.month === addMonths(cur, 1)) return { key: 'next', label: `в ${FT.u.monthIn(p.month)}` };
    return { key: 'later', label: `в ${FT.u.monthIn(p.month)}` };
  };

  /* ---------- списки ---------- */
  P.active = (st) => (st.plans || []).filter((p) => p.status === 'plan');
  P.bought = (st) => (st.plans || []).filter((p) => p.status === 'bought').sort((a, b) => (a.doneAt < b.doneAt ? 1 : a.doneAt > b.doneAt ? -1 : 0));

  /** Очередь: сначала ближний срок, внутри срока важные раньше, затем — что раньше записали. */
  P.ordered = (st, now, list = P.active(st)) => {
    const cur = ym(now);
    return list.slice().sort((a, b) => {
      const ma = effMonth(a, cur), mb = effMonth(b, cur);
      return (ma < mb ? -1 : ma > mb ? 1 : 0)
        || ((b.important ? 1 : 0) - (a.important ? 1 : 0))
        || (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0)
        || ((a.at || 0) - (b.at || 0))
        || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    });
  };

  /** Группы по категориям: порядок групп — как у первой покупки группы в очереди. */
  P.groups = (st, now, list = P.active(st)) => {
    const out = new Map();
    P.ordered(st, now, list).forEach((p) => {
      if (!out.has(p.category)) out.set(p.category, []);
      out.get(p.category).push(p);
    });
    return [...out.entries()].map(([category, items]) => ({ category, items, total: round2(sum(items, (p) => p.price)) }));
  };

  /* ---------- бюджет ---------- */
  /** Потрачено на планы в этом месяце (по отметкам «Куплено»). */
  P.spentMonth = (st, now) => {
    const cur = ym(now);
    return round2(sum((st.plans || []).filter((p) => p.status === 'bought' && p.doneAt && ym(p.doneAt) === cur), (p) => p.spent));
  };

  /**
   * Сколько денег есть на планы прямо сейчас.
   * manual — своя сумма на месяц: из неё вычитается уже купленное по планам в этом месяце.
   * Иначе — «остаётся сверх обычной жизни» до дня дохода (S.safeToSpend.spare); пока обычные траты неизвестны — свободные
   * деньги после обязательных платежей (free). Купленное уже ушло с баланса, поэтому здесь его не вычитаем повторно.
   */
  P.budget = (st, now) => {
    const own = Math.max(0, Number(st.settings && st.settings.plansBudget) || 0);
    if (own > 0) {
      const spent = P.spentMonth(st, now);
      return { manual: true, amount: own, spent, left: round2(Math.max(0, own - spent)), basis: 'manual' };
    }
    const s = S.safeToSpend(st, now);
    const raw = s.spare != null ? s.spare : s.free;
    return { manual: false, amount: round2(Math.max(0, raw)), spent: 0, left: round2(Math.max(0, raw)), basis: s.spare != null ? 'spare' : 'free', until: s.until };
  };

  /**
   * Что влезает в бюджет сейчас. Идём по очереди и «кладём в корзину» всё, что помещается в остаток:
   * дорогая покупка, которая не помещается, не мешает дешёвым после неё. status: fits | later | noprice.
   */
  P.fit = (st, now) => {
    const b = P.budget(st, now);
    let rest = b.left;
    const status = {};
    let fitSum = 0, fitCount = 0;
    P.ordered(st, now).forEach((p) => {
      if (!(p.price > 0)) { status[p.id] = 'noprice'; return; }
      if (p.price <= rest + 0.004) { status[p.id] = 'fits'; rest = round2(rest - p.price); fitSum += p.price; fitCount += 1; } else status[p.id] = 'later';
    });
    const total = round2(sum(P.active(st), (p) => p.price));
    return { budget: b, status, fitSum: round2(fitSum), fitCount, rest: round2(Math.max(0, rest)), total, short: round2(Math.max(0, total - b.left)) };
  };

  /* ---------- сводка ---------- */
  P.summary = (st, now) => {
    const active = P.active(st);
    const cur = ym(now);
    const nowList = active.filter((p) => effMonth(p, cur) === cur);
    const bought = (st.plans || []).filter((p) => p.status === 'bought' && p.doneAt && ym(p.doneAt) === cur);
    return {
      count: active.length,
      unpriced: active.filter((p) => !(p.price > 0)).length,
      total: round2(sum(active, (p) => p.price)),
      nowCount: nowList.length,
      nowTotal: round2(sum(nowList, (p) => p.price)),
      boughtCount: bought.length,
      boughtSum: round2(sum(bought, (p) => p.spent)),
      fit: P.fit(st, now),
    };
  };

  /** Примеры для пустого экрана (из жизни владельца продукта). */
  P.EXAMPLES = [
    { name: 'Футболка и шорты в зал', price: 4000, category: 'p_sport' },
    { name: 'Протеин', price: 2000, category: 'p_sport' },
    { name: 'Зимняя обувь из кожи', price: 10000, category: 'p_clothes' },
    { name: 'Пальто', price: 15000, category: 'p_clothes' },
  ];

  FT.plans = P;
})(window.FT = window.FT || {});
