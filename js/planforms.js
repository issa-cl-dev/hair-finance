/* ==========================================================================
   Hair Finance — формы планов: новый / изменить, «Куплено», бюджет на покупки
   ========================================================================== */
(function (FT) {
  'use strict';

  const { esc, money } = FT.u;
  const { store, ui, cats } = FT;
  const P = FT.plans;
  const f = ui.f;
  const forms = FT.forms;
  const st = () => store.get();
  const icon = FT.icon;
  const m0 = (n) => money(n, { decimals: 0 });
  const now = () => FT.u.today();

  /* ---------- новый / изменить ---------- */
  forms.plan = (editId, preset = {}) => {
    const p = editId ? st().plans.find((x) => x.id === editId) : null;
    const category = p ? p.category : (preset.category || P.guessCategory(preset.name) || 'p_other');
    const opts = P.monthOptions(now());
    // срок старого плана мог уйти в прошлое или быть дальше трёх месяцев — показываем его как есть, а не теряем
    const month = p ? p.month : (preset.month != null ? preset.month : opts[0].value);
    const items = opts.some((o) => o.value === month) ? opts : [{ value: month, label: FT.u.monthOnly(month) }, ...opts];
    ui.sheet.open({
      title: p ? 'Изменить план' : 'Новая покупка в планах',
      body: `<form class="form plan-form">
        ${f.text({ name: 'name', label: 'Что купить', placeholder: 'Например, протеин или зимняя обувь', value: p ? p.name : (preset.name || ''), maxlength: 60, autofocus: !p })}
        ${f.amount({ name: 'price', label: 'Примерная цена', hint: 'можно пропустить', value: p && p.price ? String(p.price) : (preset.price ? String(preset.price) : ''), autofocus: false })}
        <div class="field" data-field="month"><div class="field__label"><span>Когда</span></div>${f.segmented({ name: 'month', value: month, items })}</div>
        ${f.chips({ name: 'category', label: 'Категория', items: cats.list('plan', st()), value: category, kind: 'plan' })}
        ${f.switch({ name: 'important', title: 'Важно', text: 'Важные покупки идут первыми в своём месяце — им первым достаётся бюджет.', checked: p ? p.important : !!preset.important })}
        ${f.text({ name: 'note', label: 'Заметка', placeholder: 'Размер, магазин, ссылка — необязательно', maxlength: 160, value: p ? p.note : '' })}
        ${p ? `<button type="button" class="btn btn--danger btn--sm" data-action="del-plan" data-id="${p.id}">${icon('trash')}Удалить из планов</button>` : ''}
      </form>`,
      submit: {
        label: p ? 'Сохранить' : 'Добавить в планы',
        onSubmit: (v, form) => {
          const name = String(v.name || '').trim();
          if (!name) return ui.fail(form, 'name', 'Напишите, что купить');
          const price = forms.readAmount(form, v, 'price', { allowEmpty: true });
          if (price === false) return false;
          const cat = ui.resolveCategory('plan', v);
          if (!cat) return ui.fail(form, 'newCategory', 'Введите название категории');
          store.upsertPlan({ id: p && p.id, name, price, category: cat, month: v.month || '', important: !!v.important, note: v.note });
          ui.toast(p ? 'План обновлён' : `«${name}» — в планах`);
          return true;
        },
      },
      onMount: (root, form) => {
        if (!form) return;
        // категория подбирается по названию, пока человек сам её не выбрал
        let touched = !!p || !!preset.category;
        form.addEventListener('change', (e) => { if (e.target.name === 'category' && e.isTrusted) touched = true; });
        form.elements.name.addEventListener('input', () => {
          if (touched) return;
          const guess = P.guessCategory(form.elements.name.value);
          const radio = guess && form.querySelector(`input[name="category"][value="${guess}"]`);
          if (radio) radio.checked = true;
        });
      },
    });
  };

  /* ---------- «Куплено» ---------- */
  forms.planBuy = (id) => {
    const p = st().plans.find((x) => x.id === id);
    if (!p || p.status !== 'plan') return;
    ui.sheet.open({
      title: 'Куплено',
      body: `<form class="form">
        <p class="muted" style="max-width:44ch">«${esc(p.name)}» — запишу расход, чтобы баланс и история сошлись. Сумму можно поправить, если вышло иначе.</p>
        ${f.amount({ name: 'amount', label: 'Сколько потратили', value: p.price ? String(p.price) : '', autofocus: !p.price })}
        ${f.select({ name: 'category', label: 'Категория расхода', value: P.expenseCategory(p.category), options: cats.list('expense', st()).map((c) => ({ value: c.id, label: c.name })) })}
        ${f.date({})}
        ${f.switch({ name: 'spend', title: 'Записать расход', text: 'Сумма спишется с основного баланса. Выключите, если уже записали эту покупку сами.', checked: true })}
      </form>`,
      submit: {
        label: 'Готово',
        onSubmit: (v, form) => {
          const amount = forms.readAmount(form, v, 'amount', { allowEmpty: true });
          if (amount === false) return false;
          const snap = store.snapshot();
          store.buyPlan({ planId: id, amount, spend: !!v.spend && amount > 0, category: v.category, date: v.date });
          ui.toast(`«${p.name}» — куплено`, { action: { label: 'Отменить', onClick: () => store.restore(snap) }, ms: 6000 });
          return true;
        },
      },
    });
  };

  /* ---------- бюджет на покупки ---------- */
  forms.plansBudget = () => {
    const own = st().settings.plansBudget || 0;
    const s = FT.sel.safeToSpend(st(), now());
    const auto = Math.max(0, s.spare != null ? s.spare : s.free);
    ui.sheet.open({
      title: 'Бюджет на покупки',
      body: `<form class="form">
        <p class="muted" style="max-width:46ch">Сколько в месяц вы готовы тратить на такие покупки. Из этой суммы вычитается то, что уже куплено по планам в этом месяце.</p>
        ${f.amount({ name: 'budget', label: 'В месяц', hint: 'пусто — считать самому', value: own ? String(own) : '', autofocus: false })}
        <p class="faint" style="font-size:13px">Без своей суммы считаю сам: сейчас до ${esc(FT.u.fmtDay(s.until))} сверх обычных трат и платежей остаётся ${esc(m0(auto))}.</p>
      </form>`,
      submit: {
        label: 'Сохранить',
        onSubmit: (v, form) => {
          const n = forms.readAmount(form, v, 'budget', { allowEmpty: true });
          if (n === false) return false;
          store.setSettings({ plansBudget: n });
          ui.toast(n > 0 ? `Бюджет на покупки — ${m0(n)} в месяц` : 'Бюджет считаю сам — от того, что остаётся сверх обычных трат');
          return true;
        },
      },
    });
  };

  /* ---------- действия ---------- */
  ui.on('qa-plan', () => forms.plan());
  ui.on('plan-new', () => forms.plan());
  ui.on('plan-preset', (el) => forms.plan(null, { name: el.dataset.name, price: Number(el.dataset.price) || 0, category: el.dataset.category || '' }));
  ui.on('plan-edit', (el) => forms.plan(el.dataset.id));
  ui.on('plan-buy', (el) => forms.planBuy(el.dataset.id));
  ui.on('plans-budget', () => forms.plansBudget());
  ui.on('del-plan', (el) => {
    ui.sheet.close();
    ui.undoable('Убрано из планов', () => store.deletePlan(el.dataset.id));
  });
  ui.on('plan-reopen', (el) => {
    const p = st().plans.find((x) => x.id === el.dataset.id);
    if (!p) return;
    const snap = store.snapshot();
    store.reopenPlan(p.id);
    ui.sheet.close();
    ui.toast(p.txId ? `«${p.name}» снова в планах, расход ${m0(p.spent)} убран` : `«${p.name}» снова в планах`, { action: { label: 'Отменить', onClick: () => store.restore(snap) }, ms: 6000 });
  });
  ui.on('plan-star', (el) => { store.togglePlanImportant(el.dataset.id); ui.sheet.close(); });
})(window.FT = window.FT || {});
