#!/usr/bin/env node
/* ==========================================================================
   Hair Finance — симуляция пользователей (функциональное и «нагрузочное» тестирование движка)

   Тысячи виртуальных людей с разными профилями живут в приложении от 2 до 6 месяцев: получают доход,
   тратят, платят долги и обязательства, копят, правят и удаляют записи, жмут «Отменить», вносят будущие
   и прошлые даты, загружают демо, меняют настройки. После каждого действия — проверка инвариантов
   (баланс, долги, накопления, аналитика, «NaN» в текстах…), по итогам — сводка нарушений с примерами.

   Запуск:
     node tests/simulate.js                       — 1200 пользователей, сид 2026
     node tests/simulate.js --users 3000 --seed 7 — больше и с другим сидом
     node tests/simulate.js --quick               — 150 пользователей (быстрая проверка)
   Результат: tests/report/sim-results.json и краткая сводка в консоли.
   ========================================================================== */
const fs = require('fs');
const path = require('path');

const arg = (name, def) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : def; };
const QUICK = process.argv.includes('--quick');
const USERS = Number(arg('users', QUICK ? 150 : 1200));
const SEED = Number(arg('seed', 2026));
const OUT = path.resolve(arg('out', path.join(__dirname, 'report')));

/* ---------- окружение: обычные скрипты приложения в Node ---------- */
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.document = { addEventListener() {}, hidden: false };
const LS = {};
globalThis.localStorage = { getItem: (k) => (k in LS ? LS[k] : null), setItem: (k, v) => { LS[k] = String(v); } };
const SIM = { today: '2026-01-01' };
const load = (f) => require(path.join(__dirname, '..', 'js', f));
load('utils.js');
window.FT.u.today = () => SIM.today;              // «машина времени»: store берёт сегодняшнюю дату отсюда
['cats.js', 'selectors.js', 'plan.js', 'goals.js', 'wishes.js', 'plans.js', 'store.js', 'demo.js'].forEach(load);
const { u, sel: S, plan: P, goals: G, wishes: W, plans: PL, store, demo } = window.FT;

/* ---------- случайность с сидом (воспроизводимо) ---------- */
const rngFor = (seed) => {
  let a = seed | 0;
  const r = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r.int = (lo, hi) => Math.floor(lo + r() * (hi - lo + 1));
  r.pick = (arr) => arr[Math.floor(r() * arr.length)];
  r.chance = (p) => r() < p;
  r.money = (lo, hi, step = 10) => Math.round(r.int(lo, hi) / step) * step;
  r.weighted = (pairs) => { const tot = pairs.reduce((s, p) => s + p[1], 0); let x = r() * tot; for (const [v, w] of pairs) { if ((x -= w) < 0) return v; } return pairs[0][0]; };
  return r;
};

/* ---------- сбор нарушений ---------- */
const findings = new Map();   // code → { code, severity, title, count, users:Set, examples:[] }
const flag = (code, severity, title, ctx, details) => {
  let f = findings.get(code);
  if (!f) { f = { code, severity, title, count: 0, users: new Set(), examples: [] }; findings.set(code, f); }
  f.count += 1;
  f.users.add(ctx.user);
  if (f.examples.length < 4) f.examples.push({ user: ctx.user, profile: ctx.profile, day: SIM.today, step: ctx.step, lastOps: ctx.log.slice(-4), details });
};
const near = (a, b, tol = 0.011) => Math.abs(a - b) <= tol;
/** Сравнение состояний без учёта порядка ключей (нормализация может переставить поля — это не изменение данных). */
const canon = (o) => JSON.stringify(o, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().reduce((a, key) => { a[key] = v[key]; return a; }, {}) : v));
const same = (a, b) => canon(JSON.parse(a)) === canon(JSON.parse(b));
const bad = (n) => typeof n !== 'number' || !Number.isFinite(n);

