/* ==========================================================================
   Hair Finance — воспроизведение найденных ошибок (по итогам симуляции 1200 пользователей, 11.10.2026)
   Запуск: node --test tests/bugs.test.js

   Каждый тест описывает ПРАВИЛЬНОЕ поведение. Пока ошибка не исправлена, тест помечен todo: прогон не падает,
   но в отчёте видно «# TODO». Исправили ошибку — тест проходит → уберите { todo } у него (см. docs/QA-REPORT.md).
   ========================================================================== */
const test = require('node:test');
const assert = require('node:assert/strict');

globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.document = { addEventListener() {}, hidden: false };
globalThis.localStorage = (() => { const m = {}; return { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = String(v); } }; })();
const SIM = { today: '2026-10-11' };
require('../js/utils.js');
window.FT.u.today = () => SIM.today;
['cats.js', 'selectors.js', 'plan.js', 'goals.js', 'wishes.js', 'store.js'].forEach((f) => require('../js/' + f));
const { u, sel: S, goals: G, store } = window.FT;

const fresh = (today = '2026-10-11') => { SIM.today = today; store.reset(); store.setSettings({ onboarded: true }); return store; };
const views = (today) => ({ balance: S.balance(store.get()), safe: S.safeToSpend(store.get(), today), series: S.balanceSeries(store.get(), 30, today) });

test('BUG-01 · доход «заранее» (с будущей датой) не должен попадать в «актуальный» баланс', () => {
  fresh().setOpening({ balance: 1000 });
  store.addIncome({ amount: 50000, category: 'salary', date: '2026-10-25', note: 'зарплата 25-го' });
  const v = views('2026-10-11');
  assert.equal(v.balance, 1000, `на Главной показано ${v.balance} — зарплаты ещё нет, а она уже в балансе`);
  assert.equal(v.series[v.series.length - 1].balance, v.balance, 'точка «сегодня» на графике должна совпадать с балансом над ним');
  assert.ok(v.safe.perDay <= 1000 / v.safe.daysLeft + 1, '«безопасно в день» не должно считать будущую зарплату');
});

test('BUG-02 · «Ближайший платёж» по долгу не больше остатка долга', () => {
  fresh().upsertDebt({ name: 'Карта', category: 'card', balance: 1200, minPayment: 3200, dueDay: 28 });
  const occ = S.occurrences(store.get(), '2026-10-11').filter((o) => o.kind === 'debt');
  assert.equal(occ[0].remaining, 1200, `предлагаем заплатить ${occ[0].remaining}, а осталось 1 200`);
  assert.equal(occ.length, 1, 'после последнего платежа долга не будет — платёж в следующем месяце не нужен');
  assert.equal(S.debtTotals(store.get()).minSum, 1200, 'и в «Нагрузке» платёж — не больше остатка');
});

test('BUG-03 · платёж больше остатка долга: приложение должно предупредить и сохранить, сколько ушло сверх долга', () => {
  fresh().setOpening({ balance: 20000 });
  const id = store.upsertDebt({ name: 'Займ', category: 'personal', balance: 5000 });
  store.payDebt({ debtId: id, amount: 50000 });   // опечатка: лишний ноль
  const t = store.get().transactions[0];
  assert.ok(t.amount === 5000 || t.overpay === 45000, 'нужно либо ограничить платёж остатком, либо явно пометить переплату (проценты/комиссия) — сейчас 45 000 «исчезают» молча');
});

test('BUG-04 · неоплаченный платёж прошлого месяца остаётся видимым как просроченный', () => {
  fresh('2026-09-01').upsertObligation({ name: 'Интернет', category: 'comms', amount: 700, period: 'monthly', dueDay: 20 });
  SIM.today = '2026-10-03';
  const over = S.overdue(store.get(), '2026-10-03');
  assert.ok(over.some((o) => o.date === '2026-09-20'), 'сентябрьский платёж не оплачен, но его нет ни в «просрочено», ни в «Ближайших»');
});

test('BUG-13 · «Цели» и «План» считают свободные деньги одинаково (разница — только видимое «себе»)', () => {
  fresh().setSettings({ monthlyIncome: 122000, monthlySpend: 40000, saveRate: 10 });
  store.upsertObligation({ name: 'Аренда', category: 'home', amount: 30000, period: 'monthly', dueDay: 5 });
  store.upsertDebt({ name: 'Кредит', category: 'loan', balance: 300000, minPayment: 8400, dueDay: 20 });
  const st = store.get();
  const goalsFree = G.capacity(st, SIM.today).surplus;                          // «Цели → Сколько у вас свободно»
  const ark = window.FT.plan.paces(st, SIM.today).find((p) => p.id === 'ark');  // «План», тот же платёж
  assert.equal(window.FT.plan.budget(st, SIM.today), ark.amount);
  assert.equal(goalsFree, Math.floor(ark.left + ark.self), `«Цели»: ${goalsFree}, «План»: свободно ${ark.left} + себе ${ark.self}`);
});

test('BUG-05 · частичная оплата обязательства не делает его «оплаченным» целиком', () => {
  const id = fresh().upsertObligation({ name: 'Аренда', category: 'home', amount: 30000, period: 'monthly', dueDay: 20 });
  store.payObligation({ obligationId: id, amount: 10000, date: '2026-10-11' });
  const o = S.occurrences(store.get(), '2026-10-11').find((x) => x.kind === 'obligation' && x.date === '2026-10-20');
  assert.equal(o.paid, false, 'внесли 10 000 из 30 000 — платёж всё ещё не закрыт');
  assert.equal(o.remaining, 20000);
});

