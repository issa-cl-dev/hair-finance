/* Запуск: node --test tests/logic.test.js  ·  раскладка (в браузере): node server.js → http://localhost:5173/tests/layout.html */
const test = require('node:test');
const assert = require('node:assert/strict');

// файлы приложения — обычные скрипты в window.FT; в Node подставляем окружение
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.document = { addEventListener() {}, hidden: false };
globalThis.localStorage = (() => { const m = {}; return { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = String(v); } }; })();
const load = (f) => require('../js/' + f);
['utils.js', 'mode.js', 'version.js', 'cats.js', 'selectors.js', 'plan.js', 'goals.js', 'wishes.js', 'plans.js', 'store.js', 'demo.js'].forEach(load);
const { u, sel: S, plan: P, store, demo } = window.FT;

const empty = () => ({
  v: 1, settings: { currency: 'RUB', saveRate: 10, bufferMonths: 3, monthlyIncome: 0, strategy: 'avalanche', debtBudget: 0 },
  openingBalance: 0, openingSavings: 0, transactions: [], debts: [], obligations: [], notes: [], goals: [], wishes: [], customCategories: { expense: [], income: [], debt: [], obligation: [] },
});
const tx = (type, amount, date, extra = {}) => ({ id: Math.random().toString(36), type, amount, date, category: 'other', createdAt: 0, ...extra });

test('баланс и накопления считаются раздельно', () => {
  const st = empty();
  st.openingBalance = 1000; st.openingSavings = 500;
  st.transactions = [tx('income', 10000, '2026-10-05'), tx('save', 1000, '2026-10-05'), tx('expense', 2500, '2026-10-06'), tx('debt_payment', 3000, '2026-10-06'), tx('unsave', 200, '2026-10-07')];
  assert.equal(S.balance(st), 1000 + 10000 - 1000 - 2500 - 3000 + 200);
  assert.equal(S.savings(st), 500 + 1000 - 200);
});

test('сводка месяца: итог до откладывания и изменение баланса', () => {
  const st = empty();
  st.transactions = [tx('income', 10000, '2026-10-05'), tx('save', 1000, '2026-10-05'), tx('expense', 2500, '2026-10-06'), tx('debt_payment', 3000, '2026-10-06'), tx('expense', 99, '2026-09-30')];
  const m = S.monthSummary(st, '2026-10');
  assert.equal(m.income, 10000);
  assert.equal(m.expense, 5500);
  assert.equal(m.net, 4500);
  assert.equal(m.change, 3500);
});

test('отрицательный баланс допустим', () => {
  const st = empty();
  st.transactions = [tx('expense', 500, '2026-10-01')];
  assert.equal(S.balance(st), -500);
  assert.equal(u.money(-500, { decimals: 0 }).startsWith('−'), true);
});

test('даты: 31-е число в коротком месяце → последний день', () => {
  assert.equal(u.dueDate('2026-02', 31), '2026-02-28');
  assert.equal(u.dueDate('2026-10', 5), '2026-10-05');
  assert.equal(u.addMonths('2026-12', 1), '2027-01');
  assert.equal(u.addDays('2026-10-31', 1), '2026-11-01');
});

test('склонения и разбор сумм', () => {
  assert.equal(u.plural(1, ['день', 'дня', 'дней']), 'день');
  assert.equal(u.plural(3, ['день', 'дня', 'дней']), 'дня');
  assert.equal(u.plural(11, ['день', 'дня', 'дней']), 'дней');
  assert.equal(u.plural(22, ['день', 'дня', 'дней']), 'дня');
  assert.equal(u.parseAmount('12 500,50'), 12500.5);
  assert.equal(u.parseAmount('1 000'), 1000);
  assert.ok(Number.isNaN(u.parseAmount('abc')));
  assert.ok(Number.isNaN(u.parseAmount('')));
});

test('платежи: оплаченное не в ближайших, просроченное помечено', () => {
  const st = empty();
  const today = '2026-10-07';
  st.obligations = [
    { id: 'rent', name: 'Аренда', category: 'home', amount: 20000, period: 'monthly', dueDay: 5, dueMonth: 0, active: true, createdAt: '2026-09-30' },
    { id: 'net', name: 'Интернет', category: 'comms', amount: 600, period: 'monthly', dueDay: 10, dueMonth: 0, active: true, createdAt: '2026-09-30' },
    { id: 'gym', name: 'Зал', category: 'health', amount: 2000, period: 'monthly', dueDay: 3, dueMonth: 0, active: true, createdAt: '2026-09-30' },
  ];
  st.transactions = [tx('expense', 20000, '2026-10-05', { obligationId: 'rent' })];
  const up = S.upcoming(st, today, 14);
  assert.deepEqual(up.map((x) => x.id), ['gym', 'net']);
  assert.equal(up[0].overdue, true);
  assert.equal(up[1].overdue, false);
  assert.equal(S.overdue(st, today).length, 1);
});

test('платёж по долгу гасит минимальный платёж месяца частично', () => {
  const st = empty();
  st.debts = [{ id: 'd1', name: 'Карта', category: 'card', principal: 50000, balance: 40000, rate: 20, minPayment: 3000, dueDay: 14, createdAt: '2026-09-30' }];
  st.transactions = [tx('debt_payment', 1000, '2026-10-02', { debtId: 'd1' })];
  const occ = S.occurrences(st, '2026-10-07').find((x) => x.id === 'd1' && x.date === '2026-10-14');
  assert.equal(occ.remaining, 2000);
  assert.equal(occ.paid, false);
});

test('безопасно тратить в день: резерв под платежи вычитается', () => {
  const st = empty();
  st.openingBalance = 31000;
  st.obligations = [{ id: 'rent', name: 'Аренда', category: 'home', amount: 10000, period: 'monthly', dueDay: 20, dueMonth: 0, active: true, createdAt: '2026-09-30' }];
  const r = S.safeToSpend(st, '2026-10-22'); // 22 окт: аренда за этот месяц уже просрочена? нет — создана раньше и не оплачена
  assert.equal(r.daysLeft, 10);
  assert.equal(r.reserved, 10000);
  assert.equal(r.perDay, 2100);
});

test('вавилонское правило 10/70/20', () => {
  const st = empty();
  st.transactions = [tx('income', 100000, '2026-10-05'), tx('save', 10000, '2026-10-05'), tx('expense', 60000, '2026-10-06'), tx('debt_payment', 15000, '2026-10-07')];
  const b = S.babylon(st, '2026-10', '2026-10-10');
  assert.equal(b.target.save, 10000);
  assert.equal(b.target.living, 70000);
  assert.equal(b.target.debt, 20000);
  assert.equal(b.actual.save, 10000);
  assert.equal(b.actual.debt, 15000);
});

test('симуляция: без процентов погашается ровно за N месяцев', () => {
  const debts = [{ id: 'a', name: 'A', balance: 10000, rate: 0, minPayment: 1000 }];
  const r = P.simulate(debts, 2000, 'avalanche');
  assert.equal(r.months, 5);
  assert.equal(r.interest, 0);
  assert.equal(r.feasible, true);
  assert.equal(r.series[0], 10000);
  assert.equal(r.series.at(-1), 0);
});

test('симуляция: лавина платит меньше процентов, чем снежный ком', () => {
  const debts = [
    { id: 'big', name: 'Дорогой', balance: 60000, rate: 30, minPayment: 2000 },
    { id: 'small', name: 'Малый', balance: 8000, rate: 5, minPayment: 500 },
  ];
  const a = P.simulate(debts, 8000, 'avalanche');
  const s = P.simulate(debts, 8000, 'snowball');
  assert.ok(a.feasible && s.feasible);
  assert.ok(a.interest < s.interest, `лавина ${a.interest} должна быть меньше кома ${s.interest}`);
  assert.equal(s.order[0].id, 'small');
  assert.equal(a.order[0].id, 'big');
});

test('симуляция: платёж меньше процентов → не погасится', () => {
  const debts = [{ id: 'x', name: 'X', balance: 100000, rate: 60, minPayment: 1000 }];
  const r = P.simulate(debts, 1000, 'avalanche', 120);
  assert.equal(r.feasible, false);
  assert.equal(r.months, null);
});

test('симуляция: бюджет ниже суммы минимумов поднимается до минимумов', () => {
  const debts = [{ id: 'a', name: 'A', balance: 3000, rate: 0, minPayment: 1000 }, { id: 'b', name: 'B', balance: 3000, rate: 0, minPayment: 1000 }];
  const r = P.simulate(debts, 500, 'snowball');
  assert.equal(r.budget, 2000);
  assert.equal(r.months, 3);
});

test('вавилонский метод делит бюджет пропорционально и гасит всё', () => {
  const debts = [{ id: 'a', name: 'A', balance: 9000, rate: 0, minPayment: 0 }, { id: 'b', name: 'B', balance: 3000, rate: 0, minPayment: 0 }];
  const r = P.simulate(debts, 3000, 'babylon');
  assert.equal(r.months, 4);
  // пропорциональное деление: оба долга закрываются в один и тот же месяц
  assert.equal(r.order[0].month, r.order[1].month);
});

test('демо-данные: баланс совпадает с целевым, структура целая', () => {
  const raw = demo.build('2026-10-07');
  store.replace(raw);
  const st = store.get();
  assert.equal(S.balance(st), 46800);
  assert.ok(st.debts.length >= 4 && st.obligations.length >= 8 && st.transactions.length > 60);
  const calm = S.calm(st, '2026-10-07');
  assert.ok(calm.score > 0 && calm.score < 100);
  assert.equal(calm.parts.length, 4);
  const cmp = P.compare(st.debts, P.budget(st, '2026-10-07'));
  assert.ok(cmp.avalanche.feasible && cmp.snowball.feasible && cmp.babylon.feasible);
  assert.ok(['avalanche', 'snowball', 'babylon'].includes(cmp.recommended));
  assert.equal(S.cures(st, '2026-10-07').length, 7);
  assert.ok(S.leaks(st, '2026-10-07').length >= 1);
  assert.ok(S.insights(st, '2026-10-07').length >= 1);
  assert.equal(S.overdue(st, '2026-10-07').length, 0);
});

test('хранилище: оплата долга уменьшает остаток, удаление платежа возвращает', () => {
  store.reset();
  const id = store.upsertDebt({ name: 'Тест', category: 'loan', balance: 10000, rate: 10, minPayment: 1000, dueDay: 10 });
  const pid = store.payDebt({ debtId: id, amount: 4000, date: '2026-10-07' });
  assert.equal(store.get().debts[0].balance, 6000);
  store.deleteTx(pid);
  assert.equal(store.get().debts[0].balance, 10000);
});

test('хранилище: доход с «себе первым» создаёт связанную запись и удаляется вместе с ней', () => {
  store.reset();
  const id = store.addIncome({ amount: 50000, category: 'salary', date: '2026-10-05', saveAmount: 5000 });
  assert.equal(S.balance(store.get()), 45000);
  assert.equal(S.savings(store.get()), 5000);
  store.deleteTx(id);
  assert.equal(store.get().transactions.length, 0);
});

test('хранилище: снимок и откат', () => {
  store.reset();
  store.addExpense({ amount: 100, category: 'food', date: '2026-10-07' });
  const snap = store.snapshot();
  store.addExpense({ amount: 200, category: 'food', date: '2026-10-07' });
  assert.equal(store.get().transactions.length, 2);
  store.restore(snap);
  assert.equal(store.get().transactions.length, 1);
});

test('сумма при вводе: пробелы между тысячами, запятая, знак минус', () => {
  const f = (s, d) => u.formatAmountInput(s, d).replace(/ /g, ' ');
  assert.equal(f('3000'), '3 000');
  assert.equal(f('1234567'), '1 234 567');
  assert.equal(f('1234567,89'), '1 234 567,89');
  assert.equal(f('1234567.5'), '1 234 567,5');      // точка → запятая
  assert.equal(f('-5000'), '-5 000');
  assert.equal(f('−5000'), '-5 000');           // typographic minus
  assert.equal(f('12,3456'), '12,34');               // не больше двух знаков
  assert.equal(f('12,3456', 4), '12,3456');
  assert.equal(f('0012'), '12');
  assert.equal(f('0'), '0');
  assert.equal(f(','), '0,');                        // «,» первой → «0,»
  assert.equal(f('5,'), '5,');                       // запятую в конце сохраняем, чтобы можно было дописать дробь
  assert.equal(f('1 000 000'), '1 000 000');         // повторное форматирование не ломает
  assert.equal(f(''), '');
  assert.equal(f('-'), '-');
  // сомнительное не «чинится» молча: строка остаётся как есть, а parseAmount не выдаёт число (форма попросит проверить)
  assert.equal(f('abc12x3'), 'abc12x3');
  assert.equal(f('1,2,3'), '1,2,3');
  assert.ok(Number.isNaN(u.parseAmount(f('abc12x3'))) && Number.isNaN(u.parseAmount(f('1,2,3'))));
});

test('вставленная сумма: тысячи и десятичные распознаются, сомнительное не искажается молча (BUG-18)', () => {
  const paste = (s, d = 2) => u.cleanAmount(s, d, { paste: true });
  const val = (s, d) => { const r = paste(s, d); return r.issue ? 'issue' : u.parseAmount(r.text); };
  assert.equal(val('1.000.000'), 1000000);
  assert.equal(val('1,000,000'), 1000000);
  assert.equal(val('12,345.67'), 12345.67);
  assert.equal(val('12.345,67'), 12345.67);
  assert.equal(val('1 234,5'), 1234.5);
  assert.equal(val('1\u00a0234\u00a0567'), 1234567);
  assert.equal(val('12.50'), 12.5);
  assert.equal(val('1.5'), 1.5);
  assert.equal(val('1.000'), 1000);                   // при вставке ровно три цифры после единственной точки — тысячи
  assert.equal(val('12,345'), 12345);
  assert.equal(val('0.001'), 'issue');                // с нуля — это дробь, а три знака для денег — опечатка
  assert.equal(val('12,3456'), 'issue');              // при вставке лишние знаки — не обрезаем молча
  assert.equal(val('1 500 ₽'), 1500);
  assert.equal(val('-1.000.000'), -1000000);
  ['1e5', '12-3', 'abc', '１２３', '5,,5', '1.2.3', '1.000.00', '12,345.67.8', '1,00,000', '٣'].forEach((s) => {
    const r = paste(s);
    assert.equal(r.issue, true, `«${s}» должно вызывать подсказку`);
    assert.equal(r.text, s);                          // поле не меняем
  });
  // при наборе: три цифры после запятой обрезаются (видно по полю), а одиночная «1.000» остаётся дробью, как раньше
  assert.equal(u.cleanAmount('1,234', 2).text, '1,23');
  assert.equal(u.cleanAmount('1.000', 2).text, '1,00');
  assert.equal(u.cleanAmount('1.000.000', 2).text.replace(/\u00a0/g, ' '), '1 000 000');
});

