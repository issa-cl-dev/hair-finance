/* ==========================================================================
   Hair Finance — хотелки и награды
   Список того, чего хочется: цена, категория, приоритет и (по желанию) награда «за достижение» —
   за цель, закрытый долг, накопленную сумму или собственный этап. Награда открывается сама,
   когда условие выполнено. Правило «подожди 30 дней» помогает отличить импульс от настоящей хотелки.
   ========================================================================== */
(function (FT) {
  'use strict';

  const { round2, sum, diffDays } = FT.u;
  const S = FT.sel;
  const W = {};

  /** Через сколько дней хотелка считается «проверенной временем». */
  W.COOL_DAYS = 30;

  W.PRIORITY = {
    high: { id: 'high', label: 'Очень хочу', rank: 3 },
    mid: { id: 'mid', label: 'Хочу', rank: 2 },
    low: { id: 'low', label: 'Когда-нибудь', rank: 1 },
  };
  W.PRIORITIES = [W.PRIORITY.high, W.PRIORITY.mid, W.PRIORITY.low];

  W.REWARD_TYPES = [
    { id: 'none', name: 'Просто хочу', icon: 'gift' },
    { id: 'goal', name: 'За цель', icon: 'flag' },
    { id: 'debt', name: 'За закрытие долга', icon: 'card' },
    { id: 'savings', name: 'За накопления', icon: 'gem' },
    { id: 'milestone', name: 'За этап', icon: 'target' },
  ];

  /** В какую категорию расходов записать покупку. */
  const EXPENSE_CAT = { w_tech: 'other', w_style: 'clothes', w_fun: 'fun', w_trip: 'fun', w_home: 'home', w_hobby: 'fun', w_care: 'health', w_gift: 'family', w_food: 'cafe', w_other: 'other' };
  W.expenseCategory = (wishCat) => EXPENSE_CAT[wishCat] || 'other';

  /* ---------- подбор категории по названию ---------- */
  const WORDS = [
    ['w_tech', ['наушник', 'airpods', 'телефон', 'iphone', 'ноутбук', 'macbook', 'планшет', 'ipad', 'playstation', 'приставк', 'часы', 'камер', 'колонк', 'монитор', 'клавиатур']],
    ['w_style', ['кроссовк', 'куртк', 'одежд', 'джинс', 'платье', 'сумк', 'обув', 'пальто', 'худи', 'костюм', 'очки']],
    ['w_trip', ['поездк', 'отпуск', 'путешеств', 'билет на самолёт', 'отель', 'выходные']],
    ['w_fun', ['кино', 'концерт', 'игр', 'театр', 'квест', 'боулинг', 'фестивал']],
    ['w_home', ['диван', 'лампа', 'кресл', 'интерьер', 'штор', 'матрас', 'стол', 'пылесос', 'кофемашин']],
    ['w_hobby', ['гитар', 'велосипед', 'абонемент', 'спорт', 'книг', 'курс', 'тренаж', 'мольберт', 'краск']],
    ['w_care', ['массаж', 'спа', 'стрижк', 'маникюр', 'косметик', 'парфюм', 'врач', 'стоматолог']],
    ['w_gift', ['подарок', 'подарк', 'сюрприз']],
    ['w_food', ['ресторан', 'ужин', 'суши', 'пицц', 'кофе', 'бранч', 'кафе']],
  ];
  const starts = (w) => new RegExp(`(^|[^a-zа-яё])${w}`);
  W.guessCategory = (name) => {
    const s = String(name || '').toLowerCase();
    if (!s.trim()) return '';
    const hit = WORDS.find(([, words]) => words.some((w) => starts(w).test(s)));
    return hit ? hit[0] : '';
  };

  /* ---------- условие награды ---------- */
  /**
   * Состояние награды хотелки: выполнено ли условие и насколько близко.
   * null — награды нет («просто хочу»). broken — условие ссылается на то, чего уже нет.
   */
  W.trigger = (st, w) => {
    const r = w.reward;
    if (!r || r.type === 'none') return null;
    const m = (n) => FT.u.money(n, { decimals: 0 });
    if (r.type === 'goal') {
      const g = st.goals.find((x) => x.id === r.refId);
      if (!g) return { type: 'goal', broken: true, met: false, progress: 0, label: 'За цель', text: 'Цель удалена — выберите другую награду.' };
      const saved = FT.goals.saved(st, g);
      const met = g.status === 'done' || saved >= g.target - 0.004;
      return { type: 'goal', met, progress: met ? 1 : Math.min(1, g.target > 0 ? saved / g.target : 0), label: `За цель «${g.name}»`, text: met ? `Цель «${g.name}» достигнута.` : `Осталось собрать ${m(Math.max(0, g.target - saved))}.` };
    }
    if (r.type === 'debt') {
      const d = st.debts.find((x) => x.id === r.refId);
      if (!d) return { type: 'debt', broken: true, met: false, progress: 0, label: 'За закрытие долга', text: 'Долг удалён — выберите другую награду.' };
      const met = d.balance <= 0.004;
      return { type: 'debt', met, progress: met ? 1 : Math.max(0, Math.min(1, d.principal > 0 ? 1 - d.balance / d.principal : 0)), label: `За закрытие «${d.name}»`, text: met ? `Долг «${d.name}» закрыт.` : `Осталось погасить ${m(d.balance)}.` };
    }
    if (r.type === 'savings') {
      const sav = S.savings(st);
      const met = r.amount > 0 && sav >= r.amount - 0.004;
      return { type: 'savings', met, progress: r.amount > 0 ? Math.max(0, Math.min(1, sav / r.amount)) : 0, label: `За ${m(r.amount)} в Сундуке`, text: met ? 'Нужная сумма накоплена.' : `Сейчас в Сундуке ${m(sav)} из ${m(r.amount)}.` };
    }
    // собственный этап: выполнение отмечаете вы сами
    return { type: 'milestone', met: !!r.done, progress: r.done ? 1 : 0, label: `За этап: ${r.text || 'без названия'}`, text: r.done ? 'Этап пройден.' : 'Отметьте, когда этап будет выполнен.' };
  };

  /** earned — награда заслужена; locked — ждёт условия; open — просто хотелка; bought — исполнена. */
  W.state = (st, w) => {
    if (w.status === 'bought') return 'bought';
    const t = W.trigger(st, w);
    if (!t) return 'open';
    return t.met ? 'earned' : 'locked';
  };

  W.days = (w, today) => Math.max(0, diffDays(w.createdAt, today));
  /** «в списке 12 дней» / «проверена временем» */
  W.waiting = (w, today) => {
    const d = W.days(w, today);
    return { days: d, matured: d >= W.COOL_DAYS, left: Math.max(0, W.COOL_DAYS - d) };
  };

  /** Порядок: заслуженные награды первыми, затем по приоритету, дешёвые раньше, старые раньше. */
  W.sorted = (st, list = st.wishes.filter((w) => w.status === 'wish')) => list.slice().sort((a, b) => {
    const ea = W.state(st, a) === 'earned' ? 1 : 0, eb = W.state(st, b) === 'earned' ? 1 : 0;
    return (eb - ea)
      || (W.PRIORITY[b.priority].rank - W.PRIORITY[a.priority].rank)
      || ((a.price || 1e15) - (b.price || 1e15))
      || (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0)
      || (a.id < b.id ? -1 : 1);
  });

  /* ---------- сводка ---------- */
  W.summary = (st, today) => {
    const active = st.wishes.filter((w) => w.status === 'wish');
    const bought = st.wishes.filter((w) => w.status === 'bought');
    const total = round2(sum(active, (w) => w.price));
    const earned = active.filter((w) => W.state(st, w) === 'earned');
    const plan = FT.goals.plan(st, today);
    const free = plan.free != null ? plan.free : null;   // свободно в месяц после взносов в цели
    return {
      count: active.length,
      unpriced: active.filter((w) => !(w.price > 0)).length,
      total,
      earned,
      boughtCount: bought.length,
      boughtSum: round2(sum(bought, (w) => w.spent)),
      free,
      months: free > 0 && total > 0 ? Math.ceil(total / free) : null,
    };
  };

  /* ---------- подсказки для «Аналитики» ---------- */
  W.insights = (st) => {
    const out = [];
    const w = W.sorted(st).find((x) => W.state(st, x) === 'earned');
    if (w) out.push({ id: 'wish-earned', tone: 'good', icon: 'gift', title: `Награда ждёт: «${w.name}»`, text: `${W.trigger(st, w).label} — условие выполнено. Вы это заслужили.`, action: { label: 'Открыть', act: 'wish-open', id: w.id } });
    return out;
  };

  /** Сообщает о наградах, которые открылись с прошлого раза. Вызывается после перерисовки. */
  W.notifyEarned = () => {
    const st = FT.store.get();
    const fresh = st.wishes.filter((w) => w.status === 'wish' && !w.notified && W.state(st, w) === 'earned');
    if (!fresh.length) return;
    FT.store.markWishesNotified(fresh.map((w) => w.id));
    const first = fresh[0];
    FT.ui.toast(fresh.length > 1 ? `Открыто наград: ${fresh.length}. Вы это заслужили` : `Награда открыта: «${first.name}». Вы это заслужили`, {
      action: { label: 'Смотреть', onClick: () => { FT.views.goals.openWishes(first.id); } },
      ms: 8000,
    });
  };

  FT.wishes = W;
})(window.FT = window.FT || {});
