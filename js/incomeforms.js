/* ==========================================================================
   Hair Finance — источники дохода: форма (добавить / изменить / удалить) и «записать ожидаемый доход»
   Несколько источников (зарплата, проекты, аванс) — у каждого сумма и число месяца, когда приходят деньги.
   ========================================================================== */
(function (FT) {
  'use strict';

  const { money, today } = FT.u;
  const { store, ui, sel: S } = FT;
  const f = ui.f;
  const forms = FT.forms;
  const st = () => store.get();
  const icon = FT.icon;

  forms.incomeSource = (id) => {
    const x = id ? st().incomeSources.find((i) => i.id === id) : null;
    ui.sheet.open({
      title: x ? 'Изменить источник дохода' : 'Новый источник дохода',
      body: `<form class="form">
        <p class="muted" style="max-width:46ch">Зарплата, проект, аванс — всё, что приходит регулярно. Чем точнее суммы и числа, тем лучше я считаю, хватит ли денег до каждой выплаты.</p>
        ${f.text({ name: 'name', label: 'Название', placeholder: 'Например, «Проект А» или «Зарплата»', value: x ? x.name : '', maxlength: 60 })}
        ${f.amount({ label: 'Сколько приходит в месяц', value: x ? String(x.amount) : '', autofocus: false })}
        ${f.text({ name: 'day', label: 'Какого числа приходят деньги', placeholder: '1–31', inputmode: 'numeric', maxlength: 2, value: x ? String(x.day) : '' })}
        ${f.text({ name: 'note', label: 'Заметка', placeholder: 'Необязательно', maxlength: 120, value: x ? x.note : '' })}
        ${x ? f.switch({ name: 'active', title: 'Источник работает', text: 'Выключите, если деньги из него больше не приходят', checked: x.active }) : ''}
        ${x ? `<button type="button" class="btn btn--danger btn--sm" data-action="del-isrc" data-id="${x.id}">${icon('trash')}Удалить источник</button>` : ''}
      </form>`,
      submit: {
        label: x ? 'Сохранить' : 'Добавить',
        onSubmit: (v, form) => {
          const name = String(v.name || '').trim();
          if (!name) return ui.fail(form, 'name', 'Назовите источник — например, «Проект А»');
          const amount = forms.readAmount(form, v);
          if (amount === false) return false;
          const day = Number(String(v.day || '').trim());
          if (!Number.isInteger(day) || day < 1 || day > 31) return ui.fail(form, 'day', 'Число месяца от 1 до 31');
          store.upsertIncomeSource({ id: x && x.id, name, amount, day, note: v.note, active: x ? !!v.active : true });
          ui.toast(x ? 'Источник обновлён' : `«${name}» добавлен: ${money(amount, { decimals: 0 })}, ${day}-го числа`);
          return true;
        },
      },
    });
  };

  ui.on('isrc-new', () => forms.incomeSource());
  ui.on('isrc-open', (el) => forms.incomeSource(el.dataset.id));
  ui.on('del-isrc', (el) => {
    ui.sheet.close();
    ui.undoable('Источник дохода удалён', () => store.deleteIncomeSource(el.dataset.id));
  });

  /* «Записать»: ожидаемое поступление (день выплаты) превращается в доход — сумма и дата уже подставлены */
  ui.on('income-event', (el) => {
    const now = today();
    const e = S.incomeEvents(st(), now).find((x) => x.date === el.dataset.id);
    if (!e) return;
    forms.income(null, {
      amount: e.remaining,
      date: e.date <= now ? e.date : now,
      note: e.title,
      sourceId: e.parts.length === 1 ? e.parts[0].id : '',
    });
  });
})(window.FT = window.FT || {});
