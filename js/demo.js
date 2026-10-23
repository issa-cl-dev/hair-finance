/* ==========================================================================
   Hair Finance — демо-данные
   Даты считаются от «сегодня», поэтому демо всегда выглядит свежо.
   Суммы подобраны так, чтобы показать типичную ситуацию: доход есть,
   но долги и обязательства давят, а накопления пока скромные.
   ========================================================================== */
(function (FT) {
  'use strict';

  const u = FT.u;

  const mulberry32 = (a) => () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const build = (todayIso) => {
    const rnd = mulberry32(20261007);
    const int = (a, b) => Math.floor(a + rnd() * (b - a + 1));
    const step = (n, s) => Math.round(n / s) * s;
    let seq = Date.now() - 1e7;

    const cur = u.ym(todayIso);
    const todayDay = +todayIso.slice(8, 10);
    const months = [-3, -2, -1, 0].map((i) => u.addMonths(cur, i));
    const tx = [];
    const add = (o) => { const t = { id: u.uid(), createdAt: seq++, note: '', ...o }; tx.push(t); return t; };
    const lastDay = (ym) => (ym === cur ? todayDay : u.daysInMonth(ym));

    /* ---- долги ---- */
    const debts = [
      { name: 'Кредитная карта', creditor: 'Банк', category: 'card', principal: 78000, balance: 54200, rate: 29.9, minPayment: 3200, dueDay: 14, note: 'Льготный период закончился' },
      { name: 'Потребительский кредит', creditor: 'Банк', category: 'loan', principal: 300000, balance: 186400, rate: 16.5, minPayment: 8400, dueDay: 20, note: '' },
      { name: 'Рассрочка на телефон', creditor: 'Магазин', category: 'install', principal: 48000, balance: 24000, rate: 0, minPayment: 4000, dueDay: 9, note: 'Без процентов' },
      { name: 'Микрозайм', creditor: 'МФО', category: 'micro', principal: 12000, balance: 8500, rate: 120, minPayment: 2500, dueDay: 17, note: 'Закрыть как можно раньше' },
      { name: 'Азизу', creditor: 'Друг', category: 'personal', principal: 15000, balance: 15000, rate: 0, minPayment: 0, dueDay: 0, note: 'Вернуть до конца года' },
    ].map((d) => ({ id: u.uid(), createdAt: u.addDays(todayIso, -120), ...d }));

    /* ---- обязательства ---- */
    const ob = (name, category, amount, dueDay, extra = {}) => ({
      id: u.uid(), createdAt: u.addDays(todayIso, -120), name, category, amount, period: 'monthly', dueDay, dueMonth: 0, active: true, note: '', ...extra,
    });
    const obligations = [
      ob('Аренда квартиры', 'home', 22000, 5),
      ob('Коммунальные услуги', 'home', 4200, 18),
      ob('Интернет', 'comms', 650, 10),
      ob('Мобильная связь', 'comms', 550, 12),
      ob('Яндекс Плюс', 'subs', 299, 3),
      ob('YouTube Premium', 'subs', 399, 22),
      ob('iCloud+', 'subs', 149, 25),
      ob('Спортзал', 'health', 2500, 1),
      ob('Проездной', 'transport', 2100, 1),
      ob('Домен и хостинг', 'subs', 1800, 12, { period: 'yearly', dueMonth: ((+cur.slice(5, 7) + 1) % 12) + 1 }),
    ];

    /* ---- доходы ---- */
    const saveByMonthIndex = [10500, 0, 6000, 10500];
    months.forEach((ym, mi) => {
      const last = lastDay(ym);
      if (5 <= last) {
        const salary = add({ type: 'income', amount: 110000, category: 'salary', date: `${ym}-05`, note: 'Зарплата' });
        if (saveByMonthIndex[mi] > 0) add({ type: 'save', amount: saveByMonthIndex[mi], category: 'savings', date: `${ym}-05`, note: 'Правило Аркада: себе первым', parentId: salary.id });
      }
      if (20 <= last) add({ type: 'income', amount: 12000, category: 'side', date: `${ym}-20`, note: 'Подработка' });
    });

    /* ---- платежи по обязательствам и долгам (в срок) ---- */
    months.forEach((ym) => {
      const last = lastDay(ym);
      obligations.forEach((o) => {
        if (o.period === 'yearly') return;
        if (o.dueDay <= last) add({ type: 'expense', amount: o.amount, category: o.category, obligationId: o.id, date: `${ym}-${u.pad(o.dueDay)}`, note: o.name });
      });
      debts.forEach((d) => {
        if (d.minPayment > 0 && d.dueDay <= last) {
          const reachedBefore = ym !== cur || d.dueDay < todayDay;
          if (reachedBefore || d.dueDay === todayDay) add({ type: 'debt_payment', amount: d.minPayment, applied: d.minPayment, category: 'debt', debtId: d.id, date: `${ym}-${u.pad(d.dueDay)}`, note: d.name });
        }
      });
    });

    /* ---- повседневные траты ---- */
    const spend = (ym, category, count, lo, hi, notes, mult = 1) => {
      const last = lastDay(ym);
      const frac = ym === cur ? last / u.daysInMonth(ym) : 1;
      const n = Math.max(ym === cur ? 1 : 0, Math.round(count * frac * mult));
      for (let i = 0; i < n; i++) {
        const day = int(1, last);
        add({ type: 'expense', amount: step(int(lo, hi), 10), category, date: `${ym}-${u.pad(day)}`, note: notes[int(0, notes.length - 1)] });
      }
    };
    months.forEach((ym) => {
      const hot = ym === cur ? 1.5 : 1;
      spend(ym, 'food', 12, 900, 3400, ['Пятёрочка', 'Магнит', 'Рынок', 'ВкусВилл']);
      spend(ym, 'cafe', 11, 320, 1250, ['Кофе', 'Обед', 'Доставка', 'Шаурма', 'Кофейня'], hot);
      spend(ym, 'transport', 5, 250, 900, ['Такси', 'Бензин', 'Каршеринг']);
      spend(ym, 'fun', 2, 1200, 3200, ['Кино', 'Боулинг', 'Игра']);
      spend(ym, 'health', 1, 800, 2600, ['Аптека', 'Врач']);
      if (ym !== cur) { spend(ym, 'clothes', 1, 2500, 6500, ['Одежда', 'Кроссовки']); spend(ym, 'family', 1, 1500, 4500, ['Подарок', 'Родным']); }
    });

    /* ---- заметки ---- */
    const notes = [
      { text: 'Спросить в банке про снижение ставки по кредиту — платежи у меня без просрочек, должны пойти навстречу.', tag: 'идея', pinned: true },
      { text: 'Цель: закрыть микрозайм до конца года. Каждый лишний рубль — туда.', tag: 'цель', pinned: false },
      { text: 'Проверить подписки: iCloud и Яндекс Плюс — реально ли нужны оба?', tag: 'напоминание', pinned: false },
    ].map((n, i) => ({ id: u.uid(), createdAt: Date.now() - (i + 1) * 3600e3 * 7, ...n }));

    /* ---- цели: одна комфортная, одна «впритык» — чтобы было видно оба состояния ---- */
    const goal = (name, type, target, startAmount, months) => ({
      id: u.uid(), name, type, target, startAmount, deadline: FT.goals.termDate(todayIso, months), createdAt: u.addDays(todayIso, -20), status: 'active', doneAt: '', spent: 0,
    });
    const goals = [
      goal('iPad', 'tech', 55000, 5000, 8),
      goal('Поездка в Грузию', 'trip', 60000, 0, 12),
    ];

    /* ---- хотелки: разные приоритеты и награды (одна уже заслужена — чтобы было видно «открытую» награду) ---- */
    const micro = debts.find((d) => d.category === 'micro');
    const wish = (name, price, category, priority, age, reward = {}) => ({
      id: u.uid(), name, price, category, priority, note: '', createdAt: u.addDays(todayIso, -age),
      reward: { type: 'none', refId: '', amount: 0, text: '', done: false, ...reward },
      status: 'wish', doneAt: '', spent: 0, goalId: '', notified: false,
    });
    const wishes = [
      wish('Ужин в ресторане', 4500, 'w_food', 'high', 12, { type: 'debt', refId: micro.id }),
      wish('Кроссовки', 9500, 'w_style', 'high', 40, { type: 'goal', refId: goals[0].id }),
      wish('Наушники', 18000, 'w_tech', 'mid', 5, { type: 'savings', amount: 100000 }),
      wish('Массаж', 3500, 'w_care', 'mid', 33, { type: 'savings', amount: 30000 }),
      wish('Курс гитары', 12000, 'w_hobby', 'low', 2, { type: 'milestone', text: 'Месяц без лишних трат в кафе' }),
      wish('Выходные в Питере', 25000, 'w_trip', 'low', 20),
    ];

    /* ---- планы: ближайшие покупки (пример владельца продукта) ---- */
    const curYm = u.ym(todayIso);
    const plan = (name, price, category, month, important = false, age = 3) => ({
      id: u.uid(), name, price, category, month, important, note: '', createdAt: u.addDays(todayIso, -age), at: age, status: 'plan', doneAt: '', spent: 0, txId: '',
    });
    const plans = [
      plan('Футболка и шорты в зал', 4000, 'p_sport', curYm, true),
      plan('Протеин', 2000, 'p_sport', curYm),
      plan('Зимняя обувь из кожи', 10000, 'p_clothes', u.addMonths(curYm, 1)),
      plan('Пальто', 15000, 'p_clothes', ''),
    ];

    /* ---- стартовый баланс подгоняем под красивую текущую цифру ---- */
    const delta = tx.reduce((s, t) => s + FT.sel.delta(t), 0);
    const targetBalance = 46800;

    return {
      v: 1,
      settings: { currency: 'RUB', theme: 'auto', onboarded: true, userName: '', monthlyIncome: 0, saveRate: 10, autoSave: true, bufferMonths: 3, debtBudget: 0, strategy: 'avalanche', hideAmounts: false, demo: true },
      openingBalance: u.round2(targetBalance - delta),
      openingSavings: 14000,
      transactions: tx,
      debts,
      obligations,
      notes,
      goals,
      wishes,
      plans,
      incomeSources: [
        { id: u.uid(), name: 'Зарплата', amount: 110000, day: 5, active: true, note: '', createdAt: u.addDays(todayIso, -120) },
        { id: u.uid(), name: 'Подработка', amount: 12000, day: 20, active: true, note: '', createdAt: u.addDays(todayIso, -120) },
      ],
      customCategories: { expense: [], income: [], debt: [], obligation: [], wish: [], plan: [] },
    };
  };

  FT.demo = {
    build,
    /** Заменяет данные демо-набором, сохраняя валюту/тему/имя из текущих настроек. */
    load() {
      const keep = FT.store.get().settings;
      const raw = build(u.today());
      raw.settings = { ...raw.settings, theme: keep.theme, userName: keep.userName, currency: keep.currency, hideAmounts: keep.hideAmounts };
      FT.store.replace(raw);
    },
  };
})(window.FT = window.FT || {});
