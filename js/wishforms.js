/* ==========================================================================
   Hair Finance — формы хотелок: новая / изменить (с наградой), «купил(а)», «сделать целью»
   ========================================================================== */
(function (FT) {
  'use strict';

  const { esc, money, today } = FT.u;
  const { store, ui, cats, sel: S, wishes: W, goals: G } = FT;
  const f = ui.f;
  const forms = FT.forms;
  const st = () => store.get();
  const icon = FT.icon;
  const m0 = (n) => money(n, { decimals: 0 });

  /* ---------- новая / изменить ---------- */
  forms.wish = (editId, preset = {}) => {
    const w = editId ? st().wishes.find((x) => x.id === editId) : null;
    const goals = st().goals.filter((g) => g.status === 'active');
    const debts = S.activeDebts(st());
    const r = w ? w.reward : { type: 'none', refId: '', amount: 0, text: '' };
    // «За цель» / «За долг» предлагаем, только если есть к чему привязать
    const rTypes = W.REWARD_TYPES.filter((t) => (t.id !== 'goal' || goals.length) && (t.id !== 'debt' || debts.length));
    const category = w ? w.category : (preset.category || W.guessCategory(preset.name) || 'w_other');

    ui.sheet.open({
      title: w ? 'Изменить хотелку' : 'Новая хотелка',
      body: `<form class="form wish-form">
        ${f.text({ name: 'name', label: 'Чего хочется', placeholder: 'Например, наушники или ужин в ресторане', value: w ? w.name : (preset.name || ''), maxlength: 60, autofocus: true })}
        ${f.amount({ name: 'price', label: 'Сколько стоит', hint: 'можно пропустить', value: w && w.price ? String(w.price) : (preset.price ? String(preset.price) : ''), autofocus: false })}
        <div class="field" data-field="priority"><div class="field__label"><span>Насколько хочется</span></div>${f.segmented({ name: 'priority', value: w ? w.priority : (preset.priority || 'mid'), items: W.PRIORITIES.map((p) => ({ value: p.id, label: p.label })) })}</div>
        ${f.chips({ name: 'category', label: 'Категория', items: cats.list('wish', st()), value: category, kind: 'wish' })}
        <div class="well well--dim wish-reward">
          ${f.chips({ name: 'rtype', label: 'Награда за достижение', items: rTypes, value: rTypes.some((t) => t.id === r.type) ? r.type : 'none' })}
          <p class="faint" style="font-size:13px;margin-top:-4px">Хотелка станет наградой и «откроется» сама, когда условие выполнено. Без условия — просто список желаний.</p>
          <div data-show-when="rtype=goal" hidden>${goals.length ? f.select({ name: 'goalRef', label: 'Какая цель', value: r.type === 'goal' ? r.refId : goals[0].id, options: goals.map((g) => ({ value: g.id, label: g.name })) }) : ''}</div>
          <div data-show-when="rtype=debt" hidden>${debts.length ? f.select({ name: 'debtRef', label: 'Какой долг закрыть', value: r.type === 'debt' ? r.refId : debts[0].id, options: debts.map((d) => ({ value: d.id, label: `${d.name} — остаток ${m0(d.balance)}` })) }) : ''}</div>
          <div data-show-when="rtype=savings" hidden>${f.text({ name: 'ramount', label: 'Сколько должно накопиться', inputmode: 'decimal', placeholder: '0', suffix: FT.u.currencySymbol(), value: r.type === 'savings' && r.amount ? String(r.amount) : '', hint: `сейчас в Сундуке ${m0(S.savings(st()))}` })}</div>
          <div data-show-when="rtype=milestone" hidden>${f.text({ name: 'rtext', label: 'Какой этап', placeholder: 'Например, «закончу курс» или «месяц без кафе»', maxlength: 80, value: r.type === 'milestone' ? r.text : '' })}</div>
        </div>
        ${f.text({ name: 'note', label: 'Заметка', placeholder: 'Ссылка, модель, цвет — необязательно', maxlength: 160, value: w ? w.note : '' })}
        ${w ? `<button type="button" class="btn btn--danger btn--sm" data-action="del-wish" data-id="${w.id}">${icon('trash')}Удалить хотелку</button>` : ''}
      </form>`,
      submit: {
        label: w ? 'Сохранить' : 'Добавить в список',
        onSubmit: (v, form) => {
          const name = String(v.name || '').trim();
          if (!name) return ui.fail(form, 'name', 'Напишите, чего хочется');
          const price = forms.readAmount(form, v, 'price', { allowEmpty: true });
          if (price === false) return false;
          const category = ui.resolveCategory('wish', v);
          if (!category) return ui.fail(form, 'newCategory', 'Введите название категории');
          const reward = { type: v.rtype || 'none', refId: '', amount: 0, text: '', done: w ? w.reward.done : false };
          if (reward.type === 'goal') reward.refId = v.goalRef;
          else if (reward.type === 'debt') reward.refId = v.debtRef;
          else if (reward.type === 'savings') {
            const a = forms.readAmount(form, v, 'ramount');
            if (a === false) return false;
            reward.amount = a;
          } else if (reward.type === 'milestone') {
            reward.text = String(v.rtext || '').trim();
            if (!reward.text) return ui.fail(form, 'rtext', 'Назовите этап — например, «закончу курс»');
          }
          if (w && w.reward.type !== reward.type) reward.done = false;
          store.upsertWish({ id: w && w.id, name, price, category, priority: v.priority, note: v.note, reward });
          ui.toast(w ? 'Хотелка обновлена' : `«${name}» — в списке${reward.type !== 'none' ? '. Награда откроется, когда вы дойдёте до условия' : ''}`);
          return true;
        },
      },
      onMount: (root, form) => {
        if (!form) return;
        let touched = !!w || !!preset.category;
        form.addEventListener('change', (e) => { if (e.target.name === 'category' && e.isTrusted) touched = true; });
        form.elements.name.addEventListener('input', () => {
          if (touched) return;
          const guess = W.guessCategory(form.elements.name.value);
          const radio = guess && form.querySelector(`input[name="category"][value="${guess}"]`);
          if (radio) radio.checked = true;
        });
      },
    });
  };

  /* ---------- «купил(а)» ---------- */
  forms.wishBuy = (id) => {
    const w = st().wishes.find((x) => x.id === id);
    if (!w) return;
    const t = W.trigger(st(), w);
    ui.sheet.open({
      title: 'Хотелка исполнена',
      body: `<form class="form">
        <p class="muted" style="max-width:44ch">${t && !t.met ? `Награда ещё не открыта — ${esc(t.label.toLowerCase())}. Можно и сейчас, но так приятнее заработать.` : `«${esc(w.name)}» — вы это заслужили. Запишите покупку, чтобы деньги и история сошлись.`}</p>
        ${f.amount({ name: 'amount', label: 'Сколько потратили', value: w.price ? String(w.price) : '', autofocus: false })}
        ${f.select({ name: 'category', label: 'Категория расхода', value: W.expenseCategory(w.category), options: cats.list('expense', st()).map((c) => ({ value: c.id, label: c.name })) })}
        ${f.date({})}
        ${f.switch({ name: 'spend', title: 'Записать расход', text: 'Сумма спишется с основного баланса. Если выключить, хотелка просто отметится исполненной.', checked: true })}
      </form>`,
      submit: {
        label: 'Готово',
        onSubmit: (v, form) => {
          const amount = forms.readAmount(form, v, 'amount', { allowEmpty: true });
          if (amount === false) return false;
          store.buyWish({ wishId: id, amount, spend: !!v.spend && amount > 0, category: v.category, date: v.date });
          ui.toast(`«${w.name}» — исполнено. Наслаждайтесь`);
          return true;
        },
      },
    });
  };

  /* ---------- действия ---------- */
  ui.on('qa-wish', () => forms.wish());
  ui.on('wish-new', () => forms.wish());
  ui.on('wish-preset', (el) => forms.wish(null, { name: el.dataset.name, price: Number(el.dataset.price) || 0 }));
  ui.on('wish-edit', (el) => forms.wish(el.dataset.id));
  ui.on('wish-buy', (el) => forms.wishBuy(el.dataset.id));
  ui.on('del-wish', (el) => {
    ui.sheet.close();
    ui.undoable('Хотелка удалена', () => store.deleteWish(el.dataset.id));
  });
  ui.on('wish-reopen', (el) => { store.reopenWish(el.dataset.id); ui.sheet.close(); ui.toast('Хотелка снова в списке'); });
  ui.on('wish-milestone', (el) => {
    const w = st().wishes.find((x) => x.id === el.dataset.id);
    if (!w) return;
    store.setWishMilestone(w.id, !w.reward.done);
    ui.sheet.close();
    ui.toast(w.reward.done ? 'Этап снят' : 'Этап пройден. Награда открыта');
  });
  /* хотелка → цель: сумма и название переезжают в форму цели, а после сохранения хотелка привязывается к ней */
  ui.on('wish-goalize', (el) => {
    const w = st().wishes.find((x) => x.id === el.dataset.id);
    if (!w) return;
    forms.goal(null, { name: w.name, target: w.price, wishId: w.id });
  });
})(window.FT = window.FT || {});