test('BUG-06 · «уже было на цели» не может уводить Сундук в минус', () => {
  fresh();
  const g = store.upsertGoal({ name: 'iPad', target: 60000, startAmount: 20000, deadline: '2027-04-01' });
  assert.ok(G.totalSaved(store.get()) <= Math.max(0, S.savings(store.get())), `на цели «собрано» ${G.totalSaved(store.get())}, а в Сундуке ${S.savings(store.get())}`);
  store.addGoalMoney({ goalId: g, dir: 'out', amount: 20000 });   // форма разрешает: «на цели 20 000»
  assert.ok(S.savings(store.get()) >= 0, `Сундук: ${S.savings(store.get())}`);
});

test('BUG-07 · снятие из Сундука не должно «съедать» деньги целей молча', () => {
  fresh().setOpening({ balance: 50000 });
  const g = store.upsertGoal({ name: 'Отпуск', target: 100000, deadline: '2027-06-01' });
  store.addGoalMoney({ goalId: g, dir: 'in', amount: 30000 });
  store.addSaving({ dir: 'out', amount: 25000 });                  // форма проверяет только общий остаток Сундука
  assert.ok(G.totalSaved(store.get()) <= S.savings(store.get()), `на цели «собрано» ${G.totalSaved(store.get())}, а в Сундуке осталось ${S.savings(store.get())}`);
});

test('BUG-08 · смена даты дохода переносит и связанное «себе первым»', () => {
  fresh();
  const id = store.addIncome({ amount: 100000, category: 'salary', date: '2026-10-05', saveAmount: 10000 });
  store.updateTx(id, { date: '2026-09-30' });
  const save = store.get().transactions.find((t) => t.parentId === id);
  assert.equal(save.date, '2026-09-30', 'доход уехал в сентябрь, а «отложено себе» осталось в октябре — месяцы и правило Аркада считаются неверно');
});

test('BUG-09 · нет «−0 ₽»', () => {
  const m = (n, o) => u.money(n, o).replace(/[\u00a0\u202f]/g, ' ');   // Intl ставит неразрывный пробел
  assert.equal(m(-0.49, { decimals: 0 }), '0 ₽');
  assert.equal(m(-0.004), '0 ₽');
  assert.equal(m(0.4, { decimals: 0, sign: true }), '0 ₽');                // и «+0 ₽» тоже ни к чему
  assert.equal(m(-0.5, { decimals: 0 }), '−1 ₽');                          // округление как раньше: .5 — от нуля
  assert.equal(m(-1.2, { decimals: 0 }), '−1 ₽');
  assert.equal(m(-0.49), '−0,49 ₽');                                       // с копейками это не ноль
});

test('BUG-12 · удаление закрытого долга не уменьшает «Погашено %»', () => {
  fresh();
  const a = store.upsertDebt({ name: 'А', category: 'loan', balance: 0, principal: 100000 });   // уже закрыт
  store.upsertDebt({ name: 'Б', category: 'loan', balance: 50000, principal: 100000 });
  const before = S.debtTotals(store.get()).paidShare;
  store.deleteDebt(a);
  const after = S.debtTotals(store.get()).paidShare;
  assert.ok(after >= before - 1e-9, `прогресс упал с ${Math.round(before * 100)}% до ${Math.round(after * 100)}% — для человека это выглядит как «долги выросли»`);
});

/* ---- контрольные: то, что работает и должно работать дальше ---- */
test('контроль · баланс = стартовая сумма + доходы − расходы − платежи по долгам − отложенное', () => {
  fresh().setOpening({ balance: 10000, savings: 5000 });
  store.addIncome({ amount: 30000, category: 'salary', date: '2026-10-05', saveAmount: 3000 });
  store.addExpense({ amount: 2500, category: 'food', date: '2026-10-06' });
  const d = store.upsertDebt({ name: 'Д', category: 'loan', balance: 8000, minPayment: 2000, dueDay: 15 });
  store.payDebt({ debtId: d, amount: 2000, date: '2026-10-07' });
  assert.equal(S.balance(store.get()), 10000 + 30000 - 3000 - 2500 - 2000);
  assert.equal(S.savings(store.get()), 5000 + 3000);
  assert.equal(S.debtTotals(store.get()).total, 6000);
  const pay = store.get().transactions.find((t) => t.type === 'debt_payment');
  store.deleteTx(pay.id);
  assert.equal(S.debtTotals(store.get()).total, 8000, 'удалили платёж — долг вернулся');
});

test('BUG-18 · вставленная сумма не искажается молча (или распознаётся, или форма просит исправить)', () => {
  const typed = (s) => u.parseAmount(u.formatAmountInput(s, 2));          // как в поле суммы: формат при вводе → разбор при сохранении
  const okOrRejected = (s, want) => { const v = typed(s); assert.ok(Number.isNaN(v) || v === want, `«${s}» превратилось в ${v}`); };
  okOrRejected('1.000.000', 1000000);      // сейчас: 1
  okOrRejected('12,345.67', 12345.67);     // сейчас: 12,34
  okOrRejected('1e5', 100000);             // сейчас: 15
  okOrRejected('12-3', 123);
});
