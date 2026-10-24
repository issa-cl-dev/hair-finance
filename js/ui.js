/* ==========================================================================
   Hair Finance — UI-кирпичики: действия, шторка, тост, подсказка, формы, тема
   ========================================================================== */
(function (FT) {
  'use strict';

  const { esc } = FT.u;
  const $ = (s, r = document) => r.querySelector(s);
  const ui = {};

  /* ---------- делегирование кликов по data-action ---------- */
  const acts = {};
  ui.on = (name, fn) => { acts[name] = fn; };
  document.addEventListener('click', (e) => {
    const sc = e.target.closest('[data-sheet-close]');
    if (sc) { ui.sheet.close(); return; }
    const el = e.target.closest('[data-action]');
    if (!el || el.disabled) return;
    const fn = acts[el.dataset.action];
    if (!fn) return;
    e.preventDefault();
    FT.tg.haptic('light');
    fn(el, e);
  });

  /* ---------- высота без рывков ----------
     hold — пока блоком «управляют» (двигают ползунок), он не сжимается: высота только растёт, и всё, что ниже,
     не прыгает вверх-вниз при каждом шаге. Через паузу высота плавно «отпускается» до нужной. */
  /* На телефоне плавное «усыхание» не включаем: в WebView Telegram/Safari анимации не по compositor'у иногда замирают до следующего
     касания, и блок оставался растянутым (пустота внизу карточки). Лучше мгновенно и без пустоты. */
  const touchy = () => !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  ui.relax = (el) => {
    if (touchy()) { el.style.transition = ''; el.style.minHeight = ''; return; }
    const cur = el.offsetHeight;
    el.style.transition = 'none';
    el.style.minHeight = '0px';
    const nat = el.offsetHeight;
    if (nat >= cur - 1) { el.style.minHeight = ''; el.style.transition = ''; return; }
    el.style.minHeight = `${cur}px`;
    void el.offsetHeight;
    const sec = Math.min(0.7, 0.28 + (cur - nat) / 4000);   // чем больше перемена, тем плавнее и дольше
    el.style.transition = `min-height ${sec}s cubic-bezier(.4,0,.2,1)`;
    el.style.minHeight = `${nat}px`;
    setTimeout(() => { el.style.minHeight = ''; el.style.transition = ''; }, sec * 1000 + 80);
  };
  ui.hold = (el, ms = 800) => {
    if (!el) return;
    const keep = Math.max(el.offsetHeight, parseFloat(el.style.minHeight) || 0);
    el.style.transition = 'none';
    el.style.minHeight = `${keep}px`;
    clearTimeout(el._hold);
    el._hold = setTimeout(() => ui.relax(el), ms);
  };

  /* ---------- подсказка (tooltip) ---------- */
  let tipEl = null;
  ui.tip = {
    show(x, y, html) {
      if (!tipEl) { tipEl = document.createElement('div'); tipEl.className = 'tip'; tipEl.setAttribute('aria-hidden', 'true'); document.body.appendChild(tipEl); }
      tipEl.innerHTML = html;
      const w = tipEl.offsetWidth, h = tipEl.offsetHeight;
      tipEl.style.left = `${Math.min(Math.max(8, x - w / 2), window.innerWidth - w - 8)}px`;
      tipEl.style.top = `${Math.max(8, y - h - 10)}px`;
      tipEl.classList.add('is-on');
      // на телефоне подсказка не должна висеть, если палец давно ушёл: каждый новый показ продлевает её ещё на несколько секунд
      clearTimeout(tipEl._t);
      if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) tipEl._t = setTimeout(() => tipEl.classList.remove('is-on'), 3500);
    },
    hide() { if (tipEl) tipEl.classList.remove('is-on'); },
  };

  /* ---------- тост ---------- */
  ui.toast = (text, { action, ms = 4500, tone, icon } = {}) => {
    const host = $('#toasts');
    if (!host) return;
    while (host.children.length >= 2) host.firstElementChild.remove();
    const el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('role', 'status');
    el.innerHTML = `${icon ? `<i class="toast__icon" aria-hidden="true">${FT.icon(icon)}</i>` : ''}<span>${esc(text)}</span>${action ? `<button type="button">${esc(action.label)}</button>` : ''}`;
    host.appendChild(el);
    document.body.classList.add('has-toast');
    FT.tg.haptic(tone === 'error' ? 'error' : 'success');
    let timer;
    const kill = () => {
      clearTimeout(timer);
      el.classList.add('is-out');
      setTimeout(() => { el.remove(); if (!host.children.length) document.body.classList.remove('has-toast'); }, 260);
    };
    if (action) el.querySelector('button').addEventListener('click', (e) => { e.stopPropagation(); action.onClick(); kill(); });
    // нажатие на само окошко — плавно закрывает его (кнопка действия, например «Отменить», работает как работала)
    el.addEventListener('click', kill);
    timer = setTimeout(kill, ms);
    return kill;
  };

  /** Удаление с возможностью отмены: делаем снимок до, возвращаем после нажатия «Отменить». */
  ui.undoable = (text, mutate) => {
    const snap = FT.store.snapshot();
    mutate();
    ui.toast(text, { action: { label: 'Отменить', onClick: () => FT.store.restore(snap) }, ms: 6000 });
  };

  /* ---------- сегменты со скользящей «таблеткой» ----------
     Положение запоминается по ключу data-seg, поэтому после перерисовки экрана таблетка
     плавно доезжает от прошлого места до нового, а не появляется на месте. */
  const segPos = {};
  ui.segments = (root, { animate = true } = {}) => {
    root.querySelectorAll('.segmented').forEach((seg) => {
      const key = seg.dataset.seg;
      let thumb = seg.querySelector(':scope > .seg-thumb');
      if (!thumb) {
        thumb = document.createElement('i');
        thumb.className = 'seg-thumb';
        thumb.setAttribute('aria-hidden', 'true');
        seg.prepend(thumb);
      }
      const active = () => {
        const p = seg.querySelector('[aria-pressed="true"]');
        if (p) return p;
        const c = seg.querySelector('input:checked');
        return c ? c.closest('label') : null;
      };
      const put = (pos, smooth) => {
        if (!smooth) thumb.style.transition = 'none';
        thumb.style.opacity = 1;
        thumb.style.width = `${pos.w}px`;
        thumb.style.height = `${pos.h}px`;
        thumb.style.transform = `translate(${pos.x}px, ${pos.y}px)`;
        if (!smooth) { void thumb.offsetWidth; thumb.style.transition = ''; }
      };
      const place = (smooth) => {
        const a = active();
        if (!a || !seg.offsetWidth) { thumb.style.opacity = 0; return; }
        const pos = { x: a.offsetLeft, y: a.offsetTop, w: a.offsetWidth, h: a.offsetHeight };
        put(pos, smooth);
        if (key) segPos[key] = pos;
      };
      seg.classList.add('has-thumb');
      if (animate && key && segPos[key]) {
        put(segPos[key], false);
        requestAnimationFrame(() => place(true));
      } else place(false);
      seg.addEventListener('change', () => place(true));
      if (window.ResizeObserver) {
        let w = seg.offsetWidth;
        new ResizeObserver(() => { if (seg.offsetWidth !== w) { w = seg.offsetWidth; place(false); } }).observe(seg);
      }
    });
  };

  /* ---------- горизонтальные «карусели» ----------
     Всё, что листается вбок (категории-чипы, длинные переключатели), получает обёртку .hs: у края, за которым есть
     ещё элементы, — лёгкое размытие (оно исчезает, когда долистали до конца). Положение карусели переживает
     перерисовку, а выбранный чип всегда оказывается в зоне видимости. */
  const HS = '.chips--scroll, .flow-tools .segmented';
  const hsKey = (el) => el.dataset.hs || el.dataset.seg || '';
  const hsPaint = (box) => {
    const el = box.firstElementChild;
    const max = el.scrollWidth - el.clientWidth;
    box.classList.toggle('has-left', max > 2 && el.scrollLeft > 2);
    box.classList.toggle('has-right', max > 2 && el.scrollLeft < max - 2);
  };
  /** Положение каруселей до перерисовки: { ключ: scrollLeft }. */
  ui.hscrollState = (root) => {
    const m = {};
    root.querySelectorAll(HS).forEach((el) => { const k = hsKey(el); if (k) m[k] = el.scrollLeft; });
    return m;
  };
  ui.hscroll = (root = document, saved = null) => {
    root.querySelectorAll(HS).forEach((el) => {
      let box = el.parentElement;
      if (!box || !box.classList.contains('hs')) {
        box = document.createElement('div');
        box.className = `hs${el.classList.contains('chips--scroll') ? ' hs--bleed' : ''}`;
        el.replaceWith(box);
        box.appendChild(el);
      }
      const k = hsKey(el);
      if (saved && k && saved[k]) el.scrollLeft = saved[k];
      const on = el.querySelector('[aria-pressed="true"]');
      if (on) {
        const er = el.getBoundingClientRect(), or = on.getBoundingClientRect();
        const l = or.left - er.left + el.scrollLeft, r = l + or.width, view = el.clientWidth;
        if (l < el.scrollLeft + 8 || r > el.scrollLeft + view - 8) el.scrollLeft = Math.max(0, l - (view - or.width) / 2);
      }
      hsPaint(box);
    });
  };
  document.addEventListener('scroll', (e) => {
    const t = e.target;
    if (t && t.parentElement && t.parentElement.classList && t.parentElement.classList.contains('hs')) hsPaint(t.parentElement);
  }, { capture: true, passive: true });
  window.addEventListener('resize', () => document.querySelectorAll('.hs').forEach(hsPaint));
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => document.querySelectorAll('.hs').forEach(hsPaint));

  /* ---------- шторка ---------- */
  const dlg = $('#sheet');
  const titleEl = $('#sheet-title');
  const bodyEl = $('#sheet-body');
  const footEl = $('#sheet-foot');
  const panelEl = dlg ? dlg.querySelector('.sheet__panel') : null;
  let cur = null, closeTimer = 0, returnFocus = null;

  const clearErrors = (form) => {
    form.querySelectorAll('.has-error').forEach((n) => n.classList.remove('has-error'));
    form.querySelectorAll('.field__error').forEach((n) => { n.textContent = ''; });
  };
  ui.read = (form) => {
    const out = {};
    new FormData(form).forEach((v, k) => { out[k] = v; });
    form.querySelectorAll('input[type=checkbox]').forEach((c) => { out[c.name] = c.checked; });
    return out;
  };
  /** Показать ошибку под полем и вернуть false (удобно: return ui.fail(...)). */
  ui.fail = (form, name, msg) => {
    const input = form.elements[name];
    const field = (input && input.closest && input.closest('.field')) || form.querySelector(`[data-field="${name}"]`);
    if (field) {
      field.classList.add('has-error');
      const err = field.querySelector('.field__error');
      if (err) err.textContent = msg;
      const live = field.querySelector('[data-amount-note]');   // живая подсказка про опечатку уступает место ошибке — не дублируем
      if (live && live.textContent === msg) live.hidden = true;
    }
    const target = input && (input.length ? input[0] : input);
    if (target && target.focus) target.focus({ preventScroll: false });
    FT.tg.haptic('error');
    return false;
  };

  /* ---------- суммы: пробелы между тысячами прямо во время ввода ---------- */
  const DEC = 'input[inputmode="decimal"]';
  const normSig = (str) => str.replace(/[\u2212\u2013]/g, '-').replace(/\./g, ',').replace(/[^\d,\-]/g, '');
  /** Подсказка под полем суммы: «Похоже на опечатку — проверьте сумму» (создаётся при первой надобности). */
  const amountNote = (inp, show) => {
    const field = inp.closest('.field');
    if (!field) return;
    let note = field.querySelector('[data-amount-note]');
    if (!show) { if (note) note.hidden = true; return; }
    if (!note) {
      note = document.createElement('p');
      note.className = 'field__note field__note--warn';
      note.dataset.amountNote = '';
      note.setAttribute('role', 'status');
      (field.querySelector('.field__control') || inp).after(note);
    }
    note.textContent = FT.u.AMOUNT_TYPO;
    note.hidden = false;
  };
  document.addEventListener('beforeinput', (e) => {
    const t = e.target;
    if (t && t.matches && t.matches(DEC)) { t._pv = t.value; t._ps = t.selectionStart; t._pe = t.selectionEnd; }
  });
  document.addEventListener('input', (e) => {
    const inp = e.target;
    if (!inp || !inp.matches || !inp.matches(DEC)) return;
    let old = inp.value;
    let pos = inp.selectionStart == null ? old.length : inp.selectionStart;
    // Backspace по пробелу-разделителю удаляет и цифру перед ним — иначе курсор «застревает» на пробеле
    if (e.inputType === 'deleteContentBackward' && inp._ps != null && inp._ps === inp._pe && /\s/.test((inp._pv || '')[inp._ps - 1] || '')) {
      old = old.slice(0, pos - 1) + old.slice(pos);
      pos -= 1;
    }
    const maxDec = inp.dataset.dec != null ? Number(inp.dataset.dec) : 2;
    const res = FT.u.cleanAmount(old, maxDec, { paste: /^insertFrom(Paste|Drop)/.test(e.inputType || '') });
    amountNote(inp, res.issue);
    if (res.issue) return;   // буквы, лишние знаки и разделители не выбрасываем молча: поле остаётся как есть, под ним — подсказка
    const next = res.text;
    const addedZero = /^-?0,/.test(next) && !/^-?0,/.test(normSig(old));   // набрали «,» первой → «0,»
    const target = normSig(old.slice(0, pos)).length + (addedZero ? 1 : 0);
    if (next === inp.value) return;
    inp.value = next;
    let count = 0, np = 0;
    while (np < next.length && count < target) { if (/[\d,\-]/.test(next[np])) count += 1; np += 1; }
    try { inp.setSelectionRange(np, np); } catch (err) { /* тип поля не поддерживает выбор */ }
  });
  /* Поле суммы выровнено вправо (цифры у знака валюты). Касание по цифрам ставит курсор, куда нажали, — его можно
     двигать и править любую цифру; касание по пустому месту слева или по знаку валюты — курсор в конец числа,
     а не перед первой цифрой. */
  const measureCtx = typeof document !== 'undefined' && document.createElement('canvas').getContext ? document.createElement('canvas').getContext('2d') : null;
  const caretToEnd = (inp) => { const n = inp.value.length; try { inp.setSelectionRange(n, n); } catch (err) { /* не поддерживается */ } };
  document.addEventListener('click', (e) => {
    const t = e.target;
    if (!t || !t.closest) return;
    const ctl = t.closest('.field--amount .field__control');
    if (!ctl) return;
    const inp = ctl.querySelector('input');
    if (!inp) return;
    if (t !== inp) { inp.focus({ preventScroll: true }); caretToEnd(inp); return; }
    if (!inp.value || inp.selectionStart !== inp.selectionEnd || !measureCtx) return;
    const cs = getComputedStyle(inp);
    measureCtx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const textW = measureCtx.measureText(inp.value).width + (parseFloat(cs.letterSpacing) || 0) * inp.value.length;
    const textLeft = inp.clientWidth - (parseFloat(cs.paddingRight) || 0) - textW;
    if (e.offsetX < textLeft - 8) caretToEnd(inp);
  });

  /** Привести уже вписанные значения к виду «12 500,5». */
  ui.formatInputs = (root) => {
    root.querySelectorAll(DEC).forEach((inp) => {
      if (inp.value.trim() !== '') inp.value = FT.u.formatAmountInput(inp.value, inp.dataset.dec != null ? Number(inp.dataset.dec) : 2);
    });
  };

  const bindForm = (form, o) => {
    form.id = 'sheet-form';
    form.noValidate = true;
    ui.formatInputs(form);   // суммы: пробелы между тысячами сразу в поле
    // поля, видимые только при выбранном значении: data-show-when="name=value"
    const sync = () => {
      form.querySelectorAll('[data-show-when]').forEach((el) => {
        const [n, v] = el.dataset.showWhen.split('=');
        const ctl = form.elements[n];
        const val = ctl && (ctl.value !== undefined ? ctl.value : '');
        el.hidden = val !== v;
      });
    };
    form.addEventListener('change', sync);
    sync();
    const plan = (e) => {
      const inp = e.target;
      if (!inp.matches || !inp.matches('input[data-plan]')) return;
      const note = inp.closest('.field').querySelector('[data-plan-note]');
      const t = ui.plannedText(inp.value);
      note.textContent = t;
      note.hidden = !t;
    };
    form.addEventListener('input', plan);
    form.addEventListener('change', plan);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      clearErrors(form);
      const res = o.submit && o.submit.onSubmit ? o.submit.onSubmit(ui.read(form), form) : true;
      if (res !== false) ui.sheet.close();
    });
  };

  ui.sheet = {
    isOpen: () => !!(dlg && dlg.open),
    open(o) {
      if (!dlg) return;
      cur = o;
      clearTimeout(closeTimer);
      titleEl.textContent = o.title || '';
      bodyEl.innerHTML = o.body || '';
      const foot = o.submit
        ? `<button type="submit" form="sheet-form" class="btn btn--block ${o.submit.danger ? 'btn--danger' : 'btn--ink'}">${esc(o.submit.label)}</button>`
        : (o.footer || '');
      footEl.innerHTML = foot;
      footEl.hidden = !foot;
      footEl.dataset.tgMain = 'off';
      if (!dlg.open) {
        returnFocus = document.activeElement;
        dlg.showModal();
        dlg.scrollTop = 0;   // страховка: браузер мог «подкрутить» окно к спрятанной за краем кнопке
        document.documentElement.classList.add('sheet-open');
      }
      requestAnimationFrame(() => requestAnimationFrame(() => dlg.classList.add('is-open')));
      const form = bodyEl.querySelector('form');
      if (form) bindForm(form, o);
      ui.segments(bodyEl, { animate: false });
      if (o.onMount) o.onMount(bodyEl, form);
      bodyEl.scrollTop = 0;
      // на телефоне поле сумм не фокусируем само: клавиатура, выезжающая одновременно с окном, и вызывает «прыжок»
      const af = bodyEl.querySelector('[data-autofocus]');
      const touch = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
      setTimeout(() => { if (af && !touch) af.focus({ preventScroll: true }); else if (panelEl) panelEl.focus({ preventScroll: true }); }, 140);
      FT.tg.setBack(() => ui.sheet.close());
      if (form && o.submit && FT.tg.active) {
        const ok = FT.tg.setMain({ text: o.submit.label, onClick: () => form.requestSubmit() });
        if (ok) footEl.dataset.tgMain = 'on';
      } else FT.tg.clearMain();
    },
    close() {
      if (!dlg || !dlg.open) return;
      const af = document.activeElement;
      if (af && af.blur && dlg.contains(af)) af.blur();   // клавиатура уходит вместе со шторкой
      dlg.classList.remove('is-open');
      FT.tg.clearMain();
      if (FT.app && FT.app.syncBack) setTimeout(FT.app.syncBack, 0); else FT.tg.setBack(null);
      ui.tip.hide();
      closeTimer = setTimeout(() => {
        dlg.close();
        document.documentElement.classList.remove('sheet-open');
        bodyEl.innerHTML = '';
        if (FT.app && FT.app.syncBack) FT.app.syncBack();
        if (returnFocus && returnFocus.focus && document.contains(returnFocus)) returnFocus.focus({ preventScroll: true });
        const c = cur; cur = null;
        document.dispatchEvent(new CustomEvent('hf:sheet-closed'));
        if (c && c.onClose) c.onClose();
      }, 380);
    },
  };
  if (dlg) dlg.addEventListener('cancel', (e) => { e.preventDefault(); ui.sheet.close(); });

  /** Подтверждение опасного действия. Возвращает Promise<boolean>. */
  ui.confirm = ({ title, text, label = 'Подтвердить', danger = true }) => new Promise((resolve) => {
    let answered = false;
    const done = (v) => { if (!answered) { answered = true; resolve(v); } };
    ui.sheet.open({
      title,
      body: `<p class="muted" style="max-width:42ch">${esc(text)}</p>`,
      footer: `<button class="btn btn--block ${danger ? 'btn--danger' : 'btn--ink'}" data-action="confirm-yes">${esc(label)}</button><button class="btn btn--block btn--ghost" data-sheet-close>Отмена</button>`,
      onClose: () => done(false),
    });
    ui.on('confirm-yes', () => { done(true); ui.sheet.close(); });
  });

  /* ---------- поля форм (строки HTML) ---------- */
  const f = {};
  const err = '<div class="field__error" role="alert"></div>';
  f.amount = ({ name = 'amount', value = '', label = 'Сумма', hint = '', autofocus = true } = {}) =>
    `<div class="field field--amount" data-field="${name}"><label class="field__label" for="f-${name}"><span>${esc(label)}</span>${hint ? `<span class="field__hint">${esc(hint)}</span>` : ''}</label>`
    + `<div class="field__control"><input id="f-${name}" name="${name}" type="text" inputmode="decimal" autocomplete="off" placeholder="0" value="${esc(value)}"${autofocus ? ' data-autofocus' : ''}><span class="field__suffix">${esc(FT.u.currencySymbol())}</span></div>${err}</div>`;
  f.text = ({ name, label, value = '', placeholder = '', hint = '', inputmode = '', suffix = '', maxlength = 80, type = 'text', autofocus = false } = {}) =>
    `<div class="field" data-field="${name}"><label class="field__label" for="f-${name}"><span>${esc(label)}</span>${hint ? `<span class="field__hint">${esc(hint)}</span>` : ''}</label>`
    + `<div class="field__control"><input id="f-${name}" name="${name}" type="${type}"${inputmode ? ` inputmode="${inputmode}"` : ''} autocomplete="off" maxlength="${maxlength}" placeholder="${esc(placeholder)}" value="${esc(value)}"${autofocus ? ' data-autofocus' : ''}>${suffix ? `<span class="field__suffix">${esc(suffix)}</span>` : ''}</div>${err}</div>`;
  /** Подсказка под датой операции: будущая дата = «запланировано», в баланс попадёт в свой день. */
  ui.plannedText = (iso) => (iso && iso > FT.u.today() ? `Запланировано: попадёт в баланс ${FT.u.fmtDay(iso)}` : '');
  const planNote = (iso) => { const t = ui.plannedText(iso); return `<p class="field__note" data-plan-note${t ? '' : ' hidden'}>${esc(t)}</p>`; };
  f.date = ({ name = 'date', value, label = 'Дата' } = {}) => {
    const v = value || FT.u.today();
    const op = name === 'date';   // дата операции (а не срок цели)
    return `<div class="field" data-field="${name}"><label class="field__label" for="f-${name}"><span>${esc(label)}</span></label><div class="field__control"><input id="f-${name}" name="${name}" type="date" value="${esc(v)}"${op ? ' data-plan' : ''}></div>${op ? planNote(v) : ''}${err}</div>`;
  };
  f.textarea = ({ name, label, value = '', placeholder = '', maxlength = 500 } = {}) =>
    `<div class="field" data-field="${name}"><label class="field__label" for="f-${name}"><span>${esc(label)}</span></label><div class="field__control"><textarea id="f-${name}" name="${name}" maxlength="${maxlength}" placeholder="${esc(placeholder)}">${esc(value)}</textarea></div>${err}</div>`;
  f.select = ({ name, label, options, value }) =>
    `<div class="field" data-field="${name}"><label class="field__label" for="f-${name}"><span>${esc(label)}</span></label><div class="field__control"><select id="f-${name}" name="${name}">${options.map((o) => `<option value="${esc(o.value)}"${String(o.value) === String(value) ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</select>${FT.icon('chev-d', { size: 18 })}</div>${err}</div>`;
  /** Радио-чипы категорий. kind — если нужно разрешить «Своя». */
  f.chips = ({ name, label, items, value, kind, scroll = false }) => {
    const chips = items.map((c) => `<label class="chip"><input type="radio" name="${name}" value="${esc(c.id)}"${c.id === value ? ' checked' : ''}><span>${c.icon ? FT.icon(c.icon) : ''}${esc(c.name)}</span></label>`).join('');
    const custom = kind
      ? `<label class="chip"><input type="radio" name="${name}" value="__new"><span>${FT.icon('plus')}Своя</span></label>`
      : '';
    const extra = kind ? `<div data-show-when="${name}=__new" hidden>${f.text({ name: 'newCategory', label: 'Название своей категории', placeholder: 'Например, «Питомец»', maxlength: 32 })}</div>` : '';
    return `<div class="field" data-field="${name}"><div class="field__label"><span>${esc(label)}</span></div><div class="chips${scroll ? ' chips--scroll' : ''}" role="radiogroup" aria-label="${esc(label)}">${chips}${custom}</div>${extra}${err}</div>`;
  };
  f.segmented = ({ name, items, value, full = true, key = '' }) =>
    `<div class="segmented${full ? ' segmented--full' : ''}"${key ? ` data-seg="${key}"` : ''} role="radiogroup">${items.map((i) => `<label><input type="radio" name="${name}" value="${esc(i.value)}"${i.value === value ? ' checked' : ''}>${i.icon ? FT.icon(i.icon, { size: 16 }) : ''}${esc(i.label)}</label>`).join('')}</div>`;
  f.switch = ({ name, title, text = '', checked = false }) =>
    `<label class="switch"><span class="switch__text"><b>${esc(title)}</b>${text ? `<span>${esc(text)}</span>` : ''}</span><input type="checkbox" name="${name}"${checked ? ' checked' : ''}><span class="switch__ui" aria-hidden="true"></span></label>`;
  ui.f = f;

  /** Разрешает «Своя» категорию: возвращает id для сохранения. */
  ui.resolveCategory = (kind, values) => (values.category === '__new'
    ? FT.store.addCustomCategory(kind, values.newCategory)
    : values.category);

  /* ---------- тема ---------- */
  const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  FT.theme = {
    scheme() {
      const mode = FT.store.get().settings.theme;
      if (mode === 'light' || mode === 'dark') return mode;
      return FT.tg.colorScheme() || (mq && mq.matches ? 'dark' : 'light');
    },
    apply() {
      const scheme = this.scheme();
      document.documentElement.dataset.theme = scheme;
      const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#e2ddd5';
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', bg);
      FT.tg.syncColors(bg);
    },
  };
  if (mq && mq.addEventListener) mq.addEventListener('change', () => FT.theme.apply());

  FT.ui = ui;
})(window.FT = window.FT || {});