test('отформатированная сумма разбирается обратно без потерь', () => {
  ['3 000', '-5 000', '1 234 567,89', '0,5', '12'].forEach((s) => {
    const text = u.formatAmountInput(s.replace(/\s/g, ''));
    assert.equal(u.parseAmount(text), parseFloat(s.replace(/\s/g, '').replace(',', '.')));
  });
});

/* ---------- цели ---------- */
const { goals: G } = window.FT;
const TODAY = '2026-10-08';
const goal = (id, target, months, extra = {}) => ({ id, name: id, type: 'other', target, startAmount: 0, deadline: G.termDate(TODAY, months), createdAt: TODAY, status: 'active', ...extra });
/** Состояние с понятной арифметикой: доход 100 000, аренда 30 000, траты 40 000 → свободно 30 000 (долгов нет). */
const withIncome = () => {
  const st = empty();
  st.settings.monthlyIncome = 100000;
  st.obligations = [{ id: 'rent', name: 'Аренда', category: 'home', amount: 30000, period: 'monthly', dueDay: 5, dueMonth: 0, active: true, createdAt: '2026-09-30' }];
  st.transactions = ['2026-07', '2026-08', '2026-09'].map((ym) => tx('expense', 40000, `${ym}-10`));
  return st;
};

test('цели: срок считается календарными месяцами, текущий месяц — первый', () => {
  assert.equal(G.termDate('2026-10-08', 6), '2027-04-08');
  assert.equal(G.termDate('2026-10-31', 4), '2027-02-28');          // в коротком месяце — последний день
  assert.equal(G.monthsLeft('2027-04-08', '2026-10-08'), 6);
  assert.equal(G.monthsLeft('2027-10-08', '2026-10-08'), 12);
  assert.equal(G.monthsLeft('2026-10-30', '2026-10-08'), 1);        // срок в этом же месяце → всё сразу
  assert.equal(G.monthsLeft('2026-10-08', '2026-10-08'), 1);
  assert.equal(G.monthsLeft('2026-10-07', '2026-10-08'), 0);        // просрочено
});

test('цели: свободные деньги = доход − обязательства − обычные траты', () => {
  const st = withIncome();
  const c = G.capacity(st, TODAY);
  assert.equal(c.income, 100000);
  assert.equal(c.obligations, 30000);
  assert.equal(c.living, 40000);
  assert.equal(c.basis, 'history');
  assert.equal(c.surplus, 30000);
  assert.equal(c.known, true);
});

test('цели: без трат в записях жизнь считается по правилу Аркада (70% дохода)', () => {
  const st = empty();
  st.settings.monthlyIncome = 100000;
  const c = G.capacity(st, TODAY);
  assert.equal(c.basis, 'rule');
  assert.equal(c.living, 70000);
  assert.equal(c.surplus, 30000);
});

test('цели: без дохода оценить нельзя, но взнос считается', () => {
  const st = empty();
  st.goals = [goal('a', 60000, 6)];
  const p = G.plan(st, TODAY);
  assert.equal(p.cap.known, false);
  assert.equal(p.items[0].monthly, 10000);
  assert.equal(p.items[0].verdict, 'unknown');
});

test('цели: нужный взнос и вердикты комфортно / впритык / не вписывается', () => {
  const st = withIncome();                                            // свободно 30 000
  const verdict = (target, months) => { st.goals = [goal('g', target, months)]; return G.plan(st, TODAY).items[0]; };
  const ok = verdict(120000, 6);                                      // 20 000 ≤ 70% × 30 000 = 21 000
  assert.equal(ok.monthly, 20000);
  assert.equal(ok.verdict, 'ok');
  assert.equal(verdict(150000, 6).verdict, 'tight');                  // 25 000: больше 70%, но влезает
  assert.equal(verdict(240000, 6).verdict, 'over');                   // 40 000 > 30 000
  assert.equal(verdict(100, 6).monthly, 17);                          // округляем взнос вверх
});

test('цели: взнос не «тает» после оплаты — остаток считается на начало месяца', () => {
  const st = withIncome();
  st.goals = [goal('g', 120000, 6)];
  const before = G.plan(st, TODAY).items[0];
  st.transactions.push(tx('save', 20000, '2026-10-02', { goalId: 'g' }));
  const after = G.plan(st, TODAY).items[0];
  assert.equal(before.monthly, 20000);
  assert.equal(after.monthly, 20000);
  assert.equal(after.toPay, 0);
  assert.equal(after.paidNow, 20000);
  // следующий месяц: осталось 100 000 на 5 взносов
  const next = G.plan(st, '2026-11-08').items[0];
  assert.equal(next.monthly, 20000);
  assert.equal(next.months, 5);
});

test('цели: свободные деньги делятся по срокам — ближайшая цель первой', () => {
  const st = withIncome();                                            // 30 000
  st.goals = [goal('late', 120000, 12), goal('soon', 120000, 6)];     // 10 000 и 20 000
  const p = G.plan(st, TODAY);
  assert.deepEqual(p.items.map((i) => i.id), ['soon', 'late']);
  assert.equal(p.items[0].planned, 20000);
  assert.equal(p.items[1].availBefore, 10000);                         // остаток после ближайшей
  assert.equal(p.items[1].verdict, 'tight');                          // 10 000 — это ровно весь остаток
  assert.equal(p.totalMonthly, 30000);
  assert.equal(p.unfunded, 0);
  assert.equal(p.free, 0);
});

test('цели: предложенный срок действительно даёт «комфортно» (и учитывает очередь)', () => {
  const st = withIncome();
  st.goals = [goal('a', 120000, 8)];
  const draft = goal('__d', 150000, 3);                               // 50 000 в месяц — не влезает
  const first = G.plan(st, TODAY, draft).items.find((i) => i.id === '__d');
  assert.equal(first.verdict, 'over');
  assert.ok(first.fit, 'срок должен найтись');
  const accepted = G.plan(st, TODAY, { ...draft, deadline: first.fit.date }).items.find((i) => i.id === '__d');
  assert.equal(accepted.verdict, 'ok');
  assert.equal(accepted.monthly, first.fit.monthly);
});

test('цели: если денег нет совсем — срока нет, а не абсурдная дата', () => {
  const st = withIncome();
  st.transactions = ['2026-07', '2026-08', '2026-09'].map((ym) => tx('expense', 70000, `${ym}-10`));
  st.goals = [goal('g', 50000, 6)];
  const it = G.plan(st, TODAY).items[0];
  assert.equal(G.capacity(st, TODAY).surplus, 0);
  assert.equal(it.verdict, 'over');
  assert.equal(it.fit, null);
});

test('цели: новая цель с близким сроком ухудшает старые — об этом можно предупредить', () => {
  const st = withIncome();
  st.goals = [goal('a', 120000, 12)];                                 // 10 000 — комфортно
  assert.equal(G.plan(st, TODAY).items[0].verdict, 'ok');
  const squeezed = G.squeezed(st, TODAY, goal('__d', 150000, 3));     // 50 000, срок раньше
  assert.deepEqual(squeezed, ['a']);
  assert.deepEqual(G.squeezed(st, TODAY, goal('__d', 12000, 24)), []);
});

test('цели: просроченная цель не занимает деньги, собранная — тоже', () => {
  const st = withIncome();
  st.goals = [goal('old', 50000, 1, { deadline: '2026-09-01' }), goal('full', 10000, 6, { startAmount: 10000 }), goal('g', 60000, 6)];
  st.transactions.push(tx('save', 10000, TODAY, { goalId: 'full', fromOpening: true }));   // «уже отложено» лежит в Сундуке
  const p = G.plan(st, TODAY);
  const by = Object.fromEntries(p.items.map((i) => [i.id, i]));
  assert.equal(by.old.verdict, 'overdue');
  assert.equal(by.full.verdict, 'done');
  assert.equal(by.old.planned + by.full.planned, 0);
  assert.equal(by.g.availBefore, 30000);
});

test('цели: взнос — это «в накопления» с пометкой; баланс и накопления сходятся', () => {
  store.reset();
  store.setOpening({ balance: 100000, savings: 0 });
  const id = store.upsertGoal({ name: 'iPad', type: 'tech', target: 60000, startAmount: 5000, deadline: G.termDate(TODAY, 6) });
  store.addGoalMoney({ goalId: id, dir: 'in', amount: 10000, date: '2026-10-08' });
  let st = store.get();
  assert.equal(S.balance(st), 90000);                                 // «уже было» с баланса не списывается…
  assert.equal(S.savings(st), 15000);                                 // …но лежит в Сундуке (BUG-06)
  assert.equal(G.saved(st, st.goals[0]), 15000);                      // 5 000 «уже было» + 10 000 взнос
  store.addGoalMoney({ goalId: id, dir: 'out', amount: 2000, date: '2026-10-08' });
  assert.equal(G.saved(store.get(), store.get().goals[0]), 13000);
  assert.equal(G.totalSaved(store.get()), 13000);
});

test('цели: удаление цели оставляет деньги в накоплениях', () => {
  store.reset();
  store.setOpening({ balance: 50000 });
  const id = store.upsertGoal({ name: 'Поездка', target: 40000, deadline: G.termDate(TODAY, 6) });
  store.addGoalMoney({ goalId: id, dir: 'in', amount: 8000, date: '2026-10-08' });
  store.deleteGoal(id);
  assert.equal(store.get().goals.length, 0);
  assert.equal(S.savings(store.get()), 8000);
  assert.equal(S.balance(store.get()), 42000);
  assert.equal(store.get().transactions[0].goalId, null);
});

test('цели: «достигнута» списывает накопленное и записывает расход', () => {
  store.reset();
  store.setOpening({ balance: 100000 });
  const id = store.upsertGoal({ name: 'iPad', type: 'tech', target: 50000, deadline: G.termDate(TODAY, 6) });
  store.addGoalMoney({ goalId: id, dir: 'in', amount: 50000, date: '2026-10-08' });
  assert.equal(S.balance(store.get()), 50000);
  store.completeGoal({ goalId: id, amount: 52000, spend: true, category: 'other', date: '2026-10-09' });
  const st = store.get();
  assert.equal(st.goals[0].status, 'done');
  assert.equal(st.goals[0].spent, 52000);
  assert.equal(S.savings(st), 0);                                     // накопленное ушло на покупку
  assert.equal(S.balance(st), 50000 + 50000 - 52000);                 // вернулось на баланс и потрачено
  assert.equal(G.plan(st, TODAY).items.length, 0);                    // достигнутые цели в план не входят
  // без списания цель просто закрывается, деньги остаются
  const id2 = store.upsertGoal({ name: 'Отпуск', target: 10000, deadline: G.termDate(TODAY, 3) });
  store.addGoalMoney({ goalId: id2, dir: 'in', amount: 10000, date: '2026-10-09' });
  store.completeGoal({ goalId: id2, amount: 10000, spend: false, date: '2026-10-09' });
  assert.equal(S.savings(store.get()), 10000);
});

