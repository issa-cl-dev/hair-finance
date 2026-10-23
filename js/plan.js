/* ==========================================================================
   Hair Finance — стратегия выхода из долгов
   Три метода: лавина (дорогой долг первым), снежный ком (маленький первым)
   и вавилонский (20% дохода делится между кредиторами пропорционально долгу).
   ========================================================================== */
(function (FT) {
  'use strict';

  const { round2, sum, clamp, addMonths } = FT.u;
  const S = FT.sel;
  const P = {};

  P.METHODS = [
    { id: 'avalanche', name: 'Лавина', short: 'Сначала самый дорогой', desc: 'Все лишние деньги — в долг с самой высокой ставкой. Меньше всего переплата.' },
    { id: 'snowball', name: 'Снежный ком', short: 'Сначала самый маленький', desc: 'Быстро закрываем малые долги — каждая победа даёт силы идти дальше.' },
    { id: 'babylon', name: 'По-вавилонски', short: 'Поровну между всеми', desc: 'Как Дабасир у Аркада: бюджет на долги делится между кредиторами пропорционально долгу. Честно перед всеми.' },
  ];

  /**
   * Помесячная симуляция погашения. budget — всего в месяц на все долги.
   * priority — ваша очерёдность (список id): всё, что сверх минимальных платежей, идёт в первый долг списка, потом во второй и т. д.
   * Если priority не задан, порядок определяет method (лавина / снежный ком / по-вавилонски).
   */
  P.simulate = (debts, budget, method, maxMonths = 600, priority = null) => {
    const ds = debts.filter((d) => d.balance > 0.004).map((d) => ({
      id: d.id, name: d.name, bal: d.balance, start: d.balance,
      rate: (d.rate || 0) / 1200, annual: d.rate || 0, min: d.minPayment || 0, done: 0,
    }));
    const minSum = sum(ds, (d) => d.min);
    const prio = priority ? new Map(priority.map((id, i) => [id, i])) : null;   // кого нет в списке — в конец
    ds.forEach((d) => { if (prio && !prio.has(d.id)) prio.set(d.id, 1e6); });
    const B = Math.max(budget, minSum);
    const series = [round2(sum(ds, (d) => d.bal))];
    const order = [];
    let interest = 0, month = 0;

    while (ds.some((d) => d.bal > 0.005) && month < maxMonths) {
      month++;
      ds.forEach((d) => { if (d.bal > 0) { const i = d.bal * d.rate; d.bal += i; interest += i; } });
      let pool = B;
      ds.forEach((d) => {
        if (d.bal <= 0.005) return;
        const p = Math.min(d.min, d.bal, pool);
        d.bal -= p; pool -= p;
      });
      const active = () => ds.filter((d) => d.bal > 0.005);
      if (pool > 0.005) {
        if (prio) {
          for (const d of active().sort((a, b) => prio.get(a.id) - prio.get(b.id))) {
            if (pool <= 0.005) break;
            const p = Math.min(pool, d.bal);
            d.bal -= p; pool -= p;
          }
        } else if (method === 'babylon') {
          for (let pass = 0; pass < 4 && pool > 0.005; pass++) {
            const a = active();
            if (!a.length) break;
            const tot = sum(a, (d) => d.bal), pool0 = pool;
            a.forEach((d) => { const p = Math.min((pool0 * d.bal) / tot, d.bal); d.bal -= p; pool -= p; });
          }
        } else {
          const sorted = active().sort(method === 'snowball'
            ? (a, b) => a.bal - b.bal
            : (a, b) => b.annual - a.annual || a.bal - b.bal);
          for (const d of sorted) {
            if (pool <= 0.005) break;
            const p = Math.min(pool, d.bal);
            d.bal -= p; pool -= p;
          }
        }
      }
      ds.forEach((d) => {
        if (d.bal <= 0.005 && !d.done) { d.bal = 0; d.done = month; order.push({ id: d.id, name: d.name, month }); }
      });
      const total = sum(ds, (d) => d.bal);
      series.push(round2(total));
      if (total > 1e12) break;
    }
    const feasible = !ds.some((d) => d.bal > 0.005);
    return {
      method: prio ? 'order' : method, budget: B, months: feasible ? month : null, feasible,
      interest: round2(interest), series, order,
      firstWin: order.length ? order[0].month : null,
    };
  };

  /** Результаты всех трёх методов + рекомендация. */
  P.compare = (debts, budget) => {
    const res = {};
    P.METHODS.forEach((m) => { res[m.id] = P.simulate(debts, budget, m.id); });
    const total = sum(debts, (d) => Math.max(0, d.balance));
    const pricey = debts.some((d) => d.balance > 0 && d.rate >= 25);
    const a = res.avalanche, s = res.snowball;
    let rec = 'avalanche';
    if (a.feasible && s.feasible) {
      rec = pricey ? 'avalanche' : (s.interest - a.interest) <= total * 0.02 ? 'snowball' : 'avalanche';
    } else if (!a.feasible && s.feasible) rec = 'snowball';
    res.recommended = rec;
    return res;
  };

  /** Какой темп выбран: 'min' (только обязательное), 'ark' (по Аркаду) или 'own' (своя сумма на ползунке). */
  P.pace = (st) => (st.settings.debtPace === 'min' ? 'min' : st.settings.debtPace === 'ark' ? 'ark' : st.settings.debtBudget > 0 ? 'own' : 'ark');
  /** Бюджет на долги: выбранный темп. «Минимум» — только обязательные платежи, «По Аркаду» — 20% дохода, своя сумма — как задано;
      ниже суммы минимальных платежей не бывает. */
  P.budget = (st, today) => {
    const dt = S.debtTotals(st);
    const pace = P.pace(st);
    if (pace === 'min') return dt.minSum;
    if (pace === 'own') return Math.max(st.settings.debtBudget, dt.minSum);
    return P.arkadBudget(st, today);
  };
  P.arkadBudget = (st, today) => {
    const dt = S.debtTotals(st);
    const income = S.baselineIncome(st, today);
    const share = Math.max(0, 1 - 0.7 - st.settings.saveRate / 100);
    const byIncome = Math.max(dt.minSum, Math.round((income * share) / 100) * 100);
    // нет ни дохода, ни графика платежей: предлагаем выйти из долгов примерно за два года
    if (byIncome === 0 && dt.total > 0) return Math.max(100, Math.round(dt.total / 24 / 100) * 100);
    return byIncome;
  };

  /**
   * Два темпа — сколько платить в месяц (это меняет сумму и срок, в отличие от метода, который меняет только порядок):
   *  • Минимум — только обязательные платежи по долгам;
   *  • По Аркаду — доля дохода «кредиторам» (20% при «себе» 10%).
   * «Максимум» («всё свободное») убран: слишком рискованно оставлять себя без денег на жизнь. Хочется закрыть долг сразу —
   * в форме платежа есть «Погасить полностью».
   * Одинаковые (и почти одинаковые) суммы схлопываются: если Аркад = минимум, показываем один темп.
   */
  P.paces = (st, today) => {
    const dt = S.debtTotals(st);
    if (!dt.count) return [];
    const income = S.baselineIncome(st, today);
    const share = Math.round(Math.max(0, 1 - 0.7 - st.settings.saveRate / 100) * 100);
    const min = dt.minSum;
    const raw = [
      { id: 'min', name: 'Минимум', short: 'Только обязательные платежи', amount: min, saves: true },
      { id: 'ark', name: 'По Аркаду', short: `${share}% дохода — как советует Аркад`, amount: P.arkadBudget(st, today), saves: true },
    ];
    const out = [];
    raw.forEach((p) => {
      if (!(p.amount > 0)) return;
      if (out.length && p.amount < out[out.length - 1].amount * 1.03 + 0.5) return;   // такой же темп уже есть
      // бюджет месяца при этом платеже — тот же расчёт, что в «Целях»: «себе» (в Сундук) и свободно сверх него
      const b = S.monthBudget(st, today, p.amount, { pauseSelf: !p.saves });
      out.push({ ...p, self: income > 0 ? b.self : null, left: income > 0 ? round2(Math.max(0, b.free)) : null, forGoals: income > 0 ? round2(Math.max(0, b.forGoals)) : null });
    });
    return out;
  };

  /**
   * Сколько платить по каждому долгу в этом месяце при выбранном темпе: минимальные платежи по всем, а всё, что сверх
   * них (бюджет − минимумы), — в первый долг очерёдности, потом во второй и т. д. Не больше остатка долга.
   * Возвращает Map: id долга → сумма платежа за месяц.
   */
  P.targets = (st, today) => {
    const act = S.activeDebts(st);
    const out = new Map();
    if (!act.length) return out;
    let pool = P.budget(st, today);
    act.forEach((d) => { const m = round2(Math.min(d.minPayment || 0, d.balance)); out.set(d.id, m); pool = round2(pool - m); });
    P.order(st).forEach((id) => {
      if (pool <= 0.005) return;
      const d = act.find((x) => x.id === id);
      if (!d) return;
      const add = round2(Math.min(pool, d.balance - out.get(id)));
      if (add > 0) { out.set(id, round2(out.get(id) + add)); pool = round2(pool - add); }
    });
    return out;
  };
  /** Сколько по долгу уже внесено за текущий месяц (платежи «за прошлые месяцы» не считаются). */
  P.paidThisMonth = (st, today, debtId) => round2(sum(
    st.transactions.filter((t) => t.type === 'debt_payment' && t.debtId === debtId && t.date <= today && (t.forYm || t.date.slice(0, 7)) === today.slice(0, 7)),
    (t) => t.amount,
  ));
  /** Сколько ещё внести по долгу в этом месяце по выбранному темпу (не больше остатка долга). */
  P.dueNow = (st, today, debtId) => {
    const d = st.debts.find((x) => x.id === debtId);
    if (!d || d.balance <= 0.004) return 0;
    const target = P.targets(st, today).get(debtId) || 0;
    return round2(Math.max(0, Math.min(target - P.paidThisMonth(st, today, debtId), d.balance)));
  };

  /** Рекомендуемый порядок: самый дорогой долг (по ставке) первым — так меньше переплата; при равных — меньший остаток. */
  P.recommendedOrder = (debts) => debts.slice().sort((a, b) => (b.rate || 0) - (a.rate || 0) || a.balance - b.balance || (a.id < b.id ? -1 : 1)).map((d) => d.id);
  /** Ваша очерёдность (settings.debtOrder) для активных долгов; новые долги, которых в ней нет, встают в конец в рекомендуемом порядке. */
  P.order = (st) => {
    const act = S.activeDebts(st);
    const mine = (st.settings.debtOrder || []).filter((id, i, arr) => arr.indexOf(id) === i && act.some((d) => d.id === id));
    return mine.concat(P.recommendedOrder(act).filter((id) => !mine.includes(id)));
  };
  /** Очерёдность отличается от рекомендуемой? */
  P.customOrder = (st) => { const rec = P.recommendedOrder(S.activeDebts(st)); return P.order(st).some((id, i) => id !== rec[i]); };

  /** Какой долг сейчас в приоритете по методу. */
  P.target = (st, method) => {
    const act = S.activeDebts(st);
    if (!act.length) return null;
    const sorted = act.slice().sort(method === 'snowball'
      ? (a, b) => a.balance - b.balance
      : method === 'babylon' ? (a, b) => b.balance - a.balance
        : (a, b) => b.rate - a.rate || a.balance - b.balance);
    return sorted[0];
  };

  /** Маршрут из шести шагов с текущим положением пользователя. */
  P.roadmap = (st, today) => {
    const bal = S.balance(st, today), sav = S.savings(st, today);
    const needs = S.monthlyNeeds(st, today);
    const dt = S.debtTotals(st);
    const overdue = S.overdue(st, today).length;
    const buf = st.settings.bufferMonths;
    const hasDebts = st.debts.length > 0;
    const steps = [
      { id: 'see', icon: 'eye', title: 'Увидеть всё', text: 'Внесите долги, обязательства и траты. Когда всё перед глазами, тревога уменьшается.', done: (st.debts.length + st.obligations.length) > 0 && st.transactions.length >= 5, progress: clamp((st.debts.length + st.obligations.length > 0 ? 0.5 : 0) + Math.min(st.transactions.length, 5) / 10, 0, 1) },
      { id: 'stop', icon: 'shield', title: 'Остановить кровотечение', text: 'Баланс не в минусе, просрочек нет, новые долги не берём.', done: bal >= 0 && overdue === 0 && S.hasData(st), progress: bal >= 0 && overdue === 0 ? 1 : 0.2 },
      { id: 'cushion', icon: 'coin', title: 'Мини-запас', text: 'Отложите хотя бы один месяц обязательных платежей — чтобы мелочи не превращались в долги.', done: needs > 0 && sav >= needs, progress: needs > 0 ? clamp(sav / needs, 0, 1) : 0 },
      { id: 'attack', icon: 'target', title: 'Закрыть долги', text: 'Вавилонское правило: 20% дохода — кредиторам. Идём по вашей очерёдности.', done: hasDebts && dt.count === 0, progress: hasDebts ? dt.paidShare : 0, skipped: !hasDebts },
      { id: 'chest', icon: 'gem', title: 'Золотой кошелёк', text: `Запас на ${buf} ${FT.u.plural(buf, ['месяц', 'месяца', 'месяцев'])} обязательных расходов. Откладывайте ${st.settings.saveRate}% всегда.`, done: needs > 0 && sav >= needs * buf, progress: needs > 0 && buf > 0 ? clamp(sav / (needs * buf), 0, 1) : 0 },
      { id: 'grow', icon: 'trend', title: 'Приумножать', text: 'Свободные деньги — в навыки и доход, позже — в инвестиции. Золото должно работать.', done: false, progress: 0 },
    ];
    let current = -1;
    steps.forEach((s, i) => {
      if (s.skipped) s.done = true;
      if (current < 0 && !s.done) current = i;
    });
    steps.forEach((s, i) => { s.state = s.done ? 'done' : i === current ? 'current' : 'todo'; });
    return steps;
  };

  /** Одна главная рекомендация «что сделать сегодня». */
  P.nextStep = (st, today) => {
    const m = FT.u.money;
    if (!S.hasData(st)) return { icon: 'plus', title: 'Начните с малого', text: 'Добавьте один долг или одно обязательство — и вы увидите картину целиком.', action: { label: 'Открыть «Нагрузку»', href: '#/load' } };
    const overdue = S.overdue(st, today);
    if (overdue.length) return { icon: 'alert', title: 'Закройте просрочку', text: `${overdue[0].name} — ${m(overdue[0].remaining, { decimals: 0 })}. Это снимет штрафы и часть тревоги.`, action: { label: 'К платежам', href: '#/load' } };
    if (S.balance(st, today) < 0) return { icon: 'shield', title: 'Верните баланс в плюс', text: 'Отложите необязательные траты на неделю и проверьте «пробоины» в аналитике.', action: { label: 'Пробоины', href: '#/analytics' } };
    const t = S.activeDebts(st).find((d) => d.id === P.order(st)[0]) || null;
    if (t) {
      const extra = Math.max(0, P.budget(st, today) - S.debtTotals(st).minSum);
      const due = P.dueNow(st, today, t.id);
      return {
        icon: 'target', title: `Цель сейчас: ${t.name}`,
        text: (extra > 0 ? `Платите минимум по всем и ещё ${m(extra, { decimals: 0 })} в месяц сверх — в этот долг.` : 'Платите минимум по всем долгам и ищите, откуда взять ещё немного сверху.')
          + (due > 0 ? ` В этом месяце по «${t.name}» осталось внести ${m(due, { decimals: 0 })}.` : ` В этом месяце по «${t.name}» всё внесено.`),
        action: { label: 'Внести платёж', act: 'pay-debt', id: t.id, amount: due },
      };
    }
    return { icon: 'gem', title: 'Откладывайте и приумножайте', text: `Золотое правило: ${st.settings.saveRate}% с каждого дохода — себе. Цель — запас на ${st.settings.bufferMonths} мес.`, action: { label: 'Отложить', act: 'save' } };
  };

  P.payoffYM = (months, todayIso) => addMonths(todayIso.slice(0, 7), months);

  FT.plan = P;
})(window.FT = window.FT || {});
