/* ==========================================================================
   Hair Finance — расчёты (чистые функции от состояния)
   Баланс, накопления, нагрузка, ближайшие платежи, индекс спокойствия,
   правило Аркада (10/70/20), «пробоины», семь правил кошелька.
   ========================================================================== */
(function (FT) {
  'use strict';

  const { round2, sum, clamp, daysInMonth, dueDate, addMonths, addDays, pad } = FT.u;
  const ymOf = FT.u.ym;
  const S = {};

  /* ---------- базовые суммы ---------- */
  const sign = { income: 1, unsave: 1, expense: -1, debt_payment: -1, save: -1 };
  /** Как операция меняет основной баланс. fromOpening — «уже было отложено» при создании цели: деньги сразу
      в Сундуке, с баланса не уходят. */
  S.delta = (t) => (t.fromOpening ? 0 : (sign[t.type] || 0) * t.amount);

  /**
   * «Запланировано» — операция с датой позже сегодняшней (зарплату записали заранее). Она видна в истории,
   * но в баланс, накопления и итоги месяца попадает только в свой день.
   */
  S.isPlanned = (t, today = FT.u.today()) => t.date > today;
  S.actualTx = (st, today = FT.u.today()) => st.transactions.filter((t) => t.date <= today);
  S.plannedTx = (st, today = FT.u.today()) => st.transactions
    .filter((t) => t.date > today)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt - b.createdAt));

  /** Основной баланс на сегодня = стартовая сумма + доходы − расходы − платежи по долгам − отложенное в накопления (только наступившие). */
  S.balance = (st, today = FT.u.today()) => round2(st.openingBalance + sum(S.actualTx(st, today), S.delta));
  S.savings = (st, today = FT.u.today()) => round2(st.openingSavings + sum(S.actualTx(st, today), (t) => (t.type === 'save' ? t.amount : t.type === 'unsave' ? -t.amount : 0)));
  S.netWorth = (st, today = FT.u.today()) => round2(S.balance(st, today) + S.savings(st, today) - S.debtTotals(st).total);

  S.hasData = (st) => st.transactions.length + st.debts.length + st.obligations.length > 0;

  /**
   * Пора ли напомнить про резервную копию. Отсчёт — от самой свежей из дат: последняя копия, последнее напоминание,
   * «данные появились» (dataSince). Напоминаем раз в `every` дней и только когда есть данные (демо не в счёт).
   * pending — данные есть, но отсчёт ещё не начат (dataSince не проставлен).
   */
  S.backupNudge = (st, today, every = 14) => {
    if (!S.hasData(st) || st.settings.demo) return { due: false, pending: false };
    const base = [st.settings.lastBackup, st.settings.backupNudgeAt, st.settings.dataSince].filter(Boolean).sort().pop();
    if (!base) return { due: false, pending: true };
    const days = FT.u.diffDays(base, today);
    return { due: days >= every, pending: false, days, never: !st.settings.lastBackup };
  };

  /* ---------- месяцы ---------- */
  /** Операции месяца (новые сверху). С today — только наступившие: так считаются итоги месяца. */
  S.monthTx = (st, ym, today) => st.transactions
    .filter((t) => t.date.startsWith(ym) && (today == null || t.date <= today))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt - a.createdAt));

  S.summarize = (txs) => {
    const r = { income: 0, living: 0, debtPaid: 0, saved: 0, unsaved: 0, count: txs.length };
    txs.forEach((t) => {
      if (t.type === 'income') r.income += t.amount;
      else if (t.type === 'expense') r.living += t.amount;
      else if (t.type === 'debt_payment') r.debtPaid += t.amount;
      else if (t.type === 'save' && !t.fromOpening) r.saved += t.amount;   // «уже было отложено» — не взнос месяца
      else if (t.type === 'unsave') r.unsaved += t.amount;
    });
    Object.keys(r).forEach((k) => { r[k] = round2(r[k]); });
    r.expense = round2(r.living + r.debtPaid);
    r.net = round2(r.income - r.expense);                       // итог месяца до откладывания
    r.change = round2(r.income - r.expense - r.saved + r.unsaved); // как изменился основной баланс
    return r;
  };
  S.monthSummary = (st, ym, today = FT.u.today()) => S.summarize(S.monthTx(st, ym, today));

  S.dailySeries = (st, ym, today = FT.u.today()) => {
    const n = daysInMonth(ym);
    const days = Array.from({ length: n }, (_, i) => ({ date: `${ym}-${pad(i + 1)}`, day: i + 1, income: 0, expense: 0 }));
    st.transactions.forEach((t) => {
      if (!t.date.startsWith(ym) || t.date > today) return;
      const d = days[+t.date.slice(8, 10) - 1];
      if (t.type === 'income') d.income += t.amount;
      else if (t.type === 'expense' || t.type === 'debt_payment') d.expense += t.amount;
    });
    return days;
  };

  S.monthlySeries = (st, endYm, n, today = FT.u.today()) => Array.from({ length: n }, (_, i) => {
    const ym = addMonths(endYm, -(n - 1 - i));
    return { ym, ...S.monthSummary(st, ym, today) };
  });

  /** Баланс на конец каждого из последних N дней. */
  S.balanceSeries = (st, days, today) => {
    const start = addDays(today, -(days - 1));
    let bal = st.openingBalance;
    const byDate = {};
    st.transactions.forEach((t) => {
      if (t.date < start) bal += S.delta(t);
      else if (t.date <= today) byDate[t.date] = (byDate[t.date] || 0) + S.delta(t);
    });
    const out = [];
    for (let i = 0; i < days; i++) {
      const d = addDays(start, i);
      bal += byDate[d] || 0;
      out.push({ date: d, balance: round2(bal) });
    }
    return out;
  };

  /** Последние завершённые месяцы с данными (или текущий, если больше ничего нет). */
  S.recentMonths = (st, today, n = 3) => {
    const cur = ymOf(today);
    const list = [];
    for (let i = 1; i <= n; i++) {
      const s = S.monthSummary(st, addMonths(cur, -i), today);
      if (s.income > 0 || s.expense > 0) list.push({ ym: addMonths(cur, -i), ...s });
    }
    if (!list.length) {
      const s = S.monthSummary(st, cur, today);
      if (s.income > 0 || s.expense > 0) list.push({ ym: cur, ...s });
    }
    return list;
  };

  /* ---------- источники дохода ----------
     Регулярные поступления: зарплата, проекты, аванс — сумма и число месяца. Если они заданы, из них складывается
     ожидаемый доход, а их числа — это дни, до которых считаем «безопасно тратить в день». */
  S.incomeSources = (st) => (st.incomeSources || []).filter((x) => x.active && x.amount > 0);
  S.incomeMonthly = (st) => round2(sum(S.incomeSources(st), (x) => x.amount));

  /**
   * Ожидаемые поступления этого и следующего месяца, сгруппированные по дню: {date, amount, parts, received, remaining, done, missed}.
   * Записанный доход относится к ближайшему по дате поступлению своего месяца (или к своему источнику, если он указан) —
   * так «получено» понятно без лишних кнопок. missed — срок прошёл, а дохода в записях нет.
   * Доход, записанный заранее (дата позже сегодня), — не received, а planned: ожидание он закрывает, но деньги ещё не пришли.
   */
  S.incomeEvents = (st, today) => {
    const cur = ymOf(today);
    const src = S.incomeSources(st);
    const out = [];
    [cur, addMonths(cur, 1)].forEach((m, i) => {
      const byDate = new Map();
      src.forEach((x) => {
        const date = dueDate(m, x.day);
        if (i === 0 && date < x.createdAt) return;
        const e = byDate.get(date) || { date, amount: 0, parts: [], received: 0, planned: 0 };
        e.amount = round2(e.amount + x.amount);
        e.parts.push({ id: x.id, name: x.name, amount: x.amount });
        byDate.set(date, e);
      });
      const evs = [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
      if (evs.length) {   // в следующем месяце совпадут только записанные заранее
        st.transactions.filter((t) => t.type === 'income' && t.date.startsWith(m)).forEach((t) => {
          let e = t.sourceId && evs.find((ev) => ev.parts.some((p) => p.id === t.sourceId));
          if (!e) e = evs.reduce((best, ev) => (Math.abs(FT.u.diffDays(ev.date, t.date)) < Math.abs(FT.u.diffDays(best.date, t.date)) ? ev : best), evs[0]);
          if (t.date > today) e.planned = round2(e.planned + t.amount);
          else e.received = round2(e.received + t.amount);
        });
      }
      evs.forEach((e) => {
        e.title = e.parts.length > 2 ? `${e.parts[0].name} и ещё ${e.parts.length - 1}` : e.parts.map((p) => p.name).join(', ');
        e.remaining = round2(Math.max(0, e.amount - e.received - e.planned));
        e.done = e.remaining <= Math.max(0.5, e.amount * 0.03);   // 29 950 вместо 30 000 — всё равно «получено»
        e.missed = !e.done && e.date < today;
        out.push(e);
      });
    });
    return out;
  };

  /** Ожидаемый доход в месяц: из источников, заданный в настройках или средний по истории. */
  S.baselineIncome = (st, today) => {
    const fromSources = S.incomeMonthly(st);
    if (fromSources > 0) return fromSources;
    if (st.settings.monthlyIncome > 0) return st.settings.monthlyIncome;
    const m = S.recentMonths(st, today).filter((x) => x.income > 0);
    if (!m.length) return 0;
    return round2(sum(m, (x) => x.income) / m.length);
  };

  /**
   * Обычные траты в месяц (еда, транспорт, развлечения) — без обязательств, платежей по долгам и разовых крупных покупок
   * (цель, хотелка). Откуда берётся число (basis):
   *  • manual   — вы указали сами (Настройки или карточка «Сколько у вас свободно»);
   *  • history  — среднее за прошлые полные месяцы (до трёх);
   *  • forecast — прогноз по этому месяцу, но только когда записей хватает минимум на 14 дней (раньше хватало 7, и три
   *               тестовые покупки в первую неделю превращались в «траты 138 000 в месяц»);
   *  • none     — данных мало: вызывающий код берёт правило Аркада.
   */
  const everyday = (t) => t.type === 'expense' && !t.obligationId && !t.goalId && !t.wishId;
  S.spendEstimate = (st, today) => {
    const manual = Number(st.settings.monthlySpend) || 0;
    if (manual > 0) return { value: round2(manual), basis: 'manual', months: 0 };
    const cur = ymOf(today);
    const vals = [];
    for (let i = 1; i <= 3; i++) {
      const txs = S.monthTx(st, addMonths(cur, -i));
      if (txs.length) vals.push(sum(txs.filter(everyday), (t) => t.amount));
    }
    if (vals.length) return { value: round2(sum(vals) / vals.length), basis: 'history', months: vals.length };
    const day = +today.slice(8, 10);
    const spent = sum(S.monthTx(st, cur, today).filter(everyday), (t) => t.amount);
    if (day >= 14 && spent > 0) return { value: round2((spent / day) * daysInMonth(cur)), basis: 'forecast', months: 0 };
    return { value: 0, basis: 'none', months: 0 };
  };
  S.avgVariableSpend = (st, today) => S.spendEstimate(st, today).value;

  /**
   * Бюджет месяца — одно определение «свободных денег» для «Целей» и «Плана»:
   *   free = доход − обязательства − платежи по долгам − обычные траты − «себе» (saveRate% дохода).
   * «Себе» копится в Сундуке, а деньги целей лежат в Сундуке, поэтому на цели можно направить forGoals = self + free.
   * debt — сколько платим по долгам в месяц (по умолчанию — бюджет из плана выхода); pauseSelf — «себе» на паузе
   * (темп «Максимум»): self = 0. Обычные траты — как в S.spendEstimate, а пока данных нет — правило Аркада:
   * на жизнь вместе с обязательствами 70% дохода.
   */
  S.monthBudget = (st, today, debt, { pauseSelf = false } = {}) => {
    const income = S.baselineIncome(st, today);
    const obligations = S.obligationsMonthly(st);
    const hasDebts = S.debtTotals(st).count > 0;
    const est = S.spendEstimate(st, today);
    const living = round2(est.value > 0 ? est.value : Math.max(0, income * 0.7 - obligations));
    const d = round2(debt != null ? debt : hasDebts && FT.plan ? FT.plan.budget(st, today) : 0);
    const self = pauseSelf ? 0 : round2((income * st.settings.saveRate) / 100);
    const free = round2(income - obligations - d - living - self);
    return {
      known: income > 0, income, obligations, debt: d, hasDebts, living, self, free, forGoals: round2(self + free),
      basis: est.value > 0 ? est.basis : 'rule', months: est.months,
    };
  };

  /* ---------- долги и обязательства ---------- */
  S.activeDebts = (st) => st.debts.filter((d) => d.balance > 0.004);
  /** Закрытые долги для списков. Удалённые закрытые (archived) в списках не показываем, но в «Погашено %» они остаются. */
  S.closedDebts = (st) => st.debts.filter((d) => d.balance <= 0.004 && !d.archived);

  S.debtTotals = (st) => {
    const act = S.activeDebts(st);
    const total = round2(sum(act, (d) => d.balance));
    const principalAll = sum(st.debts, (d) => d.principal);
    const paidShare = principalAll > 0 ? clamp(1 - sum(st.debts, (d) => d.balance) / principalAll, 0, 1) : 0;
    const monthlyInterest = round2(sum(act, (d) => (d.balance * d.rate) / 1200));
    return {
      count: act.length,
      total,
      paidShare,
      principalAll: round2(principalAll),
      minSum: round2(sum(act, (d) => Math.min(d.minPayment, d.balance))),   // последний платёж — не больше остатка
      monthlyInterest,
      wRate: total > 0 ? sum(act, (d) => d.balance * d.rate) / total : 0,
    };
  };

  S.obMonthly = (o) => (!o.active ? 0 : o.period === 'yearly' ? o.amount / 12 : o.amount);
  S.obligationsMonthly = (st) => round2(sum(st.obligations, S.obMonthly));
  S.monthlyLoad = (st) => round2(S.obligationsMonthly(st) + S.debtTotals(st).minSum);
  S.loadRatio = (st, today) => {
    const inc = S.baselineIncome(st, today);
    return inc > 0 ? S.monthlyLoad(st) / inc : null;
  };
  S.monthlyNeeds = (st, today) => round2(S.obligationsMonthly(st) + S.debtTotals(st).minSum + S.avgVariableSpend(st, today));

  /* ---------- платежи по расписанию ---------- */
  /** За какой месяц внесён платёж: forYm (оплатили просроченный платёж позже) или месяц даты операции. */
  const periodOf = (t) => t.forYm || t.date.slice(0, 7);
  /** Платёж закрыт, если не хватает не больше 50 копеек (как у дохода: 29 999,60 вместо 30 000 — всё равно «оплачено»). */
  const CLOSED = 0.5;
  /** Сколько внесено по обязательству за цикл (месяц YYYY-MM или год YYYY) — по сумме, а не «была ли хоть одна оплата». */
  const obPaidSum = (txs, o, prefix) => round2(sum(txs.filter((t) => t.obligationId === o.id && periodOf(t).startsWith(prefix)), (t) => t.amount));
  /** Операции, сгруппированные по обязательству и долгу: один проход вместо прохода на каждое обязательство и месяц
      (на 30 000 операций и сотне обязательств экран «Нагрузка» иначе считался секундами). */
  const indexBy = (txs, key) => {
    const m = new Map();
    txs.forEach((t) => { const k = t[key]; if (k) { const a = m.get(k); if (a) a.push(t); else m.set(k, [t]); } });
    return m;
  };
  /** Сколько месяцев назад ещё показываем неоплаченные платежи («хвост»). */
  const TAIL_MONTHS = 3;
  S.occKey = (kind, id, ym) => `${kind === 'debt' ? 'd' : 'o'}:${id}:${ym}`;

  /**
   * Все вхождения платежей: текущий и следующий месяц (для годовых — этот и следующий год) и «хвост» — неоплаченные
   * и не пропущенные платежи прошлых месяцев (до трёх месяцев назад, не раньше создания), они всегда overdue.
   * Оплаченные и пропущенные платежи прошлых месяцев не возвращаются.
   */
  S.occurrences = (st, today) => {
    const now = ymOf(today);
    const next = addMonths(now, 1);
    const year = +today.slice(0, 4);
    const out = [];
    const byOb = indexBy(st.transactions, 'obligationId');
    const byDebt = indexBy(st.transactions.filter((t) => t.type === 'debt_payment'), 'debtId');
    const skips = new Set(st.skips || []);
    const tail = (createdAt) => [-3, -2, -1].map((n) => addMonths(now, n)).filter((m) => m >= createdAt.slice(0, 7));

    st.obligations.filter((o) => o.active).forEach((o) => {
      const base = { kind: 'obligation', id: o.id, name: o.name, category: o.category, amount: o.amount };
      /* Сколько осталось внести за цикл: сумма обязательства минус всё внесённое за него. paidSum — сколько уже внесено. */
      const left = (prefix) => {
        const paidSum = obPaidSum(byOb.get(o.id) || [], o, prefix);
        const remaining = round2(Math.max(0, o.amount - paidSum));
        return { paidSum, remaining, paid: remaining <= CLOSED, partial: paidSum > 0.005 && remaining > CLOSED };
      };
      if (o.period === 'yearly') {
        [year, year + 1].forEach((y, i) => {
          const m = `${y}-${pad(o.dueMonth || 1)}`;
          const date = dueDate(m, o.dueDay);
          const l = left(String(y));
          if (i === 0 && date < o.createdAt && !l.paid) return;
          out.push({ ...base, key: `o:${o.id}:${y}`, date, paid: l.paid, partial: l.partial, remaining: l.paid ? 0 : l.remaining });
        });
      } else {
        tail(o.createdAt).forEach((m) => {
          const date = dueDate(m, o.dueDay);
          const key = S.occKey('obligation', o.id, m);
          const l = left(m);
          if (date < o.createdAt || skips.has(key) || l.paid) return;
          out.push({ ...base, key, ym: m, date, paid: false, partial: l.partial, remaining: l.remaining });
        });
        [now, next].forEach((m, i) => {
          const date = dueDate(m, o.dueDay);
          if (i === 0 && date < o.createdAt) return;
          const key = S.occKey('obligation', o.id, m);
          const skipped = skips.has(key);
          const l = left(m);
          const paid = skipped || l.paid;
          out.push({ ...base, key, ym: m, date, paid, skipped, partial: !paid && l.partial, remaining: paid ? 0 : l.remaining });
        });
      }
    });

    const debtsDue = S.activeDebts(st).filter((d) => d.minPayment > 0 && d.dueDay > 0);
    const targets = debtsDue.length && FT.plan && FT.plan.targets ? FT.plan.targets(st, today) : null;   // платёж по выбранному темпу
    debtsDue.forEach((d) => {
      const base = { kind: 'debt', id: d.id, name: d.name, category: d.category };
      /* Платёж не больше остатка долга: остаток уже учитывает внесённое в этом месяце. Платёж следующего месяца —
         только если после текущего долг ещё останется, и тоже не больше того, что останется. Просроченные месяцы идут
         первыми и тоже съедают остаток, поэтому вместе они никогда не больше долга. */
      let left = d.balance;
      const paidFor = (m) => sum((byDebt.get(d.id) || []).filter((t) => periodOf(t) === m), (t) => t.amount);
      tail(d.createdAt).forEach((m) => {
        const date = dueDate(m, d.dueDay);
        const key = S.occKey('debt', d.id, m);
        if (date < d.createdAt || skips.has(key) || left <= 0.005) return;
        const remaining = round2(Math.max(0, Math.min(d.minPayment - paidFor(m), left)));
        if (remaining === 0) return;
        out.push({ ...base, amount: round2(Math.min(d.minPayment, left)), key, ym: m, date, paid: false, remaining });
        left = round2(left - remaining);
      });
      [now, next].forEach((m, i) => {
        const date = dueDate(m, d.dueDay);
        if (i === 0 && date < d.createdAt) return;
        if (left <= 0.005) return;
        const key = S.occKey('debt', d.id, m);
        if (skips.has(key)) { out.push({ ...base, amount: round2(Math.min(d.minPayment, left)), key, ym: m, date, paid: true, skipped: true, remaining: 0 }); return; }
        const paidNow = i === 0 ? paidFor(m) : 0;
        const remaining = round2(Math.max(0, Math.min(d.minPayment - paidNow, left)));
        /* targetRemaining — сколько внести по выбранному темпу («По Аркаду» — больше минимума); обязательный платёж
           (remaining) от этого не меняется: банку нужен минимум, и просрочкой считается только его невнесение. */
        const target = targets && targets.get(d.id);
        const targetRemaining = i === 0 && target ? round2(Math.max(remaining, Math.min(target - paidNow, left))) : remaining;
        out.push({ ...base, amount: round2(Math.min(d.minPayment, left + paidNow)), key, ym: m, date, paid: remaining === 0, remaining, targetRemaining });
        left = round2(left - remaining);
      });
    });

    out.forEach((x) => { x.overdue = !x.paid && x.date < today; });
    return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  };

  S.upcoming = (st, today, horizon = 14) => {
    const limit = addDays(today, horizon);
    return S.occurrences(st, today).filter((x) => !x.paid && x.date <= limit);
  };
  S.overdue = (st, today) => S.occurrences(st, today).filter((x) => x.overdue);

  /* ---------- сколько можно тратить в день ---------- */
  /** Дни месяца, когда приходит доход (зарплата, аванс): из настроек, числа 1–31. */
  S.payDays = (st) => {
    const src = S.incomeSources(st);
    const days = src.length ? src.map((x) => x.day) : (st.settings.payDays || []);   // источники дохода главнее ручного списка дней
    return [...new Set(days.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 31))].sort((a, b) => a - b);
  };

  /**
   * До какого дня считаем. Если указаны дни дохода — до ближайшего из них (строго после сегодня), иначе до конца месяца.
   * end — первый день, когда деньги уже придут; days — сколько дней на них жить: сегодня и далее по день перед доходом.
   */
  S.payHorizon = (st, today) => {
    const days = S.payDays(st);
    const ym = ymOf(today);
    if (days.length) {
      /* Доход этого срока уже получен раньше времени (зарплата за 15-е записана 12-го) — ждать его не надо: считаем до следующего.
         Это работает, когда доходы заданы источниками (зарплата, аванс); «получено» — только то, что уже поступило, не записанное вперёд. */
      const got = new Set(S.incomeEvents(st, today).filter((e) => e.amount - e.received <= Math.max(0.5, e.amount * 0.03)).map((e) => e.date));
      const all = [ym, addMonths(ym, 1)].flatMap((m) => days.map((d) => dueDate(m, d))).filter((d) => d > today).sort();
      const end = all.find((d) => !got.has(d)) || all[0];
      return { end, kind: 'pay', days: FT.u.diffDays(today, end) };
    }
    const end = dueDate(addMonths(ym, 1), 1);
    return { end, kind: 'month', days: FT.u.diffDays(today, end) };
  };

  /**
   * «Безопасно тратить» до дня дохода. Считаем от того, на какие траты вы готовы идти, а не от всего баланса:
   *   free   = баланс − платежи до дня дохода (обязательства, долги по выбранному темпу, запланированные списания);
   *   living = обычные траты, заложенные на эти дни (ваши «обычные траты в месяц» ÷ дней в месяце × дней до дохода);
   *   spare  = free − living — что остаётся сверх обычной жизни (его разумнее отложить, чем потратить);
   *   perDay = столько в день можно тратить, не нарушив план: не больше обычного темпа и не больше того, что реально есть.
   * Пока обычные траты неизвестны (нет ни настроек, ни истории), perDay = free ÷ дней — как раньше, но это потолок, а не совет.
   * Пример: сегодня 10-е, на балансе 5 000, зарплата 15-го, интернет 2 000 — 13-го → (5 000 − 2 000) ÷ 5 = 600 в день.
   * Платёж, назначенный на сам день дохода, не вычитаем: он оплачивается уже с новых денег. Запланированные списания
   * резервируем; запланированный доход не прибавляем — денег ещё нет.
   */
  S.safeToSpend = (st, today) => {
    const h = S.payHorizon(st, today);
    const cur = ymOf(today);
    const planned = sum(S.plannedTx(st, today).filter((t) => t.date < h.end && S.delta(t) < 0), (t) => -S.delta(t));
    const occ = S.occurrences(st, today).filter((x) => !x.paid && x.date < h.end);
    /* Долг: обязательное + то, что план добавляет сверх минимума в этом месяце (если срок платежа до дня дохода). */
    const debtReserve = S.activeDebts(st).reduce((acc, d) => {
      const mine = occ.filter((x) => x.kind === 'debt' && x.id === d.id);
      const other = sum(mine.filter((x) => x.ym !== cur), (x) => x.remaining);
      const now = mine.find((x) => x.ym === cur);
      const planDue = FT.plan && FT.plan.dueNow ? FT.plan.dueNow(st, today, d.id) : 0;
      const dueDate0 = d.dueDay > 0 ? dueDate(cur, d.dueDay) : dueDate(addMonths(cur, 1), 1);
      return acc + other + Math.max(now ? now.remaining : 0, dueDate0 < h.end ? planDue : 0);
    }, 0);
    const reserved = round2(planned + debtReserve + sum(occ.filter((x) => x.kind !== 'debt'), (x) => x.remaining));
    const balance = S.balance(st, today);
    const daysLeft = h.days;
    const free = round2(balance - reserved);
    const est = S.spendEstimate(st, today);
    const plan = est.value > 0 ? est.value / daysInMonth(cur) : 0;
    const living = plan > 0 ? round2(plan * daysLeft) : 0;
    const cap = free > 0 ? Math.floor(free / daysLeft) : 0;
    return {
      balance, reserved, free, daysLeft, until: h.end, kind: h.kind,
      cap, perDay: plan > 0 ? Math.min(cap, Math.floor(plan)) : cap,
      planPerDay: Math.floor(plan), living, spare: plan > 0 ? round2(free - living) : null, basis: est.basis,
    };
  };

  /**
   * Хватает ли денег на платёж. Платить можно только тем, что есть на балансе (на день платежа, но не раньше сегодня):
   * иначе баланс уходит в минус, а деньги, которых нет, «тратятся» на бумаге. Нужны деньги — сначала запишите доход.
   * Возвращает { ok, avail, short }: avail — сколько есть, short — сколько не хватает.
   */
  S.canAfford = (st, amount, date, today = FT.u.today()) => {
    const avail = S.balance(st, date && date > today ? date : today);
    return { ok: amount <= avail + 0.005, avail, short: round2(Math.max(0, amount - Math.max(0, avail))) };
  };

  /** Как назвать операцию в списках расчётов: {name, category, icon}. */
  S.txLabel = (st, t) => {
    const cats = FT.cats;
    const goal = t.goalId && st.goals.find((x) => x.id === t.goalId);
    if (t.type === 'save') return { name: goal ? `На цель «${goal.name}»` : t.fromOpening ? 'Было отложено до цели' : 'В накопления', category: t.category, icon: goal ? 'flag' : 'gem' };
    if (t.type === 'unsave') return { name: goal ? `Из цели «${goal.name}»` : 'Из накоплений', category: t.category, icon: goal ? 'flag' : 'gem' };
    if (t.type === 'debt_payment') {
      const d = t.debtId && st.debts.find((x) => x.id === t.debtId);
      return { name: d ? d.name : 'Платёж по долгу', category: t.category, icon: 'card' };
    }
    const name = t.note || (cats ? cats.name(t.category, st) : t.category);
    return { name, category: t.category, icon: t.type === 'income' ? 'arrow-in' : (cats ? cats.icon(t.category, st) : 'tag') };
  };

  /**
   * Денежный поток вперёд: баланс день за днём с учётом ожидаемых поступлений (+) и запланированных платежей (−).
   * В один день сначала приходят деньги, потом платежи (платёж в день зарплаты оплачивается новыми деньгами).
   * Обычные траты не учитываем — это только «обязательное», «ожидаемое» и запланированные операции (записанные заранее,
   * событие в свой день). Горизонт не дальше конца следующего месяца:
   * дальше расписание платежей мы не знаем и выглядели бы слишком оптимистично.
   * Возвращает: start, days [{date, balance}], events [{date, type 'in'|'out', name, amount, balance}], min {value, date},
   * gap (первый день, когда баланс уходит ниже нуля, или null), shortfall, relief (поступление, которое закрывает провал),
   * missed (ожидавшиеся доходы, которых нет в записях).
   */
  S.cashflow = (st, today, days = 45) => {
    const cur = ymOf(today);
    const end = [addDays(today, days), dueDate(addMonths(cur, 2), 1)].sort()[0];
    const ev = [];
    S.occurrences(st, today).filter((x) => !x.paid && x.remaining > 0).forEach((x) => {
      ev.push({ type: 'out', kind: x.kind, category: x.category, name: x.name, amount: x.remaining, date: x.date < today ? today : x.date, overdue: x.overdue });
    });
    const inc = S.incomeEvents(st, today);
    inc.filter((e) => !e.done && e.date >= today).forEach((e) => {
      ev.push({ type: 'in', kind: 'income', name: e.title, amount: e.remaining, date: e.date });
    });
    S.plannedTx(st, today).filter((t) => S.delta(t) !== 0).forEach((t) => {
      const d = S.delta(t);
      ev.push({ type: d > 0 ? 'in' : 'out', kind: t.type === 'debt_payment' ? 'debt' : 'planned', planned: true, ...S.txLabel(st, t), amount: Math.abs(d), date: t.date });
    });
    const events = ev.filter((e) => e.date < end).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.type === b.type ? 0 : a.type === 'in' ? -1 : 1)));
    let bal = S.balance(st, today);
    const start = bal;
    const daysList = [];
    let min = { value: bal, date: today };
    let gap = null;
    const total = FT.u.diffDays(today, end);
    for (let i = 0; i < total; i++) {
      const d = addDays(today, i);
      events.filter((e) => e.date === d).forEach((e) => { bal = round2(bal + (e.type === 'in' ? e.amount : -e.amount)); e.balance = bal; });
      daysList.push({ date: d, balance: bal });
      if (bal < min.value) min = { value: bal, date: d };
      if (bal < 0 && !gap) gap = d;
    }
    const relief = gap ? events.find((e) => e.type === 'in' && e.date > gap) || null : null;
    return { start, days: daysList, events, min, gap, shortfall: min.value < 0 ? round2(-min.value) : 0, relief, missed: inc.filter((e) => e.missed), end };
  };

  /** Платёж за текущий цикл по обязательству оплачен? */
  S.obligationPaid = (st, o, today) => {
    const prefix = o.period === 'yearly' ? today.slice(0, 4) : ymOf(today);
    return o.amount - obPaidSum(st.transactions, o, prefix) <= CLOSED;
  };

  /* ---------- правило Аркада: 10 себе / 70 жизнь / 20 кредиторам ---------- */
  S.babylon = (st, ym, today = FT.u.today()) => {
    const m = S.monthSummary(st, ym, today);
    const rate = st.settings.saveRate / 100;
    const income = m.income;
    const live = 0.7;
    const debtShare = Math.max(0, 1 - live - rate);
    return {
      income,
      rate,
      hasDebts: S.activeDebts(st).length > 0,
      target: { save: round2(income * rate), living: round2(income * live), debt: round2(income * debtShare) },
      actual: { save: m.saved, living: m.living, debt: m.debtPaid },
      shares: { save: rate, living: live, debt: debtShare },
    };
  };

  /* ---------- траты по категориям (без платежей по долгам) ---------- */
  S.categoryBreakdown = (st, ym, today = FT.u.today()) => {
    const map = {};
    S.monthTx(st, ym, today).filter((t) => t.type === 'expense').forEach((t) => {
      const r = map[t.category] || (map[t.category] = { id: t.category, amount: 0, count: 0 });
      r.amount += t.amount; r.count += 1;
    });
    const arr = Object.values(map).sort((a, b) => b.amount - a.amount);
    const total = sum(arr, (x) => x.amount);
    arr.forEach((x) => { x.amount = round2(x.amount); x.share = total ? x.amount / total : 0; });
    return arr;
  };

  /**
   * Темп категорий в текущем месяце относительно обычного (среднее за 3 прошлых месяца).
   * С 7-го числа и при ≥4 покупках оцениваем темп до конца месяца, раньше — берём факт.
   */
  S.categoryPace = (st, today) => {
    const cur = ymOf(today);
    const day = +today.slice(8, 10);
    const dim = daysInMonth(cur);
    const prev = [1, 2, 3].map((i) => S.categoryBreakdown(st, addMonths(cur, -i), today)).filter((b) => b.length);
    return S.categoryBreakdown(st, cur, today).map((c) => {
      const avg = prev.length ? sum(prev, (b) => (b.find((x) => x.id === c.id) || { amount: 0 }).amount) / prev.length : 0;
      const projected = day >= 7 && c.count >= 4 ? (c.amount / day) * dim : c.amount;
      return { ...c, avg, projected, delta: avg > 0 ? projected / avg - 1 : null };
    });
  };

  /**
   * Черновик оценки месяца (экран «Аналитика» в Mini).
   * Берём до трёх прошлых месяцев с доходом или тратами.
   * Обычные траты — среднее расходов без платежей по долгам. Обычный остаток — средний доход минус эти траты.
   * Комфортная зона — ±15% от обычного остатка (если он положительный).
   * Баллы из 100: 50 за траты (обычные = 50, вдвое выше = 0) и 50 за остаток (не ниже обычного = 50).
   */
  S.monthReview = (st, today = FT.u.today()) => {
    const cur = ymOf(today);
    const past = [];
    for (let i = 1; i <= 6 && past.length < 3; i++) {
      const s = S.monthSummary(st, addMonths(cur, -i), today);
      if (s.income > 0 || s.living > 0) past.push(s);
    }
    const avg = (key) => (past.length ? round2(sum(past, (m) => m[key]) / past.length) : 0);
    const usualIncome = avg('income');
    const usualSpend = avg('living');
    const usualLeft = round2(usualIncome - usualSpend);
    const now = S.monthSummary(st, cur, today);
    const left = round2(now.income - now.living);
    const rate = (st.settings && st.settings.saveRate) || 10;
    let zoneLow = 0;
    let zoneHigh = 0;
    if (past.length && usualLeft > 0) {
      zoneLow = round2(usualLeft * 0.85);
      zoneHigh = round2(usualLeft * 1.15);
    } else if (usualIncome > 0) {
      zoneHigh = round2(usualIncome * rate / 100);
    }
    let score = null;
    if (past.length) {
      const spendPts = usualSpend > 0
        ? Math.round(clamp(2 - now.living / usualSpend, 0, 1) * 50)
        : (now.living <= 0 ? 50 : 25);
      const leftPts = usualLeft > 0
        ? Math.round(clamp(left / usualLeft, 0, 1) * 50)
        : (left >= 0 ? 50 : 0);
      score = spendPts + leftPts;
    }
    const level = score == null ? null : score >= 75 ? 'calm' : score >= 50 ? 'steady' : 'attention';
    const inZone = !past.length ? null : left + 0.5 >= zoneLow && left - 0.5 <= zoneHigh;
    return {
      months: past.length, usualIncome, usualSpend, usualLeft,
      income: now.income, spend: now.living, left,
      zoneLow, zoneHigh, inZone, score, level,
    };
  };

  /* ---------- индекс спокойствия 0–100 ---------- */
  S.calm = (st, today) => {
    if (!S.hasData(st)) return null;
    const income = S.baselineIncome(st, today);
    const needs = S.monthlyNeeds(st, today);
    const liquid = S.balance(st, today) + S.savings(st, today);
    const recent = S.recentMonths(st, today);
    const rIncome = sum(recent, (m) => m.income);
    const overdue = S.overdue(st, today).length;

    // 1. Запас: хватит ли денег на 3 месяца обязательной жизни (30)
    const cover = needs > 0 ? liquid / needs : (liquid >= 0 ? 3 : 0);
    const buffer = liquid < 0 ? 0 : clamp(cover / 3, 0, 1);

    // 2. Нагрузка: доля дохода, уходящая на долги и обязательства (30)
    const ratio = income > 0 ? S.monthlyLoad(st) / income : null;
    const load = ratio == null ? 0.5 : ratio <= 0.3 ? 1 : ratio >= 0.7 ? 0 : (0.7 - ratio) / 0.4;

    // 3. Накопления: соблюдается ли «10% себе» (20)
    const rate = rIncome > 0 ? sum(recent, (m) => m.saved) / rIncome : 0;
    const save = rIncome > 0 ? (st.settings.saveRate > 0 ? clamp(rate / (st.settings.saveRate / 100), 0, 1) : 1) : 0;   // «себе 0%» — цель выполнена, а не деление на ноль

    // 4. Поток и дисциплина: тратим меньше, чем зарабатываем + нет просрочек (20)
    const flowRatio = rIncome > 0 ? sum(recent, (m) => m.expense) / rIncome : null;
    const flow = flowRatio == null ? 0.5 : flowRatio <= 0.9 ? 1 : flowRatio >= 1.1 ? 0 : (1.1 - flowRatio) / 0.2;
    const discipline = clamp(1 - overdue * 0.5, 0, 1);

    const parts = [
      { key: 'buffer', label: 'Запас', max: 30, ratio: buffer, hint: needs > 0 ? `Денег хватит примерно на ${(Math.max(0, cover)).toFixed(1).replace('.', ',')} мес. обязательной жизни. Цель — 3.` : 'Добавьте обязательства и траты — посчитаем запас.' },
      { key: 'load', label: 'Нагрузка', max: 30, ratio: load, hint: ratio == null ? 'Укажите доход, чтобы оценить нагрузку.' : `Долги и обязательства забирают ${Math.round(ratio * 100)}% дохода. Спокойная зона — до 30%.` },
      { key: 'save', label: 'Накопления', max: 20, ratio: save, hint: rIncome > 0 ? `Откладывается ${(rate * 100).toFixed(0)}% дохода. Правило Аркада — ${st.settings.saveRate}%.` : 'Пока нет данных о доходах.' },
      { key: 'flow', label: 'Дисциплина', max: 20, ratio: (flow + discipline) / 2, hint: `${flowRatio == null ? 'Нет данных о доходах и расходах.' : `Расходы — ${Math.round(flowRatio * 100)}% от дохода.`}${overdue ? ` Просрочено платежей: ${overdue}.` : ' Просрочек нет.'}` },
    ];
    parts.forEach((p) => { p.score = p.ratio * p.max; p.tone = p.ratio >= 0.75 ? 'pos' : p.ratio >= 0.4 ? 'warn' : 'neg'; });
    const score = Math.round(sum(parts, (p) => p.score));
    const level = score >= 85 ? { id: 'calm', label: 'Спокойно', tone: 'pos' }
      : score >= 65 ? { id: 'steady', label: 'Стабильно', tone: 'pos' }
        : score >= 40 ? { id: 'attention', label: 'Нужна опора', tone: 'warn' }
          : { id: 'alert', label: 'Тревожно', tone: 'neg' };
    return { score, level, parts, ratio, needs, cover };
  };

  /* ---------- «пробоины»: куда утекают деньги ---------- */
  S.leaks = (st, today) => {
    const cur = ymOf(today);
    const day = +today.slice(8, 10);
    const dim = daysInMonth(cur);
    const income = S.baselineIncome(st, today);
    const leaks = [];
    const cats = FT.cats;

    // 1. Категории выше обычного
    const flagged = new Set();
    S.categoryPace(st, today).forEach((c) => {
      if (c.id === 'home' || c.id === 'comms' || c.id === 'insurance') return; // обязательное
      if (c.avg <= 0) return;
      const extra = c.projected - c.avg;
      if (extra > c.avg * 0.2 && extra >= Math.max(300, income * 0.01)) {
        flagged.add(c.id);
        leaks.push({
          id: 'cat:' + c.id, kind: 'category', icon: cats.icon(c.id, st), amount: round2(extra),
          title: `${cats.name(c.id, st)} — выше обычного`,
          hint: `Обычно ~${FT.u.money(c.avg, { decimals: 0 })} в месяц, сейчас темп ~${FT.u.money(c.projected, { decimals: 0 })}.`,
        });
      }
    });

    // 2. Мелкие частые траты («эффект латте»)
    if (income > 0) {
      const limit = income * 0.012;
      // «необязательные» категории; уже отмеченные как «выше обычного» не считаем дважды
      const optional = new Set(['cafe', 'fun', 'clothes', 'other']);
      const small = S.monthTx(st, cur, today).filter((t) => t.type === 'expense' && !t.obligationId && t.amount <= limit && optional.has(t.category) && !flagged.has(t.category));
      const pace = day >= 7 ? (small.length / day) * dim : small.length;
      if (small.length >= 4 && pace >= 8) {
        const total = sum(small, (t) => t.amount);
        const projected = day >= 7 ? (total / day) * dim : total;
        leaks.push({
          id: 'small', kind: 'small', icon: 'cup', amount: round2(projected),
          title: 'Мелкие траты',
          hint: `${small.length} ${FT.u.plural(small.length, ['покупка', 'покупки', 'покупок'])} по чуть-чуть. За год это ${FT.u.money(projected * 12, { decimals: 0 })}.`,
        });
      }
    }

    // 3. Подписки
    const subs = st.obligations.filter((o) => o.active && o.category === 'subs');
    const subsMonthly = sum(subs, S.obMonthly);
    if (subs.length && subsMonthly > 0) {
      leaks.push({
        id: 'subs', kind: 'subs', icon: 'repeat', amount: round2(subsMonthly),
        title: 'Подписки',
        hint: `${FT.u.n(subs.length, ['подписка', 'подписки', 'подписок'])} — ${FT.u.money(subsMonthly * 12, { decimals: 0 })} в год. Оставьте только то, чем пользуетесь.`,
      });
    }

    // 4. Проценты по долгам
    const dt = S.debtTotals(st);
    if (dt.monthlyInterest > 0) {
      leaks.push({
        id: 'interest', kind: 'interest', icon: 'percent', amount: dt.monthlyInterest,
        title: 'Проценты по долгам',
        hint: `Каждый месяц ${FT.u.money(dt.monthlyInterest, { decimals: 0 })} уходит банкам, а не вам.`,
      });
    }
    return leaks.sort((a, b) => b.amount - a.amount);
  };

  /* ---------- подсказки: что происходит и что делать ---------- */
  S.insights = (st, today) => {
    const m = FT.u.money;
    const items = [];
    const cur = ymOf(today);
    const bal = S.balance(st, today);
    const overdue = S.overdue(st, today);
    const dt = S.debtTotals(st);
    const bab = S.babylon(st, cur, today);
    const ratio = S.loadRatio(st, today);

    if (bal < 0) {
      items.push({ id: 'neg', tone: 'bad', icon: 'alert', title: `Баланс ниже нуля: ${m(bal)}`, text: 'Это поправимо. Сначала закройте ближайшие обязательные платежи, потом идите по плану выхода.', action: { label: 'Открыть план', href: '#/plan' } });
    }
    if (overdue.length) {
      items.push({ id: 'overdue', tone: 'bad', icon: 'alert', title: `Просрочено: ${FT.u.n(overdue.length, ['платёж', 'платежа', 'платежей'])}`, text: `На сумму ${m(sum(overdue, (x) => x.remaining))}. Просрочка добавляет штрафы и тревогу — закройте её первой.`, action: { label: 'К платежам', href: '#/load' } });
    }
    const pricey = S.activeDebts(st).filter((d) => d.rate >= 25).sort((a, b) => b.rate - a.rate)[0];
    if (pricey) {
      items.push({ id: 'pricey', tone: 'warn', icon: 'flame', title: `Дорогой долг: ${pricey.name}`, text: `Ставка ${String(pricey.rate).replace('.', ',')}% — это около ${m(pricey.balance * pricey.rate / 1200, { decimals: 0 })} процентов в месяц. Его закрытие — самая выгодная «инвестиция».`, action: { label: 'План выхода', href: '#/plan' } });
    }
    if (bab.income > 0) {
      const gap = bab.target.save - bab.actual.save;
      if (gap > 0.5) items.push({ id: 'babylon', tone: 'warn', icon: 'gem', title: `Заплатите себе первым: ещё ${m(gap, { decimals: 0 })}`, text: `Аркад советует откладывать ${st.settings.saveRate}% с каждого дохода — до того, как тратить. Пока отложено ${m(bab.actual.save, { decimals: 0 })} из ${m(bab.target.save, { decimals: 0 })}.`, action: { label: 'Отложить', act: 'save-gap' } });
      else items.push({ id: 'babylon-ok', tone: 'good', icon: 'check', title: 'Правило Аркада соблюдено', text: `${st.settings.saveRate}% дохода уже отложены в этом месяце. Так и строится капитал.` });
    }
    if (ratio != null) {
      if (ratio >= 0.5) items.push({ id: 'load', tone: 'warn', icon: 'scale', title: `Платежи забирают ${Math.round(ratio * 100)}% дохода`, text: 'Выше 50% — опасная зона: любая неожиданность ударит по бюджету. Пересмотрите подписки и условия кредитов.', action: { label: 'Нагрузка', href: '#/load' } });
      else if (ratio <= 0.35) items.push({ id: 'load-ok', tone: 'good', icon: 'check', title: `Нагрузка в норме: ${Math.round(ratio * 100)}% дохода`, text: 'Обязательные платежи не душат бюджет — это хорошая основа.' });
    }
    const last = S.monthSummary(st, addMonths(cur, -1), today);
    const now = S.monthSummary(st, cur, today);
    if (dt.count && now.debtPaid > 0) {
      items.push({ id: 'debt-progress', tone: 'good', icon: 'trend', title: `В этом месяце по долгам выплачено ${m(now.debtPaid, { decimals: 0 })}`, text: 'Каждый платёж сверх процентов приближает свободу. Продолжайте.' });
    }
    if (last.expense > 0 && now.count > 0) {
      const day = +today.slice(8, 10);
      const pace = (now.expense / day) * daysInMonth(cur);
      if (day >= 10 && pace < last.expense * 0.9) {
        items.push({ id: 'pace-good', tone: 'good', icon: 'trend', title: 'Расходы идут ниже прошлого месяца', text: `Темп — около ${m(pace, { decimals: 0 })} против ${m(last.expense, { decimals: 0 })} в прошлом месяце.` });
      }
    }
    if (S.incomeSources(st).length) {
      const cf = S.cashflow(st, today);
      const dm = (iso) => FT.u.fmtShort(iso);
      if (cf.gap) {
        items.push({ id: 'cash-gap', tone: 'warn', icon: 'calendar', title: `${dm(cf.gap)} не хватает ${m(cf.shortfall, { decimals: 0 })}`, text: cf.relief ? `Платежи опережают доход: деньги придут ${dm(cf.relief.date)}. Поступления до этого дня уже учтены — подвиньте платёж или оставьте запас.` : 'Платежи опережают ожидаемые поступления. Проверьте даты платежей и доходов.' });
      } else if (cf.events.some((e) => e.type === 'in')) {
        items.push({ id: 'cash-ok', tone: 'good', icon: 'check', title: 'Деньги на ближайший месяц есть', text: `С учётом ожидаемых поступлений баланс не уходит в минус: самая низкая точка — ${m(cf.min.value, { decimals: 0 })} (${dm(cf.min.date)}).` });
      }
      cf.missed.forEach((e) => items.push({ id: `cash-missed-${e.date}`, tone: 'info', icon: 'bell', title: `Доход ${dm(e.date)} не записан`, text: `Ждали ${m(e.remaining, { decimals: 0 })}. Если деньги пришли — запишите, и прогноз станет точнее.`, action: { label: 'Записать', act: 'income-event', id: e.date } }));
    }
    if (FT.goals) items.push(...FT.goals.insights(st, today));
    const sav = S.savings(st, today);
    const needs = S.monthlyNeeds(st, today);
    if (needs > 0 && sav < needs) {
      items.push({ id: 'buffer', tone: 'info', icon: 'shield', title: 'Соберите первый запас', text: `Первая цель — месячный запас: ${m(needs, { decimals: 0 })}. Начните с малого: даже ${m(needs * 0.1, { decimals: 0 })} уже защита от неожиданностей.`, action: { label: 'Откладывать', act: 'save' } });
    }
    return items;
  };

  /* ---------- семь правил кошелька (Аркад) ---------- */
  S.cures = (st, today) => {
    const cur = ymOf(today);
    const income = S.baselineIncome(st, today);
    const recent = S.recentMonths(st, today);
    const rIncome = sum(recent, (x) => x.income);
    const needs = S.monthlyNeeds(st, today);
    const sav = S.savings(st, today);
    const bufMonths = st.settings.bufferMonths;
    const saveRate = rIncome > 0 ? sum(recent, (x) => x.saved) / rIncome : 0;
    const livingRate = rIncome > 0 ? sum(recent, (x) => x.living) / rIncome : null;
    const housing = sum(st.obligations.filter((o) => o.active && o.category === 'home'), S.obMonthly);
    const eduRecent = st.transactions.some((t) => t.type === 'expense' && t.category === 'edu' && t.date >= addDays(today, -90) && t.date <= today);
    const hasInsurance = st.obligations.some((o) => o.active && o.category === 'insurance');
    const growing = recent.length >= 2 && recent[0].income >= recent[recent.length - 1].income * 1.05;

    return [
      { id: 'fill', title: 'Наполняй кошелёк', text: `Откладывай ${st.settings.saveRate}% с каждого дохода — до трат.`, done: rIncome > 0 && saveRate >= st.settings.saveRate / 100 - 0.005 },
      { id: 'control', title: 'Контролируй расходы', text: 'Живи на 70% дохода — остальное для будущего и долгов.', done: livingRate != null && livingRate <= 0.7 },
      { id: 'grow', title: 'Приумножай золото', text: 'Накопления выше месячных расходов — пора заставить их работать.', done: needs > 0 && sav >= needs },
      { id: 'guard', title: 'Береги от потерь', text: `Запас на ${bufMonths} ${FT.u.plural(bufMonths, ['месяц', 'месяца', 'месяцев'])} обязательных расходов — твоя защита.`, done: needs > 0 && sav >= needs * bufMonths },
      { id: 'home', title: 'Жильё — по средствам', text: 'Жильё и коммуналка не больше 35% дохода.', done: income > 0 && housing > 0 && housing / income <= 0.35 },
      { id: 'future', title: 'Обеспечь будущее', text: 'Запас на полгода или страховка — доход не должен зависеть от случая.', done: (needs > 0 && sav >= needs * 6) || hasInsurance },
      { id: 'earn', title: 'Расти в доходе', text: 'Вкладывайся в навыки — и доход растёт вместе с ними.', done: eduRecent || growing },
    ];
  };

  FT.sel = S;
})(window.FT = window.FT || {});
