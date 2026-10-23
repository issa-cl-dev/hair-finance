/* ==========================================================================
   Hair Finance — формы (шторки): доход, расход, накопления, долги, обязательства,
   детали операции, первый запуск.
   ========================================================================== */
(function (FT) {
  'use strict';

  const { esc, money, parseAmount, today, round2 } = FT.u;
  const { store, ui, cats, sel: S } = FT;
  const f = ui.f;
  const st = () => store.get();
  const icon = FT.icon;
  /** Хвост тоста для операции «заранее»: « · в баланс — 25 октября». */
  const plannedTail = (date) => (date && date > today() ? ` · в баланс — ${FT.u.fmtDay(date)}` : '');

  const readAmount = (form, values, name = 'amount', { min = 0.01, allowEmpty = false, allowNegative = false } = {}) => {
    const raw = values[name];
    if (allowEmpty && (raw == null || String(raw).trim() === '')) return 0;
    const n = parseAmount(raw);
    if (Number.isNaN(n)) return ui.fail(form, name, String(raw == null ? '' : raw).trim() === '' ? 'Введите число, например 1 500' : FT.u.AMOUNT_TYPO);
    if (!allowNegative && n < 0) return ui.fail(form, name, 'Сумма не может быть отрицательной');
    if (!allowNegative && n < min && !(allowEmpty && n === 0)) return ui.fail(form, name, 'Сумма должна быть больше нуля');
    if (Math.abs(n) > FT.u.MAX_AMOUNT) return ui.fail(form, name, 'Слишком большая сумма — проверьте, нет ли лишних цифр');
    return n;
  };

  const forms = {};

  /* ---------- быстрые действия ---------- */
  forms.quickAdd = () => {
    const hasGoals = st().goals.some((g) => g.status === 'active');
    const tile = (act, ic, title, sub, tone) => `<button type="button" class="quick quick--${tone}" data-action="${act}"><span class="quick__icon">${icon(ic)}</span><b>${title}</b><span>${sub}</span></button>`;
    ui.sheet.open({
      title: 'Что добавить?',
      body: `<div class="quick-grid">
        ${tile('qa-income', 'arrow-in', 'Доход', 'Зарплата, подработка', 'pos')}
        ${tile('qa-expense', 'arrow-out', 'Расход', 'Покупка, платёж', 'ink')}
        ${tile('qa-save', 'gem', 'Отложить', 'Заплатить себе первым', 'lime')}
        ${tile('qa-paydebt', 'card', 'Погасить долг', 'Внести платёж', 'warn')}
        ${tile('qa-debt', 'plus', 'Новый долг', 'Кредит, карта, должен другу', 'dim')}
        ${tile('qa-ob', 'repeat', 'Обязательство', 'Аренда, связь, подписка', 'dim')}
        ${tile('qa-goal', 'flag', 'Новая цель', 'iPad, поездка, ремонт', 'slate')}
        ${hasGoals ? tile('qa-goal-add', 'target', 'Взнос в цель', 'Отложить на мечту', 'slate') : ''}
        ${FT.mode.has('plans') ? tile('qa-plan', 'list', 'План покупки', 'Футболка, протеин, пальто', 'slate') : ''}
        ${tile('qa-wish', 'gift', 'Новая хотелка', 'Список желаний и награды', 'slate')}
      </div>`,
    });
  };

  /* ---------- доход ---------- */
  forms.income = (edit, preset = {}) => {
    const s = st().settings;
    const t = edit ? st().transactions.find((x) => x.id === edit) : null;
    const rate = s.saveRate;
    ui.sheet.open({
      title: t ? 'Изменить доход' : 'Новый доход',
      body: `<form class="form">
        ${f.amount({ value: t ? String(t.amount) : (preset.amount ? String(preset.amount) : '') })}
        ${f.chips({ name: 'category', label: 'Откуда', items: cats.list('income', st()), value: t ? t.category : 'salary', kind: 'income' })}
        ${f.date({ value: t ? t.date : preset.date })}
        ${f.text({ name: 'note', label: 'Заметка', placeholder: 'Необязательно', value: t ? t.note : (preset.note || '') })}
        ${t ? '' : `<div class="well">${f.switch({ name: 'autosave', title: `Заплатить себе первым: ${rate}%`, text: 'Отложить часть дохода сразу — до всех трат', checked: s.autoSave })}<p class="faint" style="margin-top:8px;font-size:13px" data-save-hint></p></div>`}
      </form>`,
      submit: { label: t ? 'Сохранить' : 'Добавить доход', onSubmit: (v, form) => {
        const amount = readAmount(form, v);
        if (amount === false) return false;
        const category = ui.resolveCategory('income', v);
        if (!category) return ui.fail(form, 'newCategory', 'Введите название категории');
        if (t) { store.updateTx(t.id, { amount, category, date: v.date, note: v.note }); ui.toast('Доход обновлён'); return true; }
        const saveAmount = v.autosave ? round2(amount * rate / 100) : 0;
        store.addIncome({ amount, category, date: v.date, note: v.note, saveAmount, sourceId: preset.sourceId });
        store.setSettings({ autoSave: !!v.autosave });
        ui.toast((saveAmount ? `+${money(amount, { decimals: 0 })}. В накопления — ${money(saveAmount, { decimals: 0 })}` : `Доход добавлен: ${money(amount, { decimals: 0 })}`) + plannedTail(v.date));
        return true;
      } },
      onMount: (root, form) => {
        const hint = root.querySelector('[data-save-hint]');
        if (!hint) return;
        const upd = () => {
          const a = parseAmount(form.elements.amount.value);
          hint.textContent = !Number.isNaN(a) && a > 0 ? `Себе: ${money(a * rate / 100, { decimals: 0 })}. Останется на балансе: ${money(a - a * rate / 100, { decimals: 0 })}.` : '';
        };
        form.elements.amount.addEventListener('input', upd);
        upd();
      },
    });
  };

  /* ---------- расход ---------- */
  forms.expense = (edit) => {
    const t = edit ? st().transactions.find((x) => x.id === edit) : null;
    ui.sheet.open({
      title: t ? 'Изменить расход' : 'Новый расход',
      body: `<form class="form">
        ${f.amount({ value: t ? String(t.amount) : '' })}
        ${t ? '' : '<p class="field__note field__note--warn" data-over-note role="status" hidden></p>'}
        ${f.chips({ name: 'category', label: 'Категория', items: cats.list('expense', st()), value: t ? t.category : 'food', kind: 'expense' })}
        ${f.date({ value: t && t.date })}
        ${f.text({ name: 'note', label: 'Заметка', placeholder: 'Например, «Пятёрочка»', value: t ? t.note : '' })}
      </form>`,
      /* Расход больше баланса не запрещаем (бывает карта, наличные не записаны) — только подсказываем: возможно, не записан доход. */
      onMount: (root, form) => {
        const note = form && root.querySelector('[data-over-note]');
        if (!note) return;
        const sync = () => {
          const r = S.canAfford(st(), parseAmount(form.elements.amount.value), form.elements.date.value, today());
          note.hidden = r.ok || !(parseAmount(form.elements.amount.value) > 0);
          note.textContent = note.hidden ? '' : `На балансе ${money(Math.max(0, r.avail), { decimals: 0 })} — расход больше. Если доход уже пришёл, сначала запишите его, иначе баланс уйдёт в минус.`;
        };
        form.addEventListener('input', sync);
        form.addEventListener('change', sync);
      },
      submit: { label: t ? 'Сохранить' : 'Добавить расход', onSubmit: (v, form) => {
        const amount = readAmount(form, v);
        if (amount === false) return false;
        const category = ui.resolveCategory('expense', v);
        if (!category) return ui.fail(form, 'newCategory', 'Введите название категории');
        if (t) { store.updateTx(t.id, { amount, category, date: v.date, note: v.note }); ui.toast('Расход обновлён'); return true; }
        store.addExpense({ amount, category, date: v.date, note: v.note });
        ui.toast(`Расход добавлен: ${money(amount, { decimals: 0 })}${plannedTail(v.date)}`);
        return true;
      } },
    });
  };

  /* ---------- накопления ---------- */
  forms.saving = (opts = {}) => {
    const now = today();
    const bab = S.babylon(st(), now.slice(0, 7), now);
    const gap = Math.max(0, round2(bab.target.save - bab.actual.save));
    const savings = S.savings(st());
    const freeSav = FT.goals.freeSavings(st());
    const withMoney = st().goals.filter((g) => g.status === 'active' && FT.goals.saved(st(), g) > 0)
      .sort((a, b) => (a.deadline < b.deadline ? 1 : a.deadline > b.deadline ? -1 : 0));   // по умолчанию — самый дальний срок
    ui.sheet.open({
      title: 'Накопления',
      body: `<form class="form">
        ${f.segmented({ name: 'dir', value: opts.dir || 'in', items: [{ value: 'in', label: 'Отложить' }, { value: 'out', label: 'Снять' }] })}
        ${f.amount({ value: opts.amount ? String(opts.amount) : '' })}
        ${gap > 0 ? `<button type="button" class="btn btn--sm btn--lime" data-action="fill-gap" data-amount="${gap}" data-show-when="dir=in">${icon('gem')}По правилу Аркада: ${esc(money(gap, { decimals: 0 }))}</button>` : ''}
        ${withMoney.length ? `<div data-from-goal hidden>${f.select({ name: 'fromGoal', label: 'Недостающее взять из цели', value: withMoney[0].id, options: withMoney.map((g) => ({ value: g.id, label: `${g.name} — на цели ${money(FT.goals.saved(st(), g), { decimals: 0 })}` })) })}</div>` : ''}
        ${f.date({})}
        ${f.text({ name: 'note', label: 'Заметка', placeholder: 'Необязательно' })}
        <p class="faint" style="font-size:13px">Сейчас в накоплениях: ${esc(money(savings, { decimals: 0 }))}${savings - freeSav > 0.5 ? `, из них свободно (не на целях): ${esc(money(freeSav, { decimals: 0 }))}` : ''}. На балансе: ${esc(money(S.balance(st()), { decimals: 0 }))}.</p>
      </form>`,
      submit: { label: 'Сохранить', onSubmit: (v, form) => {
        const amount = readAmount(form, v);
        if (amount === false) return false;
        if (v.dir === 'out' && amount > savings + 0.005) return ui.fail(form, 'amount', `В накоплениях только ${money(savings, { decimals: 0 })}`);
        if (v.dir === 'out' && v.date > today()) return ui.fail(form, 'date', 'Снять можно сегодняшним или прошедшим числом');
        store.addSaving({ dir: v.dir, amount, date: v.date, note: v.note, fromGoal: v.fromGoal });
        const fromGoals = v.dir === 'out' ? round2(amount - freeSav) : 0;
        ui.toast(v.dir === 'out' ? `Снято из накоплений: ${money(amount, { decimals: 0 })}${fromGoals > 0.5 ? `, из них с целей — ${money(fromGoals, { decimals: 0 })}` : ''}` : `Отложено: ${money(amount, { decimals: 0 })}. Так держать`);
        return true;
      } },
      onMount: (root, form) => {
        const box = form && root.querySelector('[data-from-goal]');
        if (!box) return;
        // «Снять» больше свободного — спросить, из какой цели взять недостающее
        const sync = () => { box.hidden = !(form.elements.dir.value === 'out' && (parseAmount(form.elements.amount.value) || 0) > freeSav + 0.005); };
        form.addEventListener('input', sync);
        form.addEventListener('change', sync);
        sync();
      },
    });
  };
  ui.on('fill-gap', (el) => {
    const inp = document.querySelector('#f-amount');
    if (inp) { inp.value = el.dataset.amount; inp.dispatchEvent(new Event('input', { bubbles: true })); }
  });

  /* ---------- платёж по долгу ---------- */
  /** ym — за какой месяц платёж (из строки «Ближайших»); учитываем только для просроченного прошлого месяца. */
  const pastYm = (ym) => (ym && ym < today().slice(0, 7) ? ym : undefined);
  /** Сколько предложить внести по долгу: просроченный месяц — его остаток; иначе то, что осталось по выбранному темпу
      (не меньше обязательного), а если всё уже внесено — минимальный платёж. Пользователь может поменять сумму. */
  const suggestDebt = (debt, forYm, given) => {
    const now = today();
    const occ = S.occurrences(st(), now).find((x) => x.kind === 'debt' && x.id === debt.id && !x.paid && (!forYm || x.ym === forYm));
    let sum = given > 0 ? given : forYm ? (occ ? occ.remaining : 0) : Math.max(occ ? occ.remaining : 0, FT.plan.dueNow(st(), now, debt.id));
    if (!(sum > 0)) sum = Math.min(debt.minPayment, debt.balance);
    return { amount: round2(Math.min(sum, debt.balance)), plan: !forYm && sum > (occ ? occ.remaining : Math.min(debt.minPayment, debt.balance)) + 0.5 };
  };
  /** Текст «не хватает денег» для платежа; пусто, если хватает. */
  const shortText = (amount, date) => {
    const r = S.canAfford(st(), amount, date, today());
    if (r.ok || !(amount > 0)) return '';
    return r.avail > 0
      ? `На балансе ${money(r.avail, { decimals: 0 })} — не хватает ${money(r.short, { decimals: 0 })}. Сначала запишите доход, с которого платите, или внесите сумму поменьше.`
      : 'На балансе нет свободных денег. Сначала запишите доход, с которого платите (зарплату, аванс) — тогда платёж пройдёт.';
  };
  forms.payDebt = (debtId, ym, given) => {
    const debts = S.activeDebts(st());
    if (!debts.length) { ui.toast('Активных долгов нет — это отличная новость'); return; }
    const d = debts.find((x) => x.id === debtId) || debts[0];
    const forYm = pastYm(ym);
    const sg = suggestDebt(d, forYm, given);
    ui.sheet.open({
      title: forYm ? `Платёж по долгу за ${FT.u.monthOnly(forYm).toLowerCase()}` : 'Платёж по долгу',
      body: `<form class="form">
        ${f.select({ name: 'debtId', label: 'Какой долг', value: d.id, options: debts.map((x) => ({ value: x.id, label: `${x.name} — остаток ${money(x.balance, { decimals: 0 })}` })) })}
        ${f.amount({ value: sg.amount ? String(sg.amount) : '', hint: sg.plan ? 'по вашему плану — можно изменить' : 'минимальный платёж подставлен' })}
        <button type="button" class="link-btn link-btn--sm" data-full-pay style="justify-self:start;margin-top:-12px"></button>
        <p class="field__note field__note--warn" data-over-note role="status" hidden></p>
        ${f.date({})}
        ${f.text({ name: 'note', label: 'Заметка', placeholder: 'Необязательно' })}
      </form>`,
      submit: { label: 'Внести платёж', onSubmit: (v, form) => {
        const amount = readAmount(form, v);
        if (amount === false) return false;
        const lack = shortText(amount, v.date);
        if (lack) return ui.fail(form, 'amount', lack);
        const debt = st().debts.find((x) => x.id === v.debtId);
        const before = debt.balance;   // debt — живой объект состояния: после payDebt в нём уже новый остаток
        store.payDebt({ debtId: v.debtId, amount, date: v.date, note: v.note, forYm: v.debtId === d.id ? forYm : undefined });
        const left = Math.max(0, round2(before - amount));
        const over = round2(amount - before);
        ui.toast(over > 0.005
          ? `«${debt.name}» закрыт. Сверх остатка записано ${money(over, { decimals: 0 })} — проценты или комиссия`
          : left === 0 ? `«${debt.name}» закрыт. Это настоящая победа` : `Платёж принят. Остаток по «${debt.name}»: ${money(left, { decimals: 0 })}`, over > 0.005 ? { ms: 6000 } : undefined);
        return true;
      },
      },
      onMount: (root, form) => {
        const note = form && root.querySelector('[data-over-note]');
        const full = form && root.querySelector('[data-full-pay]');
        if (!note) return;
        let dirty = false;   // сумму уже правили руками — при смене долга её не трогаем
        const curDebt = () => st().debts.find((x) => x.id === form.elements.debtId.value);
        const setAmount = (n) => { const inp = form.elements.amount; inp.value = n > 0 ? String(n) : ''; inp.dispatchEvent(new Event('input', { bubbles: true })); };
        /* Сумма больше остатка выбранного долга — не запрещаем (бывают проценты и комиссия), но говорим об этом сразу.
           Денег на балансе не хватает — платёж не пройдёт: говорим об этом до нажатия «Внести». */
        const sync = () => {
          const debt = curDebt();
          const amount = parseAmount(form.elements.amount.value);
          const over = debt && amount > 0 ? round2(amount - debt.balance) : 0;
          const lack = shortText(amount, form.elements.date.value);
          const lines = [];
          if (lack) lines.push(lack);
          if (over > 0.005) lines.push(`Это на ${money(over, { decimals: 0 })} больше остатка по долгу. Если это проценты или комиссия — так и запишу; если опечатка — поправьте сумму.`);
          note.hidden = !lines.length;
          note.textContent = lines.join(' ');
          if (full && debt) full.textContent = `Погасить полностью — ${money(debt.balance, { decimals: 0 })}`;
        };
        form.elements.amount.addEventListener('input', (e) => { if (e.isTrusted) dirty = true; });
        form.elements.debtId.addEventListener('change', () => { if (!dirty) setAmount(suggestDebt(curDebt(), forYm && form.elements.debtId.value === d.id ? forYm : undefined).amount); });
        if (full) full.addEventListener('click', () => { const debt = curDebt(); if (debt) { dirty = true; setAmount(debt.balance); } });
        form.addEventListener('input', sync);
        form.addEventListener('change', sync);
        sync();
      },
    });
  };

  /* ---------- долг ---------- */
  forms.debt = (id) => {
    const d = id ? st().debts.find((x) => x.id === id) : null;
    ui.sheet.open({
      title: d ? 'Изменить долг' : 'Новый долг',
      body: `<form class="form">
        ${f.amount({ name: 'balance', label: 'Сколько должны сейчас', value: d ? String(d.balance) : '' })}
        ${f.chips({ name: 'category', label: 'Категория', items: cats.list('debt', st()), value: d ? d.category : 'loan', kind: 'debt' })}
        ${f.text({ name: 'name', label: 'Название', placeholder: 'Например, «Кредит на машину»', value: d ? d.name : '' })}
        ${f.text({ name: 'creditor', label: 'Кому должны', placeholder: 'Банк, имя друга…', value: d ? d.creditor : '' })}
        <div class="field-row">
          ${f.text({ name: 'minPayment', label: 'Платёж в месяц', placeholder: '0', inputmode: 'decimal', suffix: FT.u.currencySymbol(), value: d && d.minPayment ? String(d.minPayment) : '' })}
          ${f.text({ name: 'dueDay', label: 'Число платежа', placeholder: '1–31', inputmode: 'numeric', maxlength: 2, value: d && d.dueDay ? String(d.dueDay) : '' })}
        </div>
        <div class="field-row">
          ${f.text({ name: 'rate', label: 'Ставка, % годовых', placeholder: 'если есть', inputmode: 'decimal', value: d && d.rate ? String(d.rate) : '' })}
          ${f.text({ name: 'principal', label: 'Было изначально', placeholder: 'как сейчас', inputmode: 'decimal', value: d && d.principal !== d.balance ? String(d.principal) : '' })}
        </div>
        ${f.text({ name: 'note', label: 'Заметка', placeholder: 'Необязательно', maxlength: 120, value: d ? d.note : '' })}
        ${d ? `<button type="button" class="btn btn--danger btn--sm" data-action="del-debt" data-id="${d.id}">${icon('trash')}Удалить долг</button>` : ''}
      </form>`,
      submit: { label: d ? 'Сохранить' : 'Добавить долг', onSubmit: (v, form) => {
        const balance = readAmount(form, v, 'balance', { min: 0 });
        if (balance === false) return false;
        const minPayment = readAmount(form, v, 'minPayment', { allowEmpty: true });
        if (minPayment === false) return false;
        const principal = readAmount(form, v, 'principal', { allowEmpty: true });
        if (principal === false) return false;
        const rate = v.rate && String(v.rate).trim() ? parseAmount(v.rate) : 0;
        if (Number.isNaN(rate) || rate < 0 || rate > 1000) return ui.fail(form, 'rate', 'Ставка от 0 до 1000%');
        const dueDay = v.dueDay && String(v.dueDay).trim() ? parseInt(v.dueDay, 10) : 0;
        if (v.dueDay && (!(dueDay >= 1 && dueDay <= 31))) return ui.fail(form, 'dueDay', 'Число от 1 до 31');
        const category = ui.resolveCategory('debt', v);
        if (!category) return ui.fail(form, 'newCategory', 'Введите название категории');
        store.upsertDebt({ id: d && d.id, name: v.name || cats.name(category, st()), creditor: v.creditor, category, balance, principal, rate, minPayment, dueDay, note: v.note });
        ui.toast(d ? 'Долг обновлён' : 'Долг добавлен. Теперь он на виду — а значит, под контролем');
        return true;
      } },
    });
  };

  /* ---------- обязательство ---------- */
  forms.obligation = (id) => {
    const o = id ? st().obligations.find((x) => x.id === id) : null;
    const months = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
    ui.sheet.open({
      title: o ? 'Изменить обязательство' : 'Новое обязательство',
      body: `<form class="form">
        ${f.amount({ label: 'Сумма платежа', value: o ? String(o.amount) : '' })}
        ${f.chips({ name: 'category', label: 'Категория', items: cats.list('obligation', st()), value: o ? o.category : 'home', kind: 'obligation' })}
        ${f.text({ name: 'name', label: 'Название', placeholder: 'Например, «Аренда» или «Интернет»', value: o ? o.name : '' })}
        ${f.segmented({ name: 'period', value: o ? o.period : 'monthly', items: [{ value: 'monthly', label: 'Каждый месяц' }, { value: 'yearly', label: 'Раз в год' }] })}
        <div class="field-row">
          ${f.text({ name: 'dueDay', label: 'Число платежа', placeholder: '1–31', inputmode: 'numeric', maxlength: 2, value: o ? String(o.dueDay) : '' })}
          <div data-show-when="period=yearly" hidden>${f.select({ name: 'dueMonth', label: 'Месяц', value: o ? o.dueMonth || 1 : 1, options: months.map((m, i) => ({ value: i + 1, label: m })) })}</div>
        </div>
        ${f.text({ name: 'note', label: 'Заметка', placeholder: 'Необязательно', maxlength: 120, value: o ? o.note : '' })}
        ${o ? f.switch({ name: 'active', title: 'Платёж активен', text: 'Выключите, если вы его больше не платите', checked: o.active }) : ''}
        ${o ? `<button type="button" class="btn btn--danger btn--sm" data-action="del-ob" data-id="${o.id}">${icon('trash')}Удалить обязательство</button>` : ''}
      </form>`,
      submit: { label: o ? 'Сохранить' : 'Добавить', onSubmit: (v, form) => {
        const amount = readAmount(form, v);
        if (amount === false) return false;
        const dueDay = parseInt(v.dueDay, 10);
        if (!(dueDay >= 1 && dueDay <= 31)) return ui.fail(form, 'dueDay', 'Укажите число от 1 до 31');
        const category = ui.resolveCategory('obligation', v);
        if (!category) return ui.fail(form, 'newCategory', 'Введите название категории');
        store.upsertObligation({ id: o && o.id, name: v.name || cats.name(category, st()), category, amount, period: v.period, dueDay, dueMonth: parseInt(v.dueMonth, 10) || 1, active: o ? v.active : true, note: v.note });
        ui.toast(o ? 'Обязательство обновлено' : 'Обязательство добавлено');
        return true;
      } },
    });
  };

  forms.payObligation = (id, ym) => {
    const o = st().obligations.find((x) => x.id === id);
    if (!o) return;
    // какой платёж закрываем: из строки «Ближайших» (ym) или самый ранний неоплаченный; предлагаем то, что осталось внести
    const occ = S.occurrences(st(), today()).find((x) => x.kind === 'obligation' && x.id === id && !x.paid && (!ym || x.ym === ym))
      || S.occurrences(st(), today()).find((x) => x.kind === 'obligation' && x.id === id && !x.paid);
    const forYm = o.period === 'yearly' ? undefined : pastYm(ym || (occ && occ.ym));
    const suggest = occ ? occ.remaining : o.amount;
    ui.sheet.open({
      title: `Оплатить: ${o.name}${forYm ? ` — за ${FT.u.monthOnly(forYm).toLowerCase()}` : ''}`,
      body: `<form class="form">
        ${f.amount({ value: String(suggest), hint: occ && occ.partial ? 'осталось внести' : '' })}
        <p class="field__note field__note--warn" data-over-note role="status" hidden></p>
        ${f.date({})}
      </form>`,
      onMount: (root, form) => {
        const note = form && root.querySelector('[data-over-note]');
        if (!note) return;
        const sync = () => { const t = shortText(parseAmount(form.elements.amount.value), form.elements.date.value); note.hidden = !t; note.textContent = t; };
        form.addEventListener('input', sync);
        form.addEventListener('change', sync);
        sync();
      },
      submit: { label: 'Отметить оплаченным', onSubmit: (v, form) => {
        const amount = readAmount(form, v);
        if (amount === false) return false;
        const lack = shortText(amount, v.date);
        if (lack) return ui.fail(form, 'amount', lack);
        store.payObligation({ obligationId: id, amount, date: v.date, forYm });
        ui.toast(`Оплачено: ${o.name}`);
        return true;
      } },
    });
  };

  /* ---------- детали операции ---------- */
  const TYPE_LABEL = { income: 'Доход', expense: 'Расход', save: 'В накопления', unsave: 'Из накоплений', debt_payment: 'Платёж по долгу' };
  forms.tx = (id) => {
    const t = st().transactions.find((x) => x.id === id);
    if (!t) return;
    const debt = t.debtId && st().debts.find((d) => d.id === t.debtId);
    const editable = t.type === 'income' || t.type === 'expense';
    const sign = FT.sel.delta(t) >= 0 ? '+' : '';
    const child = st().transactions.find((x) => x.parentId === t.id);
    const goal = t.goalId && st().goals.find((g) => g.id === t.goalId);
    ui.sheet.open({
      title: TYPE_LABEL[t.type],
      body: `<div class="stack">
        <div class="tx-hero"><b class="num ${FT.sel.delta(t) >= 0 ? 'pos' : ''}">${esc(money(t.fromOpening ? t.amount : FT.sel.delta(t), { sign: !t.fromOpening, decimals: 2 }).replace(/,00(?!\d)/, ''))}</b><span class="muted">${esc(FT.u.fmtDay(t.date))}</span></div>
        <div class="well well--dim">
          <div class="kv"><span>Категория</span><b>${esc(t.type === 'debt_payment' ? (debt ? debt.name : 'Долг') : (t.type === 'save' || t.type === 'unsave') ? 'Накопления' : cats.name(t.category, st()))}</b></div>
          ${t.note ? `<div class="kv"><span>Заметка</span><b>${esc(t.note)}</b></div>` : ''}
          ${t.overpay > 0 ? `<div class="kv"><span>Из них сверх остатка (проценты/комиссия)</span><b class="num">${esc(money(t.overpay, { decimals: 0 }))}</b></div>` : ''}
          ${goal ? `<div class="kv"><span>Цель</span><b>${esc(goal.name)}</b></div>` : ''}
          ${child ? `<div class="kv"><span>Отложено себе</span><b>${esc(money(child.amount, { decimals: 0 }))}</b></div>` : ''}
          ${t.parentId ? '<div class="kv"><span>Связано</span><b>с записью о доходе</b></div>' : ''}
          ${t.fromOpening ? '<div class="kv"><span>Откуда</span><b>было отложено до цели — с баланса не списано</b></div>' : ''}
        </div>
      </div>`,
      footer: `${editable ? `<button class="btn btn--block btn--ink" data-action="edit-tx" data-id="${t.id}" data-type="${t.type}">${icon('pencil')}Изменить</button>` : ''}<button class="btn btn--block btn--danger" data-action="del-tx" data-id="${t.id}">${icon('trash')}Удалить</button>`,
    });
  };

  /* ---------- версия: «Что нового» и «Сообщить о проблеме» ---------- */
  forms.whatsNew = () => {
    const V = FT.version;
    ui.sheet.open({
      title: 'Что нового',
      body: `<div class="stack">${V.changelog.map((c) => `<div class="stack-sm"><div class="between"><b>${esc(c.title)}</b><span class="pill">версия ${esc(c.v)}</span></div>
        <span class="faint" style="font-size:13px">${esc(FT.u.fmtDay(c.date))}</span>
        <ul class="plain-list">${c.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></div>`).join('<hr class="divider">')}</div>`,
    });
  };

  /** Коротко про устройство для отчёта: ОС, где открыто, размер экрана. Без идентификаторов. */
  const deviceInfo = () => {
    const ua = navigator.userAgent || '';
    const os = /iPhone|iPad/.test(ua) ? `iOS ${((ua.match(/OS (\d+(?:_\d+)*)/) || [])[1] || '').replace(/_/g, '.')}`.trim()
      : /Android (\d+(?:\.\d+)*)/.test(ua) ? `Android ${ua.match(/Android (\d+(?:\.\d+)*)/)[1]}`
        : /Mac OS X/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : 'другая система';
    const where = FT.tg.active ? `Telegram (${FT.tg.platform})` : 'обычный браузер';
    return `${os}, ${where}, экран ${window.innerWidth}×${window.innerHeight}`;
  };
  forms.report = () => {
    const V = FT.version;
    const screens = V.screens.filter(([id]) => id !== 'settings');
    const last = FT.app && FT.app.lastScreen ? FT.app.lastScreen() : 'home';
    const theme = document.documentElement.dataset.theme === 'dark' ? 'тёмная' : 'светлая';
    ui.sheet.open({
      title: 'Сообщить о проблеме',
      body: `<form class="form">
        <p class="muted" style="max-width:46ch">Опишите, что пошло не так. К тексту я добавлю версию, устройство и экран — <b>без сумм и ваших данных</b>. Сообщение уйдёт в группу ${esc(V.reportChat.name)}: его увидят участники, поэтому цифры и имена лучше не писать.</p>
        ${f.select({ name: 'screen', label: 'На каком экране', value: screens.some(([id]) => id === last) ? last : 'home', options: screens.map(([id, label]) => ({ value: id, label })) })}
        ${f.textarea({ name: 'text', label: 'Что случилось', placeholder: 'Например: нажал «Оплатить», а платёж остался в списке', maxlength: 600 })}
        ${f.textarea({ name: 'expected', label: 'Что ожидали', placeholder: 'Необязательно', maxlength: 300 })}
        <div class="field"><div class="field__label"><span>Что будет отправлено</span></div>
          <div class="field__control"><textarea class="report-preview" id="report-preview" readonly rows="8" aria-label="Текст сообщения"></textarea></div></div>
      </form>`,
      submit: { label: `Скопировать и открыть ${V.reportChat.name}`, onSubmit: (v, form) => {
        const text = V.buildReport({ screen: (screens.find(([id]) => id === v.screen) || [])[1], device: deviceInfo(), theme, text: v.text, expected: v.expected });
        const open = () => FT.tg.openTelegramLink(V.reportChat.url);
        (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject(new Error('нет буфера')))
          .then(() => { ui.toast(`Текст скопирован — вставьте его в чат ${V.reportChat.name}`, { ms: 6000 }); open(); })
          .catch(() => { ui.toast(`Не удалось скопировать — откройте чат ${V.reportChat.name} и отправьте текст из поля вручную`, { ms: 7000 }); open(); });
        return true;
      } },
      onMount: (root, form) => {
        if (!form) return;
        const prev = root.querySelector('#report-preview');
        const sync = () => {
          const v = ui.read(form);
          prev.value = V.buildReport({ screen: (screens.find(([id]) => id === v.screen) || [])[1], device: deviceInfo(), theme, text: v.text, expected: v.expected });
        };
        form.addEventListener('input', sync);
        form.addEventListener('change', sync);
        sync();
      },
    });
  };
  ui.on('whats-new', () => forms.whatsNew());
  ui.on('report-problem', () => forms.report());

  /* ---------- первый запуск ---------- */
  forms.onboarding = () => {
    ui.sheet.open({
      title: 'Добро пожаловать в Hair Finance',
      body: `<form class="form">
        <p class="muted" style="max-width:44ch">Здесь вы соберёте долги, обязательства и деньги в одном спокойном месте — и получите понятный план выхода. Начните с трёх цифр, остальное можно добавить позже.</p>
        ${f.select({ name: 'currency', label: 'Валюта', value: st().settings.currency, options: FT.CURRENCIES.map((c) => ({ value: c.code, label: `${c.name} (${c.code})` })) })}
        ${f.text({ name: 'balance', label: 'Сколько денег сейчас на руках и на счетах', placeholder: '0', inputmode: 'decimal', autofocus: true })}
        ${f.text({ name: 'savings', label: 'Уже накоплено отдельно', hint: 'если есть', placeholder: '0', inputmode: 'decimal' })}
        ${f.text({ name: 'income', label: 'Доход в месяц', hint: 'примерно, можно пропустить', placeholder: '0', inputmode: 'decimal' })}
        <button type="button" class="btn btn--ghost btn--sm" data-action="onb-demo" style="justify-self:start">${icon('sparkle')}Сначала посмотреть на демо-данных</button>
      </form>`,
      submit: { label: 'Начать', onSubmit: (v, form) => {
        const balance = readAmount(form, v, 'balance', { allowEmpty: true, allowNegative: true });
        if (balance === false) return false;
        const savings = readAmount(form, v, 'savings', { allowEmpty: true });
        if (savings === false) return false;
        const income = readAmount(form, v, 'income', { allowEmpty: true });
        if (income === false) return false;
        FT.u.setCurrency(v.currency);
        store.setSettings({ currency: v.currency, monthlyIncome: income, onboarded: true });
        store.setOpening({ balance, savings });
        ui.toast('Готово. Теперь добавьте долги и обязательства — раздел «Нагрузка»');
        return true;
      } },
      onClose: () => { if (!st().settings.onboarded) store.setSettings({ onboarded: true }); },
    });
  };

  forms.readAmount = readAmount;
  FT.forms = forms;

  /* ---------- действия из шторок ---------- */
  ui.on('onb-demo', () => {
    store.setSettings({ onboarded: true });
    ui.sheet.close();
    FT.demo.load();
    ui.toast('Это демо-данные. Удалить их можно в настройках в один тап', { ms: 7000 });
  });
  ui.on('qa-income', () => forms.income());
  ui.on('qa-expense', () => forms.expense());
  ui.on('qa-save', () => forms.saving());
  ui.on('qa-paydebt', () => forms.payDebt());
  ui.on('qa-debt', () => forms.debt());
  ui.on('qa-ob', () => forms.obligation());
  ui.on('qa-goal', () => forms.goal());
  ui.on('edit-tx', (el) => (el.dataset.type === 'income' ? forms.income(el.dataset.id) : forms.expense(el.dataset.id)));
  ui.on('del-tx', (el) => {
    const impact = store.deleteImpact(el.dataset.id);
    if (impact.blocked) {
      ui.toast('Эти деньги уже сняты из Сундука или лежат на цели. Сначала удалите снятие или заберите их из цели', { ms: 6000 });
      return;
    }
    ui.sheet.close();
    ui.undoable(impact.keepChild ? 'Доход удалён. «Себе первым» осталось в Сундуке — эти деньги уже на целях или сняты' : 'Операция удалена', () => store.deleteTx(el.dataset.id));
  });
  ui.on('del-debt', (el) => {
    ui.sheet.close();
    ui.undoable('Долг удалён', () => store.deleteDebt(el.dataset.id));
  });
  ui.on('del-ob', (el) => {
    ui.sheet.close();
    ui.undoable('Обязательство удалено', () => store.deleteObligation(el.dataset.id));
  });
})(window.FT = window.FT || {});