test('цели: данные из резервной копии приводятся к порядку', () => {
  store.replace({ transactions: [], goals: [{ id: 'x', name: 'Цель', target: '5000', deadline: 'мусор' }, null, 'oops'] });
  const g = store.get().goals;
  assert.equal(g.length, 1);
  assert.equal(g[0].target, 5000);
  assert.match(g[0].deadline, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(g[0].status, 'active');
  store.replace({ transactions: [] });                                // старая копия без целей
  assert.deepEqual(store.get().goals, []);
});

test('цели: значок угадывается по названию, но не по случайным буквам', () => {
  assert.equal(G.guessType('iPad'), 'tech');
  assert.equal(G.guessType('Поездка в Грузию'), 'trip');
  assert.equal(G.guessType('Ремонт кухни'), 'home');
  assert.equal(G.guessType('Подушка безопасности'), 'safety');
  assert.equal(G.guessType('Я хотел бы'), '');                        // «хотел» ≠ «отел(ь)»
  assert.equal(G.guessType('Сдача проекта'), '');                     // «сдача» ≠ «дача»
  assert.equal(G.guessType(''), '');
});

test('демо-данные: есть цели — одна комфортная и одна впритык', () => {
  store.replace(demo.build(TODAY));
  const p = G.plan(store.get(), TODAY);
  assert.equal(p.items.length, 2);
  assert.deepEqual(p.items.map((i) => i.verdict).sort(), ['ok', 'tight']);
  assert.ok(S.insights(store.get(), TODAY).some((i) => i.id === 'goal-pay'));
});

/* ---------- хотелки и награды ---------- */
const { wishes: WS } = window.FT;
const wish = (id, extra = {}) => ({ id, name: id, price: 1000, category: 'w_other', priority: 'mid', note: '', createdAt: '2026-09-01', reward: { type: 'none', refId: '', amount: 0, text: '', done: false }, status: 'wish', doneAt: '', spent: 0, goalId: '', notified: false, ...extra });

test('хотелки: награда за закрытие долга открывается, когда долг погашен', () => {
  const st = empty();
  st.debts = [{ id: 'd', name: 'Микрозайм', category: 'micro', principal: 10000, balance: 4000, rate: 0, minPayment: 0, dueDay: 0, createdAt: '2026-09-30' }];
  const w = wish('w', { reward: { type: 'debt', refId: 'd', amount: 0, text: '', done: false } });
  let t = WS.trigger(st, w);
  assert.equal(t.met, false);
  assert.equal(Math.round(t.progress * 100), 60);                    // 6 000 из 10 000 уже погашено
  assert.equal(WS.state(st, w), 'locked');
  st.debts[0].balance = 0;
  assert.equal(WS.trigger(st, w).met, true);
  assert.equal(WS.state(st, w), 'earned');
});

test('хотелки: награды за цель, накопления и свой этап', () => {
  const st = empty();
  st.openingSavings = 30000;
  st.goals = [goal('g', 50000, 6, { startAmount: 20000 })];
  assert.equal(WS.trigger(st, wish('a', { reward: { type: 'goal', refId: 'g', amount: 0, text: '', done: false } })).met, false);
  st.goals[0].status = 'done';
  assert.equal(WS.trigger(st, wish('a', { reward: { type: 'goal', refId: 'g', amount: 0, text: '', done: false } })).met, true);
  assert.equal(WS.trigger(st, wish('b', { reward: { type: 'savings', refId: '', amount: 30000, text: '', done: false } })).met, true);
  assert.equal(WS.trigger(st, wish('b', { reward: { type: 'savings', refId: '', amount: 90000, text: '', done: false } })).met, false);
  const m = wish('m', { reward: { type: 'milestone', refId: '', amount: 0, text: 'Закончить курс', done: false } });
  assert.equal(WS.trigger(st, m).met, false);
  m.reward.done = true;
  assert.equal(WS.state(st, m), 'earned');
  assert.equal(WS.trigger(st, wish('plain')), null);                 // «просто хочу» — без награды
  assert.equal(WS.state(st, wish('plain')), 'open');
  assert.equal(WS.state(st, wish('x', { status: 'bought' })), 'bought');
});

test('хотелки: порядок — заслуженные, затем приоритет, затем дешёвые', () => {
  const st = empty();
  st.openingSavings = 50000;
  st.wishes = [
    wish('low-cheap', { priority: 'low', price: 100 }),
    wish('high-dear', { priority: 'high', price: 9000 }),
    wish('high-cheap', { priority: 'high', price: 500 }),
    wish('mid', { priority: 'mid', price: 300 }),
    wish('earned-low', { priority: 'low', price: 700, reward: { type: 'savings', refId: '', amount: 10000, text: '', done: false } }),
  ];
  assert.deepEqual(WS.sorted(st).map((w) => w.id), ['earned-low', 'high-cheap', 'high-dear', 'mid', 'low-cheap']);
});

test('хотелки: правило 30 дней и подбор категории по названию', () => {
  assert.deepEqual(WS.waiting(wish('a', { createdAt: '2026-09-20' }), '2026-10-08'), { days: 18, matured: false, left: 12 });
  assert.equal(WS.waiting(wish('a', { createdAt: '2026-08-01' }), '2026-10-08').matured, true);
  assert.equal(WS.guessCategory('Новые кроссовки'), 'w_style');
  assert.equal(WS.guessCategory('Наушники AirPods'), 'w_tech');
  assert.equal(WS.guessCategory('Ужин в ресторане'), 'w_food');
  assert.equal(WS.guessCategory('Массаж'), 'w_care');
  assert.equal(WS.guessCategory('что-то непонятное'), '');
});

test('хотелки: сохранение, уведомление о награде и покупка', () => {
  store.reset();
  store.setOpening({ balance: 20000, savings: 5000 });
  // награда, уже заслуженная в момент создания, «всплывать» не должна
  const done = store.upsertWish({ name: 'Уже можно', price: 100, reward: { type: 'savings', amount: 1000 } });
  assert.equal(store.get().wishes.find((w) => w.id === done).notified, true);
  const id = store.upsertWish({ name: 'Наушники', price: 8000, priority: 'high', category: 'w_tech', reward: { type: 'savings', amount: 50000 } });
  assert.equal(store.get().wishes.find((w) => w.id === id).notified, false);
  assert.equal(WS.summary(store.get(), TODAY).count, 2);
  // покупка записывает расход, который уменьшает баланс
  store.buyWish({ wishId: id, amount: 7500, spend: true, category: 'other', date: '2026-10-08' });
  const st = store.get();
  assert.equal(st.wishes.find((w) => w.id === id).status, 'bought');
  assert.equal(S.balance(st), 20000 - 7500);
  assert.equal(st.transactions.at(-1).wishId, id);
  // без галочки «записать расход» деньги не трогаем
  const id2 = store.upsertWish({ name: 'Книга', price: 500 });
  store.buyWish({ wishId: id2, amount: 500, spend: false, date: '2026-10-08' });
  assert.equal(S.balance(store.get()), 12500);
});

test('хотелки: удаление цели/долга снимает привязку награды, исполнение цели закрывает хотелку', () => {
  store.reset();
  const gid = store.upsertGoal({ name: 'iPad', target: 40000, deadline: G.termDate(TODAY, 6) });
  const did = store.upsertDebt({ name: 'Карта', category: 'card', balance: 5000, minPayment: 500, dueDay: 10 });
  const a = store.upsertWish({ name: 'За цель', reward: { type: 'goal', refId: gid } });
  const b = store.upsertWish({ name: 'За долг', reward: { type: 'debt', refId: did } });
  const c = store.upsertWish({ name: 'Накопить', price: 40000 });
  store.linkWishGoal(c, gid);
  store.completeGoal({ goalId: gid, amount: 40000, spend: false, date: '2026-10-08' });
  assert.equal(store.get().wishes.find((w) => w.id === c).status, 'bought');       // хотелка исполнена вместе с целью
  assert.equal(WS.state(store.get(), store.get().wishes.find((w) => w.id === a)), 'earned');
  store.deleteGoal(gid);
  store.deleteDebt(did);
  assert.equal(store.get().wishes.find((w) => w.id === a).reward.type, 'none');
  assert.equal(store.get().wishes.find((w) => w.id === b).reward.type, 'none');
});

test('хотелки: данные из старой копии и мусор приводятся к порядку', () => {
  store.replace({ transactions: [] });
  assert.deepEqual(store.get().wishes, []);
  store.replace({ transactions: [], wishes: [{ id: 'z', name: 'Тест', price: '1500', priority: 'ультра', reward: { type: 'ерунда' } }, null, 7] });
  const w = store.get().wishes;
  assert.equal(w.length, 1);
  assert.equal(w[0].price, 1500);
  assert.equal(w[0].priority, 'mid');
  assert.equal(w[0].reward.type, 'none');
  assert.equal(w[0].status, 'wish');
});

test('демо-данные: хотелки с наградами, одна уже заслужена', () => {
  store.replace(demo.build(TODAY));
  const st = store.get();
  assert.equal(st.wishes.length, 6);
  assert.deepEqual(WS.sorted(st).filter((w) => WS.state(st, w) === 'earned').map((w) => w.name), ['Массаж']);
  assert.ok(!S.insights(st, TODAY).some((i) => i.id === 'wish-earned'));   // хотелки убраны из интерфейса — подсказок про них нет
});

/* ---------- темпы погашения ---------- */
test('темпы: минимум и по Аркаду дают разные суммы и сроки; «Максимума» нет', () => {
  store.replace(demo.build(TODAY));
  const st = store.get();
  const paces = P.paces(st, TODAY);
  assert.deepEqual(paces.map((p) => p.id), ['min', 'ark']);
  assert.ok(paces[0].amount < paces[1].amount, 'суммы растут');
  const months = paces.map((p) => P.simulate(S.activeDebts(st), p.amount, 'avalanche').months);
  assert.ok(months[0] > months[1], `сроки сокращаются: ${months}`);
  assert.equal(paces[0].amount, S.debtTotals(st).minSum);
  assert.ok(paces[0].left > paces[1].left);                                 // чем выше темп, тем меньше остаётся сверх «себе»
});

test('темпы: один долг — методы совпадают, но темпы разные; без долгов темпов нет', () => {
  store.reset();
  store.setSettings({ monthlyIncome: 90000 });
  store.upsertObligation({ name: 'Жильё', category: 'home', amount: 20700, period: 'monthly', dueDay: 5 });
  store.upsertDebt({ name: 'Долг', category: 'loan', balance: 20000, minPayment: 10000, dueDay: 10 });
  const st = store.get();
  const same = P.METHODS.map((m) => { const r = P.simulate(S.activeDebts(st), 18000, m.id); return `${r.months}|${r.order.map((o) => o.id)}`; });
  assert.equal(new Set(same).size, 1, 'с одним долгом порядок не влияет');
  const paces = P.paces(st, TODAY);
  assert.deepEqual(paces.map((p) => p.amount), [10000, 18000]);
  store.reset();
  assert.deepEqual(P.paces(store.get(), TODAY), []);
});

test('темпы: одинаковые суммы схлопываются', () => {
  store.reset();                                                      // дохода нет: «максимум» = минимуму
  store.upsertDebt({ name: 'Д', category: 'loan', balance: 20000, minPayment: 5000, dueDay: 10 });
  const ids = P.paces(store.get(), TODAY).map((p) => p.id);
  assert.ok(ids.length >= 1 && new Set(ids).size === ids.length);
  assert.equal(ids[0], 'min');
});

/* ---------- окно прокручиваемого списка ---------- */
test('окно списка: rows строк целиком + краешек следующей', () => {
  const heights = Array(10).fill(80);
  const tops = heights.map((_, i) => i * 90);             // строки по 80, зазор 10
  const h = u.boxHeight(tops, heights, 5);
  assert.equal(h, 5 * 90 + Math.round(80 * 0.42));        // верх шестой строки + 42% её высоты
  assert.ok(h > tops[4] + heights[4], 'пятая строка видна целиком');
  assert.ok(h < tops[5] + heights[5], 'шестая — только краешком');
});

test('окно списка: краешек не больше 40px, а если строк не больше rows — окно не нужно', () => {
  const heights = Array(8).fill(300);
  const tops = heights.map((_, i) => i * 310);
  assert.equal(u.boxHeight(tops, heights, 6), tops[6] + 40);
  assert.equal(u.boxHeight(tops.slice(0, 6), heights.slice(0, 6), 6), null);
  assert.equal(u.boxHeight([], [], 5), null);
});

test('окно списка: потолок по высоте экрана', () => {
  const heights = Array(10).fill(300);
  const tops = heights.map((_, i) => i * 310);
  assert.equal(u.boxHeight(tops, heights, 5, 600), 600);   // 5 больших карточек не помещаются — режем по потолку
  assert.ok(u.boxHeight(tops, heights, 5, 1e9) > 600);
});

test('окно списка: в сетке из двух колонок краешек берётся от следующего ряда', () => {
  const heights = Array(8).fill(280);
  const tops = [0, 0, 300, 300, 600, 600, 900, 900];       // 2 колонки
  const h = u.boxHeight(tops, heights, 6);
  assert.equal(h, 900 + 40);                                 // три ряда целиком + краешек четвёртого
});

test('«Ещё N»: считаются только строки целиком ниже видимой части', () => {
  const tops = [0, 90, 180, 270, 360, 450, 540, 630];
  assert.equal(u.boxBelow(tops, 0, 400), 3);                // видны 0..4 (360 < 394), ниже — 450, 540, 630
  assert.equal(u.boxBelow(tops, 200, 400), 1);              // видимая область 200..600: ниже только 630
  assert.equal(u.boxBelow(tops, 400, 400), 0);              // дошли до конца
});

/* ---------- сколько тратить в день: до дня зарплаты ---------- */
const ob = (id, amount, dueDay, extra = {}) => ({ id, name: id, category: 'home', amount, period: 'monthly', dueDay, dueMonth: 0, active: true, note: '', createdAt: '2026-09-30', ...extra });

test('в день: сегодня 10-е, на балансе 5 000, зарплата 15-го → 1 000 в день; интернет 2 000 13-го → 600', () => {
  const st = empty();
  st.openingBalance = 5000;
  st.settings.payDays = [15];
  let r = S.safeToSpend(st, '2026-10-10');
  assert.equal(r.daysLeft, 5);
  assert.equal(r.perDay, 1000);
  assert.equal(r.kind, 'pay');
  st.obligations = [ob('Интернет', 2000, 13)];
  r = S.safeToSpend(st, '2026-10-10');
  assert.equal(r.reserved, 2000);
  assert.equal(r.free, 3000);
  assert.equal(r.perDay, 600);
  assert.equal(r.until, '2026-10-15');
});

test('в день: платёж, назначенный на сам день зарплаты, не вычитается — он оплачивается уже с новых денег', () => {
  const st = empty();
  st.openingBalance = 5000;
  st.settings.payDays = [15];
  st.obligations = [ob('Аренда', 20000, 15)];
  const r = S.safeToSpend(st, '2026-10-10');
  assert.equal(r.reserved, 0);
  assert.equal(r.perDay, 1000);
});

test('в день: несколько дней дохода — берём ближайший; в день зарплаты — следующий; 31-е в коротком месяце', () => {
  const st = empty();
  st.openingBalance = 9000;
  st.settings.payDays = [20, 5];                                     // порядок не важен
  assert.equal(S.safeToSpend(st, '2026-10-10').until, '2026-10-20');
  assert.equal(S.safeToSpend(st, '2026-10-25').until, '2026-11-05');   // оба дня этого месяца уже прошли
  assert.equal(S.safeToSpend(st, '2026-10-20').until, '2026-11-05');   // сегодня зарплата: деньги уже пришли
  st.settings.payDays = [31];
  assert.equal(S.safeToSpend(st, '2027-02-10').until, '2027-02-28');
  st.settings.payDays = [0, 32, 'x', 15.5];                          // мусор игнорируется → до конца месяца
  assert.equal(S.safeToSpend(st, '2026-10-10').kind, 'month');
});

test('в день: без дней дохода — до конца месяца, просроченные платежи уменьшают сумму', () => {
  const st = empty();
  st.openingBalance = 10000;
  st.obligations = [ob('Интернет', 1000, 3)];                          // 3-го — просрочено, не оплачено
  const r = S.safeToSpend(st, '2026-10-22');
  assert.equal(r.kind, 'month');
  assert.equal(r.daysLeft, 10);
  assert.equal(r.reserved, 1000);
  assert.equal(r.perDay, 900);
});

/* ---------- обычные траты: откуда число и почему не «138 000» ---------- */
test('обычные траты: три тестовые покупки в первые 10 дней не превращаются в огромный прогноз', () => {
  const st = empty();
  st.settings.monthlyIncome = 122000;
  st.transactions = [tx('expense', 20000, '2026-10-02'), tx('expense', 15000, '2026-10-05'), tx('expense', 9555, '2026-10-09')];   // 44 555 за 10 дней
  const est = S.spendEstimate(st, '2026-10-10');
  assert.equal(est.basis, 'none');                                    // прогноз только от 14 дней записей
  const c = G.capacity(st, '2026-10-10');
  assert.equal(c.basis, 'rule');
  assert.equal(c.living, 122000 * 0.7);
});

test('обычные траты: цель, хотелка и обязательства не считаются «обычными»', () => {
  const st = empty();
  st.transactions = [
    tx('expense', 10000, '2026-09-10'), tx('expense', 90000, '2026-09-11', { wishId: 'w' }),
    tx('expense', 50000, '2026-09-12', { goalId: 'g' }), tx('expense', 7000, '2026-09-13', { obligationId: 'o' }),
  ];
  const est = S.spendEstimate(st, '2026-10-10');
  assert.equal(est.basis, 'history');
  assert.equal(est.value, 10000);
});

test('обычные траты: прогноз по текущему месяцу — когда записей хватает на 14+ дней', () => {
  const st = empty();
  st.transactions = [tx('expense', 14000, '2026-10-03'), tx('expense', 14000, '2026-10-12')];
  const est = S.spendEstimate(st, '2026-10-14');
  assert.equal(est.basis, 'forecast');
  assert.equal(est.value, Math.round((28000 / 14) * 31 * 100) / 100);
});

test('обычные траты: своё число главнее истории; «свободно в месяц» считается от него', () => {
  const st = withIncome();                                            // история — 40 000
  assert.equal(G.capacity(st, TODAY).surplus, 30000);
  st.settings.monthlySpend = 20000;
  const c = G.capacity(st, TODAY);
  assert.equal(c.basis, 'manual');
  assert.equal(c.living, 20000);
  assert.equal(c.surplus, 50000);                                     // 100 000 − 30 000 − 20 000
});

test('цели: доход 122 000, обязательства 12 500, долги 33 500, обычные траты 40 000 → свободно 36 000, цель 16 667 помещается', () => {
  const st = empty();
  st.settings.monthlyIncome = 122000;
  st.settings.monthlySpend = 40000;
  st.obligations = [ob('Связь', 12500, 5)];
  st.debts = [{ id: 'd', name: 'Кредит', category: 'loan', principal: 400000, balance: 400000, rate: 0, minPayment: 33500, dueDay: 10, createdAt: '2026-09-30' }];
  st.goals = [goal('MacBook', 100000, 6)];
  const c = G.capacity(st, TODAY);
  assert.equal(c.surplus, 36000);
  const p = G.plan(st, TODAY);
  assert.equal(p.items[0].monthly, 16667);
  assert.equal(p.items[0].verdict, 'ok');                             // 16 667 ≤ 70% от 36 000
});

/* ---------- очерёдность погашения ---------- */
const debt = (id, balance, rate, min = 0) => ({ id, name: id, category: 'loan', principal: balance, balance, rate, minPayment: min, dueDay: 0, createdAt: '2026-09-30' });

test('очерёдность: по умолчанию дорогой долг первым, своя очерёдность главнее, новые долги — в конец', () => {
  const st = empty();
  st.debts = [debt('a', 10000, 10), debt('b', 20000, 40), debt('c', 5000, 25)];
  assert.deepEqual(P.order(st), ['b', 'c', 'a']);
  assert.equal(P.customOrder(st), false);
  st.settings.debtOrder = ['a', 'c', 'b'];
  assert.deepEqual(P.order(st), ['a', 'c', 'b']);
  assert.equal(P.customOrder(st), true);
  st.debts.push(debt('d', 1000, 99));                                 // новый долг встаёт после ваших
  assert.deepEqual(P.order(st), ['a', 'c', 'b', 'd']);
  st.debts = st.debts.filter((d) => d.id !== 'c');                    // удалённый долг из очерёдности пропадает
  assert.deepEqual(P.order(st), ['a', 'b', 'd']);
});

test('очерёдность: всё сверх минимальных платежей идёт в первый долг списка', () => {
  const debts = [debt('a', 10000, 0, 500), debt('b', 10000, 0, 500)];
  const ab = P.simulate(debts, 3000, 'order', 600, ['a', 'b']);
  const ba = P.simulate(debts, 3000, 'order', 600, ['b', 'a']);
  assert.equal(ab.order[0].id, 'a');
  assert.equal(ba.order[0].id, 'b');
  assert.equal(ab.months, ba.months);                                 // без процентов общий срок тот же — различается только очерёдность
  assert.equal(ab.method, 'order');
});

/* ---------- несколько источников дохода ---------- */
const src = (id, amount, day, extra = {}) => ({ id, name: id, amount, day, active: true, note: '', createdAt: '2026-01-01', ...extra });
/** Друг-SMM: три проекта по 30 000 (деньги 10-го), четвёртый — 20 000 (1-го); аренда 25 000 — 5-го. */
const smm = (balance) => {
  const st = empty();
  st.openingBalance = balance;
  st.incomeSources = [src('Проект 1', 30000, 10), src('Проект 2', 30000, 10), src('Проект 3', 30000, 10), src('Проект 4', 20000, 1)];
  st.obligations = [ob('Аренда', 25000, 5)];
  return st;
};

test('источники дохода: сумма складывается в доход, а их числа — это дни зарплаты', () => {
  const st = smm(0);
  assert.equal(S.incomeMonthly(st), 110000);
  assert.equal(S.baselineIncome(st, '2026-10-02'), 110000);
  assert.deepEqual(S.payDays(st), [1, 10]);
  st.settings.monthlyIncome = 50000; st.settings.payDays = [15];       // ручные поля уступают источникам
  assert.equal(S.baselineIncome(st, '2026-10-02'), 110000);
  assert.deepEqual(S.payDays(st), [1, 10]);
  st.incomeSources[0].active = false;                                  // выключенный источник не считается
  assert.equal(S.incomeMonthly(st), 80000);
});

test('источники дохода: поступления группируются по дню; записанный доход закрывает своё поступление', () => {
  const st = smm(0);
  let ev = S.incomeEvents(st, '2026-10-03').filter((e) => e.date.startsWith('2026-10'));
  assert.deepEqual(ev.map((e) => [e.date, e.amount]), [['2026-10-01', 20000], ['2026-10-10', 90000]]);
  assert.equal(ev[0].missed, true);                                    // 1-е прошло, а дохода в записях нет
  st.transactions = [tx('income', 20000, '2026-10-01')];
  ev = S.incomeEvents(st, '2026-10-03').filter((e) => e.date.startsWith('2026-10'));
  assert.equal(ev[0].done, true);
  assert.equal(ev[1].remaining, 90000);
  st.transactions.push(tx('income', 50000, '2026-10-10'));            // частично: осталось 40 000
  ev = S.incomeEvents(st, '2026-10-11').filter((e) => e.date.startsWith('2026-10'));
  assert.equal(ev[1].remaining, 40000);
  assert.equal(ev[1].missed, true);
});

test('денежный поток: доход 1-го закрывает аренду 5-го — до зарплаты 10-го деньги есть', () => {
  const st = smm(8000);                                                // 30 сентября: на балансе 8 000, доход 1-го ещё не записан
  st.transactions = [tx('expense', 25000, '2026-09-05', { obligationId: 'Аренда' })];   // сентябрьская аренда уже оплачена
  st.openingBalance = 33000;                                           // (до оплаты было 33 000 → сейчас 8 000)
  const cf = S.cashflow(st, '2026-09-30');
  assert.equal(cf.gap, null);
  assert.equal(cf.shortfall, 0);
  assert.equal(cf.days.find((d) => d.date === '2026-10-01').balance, 28000);   // +20 000
  assert.equal(cf.days.find((d) => d.date === '2026-10-05').balance, 3000);    // −25 000 аренда
  assert.equal(cf.days.find((d) => d.date === '2026-10-10').balance, 93000);   // +90 000
  assert.deepEqual(cf.min, { value: 3000, date: '2026-10-05' });
});

test('денежный поток: без дохода 1-го аренда 5-го уводит в минус до 10-го — показываем сколько и когда придёт спасение', () => {
  const st = smm(8000);
  st.incomeSources = st.incomeSources.slice(0, 3);                     // только три проекта по 10-м числам
  const cf = S.cashflow(st, '2026-10-02');
  assert.equal(cf.gap, '2026-10-05');
  assert.equal(cf.shortfall, 17000);
  assert.equal(cf.relief.date, '2026-10-10');
  const insight = S.insights(st, '2026-10-02').find((i) => i.id === 'cash-gap');
  assert.ok(insight && insight.tone === 'warn');
});

test('денежный поток: платёж в день зарплаты оплачивается новыми деньгами; без источников поток — только платежи', () => {
  const st = empty();
  st.openingBalance = 1000;
  st.incomeSources = [src('Зарплата', 50000, 15)];
  st.obligations = [ob('Аренда', 30000, 15)];
  const cf = S.cashflow(st, '2026-10-10');
  assert.equal(cf.gap, null);                                          // 15-го сначала +50 000, потом −30 000
  assert.equal(cf.days.find((d) => d.date === '2026-10-15').balance, 21000);
  const plain = empty();
  plain.openingBalance = 1000;
  plain.obligations = [ob('Аренда', 30000, 15)];
  assert.equal(S.cashflow(plain, '2026-10-10').gap, '2026-10-15');
});

test('безопасно в день считается до ближайшей зарплаты из источников', () => {
  const st = smm(12000);
  st.obligations = [];
  st.transactions = [tx('income', 20000, '2026-10-01')];
  const r = S.safeToSpend(st, '2026-10-05');                            // до 10-го: 5 дней
  assert.equal(r.until, '2026-10-10');
  assert.equal(r.daysLeft, 5);
  assert.equal(r.kind, 'pay');
});

/* ---------- «запланировано»: операции с датой позже сегодня (BUG-01) ---------- */
test('запланировано: будущие операции не входят в баланс, Сундук и итоги месяца, пока не наступят', () => {
  const st = empty();
  st.openingBalance = 1000; st.openingSavings = 500;
  st.transactions = [tx('income', 50000, '2026-10-25'), tx('save', 5000, '2026-10-25'), tx('expense', 300, '2026-10-05'), tx('expense', 2000, '2026-10-20')];
  assert.equal(S.balance(st, '2026-10-11'), 700);
  assert.equal(S.savings(st, '2026-10-11'), 500);
  assert.equal(S.netWorth(st, '2026-10-11'), 1200);
  const m = S.monthSummary(st, '2026-10', '2026-10-11');
  assert.equal(m.income, 0);
  assert.equal(m.living, 300);
  assert.equal(m.count, 1);
  assert.equal(S.categoryBreakdown(st, '2026-10', '2026-10-11')[0].amount, 300);
  assert.equal(S.dailySeries(st, '2026-10', '2026-10-11')[24].income, 0);
  assert.deepEqual(S.plannedTx(st, '2026-10-11').map((t) => t.date), ['2026-10-20', '2026-10-25', '2026-10-25']);
  // день настал — операции в балансе, а последняя точка графика совпадает с ним
  assert.equal(S.balance(st, '2026-10-25'), 1000 + 50000 - 5000 - 300 - 2000);
  assert.equal(S.savings(st, '2026-10-25'), 5500);
  const series = S.balanceSeries(st, 30, '2026-10-25');
  assert.equal(series[series.length - 1].balance, S.balance(st, '2026-10-25'));
});

test('запланировано: расход до дня дохода резервируется в «безопасно в день», будущий доход — не прибавляется', () => {
  const st = empty();
  st.openingBalance = 10000;
  st.settings.payDays = [25];
  st.transactions = [tx('expense', 4000, '2026-10-15'), tx('income', 50000, '2026-10-25'), tx('expense', 9999, '2026-10-26')];
  const r = S.safeToSpend(st, '2026-10-11');
  assert.equal(r.balance, 10000);
  assert.equal(r.reserved, 4000);                                      // расход после дня дохода — уже с новых денег
  assert.equal(r.perDay, Math.floor(6000 / 14));
});

test('запланировано: в денежном потоке — событие своего дня, ожидаемый доход не задваивается', () => {
  const st = empty();
  st.openingBalance = 1000;
  st.incomeSources = [src('Зарплата', 50000, 25)];
  st.transactions = [tx('income', 50000, '2026-10-25', { note: 'Зарплата' }), tx('expense', 3000, '2026-10-20', { note: 'Подарок' })];
  const ev = S.incomeEvents(st, '2026-10-11').find((e) => e.date === '2026-10-25');
  assert.equal(ev.received, 0);                                        // денег ещё нет…
  assert.equal(ev.planned, 50000);                                     // …но ожидание закрыто записью «заранее»
  assert.equal(ev.done, true);
  const cf = S.cashflow(st, '2026-10-11');
  assert.equal(cf.start, 1000);
  const evs = cf.events.filter((e) => e.date <= '2026-10-25');
  assert.deepEqual(evs.map((e) => [e.date, e.type, e.amount, !!e.planned]), [['2026-10-20', 'out', 3000, true], ['2026-10-25', 'in', 50000, true]]);
  assert.equal(cf.days.find((d) => d.date === '2026-10-25').balance, 48000);
  assert.equal(cf.min.value, -2000);
});

/* ---------- платёж по долгу не больше остатка (BUG-02) ---------- */
test('долг: платёж по графику не больше остатка, следующий месяц — только пока долг остаётся', () => {
  const st = empty();
  const debt = (balance, minPayment, extra = {}) => ({ id: 'D', name: 'Карта', category: 'card', balance, principal: 10000, rate: 0, minPayment, dueDay: 28, note: '', createdAt: '2026-09-30', ...extra });
  st.debts = [debt(5000, 3200)];
  let occ = S.occurrences(st, '2026-10-11').filter((o) => o.kind === 'debt');
  assert.deepEqual(occ.map((o) => o.remaining), [3200, 1800]);          // после первого платежа остаётся 1 800 — второй платёж ровно на них
  assert.equal(S.debtTotals(st).minSum, 3200);
  st.debts = [debt(6400, 3200)];
  occ = S.occurrences(st, '2026-10-11').filter((o) => o.kind === 'debt');
  assert.deepEqual(occ.map((o) => o.remaining), [3200, 3200]);
  st.debts = [debt(1200, 3200)];
  occ = S.occurrences(st, '2026-10-11').filter((o) => o.kind === 'debt');
  assert.deepEqual(occ.map((o) => [o.remaining, o.amount]), [[1200, 1200]]);
  assert.equal(S.debtTotals(st).minSum, 1200);
});

test('долг: внесено в этом месяце — остаток платежа не больше остатка долга', () => {
  const st = empty();
  st.debts = [{ id: 'D', name: 'Карта', category: 'card', balance: 1200, principal: 10000, rate: 0, minPayment: 3200, dueDay: 28, note: '', createdAt: '2026-09-30' }];
  st.transactions = [tx('debt_payment', 500, '2026-10-03', { debtId: 'D' })];   // остаток 1 200 уже после этих 500
  const occ = S.occurrences(st, '2026-10-11').filter((o) => o.kind === 'debt');
  assert.equal(occ[0].remaining, 1200);
  assert.equal(occ.length, 1);
  st.transactions = [tx('debt_payment', 3200, '2026-10-03', { debtId: 'D' })];  // платёж месяца внесён полностью
  const done = S.occurrences(st, '2026-10-11').filter((o) => o.kind === 'debt');
  assert.deepEqual(done.map((o) => [o.paid, o.remaining]), [[true, 0], [false, 1200]]);
});

/* ---------- просроченные платежи прошлых месяцев (BUG-04) ---------- */
test('просрочка: неоплаченные платежи прошлых месяцев видны — до трёх месяцев назад и не раньше создания', () => {
  const st = empty();
  st.obligations = [ob('Интернет', 700, 20, { createdAt: '2026-01-01' }), ob('Новая', 500, 5, { createdAt: '2026-09-10' })];
  const over = S.overdue(st, '2026-10-24').filter((o) => o.kind === 'obligation');
  assert.deepEqual(over.filter((o) => o.id === 'Интернет').map((o) => o.ym), ['2026-07', '2026-08', '2026-09', '2026-10']);   // июль — 3 месяца назад, раньше не берём
  assert.deepEqual(over.filter((o) => o.id === 'Новая').map((o) => o.ym), ['2026-10']);          // создана 10 сентября: сентябрьское 5-е было до создания
  assert.ok(over.every((o) => o.overdue && o.remaining > 0));
});

test('просрочка: оплата «за месяц» и «пропустить» закрывают только свой месяц', () => {
  const st = empty();
  st.obligations = [ob('Интернет', 700, 20, { createdAt: '2026-01-01' })];
  st.transactions = [tx('expense', 700, '2026-10-03', { obligationId: 'Интернет', forYm: '2026-09' })];   // 3 октября оплатили сентябрьский счёт
  let occ = S.occurrences(st, '2026-10-03').filter((o) => o.id === 'Интернет');
  assert.deepEqual(occ.filter((o) => o.overdue).map((o) => o.ym), ['2026-07', '2026-08']);
  assert.equal(occ.find((o) => o.ym === '2026-10').paid, false);                                 // октябрьский — отдельно, не оплачен
  st.skips = ['o:Интернет:2026-08'];
  occ = S.occurrences(st, '2026-10-03').filter((o) => o.id === 'Интернет');
  assert.deepEqual(occ.filter((o) => o.overdue).map((o) => o.ym), ['2026-07']);
  st.skips.push('o:Интернет:2026-10');                                                           // октябрь пропущен — «пропущено», не «оплачено»
  const cur = S.occurrences(st, '2026-10-24').find((o) => o.ym === '2026-10');
  assert.deepEqual([cur.paid, cur.skipped, cur.overdue], [true, true, false]);
});

test('просрочка по долгу: месяцы вместе не больше остатка, платёж «за месяц» гасит свой месяц', () => {
  const st = empty();
  st.debts = [{ id: 'D', name: 'Карта', category: 'card', balance: 5000, principal: 9000, rate: 0, minPayment: 3200, dueDay: 14, note: '', createdAt: '2026-01-01' }];
  const occ = S.occurrences(st, '2026-10-24').filter((o) => o.kind === 'debt');
  assert.deepEqual(occ.map((o) => [o.ym, o.remaining, o.overdue]), [['2026-07', 3200, true], ['2026-08', 1800, true]]);   // дальше долга уже не хватит
  st.transactions = [tx('debt_payment', 3200, '2026-10-24', { debtId: 'D', forYm: '2026-07' })];
  st.debts[0].balance = 1800;
  const after = S.occurrences(st, '2026-10-24').filter((o) => o.kind === 'debt');
  assert.deepEqual(after.map((o) => [o.ym, o.remaining]), [['2026-08', 1800]]);
});

test('старые данные читаются: без skips и forYm — пустые пропуски, платежи прошлых месяцев считаются по дате', () => {
  const old = empty();
  delete old.skips;
  old.transactions = [tx('expense', 700, '2026-09-21', { obligationId: 'Интернет' })];
  old.obligations = [ob('Интернет', 700, 20, { createdAt: '2026-01-01' })];
  store.replace(JSON.parse(JSON.stringify(old)));
  assert.deepEqual(store.get().skips, []);
  assert.equal(S.occurrences(store.get(), '2026-10-03').some((o) => o.ym === '2026-09'), false);   // сентябрь оплачен по дате
  store.replace({ ...old, skips: ['o:x:2026-09', 5, 'мусор', 'o:x:2026-09'] });
  assert.deepEqual(store.get().skips, ['o:x:2026-09']);
  store.replace(old);
  store.skipOccurrence({ kind: 'obligation', id: 'Интернет', ym: '2026-08' });
  store.skipOccurrence({ kind: 'obligation', id: 'Интернет', ym: '2026-08' });
  assert.deepEqual(store.get().skips, ['o:Интернет:2026-08']);
  store.reset();
});

/* ---------- одно определение «свободных денег» (BUG-13) ---------- */
test('бюджет месяца: «Цели» и «План» при одном платеже по долгам дают одни и те же числа', () => {
  store.replace(demo.build(TODAY));
  const st = store.get();
  const cap = G.capacity(st, TODAY);
  const ark = P.paces(st, TODAY).find((p) => p.id === 'ark');
  assert.equal(P.budget(st, TODAY), ark.amount);                      // в демо выбран темп «По Аркаду»
  const b = S.monthBudget(st, TODAY);
  // видимая формула: свободно = доход − обязательства − долги − обычные траты − себе; на цели = себе + свободно
  assert.equal(b.free, Math.round((b.income - b.obligations - b.debt - b.living - b.self) * 100) / 100);
  assert.equal(b.self, Math.round(b.income * st.settings.saveRate) / 100);
  assert.equal(ark.self, b.self);
  assert.equal(ark.left, Math.max(0, b.free));                         // «План»: свободно сверх «себе»
  assert.equal(cap.surplus, Math.floor(b.self + b.free));              // «Цели»: себе + свободно
  assert.equal(cap.surplus, Math.floor(ark.self + ark.left));          // одно выводится из другого
  assert.ok(!P.paces(st, TODAY).some((p) => p.id === 'max'), '«Максимум» убран');
});

/* ---------- деньги целей всегда в Сундуке (BUG-06, BUG-07) ---------- */
test('цель с «уже отложено»: деньги в Сундуке, баланс и итоги месяца не меняются; правка и удаление синхронны', () => {
  store.reset();
  store.setOpening({ balance: 50000, savings: 0 });
  const id = store.upsertGoal({ name: 'iPad', type: 'tech', target: 60000, startAmount: 20000, deadline: G.termDate(TODAY, 6) });
  let st = store.get();
  assert.equal(S.balance(st), 50000);
  assert.equal(S.savings(st), 20000);
  assert.equal(G.saved(st, st.goals[0]), 20000);
  assert.equal(S.monthSummary(st, TODAY.slice(0, 7), TODAY).saved, 0);          // не «отложено в этом месяце»
  assert.equal(G.paidIn(st, id, TODAY.slice(0, 7), TODAY), 0);                   // и не взнос месяца
  store.upsertGoal({ id, name: 'iPad', type: 'tech', target: 60000, startAmount: 25000, deadline: G.termDate(TODAY, 6) });
  st = store.get();
  assert.equal(st.transactions.filter((t) => t.fromOpening).length, 1);
  assert.equal(S.savings(st), 25000);
  store.deleteTx(st.transactions.find((t) => t.fromOpening).id);
  assert.equal(store.get().goals[0].startAmount, 0);
  assert.equal(G.saved(store.get(), store.get().goals[0]), 0);
  store.reset();
});

test('забрать из цели — не больше, чем в Сундуке; снятие из Сундука сверх свободного берёт из цели с дальним сроком', () => {
  store.reset();
  store.setOpening({ balance: 100000, savings: 5000 });
  const near = store.upsertGoal({ name: 'Ближняя', type: 'other', target: 50000, deadline: G.termDate(TODAY, 3) });
  const far = store.upsertGoal({ name: 'Дальняя', type: 'other', target: 50000, deadline: G.termDate(TODAY, 12) });
  store.addGoalMoney({ goalId: near, dir: 'in', amount: 10000 });
  store.addGoalMoney({ goalId: far, dir: 'in', amount: 8000 });
  assert.equal(G.freeSavings(store.get()), 5000);
  store.addSaving({ dir: 'out', amount: 9000 });                                  // 5 000 свободных + 4 000 из дальней
  let st = store.get();
  assert.equal(S.savings(st), 14000);
  assert.equal(G.saved(st, st.goals.find((g) => g.id === far)), 4000);
  assert.equal(G.saved(st, st.goals.find((g) => g.id === near)), 10000);
  store.addSaving({ dir: 'out', amount: 6000, fromGoal: near });                   // выбрали цель сами
  st = store.get();
  assert.equal(G.saved(st, st.goals.find((g) => g.id === near)), 4000);
  assert.ok(G.totalSaved(st) <= S.savings(st));
  store.addGoalMoney({ goalId: near, dir: 'out', amount: 99999 });                // больше, чем на цели
  st = store.get();
  assert.equal(G.saved(st, st.goals.find((g) => g.id === near)), 0);
  assert.ok(S.savings(st) >= 0);
  store.reset();
});

test('старые данные: «уже отложено» один раз переносится в Сундук записью; повторная загрузка не дублирует', () => {
  const old = empty();
  delete old.migrated;
  old.openingSavings = 3000;
  old.goals = [goal('g', 60000, 6, { startAmount: 20000, createdAt: '2026-09-01' })];
  store.replace(JSON.parse(JSON.stringify(old)));
  let st = store.get();
  assert.equal(S.savings(st, TODAY), 23000);
  assert.equal(G.saved(st, st.goals[0], TODAY), 20000);
  assert.equal(st.transactions[0].date, '2026-09-01');
  assert.deepEqual(st.migrated, { goalStart: true });
  store.replace(JSON.parse(store.exportJSON()));                                  // копия → загрузка
  assert.equal(store.get().transactions.filter((t) => t.fromOpening).length, 1);
  store.reset();
});

test('снять из Сундука «заранее» нельзя: дата снятия — не позже сегодня; удаление взноса, который уже потрачен, не уводит Сундук в минус', () => {
  store.reset();
  store.setOpening({ balance: 50000, savings: 0 });
  const today = u.today();
  store.addSaving({ dir: 'in', amount: 10000 });
  store.addSaving({ dir: 'out', amount: 3000, date: u.addDays(today, 10) });
  assert.equal(store.get().transactions.find((t) => t.type === 'unsave').date, today);
  const inc = store.addIncome({ amount: 40000, category: 'salary', saveAmount: 4000 });
  store.addSaving({ dir: 'out', amount: 10500 });                                // потратили и «себе первым»
  const saveId = store.get().transactions.find((t) => t.type === 'save' && !t.parentId).id;
  assert.equal(store.deleteImpact(saveId).blocked, true);
  assert.equal(store.deleteTx(saveId), false);
  assert.equal(store.deleteImpact(inc).keepChild, true);
  store.deleteTx(inc);
  const st = store.get();
  assert.ok(S.savings(st) >= 0);
  assert.equal(st.transactions.some((t) => t.type === 'save' && t.amount === 4000 && !t.parentId), true);   // «себе первым» осталось отдельной записью
  store.reset();
});

/* ---------- частичная оплата обязательств (BUG-05) ---------- */
test('обязательство: платёж считается по сумме внесённого — частичная оплата не закрывает, остаток предлагается к оплате', () => {
  const st = empty();
  st.obligations = [ob('Аренда', 30000, 20)];
  st.transactions = [tx('expense', 10000, '2026-10-03', { obligationId: 'Аренда' })];
  let o = S.occurrences(st, '2026-10-11').find((x) => x.ym === '2026-10');
  assert.deepEqual([o.paid, o.partial, o.remaining], [false, true, 20000]);
  assert.equal(S.obligationPaid(st, st.obligations[0], '2026-10-11'), false);
  assert.equal(S.upcoming(st, '2026-10-11', 14).find((x) => x.id === 'Аренда').remaining, 20000);
  assert.equal(S.safeToSpend(st, '2026-10-11').reserved >= 20000, true);
  st.transactions.push(tx('expense', 19999.7, '2026-10-05', { obligationId: 'Аренда' }));       // не хватает 30 копеек — считаем оплаченным
  o = S.occurrences(st, '2026-10-11').find((x) => x.ym === '2026-10');
  assert.deepEqual([o.paid, o.partial, o.remaining], [true, false, 0]);
  assert.equal(S.obligationPaid(st, st.obligations[0], '2026-10-11'), true);
});

test('обязательство: частично оплаченный прошлый месяц остаётся просроченным на остаток; годовое — тоже по сумме', () => {
  const st = empty();
  st.obligations = [ob('Аренда', 30000, 20, { createdAt: '2026-01-01' }), ob('Страховка', 12000, 15, { period: 'yearly', dueMonth: 11, createdAt: '2026-01-01' })];
  st.transactions = [
    tx('expense', 10000, '2026-08-21', { obligationId: 'Аренда' }), tx('expense', 30000, '2026-09-21', { obligationId: 'Аренда' }), tx('expense', 30000, '2026-07-21', { obligationId: 'Аренда' }),
    tx('expense', 5000, '2026-06-01', { obligationId: 'Страховка' }),
  ];
  const over = S.overdue(st, '2026-10-05').filter((x) => x.id === 'Аренда');
  assert.deepEqual(over.map((x) => [x.ym, x.remaining, x.partial]), [['2026-08', 20000, true]]);   // июль и сентябрь оплачены полностью
  const year = S.occurrences(st, '2026-10-05').find((x) => x.id === 'Страховка' && x.date.startsWith('2026'));
  assert.deepEqual([year.paid, year.partial, year.remaining], [false, true, 7000]);
});

/* ---------- переплата по долгу (BUG-03) ---------- */
test('платёж по долгу больше остатка: сумма сверх остатка записывается (overpay), долг закрывается, удаление возвращает только применённое', () => {
  store.reset();
  store.setOpening({ balance: 20000, savings: 0 });
  const id = store.upsertDebt({ name: 'Займ', category: 'personal', balance: 5000 });
  const pay = store.payDebt({ debtId: id, amount: 5600 });                    // 600 — проценты/комиссия
  let st = store.get();
  const t = st.transactions.find((x) => x.id === pay);
  assert.deepEqual([t.amount, t.applied, t.overpay], [5600, 5000, 600]);
  assert.equal(st.debts[0].balance, 0);
  assert.equal(S.balance(st), 20000 - 5600);                                 // с баланса ушла вся сумма
  store.deleteTx(pay);
  assert.equal(store.get().debts[0].balance, 5000);                          // долг вернулся на применённое, не на 5 600
  const ok = store.payDebt({ debtId: id, amount: 1000 });
  assert.equal('overpay' in store.get().transactions.find((x) => x.id === ok), false);   // обычный платёж — без поля
  store.reset();
});

/* ---------- мелочи: перенос «себе первым», закрытые долги (BUG-08, BUG-12) ---------- */
test('перенос дохода на другую дату переносит и «себе первым»; если «себе» уже потрачено — не роняет Сундук в минус', () => {
  store.reset();
  store.setOpening({ balance: 0, savings: 0 });
  const id = store.addIncome({ amount: 100000, category: 'salary', date: '2026-10-05', saveAmount: 10000 });
  store.updateTx(id, { date: '2026-09-30', amount: 100000, saveAmount: 12000 });
  let child = store.get().transactions.find((t) => t.parentId === id);
  assert.deepEqual([child.date, child.amount], ['2026-09-30', 12000]);
  assert.equal(S.monthSummary(store.get(), '2026-09', '2026-10-31').saved, 12000);       // «себе» — в сентябре, вместе с доходом
  assert.equal(S.monthSummary(store.get(), '2026-10', '2026-10-31').saved, 0);
  store.addSaving({ dir: 'out', amount: 12000, date: '2026-09-30' });                    // «себе» потрачено
  store.updateTx(id, { date: '2099-01-01' });                                            // перенос в далёкое будущее уронил бы Сундук
  child = store.get().transactions.find((t) => t.parentId === id);
  assert.equal(child.date, '2026-09-30');
  assert.ok(S.savings(store.get(), '2026-10-31') >= 0);
  store.reset();
});

test('удалённый закрытый долг архивируется: в списках его нет, «Погашено %» не падает; активный удаляется насовсем', () => {
  store.reset();
  const a = store.upsertDebt({ name: 'А', category: 'loan', balance: 0, principal: 100000 });
  const b = store.upsertDebt({ name: 'Б', category: 'loan', balance: 50000, principal: 100000 });
  assert.equal(S.closedDebts(store.get()).length, 1);
  const before = S.debtTotals(store.get()).paidShare;
  store.deleteDebt(a);
  assert.equal(store.get().debts.find((d) => d.id === a).archived, true);
  assert.equal(S.closedDebts(store.get()).length, 0);                                    // из списка закрытых ушёл
  assert.equal(S.debtTotals(store.get()).paidShare, before);
  store.deleteDebt(b);
  assert.equal(store.get().debts.some((d) => d.id === b), false);                        // активный — стёрт
  store.reset();
});

test('старые данные без archived читаются: закрытый долг остаётся в списке закрытых', () => {
  const old = empty();
  old.debts = [{ id: 'd', name: 'Старый', category: 'loan', principal: 1000, balance: 0, rate: 0, minPayment: 0, dueDay: 0, createdAt: '2026-01-01' }];
  store.replace(JSON.parse(JSON.stringify(old)));
  assert.equal(S.closedDebts(store.get()).length, 1);
  assert.equal(S.debtTotals(store.get()).paidShare, 1);
  store.reset();
});

/* ---------- не терять данные (T10, BUG-15 этап 0) ---------- */
test('хранилище: сбой записи (квота/приватный режим) — событие hf:storage-full один раз, данные остаются в памяти; потом hf:storage-ok', () => {
  const events = [];
  globalThis.dispatchEvent = (e) => { events.push(e.type); return true; };
  const realSet = globalThis.localStorage.setItem;
  const storage = window.FT.storage;
  try {
    store.reset();
    assert.equal(storage.persistent, true);
    globalThis.localStorage.setItem = () => { throw new Error('QuotaExceededError'); };
    store.setSettings({ userName: 'Аня' });
    store.flush();
    store.setSettings({ userName: 'Аня Б' });
    store.flush();
    assert.equal(store.persistent(), false);
    assert.deepEqual(events, ['hf:storage-full']);                      // не на каждое сохранение, а при переходе
    assert.equal(store.get().settings.userName, 'Аня Б');                  // состояние живёт в памяти
    globalThis.localStorage.setItem = realSet;
    store.setSettings({ userName: 'Аня В' });
    store.flush();
    assert.equal(store.persistent(), true);
    assert.deepEqual(events, ['hf:storage-full', 'hf:storage-ok']);
  } finally {
    globalThis.localStorage.setItem = realSet;
    delete globalThis.dispatchEvent;
    storage.persistent = true;
    store.reset();
  }
});

test('напоминание про копию: раз в 14 дней, только когда есть данные; копия и «позже» сдвигают отсчёт; демо не в счёт', () => {
  const st = empty();
  assert.deepEqual(S.backupNudge(st, '2026-10-12'), { due: false, pending: false });          // данных нет
  st.transactions = [tx('expense', 100, '2026-10-01')];
  assert.equal(S.backupNudge(st, '2026-10-12').pending, true);                                // данные есть, отсчёт не начат
  st.settings.dataSince = '2026-10-01';
  assert.equal(S.backupNudge(st, '2026-10-12').due, false);                                   // 11 дней
  let n = S.backupNudge(st, '2026-10-15');
  assert.deepEqual([n.due, n.days, n.never], [true, 14, true]);                               // ровно 14
  st.settings.backupNudgeAt = '2026-10-15';                                                   // показали — записали
  assert.equal(S.backupNudge(st, '2026-10-28').due, false);                                   // не чаще раза в 14 дней
  assert.equal(S.backupNudge(st, '2026-10-29').due, true);
  st.settings.lastBackup = '2026-10-20';                                                      // сделали копию — отсчёт от неё
  n = S.backupNudge(st, '2026-11-02');
  assert.deepEqual([n.due, n.never], [false, false]);
  assert.equal(S.backupNudge(st, '2026-11-03').due, true);
  st.settings.demo = true;
  assert.equal(S.backupNudge(st, '2027-01-01').due, false);                                   // демо-данные напоминать не заставляют
});

test('старые данные без lastBackup/backupNudgeAt/dataSince читаются: пустые значения', () => {
  const old = empty();
  store.replace(JSON.parse(JSON.stringify(old)));
  const s = store.get().settings;
  assert.deepEqual([s.lastBackup, s.backupNudgeAt, s.dataSince], ['', '', '']);
  store.reset();
});

/* ---------- версия и «Сообщить о проблеме» (T11) ---------- */
test('версия: одна на всё приложение, в «Что нового» новая сверху и с понятным текстом', () => {
  const V = window.FT.version;
  assert.match(V.app, /^\d+\.\d+\.\d+$/);
  assert.equal(V.changelog[0].v, V.app);                                       // последняя запись — текущая версия
  assert.ok(V.changelog.every((c, i, a) => /^\d+\.\d+\.\d+$/.test(c.v) && /^\d{4}-\d{2}-\d{2}$/.test(c.date) && c.items.length > 0 && (i === 0 || a[i - 1].date >= c.date)));
  assert.equal(V.reportChat.url, 'https://t.me/hairfinance_support');
  assert.ok(!/localhost|127\.0\.0\.1/.test(JSON.stringify(V.reportChat)));
});

test('сообщение о проблеме: версия, устройство, экран и написанное самим человеком — и никаких данных из приложения', () => {
  const V = window.FT.version;
  store.replace(demo.build('2026-10-08'));                                      // в приложении полно сумм, названий долгов и целей
  const st = store.get();
  const text = V.buildReport({ screen: 'Главная', device: 'iOS 17.5, Telegram (ios), экран 390×844', theme: 'тёмная', text: 'Не открывается форма', expected: '' });
  assert.match(text, new RegExp(`Версия: ${V.app.replace(/\./g, '\\.')}`));
  assert.match(text, /Устройство: iOS 17\.5/);
  assert.match(text, /Экран: Главная/);
  assert.match(text, /Что случилось: Не открывается форма/);
  assert.match(text, /Что ожидали: …/);                                         // пустое — многоточие, а не «undefined»
  const names = [...st.debts.map((d) => d.name), ...st.goals.map((g) => g.name), ...st.obligations.map((o) => o.name)];
  names.forEach((n) => assert.ok(!text.includes(n), `в сообщении не должно быть «${n}»`));
  assert.ok(!/undefined|NaN|null/.test(V.buildReport({})));
  store.reset();
});

/* ---------- испорченные данные и большие объёмы (T12, нагрузка) ---------- */
test('испорченные данные не роняют приложение: что можно — чинится, что нельзя — в broken (и остаётся в копии)', () => {
  const bad = {
    v: 1,
    settings: 'мусор',
    openingBalance: 'abc', openingSavings: Infinity,
    transactions: [
      null, 42, { type: 'expense', amount: 100, date: '2026-02-30' },                  // нет такой даты
      { type: 'income', amount: 'abc', date: '2026-10-01' },                          // сумма не число
      { type: 'wat', amount: 5, date: '2026-10-01' },                                 // неизвестный тип
      { type: 'expense', amount: '1500', date: '2026-10-02', parentId: NaN, forYm: '2026-13' },   // чинится
      { id: 'ok', type: 'income', amount: 50000, date: '2026-10-01', category: 'salary' },
    ],
    debts: [null, { name: 12, balance: 'x', principal: Infinity, dueDay: 99, createdAt: 'вчера' }],
    obligations: [{ amount: -5, dueDay: 0, period: 'quarterly' }, 'мусор'],
    notes: [{ text: '' }, { text: 'Заметка', createdAt: 'x' }],
    goals: [{ name: Infinity, target: Infinity, deadline: '2026-13-45' }],
    incomeSources: [{ amount: NaN, day: 'x' }],
    customCategories: { expense: [{ id: 1 }, { id: 'c1', name: 'Своя' }], income: 'x' },
  };
  store.replace(JSON.parse(JSON.stringify(bad, (k, v) => (typeof v === 'number' && !Number.isFinite(v) ? String(v) : v))));
  store.replace({ ...bad });
  const st = store.get();
  assert.equal(typeof st.settings, 'object');
  assert.equal(st.settings.saveRate, 10);
  assert.deepEqual([st.openingBalance, st.openingSavings], [0, 0]);
  assert.deepEqual(st.transactions.map((t) => [t.type, t.amount]), [['expense', 1500], ['income', 50000]]);
  assert.equal('parentId' in st.transactions[0] || 'forYm' in st.transactions[0], false);
  assert.ok(st.broken.length >= 5, 'неисправимое не выброшено, а отложено');
  assert.deepEqual([st.debts[0].name, st.debts[0].balance, st.debts[0].dueDay], ['12', 0, 31]);   // число в названии — просто текст
  assert.deepEqual([st.obligations[0].amount, st.obligations[0].dueDay, st.obligations[0].period], [0, 1, 'monthly']);
  assert.equal(st.notes.length, 1);
  assert.equal(st.goals[0].name, 'Цель');
  assert.deepEqual(st.customCategories.expense, [{ id: 'c1', name: 'Своя' }]);
  assert.deepEqual(st.customCategories.income, []);
  // все расчёты экранов работают и не дают NaN
  const today = '2026-10-12';
  const out = [S.balance(st, today), S.safeToSpend(st, today).perDay, S.calm(st, today).score, P.roadmap(st, today).map((x) => x.progress), window.FT.goals.plan(st, today).totalMonthly, S.cashflow(st, today).min.value];
  assert.ok(JSON.stringify(out).match(/null|NaN/) === null, JSON.stringify(out));
  store.reset();
});

test('«себе 0%» и запас «на 0 месяцев» не дают деления на ноль', () => {
  const st = empty();
  st.settings.saveRate = 0; st.settings.bufferMonths = 0;
  st.transactions = [tx('income', 50000, '2026-09-05'), tx('expense', 1000, '2026-09-06')];
  st.obligations = [ob('Аренда', 20000, 5)];
  assert.ok(Number.isFinite(S.calm(st, '2026-10-12').score));
  assert.ok(P.roadmap(st, '2026-10-12').every((x) => Number.isFinite(x.progress)));
  store.replace(st);
  assert.equal(store.get().settings.bufferMonths, 1);
  store.reset();
});

test('оборванная запись в хранилище: приложение стартует с нуля, а сырой текст сохраняется рядом, а не затирается', () => {
  const cut = '{"v":1,"transactions":[{"id":"a","type":"income","amount":5000,"date":"2026-10-01"},{"id":"b","ty';
  globalThis.localStorage.setItem('hf:v1', cut);
  store.reload();
  assert.equal(store.get().transactions.length, 0);
  assert.equal(globalThis.localStorage.getItem('hf:v1:broken'), cut);
  store.reset();
});

test('большие объёмы: 30 000 операций, 120 обязательств, 40 целей — расчёт экранов без квадратичных тормозов', () => {
  const st = empty();
  st.settings.monthlyIncome = 150000;
  st.obligations = Array.from({ length: 120 }, (_, i) => ob(`o${i}`, 1000 + i, 1 + (i % 28), { createdAt: '2020-01-01' }));
  st.goals = Array.from({ length: 40 }, (_, i) => ({ id: `g${i}`, name: `g${i}`, type: 'other', target: 50000 + i * 1000, startAmount: 0, deadline: u.addDays('2026-10-12', 30 + i * 20), createdAt: '2025-01-01', status: 'active', doneAt: '', spent: 0 }));
  for (let i = 0; i < 30000; i++) {
    const date = u.addDays('2020-01-01', Math.floor(i / 12));
    st.transactions.push(i % 10 === 0 ? tx('expense', 1000, date, { obligationId: `o${i % 120}` }) : i % 13 === 0 ? tx('save', 500, date, { goalId: `g${i % 40}` }) : tx('expense', 300, date));
  }
  const t0 = Date.now();
  const today = '2026-10-12';
  S.occurrences(st, today); S.safeToSpend(st, today); S.cashflow(st, today); S.insights(st, today); window.FT.goals.plan(st, today); S.calm(st, today);
  const ms = Date.now() - t0;
  assert.ok(ms < 3000, `расчёт занял ${ms} мс — похоже на квадратичную сложность (было ~10 с на «Нагрузке»)`);
});

/* ---------- правки по отзывам первого пользователя ---------- */
test('«до 15-го»: зарплата 15-го получена 12-го — ждём уже аванс 25-го, а не зарплату', () => {
  const st = empty();
  st.openingBalance = 0;
  st.incomeSources = [src('Зарплата', 60000, 15), src('Аванс', 30000, 25)];
  st.transactions = [];
  assert.equal(S.safeToSpend(st, '2026-10-12').until, '2026-10-15');           // пока зарплаты нет — ждём её
  st.transactions = [tx('income', 60000, '2026-10-12')];
  const r = S.safeToSpend(st, '2026-10-12');
  assert.equal(r.until, '2026-10-25');
  assert.equal(r.daysLeft, 13);
  // записана вперёд (дата 15-го) — деньги ещё не пришли, ждём 15-е
  st.transactions = [tx('income', 60000, '2026-10-15')];
  assert.equal(S.safeToSpend(st, '2026-10-12').until, '2026-10-15');
  // получена не вся — ждём
  st.transactions = [tx('income', 20000, '2026-10-12')];
  assert.equal(S.safeToSpend(st, '2026-10-12').until, '2026-10-15');
  // и аванс, и зарплата получены — следующая выплата в следующем месяце
  st.transactions = [tx('income', 60000, '2026-10-12', { sourceId: 'Зарплата' }), tx('income', 30000, '2026-10-13', { sourceId: 'Аванс' })];
  assert.equal(S.safeToSpend(st, '2026-10-13').until, '2026-11-15');
});

test('«безопасно тратить»: считаем от обычных трат, а не от всего баланса', () => {
  const st = empty();
  st.openingBalance = 90000;
  st.settings.payDays = [25];
  st.settings.monthlySpend = 31000;                                            // 1 000 в день при 31 дне
  const r = S.safeToSpend(st, '2026-10-12');                                   // до 25-го — 13 дней
  assert.equal(r.daysLeft, 13);
  assert.equal(r.planPerDay, 1000);
  assert.equal(r.perDay, 1000);                                                // не 6 923 («весь баланс на 13 дней»)
  assert.equal(r.cap, Math.floor(90000 / 13));
  assert.equal(r.living, 13000);
  assert.equal(r.spare, 90000 - 13000);                                        // остаток сверх обычной жизни
  // денег меньше, чем обычно уходит, — предлагаем то, что реально есть
  st.openingBalance = 6500;
  const low = S.safeToSpend(st, '2026-10-12');
  assert.equal(low.perDay, 500);
  assert.ok(low.spare < 0);
  // обычные траты неизвестны — потолок «баланс ÷ дни», как раньше
  delete st.settings.monthlySpend;
  const none = S.safeToSpend(st, '2026-10-12');
  assert.equal(none.planPerDay, 0);
  assert.equal(none.spare, null);
  assert.equal(none.perDay, 500);
});

test('платить можно только тем, что есть на балансе: S.canAfford', () => {
  const st = empty();
  st.openingBalance = 5500;
  assert.deepEqual(S.canAfford(st, 11880, '2026-10-12', '2026-10-12'), { ok: false, avail: 5500, short: 6380 });
  assert.equal(S.canAfford(st, 5500, '2026-10-12', '2026-10-12').ok, true);
  st.openingBalance = -300;
  assert.equal(S.canAfford(st, 100, '2026-10-12', '2026-10-12').short, 100);
  // платёж на будущую дату — с учётом дохода, записанного до этой даты
  st.openingBalance = 5500;
  st.transactions = [tx('income', 50000, '2026-10-20')];
  assert.equal(S.canAfford(st, 11880, '2026-10-20', '2026-10-12').ok, true);
  assert.equal(S.canAfford(st, 11880, '2026-10-12', '2026-10-12').ok, false);
});

test('темп долгов: выбранная сумма доходит до платежей по каждому долгу, лишнее — в первый по очерёдности', () => {
  store.reset();
  store.setOpening({ balance: 100000, savings: 0 });
  store.setSettings({ monthlyIncome: 100000 });
  const a = store.upsertDebt({ name: 'Телефон', category: 'loan', balance: 100000, minPayment: 11880, dueDay: 20, rate: 0 });
  const b = store.upsertDebt({ name: 'Карта', category: 'card', balance: 50000, minPayment: 3000, dueDay: 25, rate: 30 });
  const today = '2026-10-12';
  let st = store.get();
  assert.equal(P.pace(st), 'ark');
  store.setSettings({ debtPace: 'min', debtBudget: 0 });
  st = store.get();
  assert.equal(P.budget(st, today), 14880);
  assert.equal(P.targets(st, today).get(a), 11880);
  store.setSettings({ debtPace: 'own', debtBudget: 20000 });
  st = store.get();
  assert.equal(P.budget(st, today), 20000);
  const t = P.targets(st, today);
  assert.equal(t.get(b), 3000 + 5120);                                         // «Карта» дороже (30%) — она первая в очерёдности
  assert.equal(t.get(a), 11880);
  assert.equal(t.get(a) + t.get(b), 20000);
  // «Ближайший шаг» называет сумму, которую надо внести: цель плана минус уже внесённое в этом месяце
  let next = P.nextStep(st, today);
  assert.equal(next.action.id, b);
  assert.equal(next.action.amount, 8120);
  store.payDebt({ debtId: b, amount: 3000, date: today });
  next = P.nextStep(store.get(), today);
  assert.equal(next.action.amount, 5120);
  // «Нагрузка» и «Ближайшие»: платёж по плану виден, а просрочкой считается только невнесённый минимум
  const occ = S.occurrences(store.get(), today).find((x) => x.kind === 'debt' && x.id === a);
  assert.equal(occ.remaining, 11880);
  assert.equal(occ.targetRemaining, 11880);
  // совсем старые данные (только debtBudget, без debtPace) читаются как «свой» темп
  store.setSettings({ debtPace: undefined, debtBudget: 20000 });
  assert.equal(P.pace(store.get()), 'own');
  store.reset();
});

test('темп долгов: запас в «безопасно тратить» учитывает платёж по плану сверх минимума', () => {
  store.reset();
  store.setOpening({ balance: 40000, savings: 0 });
  store.setSettings({ monthlyIncome: 100000, debtPace: 'own', debtBudget: 15000 });
  store.upsertDebt({ name: 'Телефон', category: 'loan', balance: 100000, minPayment: 11880, dueDay: 20, rate: 0 });
  const today = '2026-10-12';
  const r = S.safeToSpend(store.get(), today);                                 // payDays нет → до конца месяца, платёж 20-го внутри
  assert.equal(r.reserved, 15000);
  store.setSettings({ debtPace: 'min', debtBudget: 0 });
  assert.equal(S.safeToSpend(store.get(), today).reserved, 11880);
  store.reset();
});

/* ---------- две версии: Pro и Mini (T17) ---------- */
test('оценка месяца: обычный остаток по истории и баллы из 100', () => {
  const st = empty();
  st.transactions = [
    tx('income', 100000, '2026-08-05'), tx('expense', 60000, '2026-08-10'),
    tx('income', 100000, '2026-09-05'), tx('expense', 70000, '2026-09-10'),
    tx('income', 80000, '2026-10-05'), tx('expense', 40000, '2026-10-10'),
  ];
  const r = S.monthReview(st, '2026-10-20');
  assert.equal(r.months, 2);
  assert.equal(r.usualSpend, 65000);
  assert.equal(r.usualLeft, 35000);
  assert.equal(r.left, 40000);
  assert.equal(r.score, 100);
  assert.equal(r.zoneLow, 29750);
  assert.equal(r.zoneHigh, 40250);
  assert.equal(r.inZone, true);
  const bare = empty();
  assert.equal(S.monthReview(bare, '2026-10-20').score, null);
});

test('версии: Pro — все разделы, Mini — Главная, Нагрузка, Цели, Планы, Аналитика и Настройки; пока Pro выключен — по умолчанию Mini', () => {
  const M = window.FT.mode;
  assert.equal(M.PRO_ON, false);                                                  // Pro временно выключен (2026-10-20)
  assert.equal(M.id(), 'minimum');                                                // по умолчанию — Mini
  M.set('pro');                                                                    // ?mode=pro для проверок по-прежнему открывает Pro
  ['home', 'load', 'plan', 'goals', 'plans', 'analytics', 'notes', 'settings'].forEach((id) => assert.ok(M.has(id), id));
  M.set('minimum');
  assert.equal(M.label(), 'Mini');
  assert.deepEqual(['home', 'load', 'plan', 'goals', 'plans', 'analytics', 'notes', 'settings'].filter(M.has), ['home', 'load', 'goals', 'plans', 'analytics', 'settings']);
  M.set('что-то другое');
  assert.equal(M.id(), 'minimum');                                                // неизвестное значение — не ломает, а даёт версию по умолчанию
  M.set('pro');                                                                    // дальше тесты ждут Pro (все экраны)
});

test('версии считают одинаково: остаток, долг, накопления и цели не зависят от Mini/Pro', () => {
  const M = window.FT.mode;
  const G = window.FT.goals;
  const today = '2026-10-08';
  store.replace(demo.build(today));
  const numbers = () => {
    const st = store.get();
    return JSON.stringify({
      balance: S.balance(st, today), savings: S.savings(st, today), debt: S.debtTotals(st),
      safe: S.safeToSpend(st, today), goals: G.plan(st, today), wishes: window.FT.wishes.summary(st, today),
    });
  };
  M.set('pro');
  const pro = numbers();
  M.set('minimum');
  assert.equal(numbers(), pro);
  M.set('pro');
  store.reset();
});

test('Mini не теряет данные Pro: заметки, свои категории и настройки плана остаются после работы в Mini', () => {
  const M = window.FT.mode;
  const today = '2026-10-08';
  store.replace(demo.build(today));
  store.addNote({ text: 'Заметка из Pro', tag: 'idea' });
  store.addCustomCategory('expense', 'Хобби');
  store.setSettings({ debtPace: 'min', strategy: 'snowball' });
  const before = JSON.parse(store.exportJSON());

  M.set('minimum');                                                               // человек переключился и пользуется Mini
  store.addExpense({ amount: 500, category: 'food', date: today, note: 'Обед' });
  const after = JSON.parse(store.exportJSON());
  M.set('pro');

  assert.deepEqual(after.notes, before.notes);
  assert.deepEqual(after.customCategories, before.customCategories);
  assert.deepEqual(after.debts, before.debts);
  assert.deepEqual(after.goals, before.goals);
  assert.deepEqual(after.wishes, before.wishes);
  assert.equal(after.settings.debtPace, 'min');
  assert.equal(after.settings.strategy, 'snowball');
  assert.equal(after.transactions.length, before.transactions.length + 1);
  store.reset();
});

test('какую версию открыть: новые — Mini, у кого есть данные — Pro, сохранённый выбор главнее (T18)', () => {
  const { decide } = window.FT.mode;
  const fresh = empty();
  const withData = empty(); withData.transactions = [tx('expense', 100, '2026-10-01')];
  const onboarded = empty(); onboarded.settings.onboarded = true;
  // новый человек открывает бота (index.html = Mini)
  assert.equal(decide(null, null, 'minimum'), 'minimum');
  assert.equal(decide(null, fresh, 'minimum'), 'minimum');
  assert.equal(decide(null, 'не JSON-объект', 'minimum'), 'minimum');
  // у кого уже есть данные — привычная полная версия
  assert.equal(decide(null, withData, 'minimum'), 'pro');
  assert.equal(decide(null, onboarded, 'minimum'), 'pro');
  assert.equal(decide(null, { ...fresh, openingBalance: 5000 }, 'minimum'), 'pro');
  // прямая ссылка на pro.html — тоже выбор
  assert.equal(decide(null, null, 'pro'), 'pro');
  // сохранённый выбор главнее всего — в обе стороны
  assert.equal(decide('minimum', withData, 'pro'), 'minimum');
  assert.equal(decide('pro', null, 'minimum'), 'pro');
  assert.equal(decide('мусор', null, 'minimum'), 'minimum');
  // функция самодостаточная: сборка вставляет её текст в страницу — она должна работать и «сама по себе»
  const copy = new Function(`return (${decide.toString()})`)();
  assert.equal(copy(null, withData, 'minimum'), 'pro');
});

test('переключатель версии: адрес другой версии сохраняет раздел, параметры Telegram и режим проверок (T19)', () => {
  const { urlFor, LIST } = window.FT.mode;
  assert.deepEqual(LIST.map((m) => m.label), window.FT.mode.PRO_ON ? ['Mini', 'Pro'] : ['Mini']);   // Pro выключен — в переключателе одна версия (его не видно)
  // собранный сайт: две страницы
  assert.equal(urlFor('pro', 'load', '', true), 'pro.html#/load');
  assert.equal(urlFor('minimum', 'goals', '', true), 'index.html#/goals');
  assert.equal(urlFor('minimum', 'plan', '', true), 'index.html#/home');           // Плана в Mini нет → Главная
  assert.equal(urlFor('minimum', 'analytics', '', true), 'index.html#/analytics');
  assert.equal(urlFor('pro', 'settings', '', true), 'pro.html#/settings');
  assert.equal(urlFor('pro', 'home', '?tgWebAppStartParam=abc', true), 'pro.html?tgWebAppStartParam=abc#/home');
  assert.equal(urlFor('pro', 'home', '?mode=minimum', true), 'pro.html?mode=pro#/home');   // проверки: ?mode= переносится
  // разработка без сборки: одна страница, версия — в ?mode=
  assert.equal(urlFor('pro', 'load', '', false), 'index.html?mode=pro#/load');
  assert.equal(urlFor('minimum', 'notes', '?mode=pro', false), 'index.html?mode=minimum#/home');
});

/* ===================================================================================================
   Планы — ближайшие покупки (js/plans.js, действия в js/store.js)
   =================================================================================================== */
{
  const PL = () => window.FT.plans;
  const now = () => u.today();
  const curYm = () => u.ym(now());
  const fresh = (extra = {}) => { store.replace({ settings: { onboarded: true }, openingBalance: 50000, ...extra }); };
  const plan = (data) => store.upsertPlan(data);
  const byId = (id) => store.get().plans.find((p) => p.id === id);

  test('планы: старые данные без планов читаются, поля по умолчанию на месте', () => {
    store.replace({ transactions: [], goals: [] });                                // копия до появления «Планов»
    const st = store.get();
    assert.deepEqual(st.plans, []);
    assert.equal(st.settings.plansBudget, 0);
    assert.ok(Array.isArray(st.customCategories.plan));
    assert.equal(PL().summary(st, now()).count, 0);
  });

  test('планы: испорченные записи чинятся, а не роняют приложение', () => {
    store.replace({ plans: [
      { id: 'a', name: '  Протеин  ', price: '2000', category: 'p_sport', month: '2026-13', status: 'plan' },
      { id: 'b', name: '', price: -500, month: 'мусор', important: 'да' },
      null, 'oops', 42, [],
      { id: 'c', name: 'Пальто', price: 15000, status: 'bought', doneAt: 'вчера', spent: 'x', txId: 7 },
      { id: 'd', name: 'Носки', price: 500, status: 'plan', doneAt: '2026-10-01', spent: 500, txId: 'zzz' },
    ] });
    const ps = store.get().plans;
    assert.equal(ps.length, 4);
    const [a, b, c, d] = ps;
    assert.equal(a.name, 'Протеин'); assert.equal(a.price, 2000); assert.equal(a.month, '');
    assert.equal(b.name, 'Покупка'); assert.equal(b.price, 0); assert.equal(b.category, 'p_other'); assert.equal(b.important, false);
    assert.equal(c.status, 'bought'); assert.equal(c.doneAt, ''); assert.equal(c.spent, 0); assert.equal(c.txId, '7');
    // у «не купленного» не бывает даты покупки, потраченного и связи с расходом
    assert.equal(d.doneAt, ''); assert.equal(d.spent, 0); assert.equal(d.txId, '');
  });

  test('планы: подбор категории по названию (примеры владельца)', () => {
    assert.equal(PL().guessCategory('Футболка и шорты в зал'), 'p_sport');
    assert.equal(PL().guessCategory('Протеин'), 'p_sport');
    assert.equal(PL().guessCategory('Зимняя обувь из кожи'), 'p_clothes');
    assert.equal(PL().guessCategory('Пальто'), 'p_clothes');
    assert.equal(PL().guessCategory('Наушники'), 'p_tech');
    assert.equal(PL().guessCategory('Залог за квартиру'), '');                    // «зал» — только отдельным словом
    assert.equal(PL().guessCategory(''), '');
    assert.equal(PL().expenseCategory('p_clothes'), 'clothes');
    assert.equal(PL().expenseCategory('c_свой'), 'other');                       // своя категория → «Прочее»
  });

  test('планы: добавление и правка — имя обрезается, цена не отрицательная, срок только ГГГГ-ММ', () => {
    fresh();
    const id = plan({ name: '   Протеин   ', price: -10, category: 'p_sport', month: 'завтра', important: 1 });
    let p = byId(id);
    assert.equal(p.name, 'Протеин'); assert.equal(p.price, 0); assert.equal(p.month, ''); assert.equal(p.important, true);
    assert.equal(p.status, 'plan'); assert.equal(p.createdAt, now());
    store.upsertPlan({ id, name: 'Протеин 2 кг', price: 2000, category: 'p_sport', month: curYm() });
    p = byId(id);
    assert.equal(store.get().plans.length, 1);                                     // правка не создаёт копию
    assert.equal(p.name, 'Протеин 2 кг'); assert.equal(p.price, 2000); assert.equal(p.month, curYm());
    assert.equal(p.createdAt, now());                                              // дата добавления не меняется
  });

  test('планы: очередь — ближний срок раньше, опоздавшие как «этот месяц», без срока в конце, важные первыми', () => {
    fresh();
    const cur = curYm();
    const late = plan({ name: 'Опоздал', price: 100, month: u.addMonths(cur, -2) });
    const none = plan({ name: 'Без срока', price: 100 });
    const next = plan({ name: 'След', price: 100, month: u.addMonths(cur, 1) });
    const nowA = plan({ name: 'Этот А', price: 100, month: cur });
    const nowImp = plan({ name: 'Этот важный', price: 100, month: cur, important: true });
    const order = PL().ordered(store.get(), now()).map((p) => p.id);
    assert.equal(order[0], nowImp);                                                // важный — первым в своём месяце
    assert.deepEqual(new Set(order.slice(1, 3)), new Set([late, nowA]));           // опоздавший — вместе с «этим месяцем»
    assert.equal(order[3], next);
    assert.equal(order[4], none);
    assert.equal(PL().when(byId(late), now()).key, 'now');
    assert.ok(PL().when(byId(late), now()).late);
    assert.equal(PL().when(byId(none), now()).key, 'none');
    assert.equal(PL().when(byId(next), now()).key, 'next');
  });

  test('планы: «влезает сейчас» — по очереди, дорогая покупка не загораживает дешёвые', () => {
    fresh({ settings: { onboarded: true, plansBudget: 10000 } });
    const cur = curYm();
    const coat = plan({ name: 'Пальто', price: 15000, month: cur, important: true });
    const prot = plan({ name: 'Протеин', price: 2000, month: cur });
    const gym = plan({ name: 'Футболка и шорты', price: 4000, month: u.addMonths(cur, 1) });
    const shoes = plan({ name: 'Обувь', price: 10000 });
    const free = plan({ name: 'Без цены', price: 0 });
    const f = PL().fit(store.get(), now());
    assert.equal(f.budget.manual, true);
    assert.equal(f.budget.left, 10000);
    assert.equal(f.status[coat], 'later');                                         // 15 000 > 10 000
    assert.equal(f.status[prot], 'fits');
    assert.equal(f.status[gym], 'fits');
    assert.equal(f.status[shoes], 'later');                                        // осталось 4 000
    assert.equal(f.status[free], 'noprice');
    assert.equal(f.fitSum, 6000); assert.equal(f.fitCount, 2); assert.equal(f.rest, 4000);
    assert.equal(f.total, 31000); assert.equal(f.short, 21000);
  });

  test('планы: свой бюджет на месяц уменьшается от покупок этого месяца, прошлый месяц не считается', () => {
    fresh({ settings: { onboarded: true, plansBudget: 20000 } });
    const a = plan({ name: 'Футболка', price: 4000 });
    store.buyPlan({ planId: a });
    const old = plan({ name: 'Старое', price: 3000 });
    store.buyPlan({ planId: old, date: u.addDays(`${curYm()}-01`, -1) });          // куплено в прошлом месяце
    const b = PL().budget(store.get(), now());
    assert.equal(b.spent, 4000);
    assert.equal(b.left, 16000);
    store.setSettings({ plansBudget: 3000 });
    assert.equal(PL().budget(store.get(), now()).left, 0);                         // перерасход — не минус, а ноль
  });

  test('планы: бюджет по умолчанию — «остаётся сверх обычной жизни», как на Главной', () => {
    store.replace(demo.build(now()));
    const st = store.get();
    const s = S.safeToSpend(st, now());
    const b = PL().budget(st, now());
    assert.equal(b.manual, false);
    assert.equal(b.left, Math.max(0, s.spare != null ? s.spare : s.free));
    assert.equal(b.basis, s.spare != null ? 'spare' : 'free');
  });

  test('планы: «Куплено» записывает расход в нужную категорию, баланс уменьшается ровно на сумму', () => {
    fresh();
    const id = plan({ name: 'Зимняя обувь', price: 10000, category: 'p_clothes' });
    const before = S.balance(store.get(), now());
    const txId = store.buyPlan({ planId: id, amount: 9500 });
    const st = store.get();
    const t = st.transactions.find((x) => x.id === txId);
    assert.ok(t);
    assert.equal(t.type, 'expense'); assert.equal(t.amount, 9500); assert.equal(t.category, 'clothes'); assert.equal(t.planId, id); assert.equal(t.note, 'Зимняя обувь');
    assert.equal(S.balance(st, now()), before - 9500);
    const p = byId(id);
    assert.equal(p.status, 'bought'); assert.equal(p.spent, 9500); assert.equal(p.txId, txId); assert.equal(p.doneAt, now());
    // повторное «Куплено» ничего не добавляет
    assert.equal(store.buyPlan({ planId: id, amount: 9500 }), '');
    assert.equal(store.get().transactions.filter((x) => x.planId === id).length, 1);
  });

  test('планы: «Куплено» без записи расхода (уже записали сами) — баланс не трогаем', () => {
    fresh();
    const id = plan({ name: 'Протеин', price: 2000 });
    const before = S.balance(store.get(), now());
    assert.equal(store.buyPlan({ planId: id, spend: false }), '');
    assert.equal(S.balance(store.get(), now()), before);
    assert.equal(byId(id).status, 'bought'); assert.equal(byId(id).spent, 2000); assert.equal(byId(id).txId, '');
  });

  test('планы: «Вернуть в планы» убирает записанный расход — деньги не «уходят» дважды', () => {
    fresh();
    const id = plan({ name: 'Пальто', price: 15000 });
    const before = S.balance(store.get(), now());
    store.buyPlan({ planId: id });
    store.reopenPlan(id);
    const st = store.get();
    assert.equal(S.balance(st, now()), before);
    assert.equal(st.transactions.filter((x) => x.planId === id).length, 0);
    assert.equal(byId(id).status, 'plan'); assert.equal(byId(id).spent, 0); assert.equal(byId(id).txId, '');
  });

  test('планы: удалили расход в истории — покупка снова в планах; правка суммы расхода меняет «потрачено»', () => {
    fresh();
    const id = plan({ name: 'Футболка', price: 4000 });
    const txId = store.buyPlan({ planId: id });
    store.updateTx(txId, { amount: 3700 });
    assert.equal(byId(id).spent, 3700);
    store.deleteTx(txId);
    assert.equal(byId(id).status, 'plan');
    assert.equal(byId(id).txId, '');
  });

  test('планы: удаление плана оставляет реальный расход в истории, но без связи', () => {
    fresh();
    const id = plan({ name: 'Протеин', price: 2000 });
    const txId = store.buyPlan({ planId: id });
    const bal = S.balance(store.get(), now());
    store.deletePlan(id);
    const st = store.get();
    assert.equal(st.plans.length, 0);
    const t = st.transactions.find((x) => x.id === txId);
    assert.ok(t); assert.equal(t.planId, undefined);
    assert.equal(S.balance(st, now()), bal);
  });

  test('планы: сводка — сумма, «в этом месяце» (с опоздавшими), куплено в этом месяце', () => {
    fresh({ settings: { onboarded: true, plansBudget: 100000 } });
    const cur = curYm();
    plan({ name: 'А', price: 1000, month: cur });
    plan({ name: 'Б', price: 2000, month: u.addMonths(cur, -1) });
    plan({ name: 'В', price: 4000, month: u.addMonths(cur, 1) });
    plan({ name: 'Г', price: 0 });
    const d = plan({ name: 'Д', price: 500 });
    store.buyPlan({ planId: d, amount: 450 });
    const sm = PL().summary(store.get(), now());
    assert.equal(sm.count, 4); assert.equal(sm.total, 7000); assert.equal(sm.unpriced, 1);
    assert.equal(sm.nowCount, 2); assert.equal(sm.nowTotal, 3000);
    assert.equal(sm.boughtCount, 1); assert.equal(sm.boughtSum, 450);
    const groups = PL().groups(store.get(), now());
    assert.equal(groups.reduce((n, g) => n + g.items.length, 0), 4);
  });

  test('планы: переживают копию данных (сохранить → загрузить) и «Отменить»', () => {
    fresh();
    const id = plan({ name: 'Пальто', price: 15000, category: 'p_clothes', month: curYm(), important: true });
    store.addCustomCategory('plan', 'Зал');
    const json = store.exportJSON();
    store.reset();
    store.replace(JSON.parse(json));
    const p = byId(id);
    assert.equal(p.name, 'Пальто'); assert.equal(p.important, true); assert.equal(p.month, curYm());
    assert.ok(window.FT.cats.list('plan', store.get()).some((c) => c.name === 'Зал'));
    const snap = store.snapshot();
    store.deletePlan(id);
    store.restore(snap);
    assert.ok(byId(id));
  });

  test('планы: 3000 случайных действий — связи «план ↔ расход» всегда целые, баланс сходится', () => {
    let seed = 20261020;
    const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    const pick = (a) => a[Math.floor(rnd() * a.length)];
    fresh({ settings: { onboarded: true, plansBudget: 25000 } });
    const cur = curYm();
    let expectSpent = 0;   // сумма расходов, записанных по планам и не удалённых
    for (let i = 0; i < 3000; i++) {
      const st = store.get();
      const active = st.plans.filter((p) => p.status === 'plan');
      const bought = st.plans.filter((p) => p.status === 'bought');
      const r = rnd();
      if (r < 0.3 || !st.plans.length) plan({ name: `П${i}`, price: Math.round(rnd() * 20000), category: pick(['p_sport', 'p_clothes', 'p_home', 'c_x']), month: pick(['', cur, u.addMonths(cur, 1), u.addMonths(cur, -1)]), important: rnd() < 0.2 });
      else if (r < 0.5 && active.length) { const p = pick(active); const spend = rnd() < 0.85; const amt = Math.round(p.price * (0.8 + rnd() * 0.4)); store.buyPlan({ planId: p.id, amount: amt, spend }); if (spend && amt > 0) expectSpent += amt; }
      else if (r < 0.6 && bought.length) { const p = pick(bought); const t = st.transactions.find((x) => x.id === p.txId); if (t) expectSpent -= t.amount; store.reopenPlan(p.id); }
      else if (r < 0.68 && bought.length) { const p = pick(bought); if (p.txId) { const t = st.transactions.find((x) => x.id === p.txId); expectSpent -= t.amount; store.deleteTx(p.txId); } }
      else if (r < 0.75 && bought.length) { const p = pick(bought); if (p.txId) { const t = st.transactions.find((x) => x.id === p.txId); const amt = Math.round(t.amount * (0.5 + rnd())); expectSpent += Math.max(0, amt) - t.amount; store.updateTx(p.txId, { amount: amt }); } }
      else if (r < 0.82) { const p = pick(st.plans); store.deletePlan(p.id); }
      else if (r < 0.9 && active.length) { const p = pick(active); store.upsertPlan({ ...p, price: Math.round(rnd() * 20000), month: pick(['', cur, u.addMonths(cur, 2)]) }); }
      else if (active.length) store.togglePlanImportant(pick(active).id);

      // инварианты — после каждого шага
      const s2 = store.get();
      const txById = new Map(s2.transactions.map((t) => [t.id, t]));
      for (const p of s2.plans) {
        if (p.status === 'plan') { assert.equal(p.txId, '', `шаг ${i}: у плана нет расхода`); assert.equal(p.spent, 0); assert.equal(p.doneAt, ''); }
        if (p.status === 'bought' && p.txId) {
          const t = txById.get(p.txId);
          assert.ok(t, `шаг ${i}: расход купленного плана на месте`);
          assert.equal(t.planId, p.id); assert.equal(t.amount, p.spent, `шаг ${i}: «потрачено» = сумма расхода`);
        }
      }
      for (const t of s2.transactions) {
        if (!t.planId) continue;
        const p = s2.plans.find((x) => x.id === t.planId);
        assert.ok(p && p.status === 'bought' && p.txId === t.id, `шаг ${i}: у расхода с планом — купленный план с этой ссылкой`);
      }
      assert.equal(S.balance(s2, now()), u.round2(50000 - expectSpent), `шаг ${i}: баланс = старт − расходы по планам`);
      const f = PL().fit(s2, now());
      assert.ok(f.fitSum <= f.budget.left + 0.01, `шаг ${i}: в «влезает» не больше бюджета`);
      assert.ok(f.rest >= 0 && f.budget.left >= 0);
    }
  });
}

/* ---------- переименование: данные из прежних ключей (arkad:*) читаются и копируются под новое имя ---------- */
test('старые данные (arkad:v1) читаются после переименования: копируются в hf:v1, старая запись остаётся', () => {
  const old = JSON.stringify({ v: 1, settings: { userName: 'Из старого', currency: 'RUB' }, transactions: [{ id: 'o1', type: 'income', amount: 777, date: '2026-10-01', category: 'salary' }] });
  const clean = (() => { const d = {}; return { getItem: (k) => d[k] ?? null, setItem: (k, v) => { d[k] = String(v); } }; })();
  const real = globalThis.localStorage;
  globalThis.localStorage = clean;
  try {
    clean.setItem('arkad:v1', old);
    store.reload();
    assert.equal(store.get().settings.userName, 'Из старого');
    assert.equal(store.get().transactions.length, 1);
    assert.equal(clean.getItem('hf:v1'), old);        // скопировано под новое имя
    assert.equal(clean.getItem('arkad:v1'), old);     // старая запись не тронута
    // дальше живём на новом ключе: сохранение пишет в hf:v1, а не в arkad:v1
    store.setSettings({ userName: 'Новое имя' });
    store.flush();
    assert.equal(JSON.parse(clean.getItem('hf:v1')).settings.userName, 'Новое имя');
    assert.equal(JSON.parse(clean.getItem('arkad:v1')).settings.userName, 'Из старого');
  } finally { globalThis.localStorage = real; store.reload(); store.reset(); }
});

test('если есть и новый, и старый ключ — берётся новый (hf:v1)', () => {
  const clean = (() => { const d = {}; return { getItem: (k) => d[k] ?? null, setItem: (k, v) => { d[k] = String(v); } }; })();
  const real = globalThis.localStorage;
  globalThis.localStorage = clean;
  try {
    clean.setItem('arkad:v1', JSON.stringify({ v: 1, settings: { userName: 'Старое' } }));
    clean.setItem('hf:v1', JSON.stringify({ v: 1, settings: { userName: 'Новое' } }));
    store.reload();
    assert.equal(store.get().settings.userName, 'Новое');
  } finally { globalThis.localStorage = real; store.reload(); store.reset(); }
});

test('имя в шапке латиницей: кириллица транслитерируется, латиница — как есть', () => {
  assert.equal(u.latin('Исса Гераев'), 'Issa Geraev');
  assert.equal(u.latin('Юлия Щербакова'), 'Yuliya Shcherbakova');
  assert.equal(u.latin('Ёжик'), 'Yozhik');
  assert.equal(u.latin('Anna Smith'), 'Anna Smith');
  assert.equal(u.latin(''), '');
});

test('старые настройки без фамилии читаются: lastName — пустая строка', () => {
  store.replace({ v: 1, settings: { userName: 'Аня' } });
  assert.equal(store.get().settings.lastName, '');
  assert.equal(store.get().settings.userName, 'Аня');
  store.reset();
});
