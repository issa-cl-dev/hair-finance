/* ==========================================================================
   Hair Finance — формы целей: создание/изменение (с «живым» расчётом взноса),
   взнос в цель и «цель достигнута».
   ========================================================================== */
(function (FT) {
  'use strict';

  const { esc, money, today, round2 } = FT.u;
  const { store, ui, cats, sel: S, goals: G } = FT;
  const f = ui.f;
  const forms = FT.forms;
  const st = () => store.get();
  const icon = FT.icon;
  const m0 = (n) => money(n, { decimals: 0 });

  const TERMS = [['3', '3 мес.'], ['6', '6 мес.'], ['12', '1 год'], ['24', '2 года'], ['36', '3 года']];
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  /** В какую категорию расходов по умолчанию записать покупку цели. */
  const TYPE_CATEGORY = { trip: 'fun', home: 'home', car: 'transport', edu: 'edu', event: 'family', health: 'health' };

  /* ---------- блок «живого расчёта» под полями ---------- */
  const previewHtml = (it, plan, squeezed = []) => {
    const V = G.VERDICT[it.verdict];
    const adv = G.advice(it, plan);
    const left = it.overdue ? '' : `<span class="faint">${esc(G.leftText(it.months))} · ${esc(FT.u.n(it.months, ['взнос', 'взноса', 'взносов']))}</span>`;
    return `<div class="gprev__top">
        <div class="gprev__sum"><span class="label">Откладывать в месяц</span><b class="gprev__num num">${esc(m0(it.monthly))}</b>${left}</div>
        <span class="pill${V.tone ? ` pill--${V.tone}` : ''}">${esc(V.label)}</span>
      </div>
      <p class="gprev__text">${esc(adv.text)}</p>
      ${squeezed.length ? `<p class="gnote gnote--warn">${icon('alert')}<span>Эта цель получит деньги раньше, поэтому ${squeezed.map((n) => `«${esc(n)}»`).join(' и ')} ${squeezed.length > 1 ? 'станут менее комфортными' : 'станет менее комфортной'}.</span></p>` : ''}
      ${adv.fit && it.verdict !== 'ok' ? `<button type="button" class="btn btn--sm btn--lime" data-action="goal-take-fit" data-date="${adv.fit.date}">${icon('calendar')}Поставить срок: ${esc(G.fmtDate(adv.fit.date))}</button>` : ''}`;
  };
  const previewEmpty = '<p class="muted gprev__hint">Впишите сумму и срок — сразу покажу, сколько откладывать каждый месяц и реально ли это при ваших доходах, расходах и долгах.</p>';

  /* ---------- создание / изменение ---------- */
  forms.goal = (editId, preset = {}) => {
    const now = today();
    const g = editId ? st().goals.find((x) => x.id === editId) : null;
    const months = String(preset.months || '12');
    const term = g ? 'custom' : (TERMS.some(([v]) => v === months) ? months : '12');
    const type = g ? g.type : (preset.type || G.guessType(preset.name) || 'other');
    const termItems = TERMS.map(([id, name]) => ({ id, name })).concat([{ id: 'custom', name: 'Своя дата', icon: 'calendar' }]);

    ui.sheet.open({
      title: g ? 'Изменить цель' : 'Новая цель',
      body: `<form class="form goal-form">
        ${f.text({ name: 'name', label: 'Что хотите', placeholder: 'Например, iPad или поездка в Грузию', value: g ? g.name : (preset.name || ''), maxlength: 60, autofocus: true })}
        ${f.amount({ name: 'target', label: 'Сколько нужно', value: g ? String(g.target) : (preset.target ? String(Math.round(preset.target)) : ''), autofocus: false })}
        ${f.chips({ name: 'term', label: 'За какой срок', items: termItems, value: term })}
        <div data-show-when="term=custom" hidden>${f.date({ name: 'deadline', label: 'К какой дате', value: g ? g.deadline : G.termDate(now, 12) })}</div>
        <div class="well gprev" data-preview aria-live="polite">${previewEmpty}</div>
        ${f.text({ name: 'start', label: 'Уже отложено', hint: 'если есть — попадёт в Сундук', placeholder: '0', inputmode: 'decimal', suffix: FT.u.currencySymbol(), value: g ? (g.startAmount ? String(g.startAmount) : '') : (preset.start ? String(preset.start) : '') })}
        ${f.chips({ name: 'type', label: 'Тип цели', items: G.TYPES, value: type })}
        ${g ? `<button type="button" class="btn btn--danger btn--sm" data-action="del-goal" data-id="${g.id}">${icon('trash')}Удалить цель</button>` : ''}
      </form>`,
      submit: {
        label: g ? 'Сохранить' : 'Поставить цель',
        onSubmit: (v, form) => {
          const name = String(v.name || '').trim();
          if (!name) return ui.fail(form, 'name', 'Назовите цель, например «iPad»');
          const target = forms.readAmount(form, v, 'target');
          if (target === false) return false;
          const start = forms.readAmount(form, v, 'start', { allowEmpty: true });
          if (start === false) return false;
          const deadline = v.term === 'custom' ? v.deadline : G.termDate(today(), Number(v.term));
          if (!ISO.test(deadline || '')) return ui.fail(form, 'deadline', 'Укажите дату');
          if (deadline < today()) return ui.fail(form, 'deadline', 'Эта дата уже прошла — выберите будущую');
          if (start >= target) return ui.fail(form, 'start', 'Отложено уже не меньше нужной суммы — цель собрана');
          const id = store.upsertGoal({ id: g && g.id, name, type: v.type || 'other', target, startAmount: start, deadline });
          if (!g && preset.wishId) store.linkWishGoal(preset.wishId, id);
          const it = G.plan(st(), today()).items.find((x) => x.id === id);
          const msg = g ? 'Цель обновлена' : (it ? `Цель «${name}» поставлена. Откладывать — около ${m0(it.monthly)} в месяц` : `Цель «${name}» поставлена`);
          const onGoals = FT.app && FT.app.route() === 'goals';
          ui.toast(msg, onGoals ? {} : { action: { label: 'Открыть', onClick: () => { location.hash = '#/goals'; } }, ms: 6000 });
          return true;
        },
      },
      onMount: (root, form) => {
        if (!form) return;
        const prev = root.querySelector('[data-preview]');
        let typeTouched = !!g || !!preset.type;
        const read = () => {
          const target = FT.u.parseAmount(form.elements.target.value);
          const start = form.elements.start.value.trim() === '' ? 0 : FT.u.parseAmount(form.elements.start.value);
          const termVal = form.elements.term.value;
          const deadline = termVal === 'custom' ? form.elements.deadline.value : G.termDate(today(), Number(termVal));
          return { target, start, deadline };
        };
        const refresh = () => {
          const { target, start, deadline } = read();
          const ok = !Number.isNaN(target) && target > 0 && ISO.test(deadline || '') && deadline >= today();
          if (!ok || Number.isNaN(start)) { prev.innerHTML = previewEmpty; return; }
          if (start >= target) { prev.innerHTML = '<p class="muted gprev__hint">Отложено уже не меньше нужной суммы — цель собрана.</p>'; return; }
          const draft = { id: g ? g.id : '__draft', name: form.elements.name.value, type: form.elements.type.value, target, startAmount: start, deadline, createdAt: g ? g.createdAt : today(), status: 'active' };
          const plan = G.plan(st(), today(), draft);
          prev.innerHTML = previewHtml(plan.items.find((x) => x.id === draft.id), plan, G.squeezed(st(), today(), draft));
        };
        // значок подбирается по названию, пока вы сами его не выбрали
        form.addEventListener('change', (e) => { if (e.target.name === 'type' && e.isTrusted) typeTouched = true; });
        form.elements.name.addEventListener('input', () => {
          if (typeTouched) return;
          const guess = G.guessType(form.elements.name.value);
          const radio = guess && form.querySelector(`input[name="type"][value="${guess}"]`);
          if (radio) radio.checked = true;
        });
        form.addEventListener('input', refresh);
        form.addEventListener('change', refresh);
        refresh();
      },
    });
  };

  /* принять предложенный срок прямо в форме */
  ui.on('goal-take-fit', (el) => {
    const form = document.getElementById('sheet-form');
    if (!form) return;
    form.querySelector('input[name="term"][value="custom"]').checked = true;
    form.elements.deadline.value = el.dataset.date;
    form.dispatchEvent(new Event('change', { bubbles: true }));
  });

  /* ---------- взнос в цель ---------- */
  forms.goalMoney = (goalId) => {
    const now = today();
    const active = st().goals.filter((x) => x.status === 'active');
    if (!active.length) { ui.toast('Сначала поставьте цель'); forms.goal(); return; }
    const plan = G.plan(st(), now);
    const first = plan.items.find((i) => i.id === goalId) || plan.items.find((i) => i.toPay > 0) || plan.items[0];
    const byId = (id) => plan.items.find((i) => i.id === id);
    const planned = first.toPay;
    ui.sheet.open({
      title: 'Взнос в цель',
      body: `<form class="form">
        ${active.length > 1 ? f.select({ name: 'goalId', label: 'В какую цель', value: first.id, options: plan.items.map((i) => ({ value: i.id, label: `${i.goal.name} — собрано ${m0(i.saved)} из ${m0(i.goal.target)}` })) }) : `<input type="hidden" name="goalId" value="${esc(first.id)}">`}
        ${f.segmented({ name: 'dir', value: 'in', items: [{ value: 'in', label: 'Внести' }, { value: 'out', label: 'Забрать' }] })}
        ${f.amount({ value: planned > 0 ? String(planned) : '' })}
        <button type="button" class="btn btn--sm btn--lime" data-action="fill-gap" data-amount="${planned}" data-plan-btn ${planned > 0 ? '' : 'hidden'}>${icon('flag')}По плану на месяц: <span data-plan-sum>${esc(m0(planned))}</span></button>
        ${f.date({})}
        <p class="faint gform-note" style="font-size:13px" data-note></p>
      </form>`,
      submit: {
        label: 'Сохранить',
        onSubmit: (v, form) => {
          const amount = forms.readAmount(form, v);
          if (amount === false) return false;
          const g = st().goals.find((x) => x.id === v.goalId);
          if (!g) return false;
          const saved = G.saved(st(), g);
          const canTake = Math.min(saved, Math.max(0, S.savings(st())));
          if (v.dir === 'out' && amount > canTake + 0.005) return ui.fail(form, 'amount', canTake < saved - 0.005 ? `В Сундуке сейчас только ${m0(canTake)}` : `На цели только ${m0(saved)}`);
          if (v.dir === 'out' && v.date > today()) return ui.fail(form, 'date', 'Забрать можно сегодняшним или прошедшим числом');
          store.addGoalMoney({ goalId: g.id, dir: v.dir, amount, date: v.date });
          if (v.dir === 'out') { ui.toast(`Забрано из цели «${g.name}»: ${m0(amount)}`); return true; }
          const left = Math.max(0, round2(g.target - saved - amount));
          ui.toast(left === 0 ? `Цель «${g.name}» собрана. Остаётся её исполнить` : `Отложено на «${g.name}»: ${m0(amount)}. Осталось ${m0(left)}`);
          return true;
        },
      },
      onMount: (root, form) => {
        if (!form) return;
        const note = root.querySelector('[data-note]');
        const sync = () => {
          const id = form.elements.goalId.value;
          const it = byId(id);
          const btn = root.querySelector('[data-plan-btn]');
          if (btn && it) {
            btn.dataset.amount = String(it.toPay);
            root.querySelector('[data-plan-sum]').textContent = m0(it.toPay);
            btn.hidden = !(form.elements.dir.value === 'in' && it.toPay > 0);
          }
          note.textContent = form.elements.dir.value === 'in'
            ? `Деньги переедут с основного баланса (сейчас ${m0(S.balance(st()))}) в накопления — в «Сундук Аркада» — и закрепятся за целью.`
            : 'Деньги вернутся из цели на основной баланс.';
        };
        form.addEventListener('change', sync);
        sync();
      },
    });
  };

  /* ---------- цель достигнута ---------- */
  forms.goalDone = (goalId) => {
    const g = st().goals.find((x) => x.id === goalId);
    if (!g) return;
    const saved = G.saved(st(), g);
    ui.sheet.open({
      title: 'Цель достигнута',
      body: `<form class="form">
        <p class="muted" style="max-width:44ch">«${esc(g.name)}» — вы довели это до конца. Запишите покупку, чтобы накопления и история сошлись.</p>
        ${f.amount({ name: 'amount', label: 'Сколько потратили', value: String(saved > 0 ? saved : g.target), autofocus: false })}
        ${f.select({ name: 'category', label: 'Категория расхода', value: TYPE_CATEGORY[g.type] || 'other', options: cats.list('expense', st()).map((c) => ({ value: c.id, label: c.name })) })}
        ${f.date({})}
        ${f.switch({ name: 'spend', title: 'Списать деньги из накоплений', text: 'Запишу расход и уберу эти деньги из Сундука. Если выключить, цель просто закроется.', checked: true })}
      </form>`,
      submit: {
        label: 'Готово',
        onSubmit: (v, form) => {
          const amount = forms.readAmount(form, v, 'amount', { allowEmpty: true });
          if (amount === false) return false;
          store.completeGoal({ goalId, amount, spend: !!v.spend && amount > 0, category: v.category || 'other', date: v.date });
          ui.toast(`Цель «${g.name}» достигнута. Это стоит отметить`);
          return true;
        },
      },
    });
  };

  /* ---------- «Обычные траты в месяц» ----------
     Эти деньги вычитаются из дохода при расчёте «Сколько у вас свободно». Если их не указать, берём среднее по записям,
     а пока записей мало — правило Аркада (70% дохода на жизнь). */
  const SPEND_BASIS = { history: (e) => `среднее за ${e.months} ${FT.u.plural(e.months, ['прошлый месяц', 'прошлых месяца', 'прошлых месяцев'])}`, forecast: () => 'прогноз по записям этого месяца', none: () => 'записей пока мало — считаю по правилу Аркада', manual: () => 'указано вами' };
  forms.spend = () => {
    const s = st();
    const est = S.spendEstimate(s, today());
    const manual = Number(s.settings.monthlySpend) || 0;
    ui.sheet.open({
      title: 'Обычные траты в месяц',
      body: `<form class="form">
        <p class="muted" style="max-width:46ch">Еда, транспорт, развлечения — всё, кроме обязательных платежей, долгов, целей и крупных разовых покупок. Эти деньги я вычитаю из дохода, когда считаю, сколько можно откладывать.</p>
        ${f.amount({ name: 'amount', label: 'Сколько вы тратите в месяц', hint: 'пусто — считаю по записям', value: manual ? String(manual) : '', autofocus: false })}
        <p class="faint" style="font-size:13.5px">${est.basis === 'manual' ? 'Сейчас стоит ваше число.' : `Сейчас по записям: <b class="num">${est.value > 0 ? esc(m0(est.value)) : '—'}</b> — ${SPEND_BASIS[est.basis](est)}.`}</p>
        ${manual ? `<button type="button" class="btn btn--ghost btn--sm" data-action="spend-auto">Считать по записям</button>` : ''}
      </form>`,
      submit: {
        label: 'Сохранить',
        onSubmit: (v, form) => {
          const a = forms.readAmount(form, v, 'amount', { allowEmpty: true });
          if (a === false) return false;
          store.setSettings({ monthlySpend: a || 0 });
          ui.toast(a > 0 ? 'Обычные траты сохранены' : 'Траты считаются по записям');
          return true;
        },
      },
    });
  };

  /* ---------- действия ---------- */
  ui.on('cap-spend', () => forms.spend());
  ui.on('spend-auto', () => { store.setSettings({ monthlySpend: 0 }); ui.sheet.close(); ui.toast('Траты снова считаются по записям'); });
  ui.on('qa-goal-add', () => forms.goalMoney());
  ui.on('goal-add', (el) => forms.goalMoney(el.dataset.id));
  ui.on('goal-edit', (el) => forms.goal(el.dataset.id));
  ui.on('goal-done', (el) => forms.goalDone(el.dataset.id));
  ui.on('del-goal', (el) => {
    ui.sheet.close();
    ui.undoable('Цель удалена. Отложенные деньги остались в накоплениях', () => store.deleteGoal(el.dataset.id));
  });
})(window.FT = window.FT || {});