/* Глубокий поиск NaN / Infinity / undefined в числах и «NaN»/«undefined» в текстах */
const scan = (obj, where, out, depth = 0) => {
  if (depth > 7 || out.length > 5) return out;
  if (typeof obj === 'number') { if (!Number.isFinite(obj)) out.push(`${where} = ${obj}`); return out; }
  if (typeof obj === 'string') { if (/\bNaN\b|undefined|Infinity|\[object/.test(obj)) out.push(`${where}: «${obj.slice(0, 90)}»`); return out; }
  if (Array.isArray(obj)) { obj.slice(0, 400).forEach((x, i) => scan(x, `${where}[${i}]`, out, depth + 1)); return out; }
  if (obj && typeof obj === 'object') Object.keys(obj).forEach((k) => scan(obj[k], `${where}.${k}`, out, depth + 1));
  return out;
};

/* ---------- «экраны» — всё, что считают Главная, Нагрузка, План, Цели, Аналитика ---------- */
const viewModel = (st, today) => {
  const ym = today.slice(0, 7);
  const debts = S.activeDebts(st);
  const budget = P.budget(st, today);
  return {
    home: {
      balance: S.balance(st), savings: S.savings(st), net: S.netWorth(st), month: S.monthSummary(st, ym),
      safe: S.safeToSpend(st, today), series: S.balanceSeries(st, 30, today), debt: S.debtTotals(st),
      needs: S.monthlyNeeds(st, today), bab: S.babylon(st, ym, today), upcoming: S.upcoming(st, today, 14),
      income: S.incomeEvents(st, today), goals: G.plan(st, today), wishes: W.summary(st, today), plans: PL.summary(st, today),
      daily: S.dailySeries(st, ym), money: [S.balance(st), S.savings(st), S.netWorth(st)].map((x) => u.money(x)),
    },
    load: { ratio: S.loadRatio(st, today), obs: S.obligationsMonthly(st), occ: S.occurrences(st, today) },
    plan: { budget, paces: P.paces(st, today), sim: debts.length ? P.simulate(debts, budget, 'order', 600, P.order(st)) : null, road: P.roadmap(st, today), next: P.nextStep(st, today) },
    analytics: { insights: S.insights(st, today), leaks: S.leaks(st, today), cures: S.cures(st, today), cats: S.categoryPace(st, today), cash: S.monthlySeries(st, ym, 6), calm: S.calm(st, today), cf: S.cashflow(st, today) },
  };
};

/* ---------- проверки ---------- */
const sign = { income: 1, unsave: 1, expense: -1, debt_payment: -1, save: -1 };
const cheapChecks = (ctx) => {
  const st = store.get();
  const today = SIM.today;
  const all = st.openingBalance + st.transactions.reduce((s, t) => s + (t.fromOpening ? 0 : (sign[t.type] || 0) * t.amount), 0);
  const upToToday = st.openingBalance + st.transactions.filter((t) => t.date <= today).reduce((s, t) => s + (t.fromOpening ? 0 : (sign[t.type] || 0) * t.amount), 0);
  const bal = S.balance(st);
  const withPlanned = S.balance(st, '9999-12-31');
  if (!near(withPlanned, u.round2(all), 0.02)) flag('BALANCE_SUM', 'P0', 'Основной баланс не равен сумме операций', ctx, { shown: withPlanned, expected: u.round2(all) });
  if (!near(bal, u.round2(upToToday), 0.02)) flag('BALANCE_FUTURE', 'P1', 'Операции с будущей датой уже меняют «актуальный» баланс (а график за 30 дней — нет)', ctx, { shown: bal, actualToday: u.round2(upToToday), future: st.transactions.filter((t) => t.date > today).map((t) => `${t.type} ${t.amount} ${t.date}`).slice(0, 3) });
  const sav = S.savings(st);
  if (sav < -0.005) flag('SAVINGS_NEGATIVE', 'P1', 'Накопления ушли в минус', ctx, { savings: sav });
  const goalsSaved = G.totalSaved(st);
  if (goalsSaved > Math.max(0, sav) + 1) flag('GOALS_GT_SAVINGS', 'P2', 'На целях «собрано» больше, чем есть в накоплениях', ctx, { goals: goalsSaved, savings: sav });
  st.debts.forEach((d) => {
    if (bad(d.balance) || d.balance < 0 || bad(d.principal) || d.principal + 0.005 < d.balance) flag('DEBT_INVALID', 'P0', 'Некорректный долг (минус, NaN или остаток больше суммы)', ctx, { debt: d.name, balance: d.balance, principal: d.principal });
  });
  const dt = S.debtTotals(st);
  const act = st.debts.filter((d) => d.balance > 0.004);
  if (!near(dt.total, u.round2(act.reduce((s, d) => s + d.balance, 0)), 0.02) || dt.count !== act.length || dt.paidShare < 0 || dt.paidShare > 1 || bad(dt.paidShare)) flag('DEBT_TOTALS', 'P0', 'Итог по долгам на Главной не сходится с суммой долгов', ctx, { dt });
};

const fullChecks = (ctx) => {
  const st = store.get();
  const today = SIM.today;
  const vm = viewModel(st, today);
  const hits = scan(vm, 'vm', []);
  if (hits.length) flag('NAN', 'P0', 'NaN / Infinity / undefined в расчётах или текстах экранов', ctx, { hits });
  const m = vm.home.month;
  if (!near(m.change, u.round2(m.income - m.expense - m.saved + m.unsaved), 0.02) || !near(m.net, u.round2(m.income - m.expense), 0.02)) flag('MONTH_IDENTITY', 'P1', 'Итог месяца не сходится (доход − расход ≠ «итог»)', ctx, { m });
  const catSum = u.round2(S.categoryBreakdown(st, today.slice(0, 7)).reduce((s, c) => s + c.amount, 0));
  if (!near(catSum, m.living, 0.05)) flag('CATS_VS_MONTH', 'P2', '«Куда уходят деньги» не сходится с расходами месяца', ctx, { cats: catSum, living: m.living });
  const lastPoint = vm.home.series[vm.home.series.length - 1].balance;
  if (!near(lastPoint, vm.home.balance, 0.02)) flag('SERIES_VS_BALANCE', 'P1', 'Последняя точка графика «30 дней» ≠ основной баланс над ним', ctx, { chart: lastPoint, hero: vm.home.balance });
  const s = vm.home.safe;
  if (bad(s.perDay) || s.perDay < 0 || s.daysLeft < 1 || (s.free <= 0 && s.perDay > 0) || (s.perDay > 0 && s.perDay * s.daysLeft > s.free + 1)) flag('SAFE_TO_SPEND', 'P1', '«Безопасно в день» посчитано неверно', ctx, { s });
  vm.load.occ.filter((x) => x.kind === 'debt' && !x.paid).forEach((x) => {
    const d = st.debts.find((y) => y.id === x.id);
    if (d && x.remaining > d.balance + 0.5) flag('DEBT_DUE_GT_BALANCE', 'P1', '«Ближайший платёж» по долгу больше, чем осталось долга (и так дважды — в этом и следующем месяце)', ctx, { debt: d.balance, due: x.remaining, date: x.date });
  });
  const keys = vm.load.occ.map((x) => x.key);
  if (new Set(keys).size !== keys.length) flag('OCC_DUP', 'P2', 'Платёж в «Ближайших» продублирован', ctx, { keys });
  // обязательства прошлого месяца, которые не оплатили, нигде не видны (ни в «Ближайших», ни в «просрочено»)
  const prev = u.addMonths(today.slice(0, 7), -1);
  st.obligations.filter((o) => o.active && o.period === 'monthly' && o.createdAt < `${prev}-01`).forEach((o) => {
    const due = u.dueDate(prev, o.dueDay);
    const paid = st.transactions.some((t) => t.obligationId === o.id && (t.forYm || t.date.slice(0, 7)) === prev);
    const skipped = (st.skips || []).includes(`o:${o.id}:${prev}`);
    const shown = vm.load.occ.some((x) => x.kind === 'obligation' && x.id === o.id && x.ym === prev && x.overdue);
    if (!paid && !skipped && due < today && !shown) flag('PREV_MONTH_UNPAID_HIDDEN', 'P1', 'Неоплаченный платёж прошлого месяца исчезает: его нет ни в «просрочено», ни в «Ближайших»', ctx, { name: o.name, due });
  });
  const cf = vm.analytics.cf;
  if (cf.days.length) {
    const exp = u.round2(cf.start + cf.events.reduce((a, e) => a + (e.type === 'in' ? e.amount : -e.amount), 0));
    if (!near(cf.days[cf.days.length - 1].balance, exp, 0.05)) flag('CASHFLOW_IDENTITY', 'P1', 'Денежный поток: итог дня не сходится с поступлениями и платежами', ctx, { last: cf.days[cf.days.length - 1].balance, exp });
  }
  if (vm.plan.sim && vm.plan.sim.feasible && (bad(vm.plan.sim.months) || vm.plan.sim.months < 0)) flag('PLAN_INVALID', 'P1', 'План выхода: срок некорректен', ctx, { months: vm.plan.sim.months });
  vm.home.goals.items.forEach((it) => { if (bad(it.monthly) || !G.VERDICT[it.verdict]) flag('GOAL_PLAN_INVALID', 'P1', 'Цели: взнос или вердикт некорректны', ctx, { it: { monthly: it.monthly, verdict: it.verdict } }); });
  // Планы: связь «купленный план ↔ его расход» целая; «по карману» не больше бюджета
  const txById = new Map(st.transactions.map((t) => [t.id, t]));
  (st.plans || []).forEach((p) => {
    if (p.status === 'plan' && (p.txId || p.spent || p.doneAt)) flag('PLAN_STALE', 'P1', 'План в списке, но помнит покупку (расход, сумму или дату)', ctx, { plan: p.name });
    if (p.status === 'bought' && p.txId) {
      const t = txById.get(p.txId);
      if (!t || t.planId !== p.id || !near(t.amount, p.spent, 0.005)) flag('PLAN_LINK', 'P0', 'Купленный план и его расход разошлись (расхода нет или сумма другая)', ctx, { plan: p.name, spent: p.spent, tx: t && t.amount });
    }
  });
  st.transactions.forEach((t) => {
    if (!t.planId) return;
    const p = (st.plans || []).find((x) => x.id === t.planId);
    if (!p || p.status !== 'bought' || p.txId !== t.id) flag('PLAN_ORPHAN_TX', 'P1', 'Расход ссылается на план, которого нет или который не куплен', ctx, { tx: t.amount, planId: t.planId });
  });
  const pf = vm.home.plans.fit;
  if (pf.fitSum > pf.budget.left + 0.01 || pf.rest < 0 || bad(pf.budget.left)) flag('PLAN_FIT', 'P1', '«По карману» больше бюджета на покупки', ctx, { fit: pf.fitSum, left: pf.budget.left });
  // одинаковые названия карточек в Аналитике — «два денежных потока»
  return vm;
};

/* ---------- профили ---------- */
const PROFILES = [
  ['salaried', 30], ['freelancer', 18], ['indebted', 18], ['student', 10], ['saver', 10], ['chaotic', 9], ['heavy', 5],
];
const EXP = ['food', 'cafe', 'transport', 'home', 'comms', 'subs', 'health', 'clothes', 'fun', 'edu', 'family', 'other'];

const setupUser = (r, profile) => {
  store.reset();
  store.setSettings({ onboarded: true, saveRate: r.pick([5, 10, 10, 10, 15, 20]), autoSave: r.chance(0.6) });
  const big = profile === 'heavy' ? 4 : 1;
  store.setOpening({ balance: r.chance(0.12) ? -r.money(500, 30000) : r.money(0, 120000), savings: r.chance(0.5) ? r.money(0, 80000) : 0 });
  // доход
  if (profile === 'freelancer' || (profile === 'heavy' && r.chance(0.5))) {
    const n = r.int(2, 5);
    for (let i = 0; i < n; i++) store.upsertIncomeSource({ name: `Проект ${i + 1}`, amount: r.money(10000, 60000, 1000), day: r.int(1, 31), note: '' });
  } else if (profile !== 'student' || r.chance(0.5)) {
    if (r.chance(0.5)) store.setSettings({ monthlyIncome: r.money(25000, 250000, 1000) });
    if (r.chance(0.4)) store.setSettings({ payDays: r.chance(0.5) ? [r.int(1, 28)] : [r.int(1, 14), r.int(15, 31)] });
  }
  // долги
  const nd = profile === 'indebted' ? r.int(2, 8) : profile === 'saver' ? r.int(0, 1) : r.int(0, 4);
  for (let i = 0; i < nd; i++) {
    const bal = r.money(1000, 600000, 100);
    store.upsertDebt({ name: `Долг ${i + 1}`, category: r.pick(['card', 'loan', 'install', 'micro', 'personal', 'tax', 'mortgage']), balance: bal, principal: r.chance(0.5) ? bal * (1 + r() * 0.8) : 0, rate: r.chance(0.7) ? r.pick([0, 9.9, 16.5, 29.9, 120, 365]) : 0, minPayment: r.chance(0.75) ? Math.min(bal, r.money(500, 30000, 100)) : 0, dueDay: r.chance(0.8) ? r.int(1, 31) : 0 });
  }
  // обязательства
  const no = r.int(0, profile === 'student' ? 4 : 10) * big;
  for (let i = 0; i < no; i++) store.upsertObligation({ name: `Платёж ${i + 1}`, category: r.pick(['home', 'comms', 'subs', 'health', 'transport', 'insurance', 'edu']), amount: r.money(99, 45000), period: r.chance(0.12) ? 'yearly' : 'monthly', dueDay: r.int(1, 31), dueMonth: r.int(1, 12), active: true });
  // цели и хотелки
  const ng = profile === 'saver' ? r.int(1, 5) : r.int(0, 3);
  for (let i = 0; i < ng; i++) store.upsertGoal({ name: `Цель ${i + 1}`, type: 'other', target: r.money(5000, 500000, 1000), startAmount: r.chance(0.3) ? r.money(1000, 30000, 500) : 0, deadline: u.addDays(SIM.today, r.int(-20, 900)) });
  const nw = r.int(0, 6);
  for (let i = 0; i < nw; i++) store.upsertWish({ name: `Хотелка ${i + 1}`, price: r.chance(0.85) ? r.money(500, 150000) : 0, category: 'w_other', priority: r.pick(['high', 'mid', 'low']), note: '', reward: { type: 'none' } });
};

/* ---------- действия: каждое — как через форму приложения (с её проверками) ---------- */
const actions = (r, ctx) => {
  // состояние всегда свежее: «Отменить»/«копия → загрузка» заменяют его целиком, и старая ссылка устарела бы посреди шага
  const st = new Proxy({}, { get: (_, k) => store.get()[k] });
  const today = SIM.today;
  const anyTx = () => r.pick(st.transactions);
  const date = () => (r.chance(0.86) ? today : r.chance(0.6) ? u.addDays(today, -r.int(1, 40)) : u.addDays(today, r.int(1, 25)));   // иногда прошлым числом, иногда «заранее»
  const A = {
    expense: () => { const a = r.money(50, ctx.profile === 'heavy' ? 9000 : 6000); store.addExpense({ amount: a, category: r.pick(EXP), date: date(), note: '' }); return `расход ${a}`; },
    income: () => { const a = r.money(1000, 150000, 100); const rate = st.settings.saveRate; const save = st.settings.autoSave ? u.round2((a * rate) / 100) : 0; store.addIncome({ amount: a, category: r.pick(['salary', 'side', 'gift_in', 'business']), date: date(), note: '', saveAmount: save }); return `доход ${a} (себе ${save})`; },
    payDebt: () => {
      const act = S.activeDebts(store.get()); if (!act.length) return null;   // состояние — свежее (после «Отменить» оно заменяется целиком)
      const d = r.pick(act);
      // как в форме: подставлен минимальный платёж, человек может вписать любую сумму (форма не ограничивает остатком)
      const a = r.weighted([[d.minPayment || r.money(500, 5000, 100), 6], [r.money(100, Math.max(200, d.balance), 100), 3], [u.round2(d.balance * (1 + r() * 0.5) + 1000), 1]]);
      if (!(a > 0)) return null;
      const before = d.balance;
      const payId = store.payDebt({ debtId: d.id, amount: a, date: date(), note: '' });
      const paid = store.get().transactions.find((x) => x.id === payId);
      if (a > before + 0.005 && !(paid && Math.abs(paid.overpay - u.round2(a - before)) < 0.02)) flag('DEBT_OVERPAY_UNRECORDED', 'P2', 'Платёж больше остатка долга, а сумма сверх остатка нигде не записана', ctx, { debt: before, paid: a, overpay: paid && paid.overpay });
      return `платёж по долгу ${a}`;
    },
    payOb: () => {
      const occ = S.occurrences(store.get(), today).filter((x) => x.kind === 'obligation' && !x.paid);   // состояние берём свежее: после «Отменить» оно заменяется целиком
      if (!occ.length) return null;
      const o = r.pick(occ);
      const full = r.chance(0.85);
      const a = full ? o.remaining : u.round2(o.remaining * r.pick([0.3, 0.5, 0.9]));
      store.payObligation({ obligationId: o.id, amount: a, date: date(), forYm: o.ym < today.slice(0, 7) ? o.ym : undefined });   // как форма: просроченный месяц закрывается «за месяц»
      if (!full) {
        const left = S.occurrences(store.get(), today).find((x) => x.key === o.key);
        if (left && left.paid) flag('OB_PARTIAL_PAID', 'P2', 'Частичная оплата обязательства отмечает его полностью оплаченным', ctx, { due: o.amount, paid: a });
      }
      return `оплата обязательства ${a}`;
    },
    skipOcc: () => {
      const over = S.occurrences(st, today).filter((x) => x.overdue && x.ym);
      if (!over.length) return null;
      const o = r.pick(over);
      store.skipOccurrence({ kind: o.kind, id: o.id, ym: o.ym });
      if (S.occurrences(store.get(), today).some((x) => x.key === o.key && !x.paid)) flag('SKIP_NOT_APPLIED', 'P1', '«Пропустить» не убрал платёж из просроченных', ctx, { key: o.key });
      return `пропуск платежа ${o.key}`;
    },
    saveIn: () => { const a = r.money(100, 20000); store.addSaving({ dir: 'in', amount: a, date: date(), note: '' }); return `в накопления ${a}`; },
    saveOut: () => { const sav = S.savings(st); if (sav <= 1) return null; const a = r.money(100, Math.max(100, sav)); if (a > sav + 0.005) return null; store.addSaving({ dir: 'out', amount: a, date: date(), note: '' }); return `из накоплений ${a}`; },
    goalIn: () => { const g = st.goals.filter((x) => x.status === 'active'); if (!g.length) return null; const x = r.pick(g); const a = r.money(500, 30000, 100); store.addGoalMoney({ goalId: x.id, dir: 'in', amount: a, date: date() }); return `в цель ${a}`; },
    goalOut: () => {
      const g = st.goals.filter((x) => x.status === 'active' && G.saved(st, x) > 0); if (!g.length) return null;
      const x = r.pick(g); const saved = G.saved(st, x); const a = r.chance(0.5) ? saved : r.money(100, Math.max(100, saved), 100);
      if (a > saved + 0.005) return null;      // форма проверяет только «на цели», но не «в накоплениях»
      store.addGoalMoney({ goalId: x.id, dir: 'out', amount: a, date: date() });
      return `из цели ${a}`;
    },
    goalDone: () => { const g = st.goals.filter((x) => x.status === 'active'); if (!g.length) return null; const x = r.pick(g); store.completeGoal({ goalId: x.id, amount: r.chance(0.7) ? x.target : G.saved(st, x), spend: r.chance(0.7), category: 'other', date: today }); return 'цель достигнута'; },
    editTx: () => {
      const t = st.transactions.filter((x) => x.type === 'income' || x.type === 'expense'); if (!t.length) return null;
      const x = r.pick(t); const patch = { amount: r.chance(0.6) ? r.money(50, 50000) : x.amount, category: x.category, date: r.chance(0.3) ? u.addDays(x.date, r.int(-35, 35)) : x.date, note: x.note };
      store.updateTx(x.id, patch);
      // после правки даты дохода «себе первым» должно переехать вместе с ним — кроме случая, когда перенос уронил бы Сундук (деньги уже потрачены)
      const cur = store.get();
      const kid = x.type === 'income' && cur.transactions.find((t) => t.parentId === x.id);
      const inc = kid && cur.transactions.find((t) => t.id === x.id);
      if (kid && inc && kid.date !== inc.date) {
        const old = kid.date; kid.date = inc.date;
        const sv = S.savings(cur);
        const movable = sv >= -0.005 && G.totalSaved(cur) <= Math.max(0, sv) + 0.005;
        kid.date = old;
        if (movable) flag('ORPHAN_SAVE_DATE', 'P3', 'Сменили дату дохода — «себе первым» осталось в старом месяце', ctx, { income: inc.date, save: kid.date });
      }
      return `правка операции ${x.type}`;
    },
    deleteTx: () => { if (!st.transactions.length) return null; const x = anyTx(); store.deleteTx(x.id); return `удаление ${x.type} ${x.amount}`; },
    undo: () => {
      const before = store.snapshot();
      const a = r.money(100, 5000); store.addExpense({ amount: a, category: 'other', date: today, note: '' });
      store.restore(before);
      if (!same(store.snapshot(), before)) flag('UNDO', 'P0', '«Отменить» не возвращает данные в точности', ctx, {});
      return 'добавить и отменить';
    },
    editDebt: () => { if (!st.debts.length) return null; const d = r.pick(st.debts); store.upsertDebt({ ...d, balance: r.chance(0.5) ? d.balance : r.money(0, Math.max(100, d.balance * 1.3), 100) }); return 'правка долга'; },
    newDebt: () => { const b = r.money(1000, 100000, 100); store.upsertDebt({ name: 'Новый долг', category: 'personal', balance: b, minPayment: r.chance(0.5) ? r.money(500, 5000, 100) : 0, dueDay: r.int(0, 31) }); return 'новый долг'; },
    delDebt: () => { if (!st.debts.length) return null; store.deleteDebt(r.pick(st.debts).id); return 'удаление долга'; },
    toggleOb: () => { if (!st.obligations.length) return null; store.toggleObligation(r.pick(st.obligations).id); return 'вкл/выкл обязательства'; },
    settings: () => { store.setSettings(r.pick([{ saveRate: r.pick([5, 10, 15, 20]) }, { monthlyIncome: r.chance(0.5) ? 0 : r.money(20000, 200000, 1000) }, { monthlySpend: r.chance(0.6) ? 0 : r.money(10000, 120000, 1000) }, { payDays: r.chance(0.5) ? [] : [r.int(1, 31)] }, { debtBudget: r.chance(0.5) ? 0 : r.money(1000, 60000, 500) }])); return 'настройки'; },
    opening: () => { store.setOpening({ balance: r.chance(0.2) ? -r.money(100, 5000) : r.money(0, 90000) }); return 'стартовый баланс'; },
    buyWish: () => { const w = st.wishes.filter((x) => x.status === 'wish'); if (!w.length) return null; const x = r.pick(w); store.buyWish({ wishId: x.id, amount: x.price || r.money(500, 9000), spend: r.chance(0.8), category: 'other', date: today }); return 'хотелка исполнена'; },
    newPlan: () => { const n = r.pick(['Протеин', 'Футболка и шорты в зал', 'Зимняя обувь', 'Пальто', 'Наушники', 'Подарок маме']); store.upsertPlan({ name: n, price: r.chance(0.9) ? r.money(500, 20000, 100) : 0, category: PL.guessCategory(n) || 'p_other', month: r.pick(['', today.slice(0, 7), u.addMonths(today.slice(0, 7), 1), u.addMonths(today.slice(0, 7), -1)]), important: r.chance(0.2) }); return 'новый план'; },
    buyPlan: () => { const a = (st.plans || []).filter((p) => p.status === 'plan'); if (!a.length) return null; const p = r.pick(a); const before = S.balance(store.get()); const spend = r.chance(0.85); const amount = p.price || r.money(300, 5000, 100); store.buyPlan({ planId: p.id, amount, spend, date: today }); const after = S.balance(store.get()); if (!near(before - after, spend && amount > 0 ? amount : 0, 0.02)) flag('PLAN_BUY_BALANCE', 'P0', '«Куплено» изменило баланс не на сумму покупки', ctx, { before, after, amount, spend }); return 'план куплен'; },
    reopenPlan: () => { const b = (st.plans || []).filter((p) => p.status === 'bought'); if (!b.length) return null; store.reopenPlan(r.pick(b).id); return 'план возвращён'; },
    delPlan: () => { if (!(st.plans || []).length) return null; store.deletePlan(r.pick(st.plans).id); return 'план удалён'; },
    planBudget: () => { store.setSettings({ plansBudget: r.chance(0.5) ? 0 : r.money(3000, 40000, 1000) }); return 'бюджет на планы'; },
    roundtrip: () => {
      const before = store.snapshot();
      store.replace(JSON.parse(store.exportJSON()));
      if (!same(store.snapshot(), before)) flag('ROUNDTRIP', 'P0', 'Копия данных → загрузка копии меняет данные', ctx, {});
      return 'копия и загрузка';
    },
  };
  const W8 = {
    salaried: [['expense', 50], ['income', 4], ['payOb', 8], ['skipOcc', 2], ['payDebt', 4], ['saveIn', 3], ['saveOut', 1], ['goalIn', 3], ['goalOut', 1], ['editTx', 3], ['deleteTx', 2], ['undo', 2], ['settings', 1], ['buyWish', 1], ['roundtrip', 1], ['editDebt', 1], ['newPlan', 2], ['buyPlan', 2], ['reopenPlan', 1], ['delPlan', 1], ['planBudget', 1]],
    freelancer: [['expense', 40], ['income', 9], ['payOb', 8], ['payDebt', 3], ['saveIn', 3], ['goalIn', 3], ['goalOut', 1], ['editTx', 3], ['deleteTx', 2], ['undo', 2], ['settings', 1]],
    indebted: [['expense', 40], ['income', 4], ['payOb', 8], ['payDebt', 12], ['editDebt', 3], ['newDebt', 1], ['delDebt', 1], ['deleteTx', 3], ['undo', 2], ['editTx', 2], ['settings', 1]],
    student: [['expense', 50], ['income', 3], ['payOb', 4], ['saveIn', 2], ['saveOut', 2], ['deleteTx', 2], ['buyWish', 2], ['opening', 1], ['newPlan', 3], ['buyPlan', 3], ['reopenPlan', 1], ['delPlan', 1]],
    saver: [['expense', 35], ['income', 4], ['payOb', 6], ['saveIn', 8], ['saveOut', 4], ['goalIn', 8], ['goalOut', 4], ['goalDone', 1], ['editTx', 2], ['deleteTx', 1], ['settings', 1]],
    chaotic: [['expense', 25], ['income', 6], ['payOb', 5], ['skipOcc', 3], ['payDebt', 6], ['saveIn', 4], ['saveOut', 4], ['goalIn', 3], ['goalOut', 3], ['goalDone', 1], ['editTx', 8], ['deleteTx', 8], ['undo', 4], ['editDebt', 4], ['newDebt', 2], ['delDebt', 2], ['toggleOb', 2], ['settings', 4], ['opening', 2], ['buyWish', 2], ['roundtrip', 2], ['newPlan', 3], ['buyPlan', 3], ['reopenPlan', 2], ['delPlan', 2], ['planBudget', 2]],
    heavy: [['expense', 60], ['income', 5], ['payOb', 8], ['payDebt', 5], ['saveIn', 3], ['goalIn', 2], ['editTx', 2], ['deleteTx', 2], ['undo', 1]],
  };
  return { A, weights: W8[ctx.profile] };
};

/* ---------- один пользователь ---------- */
const perf = [];
const sizes = [];
const corpus = [];
const CORPUS = Number(arg('corpus', 80));
let totalOps = 0;
const runUser = (i) => {
  const r = rngFor(SEED * 100003 + i * 7919);
  const profile = r.weighted(PROFILES);
  const start = u.addDays('2025-06-01', r.int(0, 600));      // начало «жизни» в приложении — от июня 2025 до 2027
  SIM.today = start;
  const ctx = { user: i, profile, step: 0, log: [] };
  setupUser(r, profile);
  if (r.chance(0.08)) { demo.load(); ctx.log.push('демо'); if (r.chance(0.6)) { store.reset(); store.setSettings({ onboarded: true }); ctx.log.push('убрать демо'); } }
  const days = r.int(45, 180);
  for (let d = 0; d < days; d++) {
    SIM.today = u.addDays(start, d);
    const { A, weights } = actions(r, ctx);
    const n = ctx.profile === 'heavy' ? r.int(8, 30) : r.int(0, 6);
    for (let k = 0; k < n; k++) {
      const name = r.weighted(weights);
      let res = null;
      try { res = A[name](); } catch (e) { flag('CRASH', 'P0', 'Ошибка JavaScript при действии', ctx, { action: name, error: String(e && e.stack || e).split('\n').slice(0, 3).join(' | ') }); }
      if (!res) continue;
      ctx.step += 1; totalOps += 1;
      ctx.log.push(`${SIM.today}: ${res}`);
      if (ctx.log.length > 12) ctx.log.shift();
      cheapChecks(ctx);
    }
    if (d % 3 === 0 || d === days - 1) {
      const t0 = process.hrtime.bigint();
      try { fullChecks(ctx); } catch (e) { flag('CRASH', 'P0', 'Ошибка JavaScript при расчёте экранов', ctx, { error: String(e && e.stack || e).split('\n').slice(0, 3).join(' | ') }); }
      perf.push({ tx: store.get().transactions.length, ms: Number(process.hrtime.bigint() - t0) / 1e6 });
    }
  }
  sizes.push({ profile, tx: store.get().transactions.length, bytes: store.exportJSON().length, days });
  if (corpus.length < CORPUS && profile !== 'heavy' && i % 7 === 0) corpus.push({ user: i, profile, today: SIM.today, state: JSON.parse(store.exportJSON()) });
  return profile;
};

/* ---------- прогон ---------- */
const t0 = Date.now();
const byProfile = {};
for (let i = 0; i < USERS; i++) {
  const p = runUser(i);
  byProfile[p] = (byProfile[p] || 0) + 1;
  if ((i + 1) % 100 === 0) process.stdout.write(`  ${i + 1}/${USERS} пользователей…\r`);
}
const secs = ((Date.now() - t0) / 1000).toFixed(1);

/* ---------- объём данных и скорость: сколько выдержит телефон ---------- */
const volume = [];
for (const n of [1000, 5000, 15000, 30000]) {
  store.reset();
  store.setSettings({ onboarded: true });
  const r = rngFor(n);
  SIM.today = '2026-10-11';
  const st = store.get();
  for (let k = 0; k < n; k++) st.transactions.push({ id: `v${k}`, type: k % 9 === 0 ? 'income' : 'expense', amount: r.money(50, 9000), category: r.pick(EXP), date: u.addDays('2026-10-11', -Math.floor(k / 12)), note: 'Покупка в магазине у дома', createdAt: k });
  for (let k = 0; k < 6; k++) store.upsertDebt({ name: `Долг ${k}`, category: 'loan', balance: 50000 + k * 1000, rate: 20, minPayment: 3000, dueDay: 5 + k });
  for (let k = 0; k < 10; k++) store.upsertObligation({ name: `Платёж ${k}`, category: 'home', amount: 1000 + k * 100, period: 'monthly', dueDay: 1 + k * 3, active: true });
  const t1 = process.hrtime.bigint();
  viewModel(store.get(), SIM.today);
  const ms = Number(process.hrtime.bigint() - t1) / 1e6;
  volume.push({ tx: n, years: +(n / 12 / 365).toFixed(1), jsonKB: Math.round(store.exportJSON().length / 1024), screensMs: Math.round(ms) });
}

/* ---------- отчёт ---------- */
const order = { P0: 0, P1: 1, P2: 2, P3: 3 };
const list = [...findings.values()].sort((a, b) => order[a.severity] - order[b.severity] || b.users.size - a.users.size)
  .map((f) => ({ code: f.code, severity: f.severity, title: f.title, count: f.count, users: f.users.size, share: +(f.users.size / USERS * 100).toFixed(1), examples: f.examples }));
const pct = (arr, q) => { const s = arr.slice().sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : 0; };
const summary = {
  seed: SEED, users: USERS, operations: totalOps, seconds: +secs, byProfile,
  perf: { checks: perf.length, p50ms: +pct(perf.map((p) => p.ms), 0.5).toFixed(2), p95ms: +pct(perf.map((p) => p.ms), 0.95).toFixed(2), maxTx: Math.max(...perf.map((p) => p.tx)) },
  storage: { p50KB: Math.round(pct(sizes.map((s) => s.bytes), 0.5) / 1024), p95KB: Math.round(pct(sizes.map((s) => s.bytes), 0.95) / 1024), maxKB: Math.round(Math.max(...sizes.map((s) => s.bytes)) / 1024) },
  volume,
  findings: list,
};
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'sim-results.json'), JSON.stringify(summary, null, 2));
fs.writeFileSync(path.join(OUT, 'states.json'), JSON.stringify(corpus));   // для браузерного прогона tests/stress.html

console.log(`\nСимуляция: ${USERS} пользователей, ${totalOps} действий, ${secs} с (сид ${SEED})`);
console.log(`Профили: ${Object.entries(byProfile).map(([k, v]) => `${k} ${v}`).join(', ')}`);
console.log(`Расчёт всех экранов: медиана ${summary.perf.p50ms} мс, 95% — ${summary.perf.p95ms} мс; данные на устройстве: медиана ${summary.storage.p50KB} КБ, макс ${summary.storage.maxKB} КБ`);
console.log('Объём:', volume.map((v) => `${v.tx} операций (~${v.years} г.) → ${v.jsonKB} КБ, экраны ${v.screensMs} мс`).join('; '));
console.log(`\nНарушения (${list.length}):`);
list.forEach((f) => console.log(`  [${f.severity}] ${f.code} — ${f.title}: ${f.count} раз у ${f.users} польз. (${f.share}%)`));
process.exit(0);
