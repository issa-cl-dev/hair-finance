/* ==========================================================================
   Hair Finance — Настройки
   Профиль · внешний вид · деньги и правило Аркада · данные · заглушки на будущее.
   ========================================================================== */
(function (FT) {
  'use strict';

  const { esc, parseAmount, today: todayFn } = FT.u;
  const { icon, ui, store } = FT;
  const f = ui.f;
  const settings = { title: 'Настройки' };

  const SOON = [
    { icon: 'lock', title: 'Личный кабинет и синхронизация', text: 'Вход и общие данные между телефоном и компьютером. Сейчас всё хранится только на этом устройстве.' },
    { icon: 'bot', title: 'ИИ-помощник', text: 'Отвечает на вопросы о ваших деньгах и предлагает план прямо в чате.' },
    { icon: 'bell', title: 'Напоминания о платежах', text: 'Сообщение от бота в Telegram за день до срока.' },
    { icon: 'upload', title: 'Импорт выписок из банка', text: 'Загрузка CSV — операции появятся сами.' },
    { icon: 'users', title: 'Общий бюджет с друзьями', text: 'Делить расходы и вместе идти к цели.' },
    { icon: 'repeat', title: 'Автовзносы в цели', text: 'Напомню в день зарплаты, сколько отложить на каждую цель.' },
  ];

  const savebar = () => `<div class="savebar"><span class="savebar__state" data-save-state aria-live="polite">${icon('check')}<span>Всё сохранено</span></span><button type="button" class="btn btn--sm btn--ghost is-quiet" data-action="set-save" data-save-btn>Сохранено</button></div>`;
  const sw = (name, title, text, checked) => `<div class="setrow">${f.switch({ name, title, text, checked })}</div>`;

  /* ---------- источники дохода ---------- */
  const sourcesCard = (s) => {
    const S = FT.sel;
    const list = (s.incomeSources || []).slice().sort((a, b) => a.day - b.day || (a.name < b.name ? -1 : 1));
    const live = S.incomeSources(s);
    const days = S.payDays(s);
    const total = S.incomeMonthly(s);
    const dayWord = days.length ? `деньги приходят ${days.map((d) => `${d}-го`).join(' и ')}` : '';
    const row = (x) => `<button type="button" class="row" data-action="isrc-open" data-id="${x.id}"${x.active ? '' : ' style="opacity:.6"'}>
        <span class="row__icon row__icon--pos">${icon('arrow-in')}</span>
        <span class="row__main"><span class="row__title" style="display:block">${esc(x.name)}</span><span class="row__sub" style="display:block">${x.day}-го числа, каждый месяц${x.active ? '' : ' · выключен'}</span></span>
        <span class="row__side"><span class="row__amount num sensitive pos">+${esc(FT.u.money(x.amount, { decimals: 0 }))}</span></span></button>`;
    return `<section class="card t-set" style="--i:2" aria-labelledby="h-src">
        <div class="card__head"><div><h2 class="card__title" id="h-src">Источники дохода</h2>
          <span class="card__sub">${live.length ? `<span class="num sensitive">${esc(FT.u.money(total, { decimals: 0 }))}</span> в месяц${dayWord ? ` · ${dayWord}` : ''}` : 'Зарплата, проекты, аванс — по отдельности'}</span></div>
          <button type="button" class="btn btn--sm btn--ink" data-action="isrc-new">${icon('plus')}Добавить</button></div>
        ${list.length ? FT.v.sbox('isrc', list.length, 5, `<div class="list">${list.map(row).join('')}</div>`)
    : '<p class="muted" style="max-width:52ch">Если доход приходит из нескольких мест или в разные числа — добавьте каждый источник отдельно. Я пойму, когда деньги придут, и покажу, хватит ли их до каждой выплаты. Если источник один, хватит поля «Доход в месяц» ниже.</p>'}
      </section>`;
  };

  settings.render = (s) => {
    const set = s.settings;
    const hasSrc = FT.sel.incomeSources(s).length > 0;   // источники дохода заменяют поля «Доход в месяц» и «Дни зарплаты»
    const tgOn = FT.tg.active;
    return `<div class="page settings">
      <header class="page-head" style="--i:0"><h1 class="page-title">Настройки</h1>
        <p class="page-sub">Всё остаётся на этом устройстве. Ничего не отправляется на сервер.</p></header>

      <section class="card t-set" style="--i:1" aria-labelledby="h-prof">
        <div class="card__head"><h2 class="card__title" id="h-prof">Профиль и вид</h2></div>
        <div class="form">
          <div class="field-row">
            ${f.text({ name: 'userName', label: 'Имя', value: set.userName, placeholder: tgOn && FT.tg.firstName() ? FT.tg.firstName() : 'Имя', maxlength: 24 })}
            ${f.text({ name: 'lastName', label: 'Фамилия', value: set.lastName || '', placeholder: 'Фамилия', maxlength: 32 })}
          </div>
          <p class="field__note" style="margin-top:-6px">В шапке приложения — латиницей, например «Issa Geraev».</p>
          ${f.select({ name: 'currency', label: 'Валюта', value: set.currency, options: FT.CURRENCIES.map((c) => ({ value: c.code, label: `${c.name} (${c.code})` })) })}
          <div class="field"><div class="field__label"><span>Тема</span></div>${f.segmented({ name: 'theme', key: 'theme', value: set.theme, items: [{ value: 'auto', label: 'Авто' }, { value: 'light', label: 'Светлая', icon: 'sun' }, { value: 'dark', label: 'Тёмная', icon: 'moon' }] })}</div>
          ${sw('hideAmounts', 'Скрывать суммы', 'Размывает цифры — удобно в людных местах', set.hideAmounts)}
        </div>
        ${savebar()}
      </section>

      ${sourcesCard(s)}

      <section class="card t-set" style="--i:2" aria-labelledby="h-money">
        <div class="card__head"><h2 class="card__title" id="h-money">Деньги и правило Аркада</h2></div>
        <div class="form">
          ${hasSrc ? `<div class="gnote">${icon('info')}<span>Доход в месяц — <b class="num sensitive">${esc(FT.u.money(FT.sel.incomeMonthly(s), { decimals: 0 }))}</b>, дни выплат — ${FT.sel.payDays(s).map((d) => `${d}-го`).join(' и ')}: беру из источников дохода выше.</span></div>` : f.text({ name: 'monthlyIncome', label: 'Доход в месяц', hint: 'пусто — по истории', value: set.monthlyIncome ? String(set.monthlyIncome) : '', inputmode: 'decimal', placeholder: '0', suffix: FT.u.currencySymbol() })}
          <div class="field-row field-row--wide">
            ${hasSrc ? '' : f.text({ name: 'payDays', label: 'Дни зарплаты и аванса', value: (set.payDays || []).join(', '), placeholder: 'например, 5, 20', maxlength: 16 })}
            ${f.text({ name: 'monthlySpend', label: 'Обычные траты в месяц', value: set.monthlySpend ? String(set.monthlySpend) : '', inputmode: 'decimal', placeholder: 'по записям', suffix: FT.u.currencySymbol() })}
          </div>
          <div class="field-row field-row--wide">
            ${f.text({ name: 'openingBalance', label: 'Стартовый баланс', value: s.openingBalance ? String(s.openingBalance) : '', inputmode: 'decimal', placeholder: '0', suffix: FT.u.currencySymbol() })}
            ${f.text({ name: 'openingSavings', label: 'Стартовые накопления', value: s.openingSavings ? String(s.openingSavings) : '', inputmode: 'decimal', placeholder: '0', suffix: FT.u.currencySymbol() })}
          </div>
          <div class="field-row field-row--wide">
            ${f.select({ name: 'saveRate', label: 'Себе с дохода', value: set.saveRate, options: [5, 10, 15, 20].map((n) => ({ value: n, label: `${n}%${n === 10 ? ' — по Аркаду' : ''}` })) })}
            ${f.select({ name: 'bufferMonths', label: 'Цель запаса', value: set.bufferMonths, options: [1, 2, 3, 6, 9, 12].map((n) => ({ value: n, label: `${n} ${FT.u.plural(n, ['месяц', 'месяца', 'месяцев'])}` })) })}
          </div>
          ${sw('autoSave', 'Предлагать откладывать с каждого дохода', 'Галочка «заплатить себе первым» будет включена заранее', set.autoSave)}
        </div>
        ${savebar()}
      </section>

      <section class="card t-set" style="--i:3" aria-labelledby="h-data">
        <div class="card__head"><h2 class="card__title" id="h-data">Данные</h2>${store.persistent() ? '' : '<span class="pill pill--warn">не сохраняется</span>'}</div>
        <p class="muted" style="margin-bottom:18px">${store.persistent()
    ? (tgOn ? 'Данные хранятся в памяти Telegram на этом устройстве. Сделайте копию, если меняете телефон или чистите кэш Telegram: копия сохраняется файлом через «Поделиться» — в «Файлы» или себе в «Избранное». Где файл сохранить нельзя, копия сохраняется текстом, а вернуть её можно кнопкой «Вставить копию».' : 'Данные хранятся в памяти браузера этого устройства. Сделайте копию, если меняете телефон или чистите браузер.')
    : 'Браузер запретил сохранение (приватный режим?). Данные пропадут при закрытии вкладки — сохраните копию.'}</p>
        <p class="faint" style="margin:-8px 0 18px;font-size:13.5px" data-last-backup>${s.settings.lastBackup ? `Последняя копия: ${esc(FT.u.fmtDay(s.settings.lastBackup))}` : 'Копию ещё не делали'}. Напомню раз в две недели.</p>
        <div class="cluster">
          <button class="btn" data-action="set-export">${icon('download')}Сохранить копию</button>
          <button class="btn" data-action="set-import">${icon('upload')}Загрузить копию</button>
          ${tgOn ? `<button class="btn" data-action="set-import-text">${icon('copy')}Вставить копию</button>` : ''}
          <input type="file" id="set-file" accept="application/json,.json,text/plain,.txt" hidden>
        </div>
        <hr class="divider">
        <div class="cluster">
          <button class="btn btn--ghost" data-action="set-demo">${icon('sparkle')}Показать на демо-данных</button>
          <button class="btn btn--danger" data-action="set-reset">${icon('trash')}Удалить все данные</button>
        </div>
        ${set.demo ? `<div class="gnote" style="margin-top:16px">${icon('info')}<span>Сейчас загружены демо-данные: операции, долги, цели и хотелки — примеры. Поля «Деньги и правило Аркада» меняют только стартовые числа, поэтому примеры остаются. <button type="button" class="inline-link" data-action="demo-clear">Убрать демо и начать с нуля</button></span></div>` : ''}
      </section>

      <section class="card t-set" style="--i:4" aria-labelledby="h-tg">
        <div class="card__head"><h2 class="card__title" id="h-tg">${icon('telegram')}Telegram</h2><span class="pill ${tgOn ? 'pill--pos' : ''}">${tgOn ? 'Открыто в Telegram' : 'Обычный браузер'}</span></div>
        <p class="muted">${tgOn
    ? 'Вы открыли Hair Finance внутри Telegram. Цвета подстраиваются под тему и безопасные зоны экрана, «Назад» работает как кнопка Telegram, а действия сопровождаются лёгким откликом.'
    : 'Сейчас вы в обычном браузере. Через бота в Telegram приложение подключает тему, безопасные зоны, кнопку «Назад» и вибро-отклик.'}</p>
      </section>

      <section class="card t-set" style="--i:5" aria-labelledby="h-about">
        <div class="card__head"><h2 class="card__title" id="h-about">О приложении</h2><span class="pill">версия ${esc(FT.version.app)}</span></div>
        <p class="muted">Hair Finance не собирает данные: нет регистрации, аналитики и рекламы. Всё хранится на вашем устройстве.</p>
        <div class="cluster" style="margin-top:14px">
          <button class="btn" data-action="whats-new">${icon('sparkle')}Что нового</button>
          <button class="btn" data-action="report-problem">${icon('bell')}Сообщить о проблеме</button>
          <a class="btn" href="privacy.html" data-action="open-privacy">${icon('shield')}Политика конфиденциальности</a>
        </div>
      </section>

      <section class="card t-set t-soon" style="--i:5" aria-labelledby="h-soon">
        <div class="card__head"><h2 class="card__title" id="h-soon">Скоро</h2><span class="card__sub">места для будущих улучшений</span></div>
        <div class="stack-sm">${SOON.map((x) => `<div class="soon"><span class="row__icon">${icon(x.icon)}</span><div style="flex:1;min-width:0"><b>${esc(x.title)}</b><span class="soon__text">${esc(x.text)}</span></div></div>`).join('')}</div>
      </section>
    </div>`;
  };

  /* ---------- сохранение ----------
     Текстовые поля сохраняются САМИ, пока вы печатаете (через долю секунды), при потере фокуса, при уходе с экрана
     и при закрытии вкладки. Раньше значение попадало в память только по «потере фокуса» — а на iPhone у цифровой
     клавиатуры нет «Готово», и тап по пустому месту поле не покидает, поэтому набранное терялось. */
  const TEXT = {
    userName: { read: (el) => ({ ok: true, v: el.value.trim() }), save: (v) => store.setSettings({ userName: v }, { quiet: true }) },
    lastName: { read: (el) => ({ ok: true, v: el.value.trim() }), save: (v) => store.setSettings({ lastName: v }, { quiet: true }) },
    monthlyIncome: {
      read: (el) => { const v = String(el.value).trim() === '' ? 0 : parseAmount(el.value); return Number.isNaN(v) || v < 0 ? { ok: false, msg: 'Введите доход числом, например 90 000' } : { ok: true, v }; },
      save: (v) => store.setSettings({ monthlyIncome: v }, { quiet: true }),
    },
    openingBalance: {
      read: (el) => { const v = String(el.value).trim() === '' ? 0 : parseAmount(el.value); return Number.isNaN(v) ? { ok: false, msg: 'Введите сумму числом (можно с «−»)' } : { ok: true, v }; },
      save: (v) => store.setOpening({ balance: v }, { quiet: true }),
    },
    openingSavings: {
      read: (el) => { const v = String(el.value).trim() === '' ? 0 : parseAmount(el.value); return Number.isNaN(v) || v < 0 ? { ok: false, msg: 'Введите сумму числом, например 20 000' } : { ok: true, v }; },
      save: (v) => store.setOpening({ savings: v }, { quiet: true }),
    },
  };
  TEXT.payDays = {
    read: (el) => {
      const raw = String(el.value).trim();
      if (!raw) return { ok: true, v: [] };
      const days = raw.split(/[\s,;.]+/).filter(Boolean).map(Number);
      const bad = days.some((n) => !Number.isInteger(n) || n < 1 || n > 31) || days.length > 4;
      return bad ? { ok: false, msg: 'Числа месяца от 1 до 31, не больше четырёх, например 5, 20' } : { ok: true, v: [...new Set(days)].sort((a, b) => a - b) };
    },
    save: (v) => store.setSettings({ payDays: v }, { quiet: true }),
  };
  TEXT.monthlySpend = {
    read: (el) => { const v = String(el.value).trim() === '' ? 0 : parseAmount(el.value); return Number.isNaN(v) || v < 0 ? { ok: false, msg: 'Введите сумму числом, например 45 000' } : { ok: true, v }; },
    save: (v) => store.setSettings({ monthlySpend: v }, { quiet: true }),
  };
  const page = { fields: new Map(), timer: 0, root: null, errors: new Set() };
  let demoHinted = false;

  const showState = (state) => {
    const root = page.root;
    if (!root) return;
    root.querySelectorAll('[data-save-state]').forEach((el) => {
      el.className = `savebar__state${state === 'saved' ? '' : ` is-${state}`}`;
      el.lastElementChild.textContent = state === 'saved' ? 'Всё сохранено' : state === 'error' ? 'Исправьте выделенное поле' : 'Сохраняю…';
      el.firstElementChild.outerHTML = icon(state === 'saved' ? 'check' : state === 'error' ? 'alert' : 'clock');
    });
    root.querySelectorAll('[data-save-btn]').forEach((b) => {
      b.classList.toggle('btn--ink', state !== 'saved');
      b.classList.toggle('btn--ghost', state === 'saved');
      b.textContent = state === 'saved' ? 'Сохранено' : 'Сохранить';
      // всё сохранено само — кнопка не нужна (слева и так «Всё сохранено»); появляется, когда есть несохранённое
      b.classList.toggle('is-quiet', state === 'saved');
    });
  };
  const fieldError = (el, msg) => {
    const field = el.closest('.field');
    if (!field) return;
    field.classList.toggle('has-error', !!msg);
    const err = field.querySelector('.field__error');
    if (err) err.textContent = msg || '';
  };
  /** Сохранить одно поле. Возвращает false, если значение неверно (оно остаётся в поле, под ним — подсказка). */
  const commitField = (el) => {
    const def = TEXT[el.name];
    if (!def) return true;
    const r = def.read(el);
    if (!r.ok) { fieldError(el, r.msg); page.errors.add(el.name); return false; }
    fieldError(el, '');
    page.errors.delete(el.name);
    def.save(r.v);
    page.fields.delete(el.name);
    // демо-данные: поля здесь меняют только стартовые числа, а операции, долги и цели из примера остаются — подсказываем один раз
    if (store.get().settings.demo && !demoHinted && el.name !== 'userName') {
      demoHinted = true;
      ui.toast('Это демо-данные: операции, долги и цели из примера остаются. Чтобы ввести свои с нуля — уберите демо.', { ms: 9000, action: { label: 'Убрать демо', onClick: () => FT.demo.clear() } });
    }
    return true;
  };
  const flush = () => {
    clearTimeout(page.timer);
    [...page.fields.values()].forEach(commitField);
    showState(page.errors.size ? 'error' : 'saved');
  };

  settings.beforeRender = () => { if (page.fields.size) flush(); };
  settings.leave = () => { flush(); page.root = null; };
  // закрыли вкладку / свернули приложение — досохраняем то, что не успели
  const flushIfOpen = () => { if (page.root && page.fields.size) flush(); };
  /* Политика — в окне внутри приложения: у приложения на экране «Домой» нет кнопки «Назад», и переход на отдельную
     страницу оставлял человека без пути обратно. Текст берём из privacy.html (тот же файл, что на сайте); если прочитать
     не вышло (например, страница открыта файлом) — открываем саму страницу, как раньше. */
  ui.on('open-privacy', () => {
    const fallback = () => { window.location.href = 'privacy.html'; };
    if (typeof fetch !== 'function' || typeof DOMParser !== 'function') { fallback(); return; }
    fetch('privacy.html', { cache: 'no-cache' }).then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status))))).then((html) => {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const main = doc.querySelector('main.doc');
      if (!main) { fallback(); return; }
      main.querySelectorAll('.back, h1, script, style').forEach((el) => el.remove());
      ui.sheet.open({ title: 'Политика конфиденциальности', body: `<div class="doc doc--sheet">${main.innerHTML}</div>` });
    }).catch(fallback);
  });
  window.addEventListener('pagehide', flushIfOpen);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flushIfOpen(); });

  settings.mount = (root) => {
    ui.formatInputs(root);
    const el = root.querySelector('.settings');
    page.root = el;
    page.fields = new Map();
    page.errors = new Set();
    clearTimeout(page.timer);

    // печатают — запоминаем и сохраняем через короткую паузу
    el.addEventListener('input', (e) => {
      const t = e.target;
      if (!t.name || !TEXT[t.name] || t.closest('#sheet')) return;
      page.fields.set(t.name, t);
      fieldError(t, '');
      showState('dirty');
      clearTimeout(page.timer);
      page.timer = setTimeout(flush, 700);
    });
    // закончили (ушёл фокус, Enter) — сохраняем сразу
    el.addEventListener('focusout', (e) => { if (e.target.name && TEXT[e.target.name] && page.fields.size) flush(); });
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.name && TEXT[e.target.name]) { e.preventDefault(); e.target.blur(); } });

    // выбор, переключатели, тема — сохраняются сразу
    el.addEventListener('change', (e) => {
      const t = e.target;
      const n = t.name;
      if (!n || t.closest('#sheet') || TEXT[n]) return;
      switch (n) {
        case 'currency': store.setSettings({ currency: t.value }); break;
        case 'theme': store.setSettings({ theme: t.value }); break;
        case 'hideAmounts': store.setSettings({ hideAmounts: t.checked }); break;
        case 'autoSave': store.setSettings({ autoSave: t.checked }); break;
        case 'saveRate': store.setSettings({ saveRate: Number(t.value) }); break;
        case 'bufferMonths': store.setSettings({ bufferMonths: Number(t.value) }); break;
        default: break;
      }
    });
    const file = root.querySelector('#set-file');
    if (file) file.addEventListener('change', async () => {
      const fl = file.files[0];
      if (!fl) return;
      await importText(await fl.text());
      file.value = '';
    });
  };

  ui.on('set-save', () => {
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    flush();
    if (page.errors.size) { ui.toast('Проверьте выделенное поле — значение не сохранено', { tone: 'error' }); return; }
    store.flush();
    ui.toast('Данные сохранены');
  });
  /* ---------- копия данных ----------
     В обычном браузере — файл скачивается. Во встроенном браузере Telegram скачивание не работает (раньше копия молча
     уходила в буфер текстом), поэтому там: системное «Поделиться» с файлом (iPhone и где поддерживается — «Сохранить в Файлы»
     или отправить себе в «Избранное»). Если и этого нет (Android), — шторка: копия текстом в буфер и подсказка, как её
     сохранить и вернуть кнопкой «Вставить копию». Файл и текст — одно и то же содержимое, загружаются одинаково. */
  const backupName = () => `hair-finance-${todayFn()}.json`;
  const shareFile = async (json) => {
    if (typeof File === 'undefined' || !navigator.canShare || !navigator.share) return 'no';
    // json разрешён не везде (Chrome пропускает только «текстовые» типы) — тогда тот же файл как текст
    const variants = [new File([json], backupName(), { type: 'application/json' }), new File([json], `${backupName()}.txt`, { type: 'text/plain' })];
    const file = variants.find((fl) => { try { return navigator.canShare({ files: [fl] }); } catch (e) { return false; } });
    if (!file) return 'no';
    try { await navigator.share({ files: [file], title: 'Копия данных Hair Finance' }); return 'ok'; } catch (e) { return e && e.name === 'AbortError' ? 'cancel' : 'no'; }
  };
  const download = (json) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    a.download = backupName();
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  /* Android-Telegram: настоящий файл через сервер сайта. Копия шифруется здесь, на телефоне (AES-256-GCM, случайный ключ),
     на сервер уходит только шифротекст; ключ — в ссылке, которую открывает сам Telegram, и только на время скачивания.
     Сервер хранит копию не дольше 10 минут (server/backup-core.mjs).
     ВЫКЛЮЧЕНО, пока юрист не одобрит текст политики конфиденциальности (копия на минуты проходит через сервер).
     Включить: SERVER_BACKUP = true — и выложить сайт с функцией (docs/BACKUP-SERVER.md). */
  const SERVER_BACKUP = false;
  const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const serverFile = async (json) => {
    if (!SERVER_BACKUP || !FT.tg.canDownloadFile() || !(window.crypto && crypto.subtle)) return 'no';
    try {
      const key = crypto.getRandomValues(new Uint8Array(32));
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ck = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']);
      const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, ck, new TextEncoder().encode(json)));
      const body = new Uint8Array(12 + ct.length);
      body.set(iv); body.set(ct, 12);
      const r = await fetch('/api/backup', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'X-Telegram-Init-Data': FT.tg.initData() }, body });
      if (!r.ok) return 'no';
      const { id } = await r.json();
      const url = `${location.origin}/api/backup?id=${encodeURIComponent(id)}&k=${b64url(key)}&name=${encodeURIComponent(backupName())}`;
      return (await FT.tg.downloadFile(url, backupName())) ? 'ok' : 'cancel';
    } catch (e) { return 'no'; }
  };
  const copyText = async (json) => { try { await navigator.clipboard.writeText(json); return true; } catch (e) { return false; } };
  /** Telegram без «Поделиться файлом»: объясняем и даём скопировать текст копии (или выделить его вручную). */
  const textBackupSheet = (json) => {
    ui.sheet.open({
      title: 'Копия данных',
      body: `<div class="form">
        <p class="muted" style="max-width:46ch">Telegram на этом телефоне не даёт сохранить файл. Сохраните копию текстом: скопируйте и отправьте себе в «Избранное» Telegram. Чтобы вернуть данные — откройте «Настройки → Данные → Вставить копию» и вставьте этот текст.</p>
        <div class="field"><div class="field__label"><span>Текст копии</span><span class="field__hint">${FT.u.n(Math.max(1, Math.round(json.length / 1024)), ['КБ', 'КБ', 'КБ'])}</span></div>
          <div class="field__control"><textarea class="backup-text" id="backup-text" readonly rows="5" aria-label="Текст копии данных"></textarea></div></div>
      </div>`,
      footer: `<button class="btn btn--block btn--ink" data-action="backup-copy">${icon('copy')}Скопировать текст</button><button class="btn btn--block btn--ghost" data-sheet-close>Готово</button>`,
      onMount: (root) => { const ta = root.querySelector('#backup-text'); if (ta) ta.value = json; },
    });
  };
  ui.on('backup-copy', async () => {
    const json = store.exportJSON();
    if (await copyText(json)) { backupDone(); ui.toast('Скопировано — вставьте в «Избранное» Telegram', { ms: 6000 }); ui.sheet.close(); return; }
    const ta = document.getElementById('backup-text');
    if (ta) { ta.focus(); ta.select(); }
    ui.toast('Не удалось скопировать само — текст выделен, скопируйте его вручную', { ms: 6000 });
  });
  ui.on('set-export', async () => {
    const json = store.exportJSON();
    if (!FT.tg.active) { download(json); backupDone(); ui.toast('Копия сохранена'); return; }
    let r = await shareFile(json);
    if (r === 'no') r = await serverFile(json);          // Android: файл через сервер сайта (если включено)
    if (r === 'ok') { backupDone(); ui.toast('Копия сохранена файлом'); return; }
    if (r === 'cancel') return;
    textBackupSheet(json);
  });

  /** Загрузить копию из текста (файл или вставленный текст): проверка, вопрос, замена с «Отменить». */
  const importText = async (text) => {
    let data = null;
    try { data = JSON.parse(String(text || '').trim()); } catch (e) { data = null; }
    if (!data || typeof data !== 'object' || !Array.isArray(data.transactions)) { ui.toast('Не удалось прочитать: это не копия Hair Finance', { tone: 'error' }); return false; }
    const ok = await ui.confirm({ title: 'Загрузить копию?', text: 'Текущие данные на этом устройстве будут заменены данными из копии.', label: 'Заменить данные' });
    if (!ok) return false;
    const snap = store.snapshot();
    store.replace(data);
    ui.toast('Копия загружена', { action: { label: 'Отменить', onClick: () => store.restore(snap) } });
    return true;
  };
  ui.on('set-import-text', () => {
    ui.sheet.open({
      title: 'Вставить копию',
      body: `<form class="form">
        <p class="muted" style="max-width:46ch">Вставьте текст копии, который вы сохранили (например, в «Избранном» Telegram). Текущие данные будут заменены — это можно будет отменить.</p>
        <div class="field" data-field="backup"><label class="field__label" for="f-backup"><span>Текст копии</span></label>
          <div class="field__control"><textarea class="backup-text" id="f-backup" name="backup" rows="6" placeholder="{&quot;v&quot;:1, …}" autocomplete="off" spellcheck="false"></textarea></div></div>
      </form>`,
      submit: { label: 'Загрузить', onSubmit: (v) => {
        // вопрос «Заменить данные?» — следующей шторкой, когда эта закроется
        const text = v.backup;
        document.addEventListener('hf:sheet-closed', () => importText(text), { once: true });
        return true;
      } },
    });
  });

  /** Копия сохранена: запоминаем дату (экран «Данные» и напоминание на Главной от неё считают) и гасим напоминание. */
  const backupDone = () => {
    store.setSettings({ lastBackup: todayFn() });
    document.dispatchEvent(new CustomEvent('hf:backup-saved'));
  };
  ui.on('set-import', () => { const i = document.getElementById('set-file'); if (i) i.click(); });
  ui.on('set-demo', async () => {
    const s = store.get();
    if (s.transactions.length || s.debts.length || s.obligations.length) {
      const ok = await ui.confirm({ title: 'Загрузить демо-данные?', text: 'Ваши данные будут заменены примером. Это можно отменить сразу после.', label: 'Загрузить демо', danger: false });
      if (!ok) return;
    }
    const snap = store.snapshot();
    FT.demo.load();
    ui.toast('Демо-данные загружены', { action: { label: 'Отменить', onClick: () => store.restore(snap) }, ms: 7000 });
  });
  /** Стереть всё, кроме настроек вида (валюта, тема). withConfirm — спрашивать ли (демо убираем без вопроса: есть «Отменить»). */
  const wipe = (msg) => {
    const snap = store.snapshot();
    const keep = store.get().settings;
    store.reset();
    store.setSettings({ currency: keep.currency, theme: keep.theme, userName: keep.userName, onboarded: true });
    ui.toast(msg, { action: { label: 'Отменить', onClick: () => store.restore(snap) }, ms: 8000 });
  };
  ui.on('set-reset', async () => {
    const ok = await ui.confirm({ title: 'Удалить все данные?', text: 'Операции, долги, обязательства, цели и заметки будут стёрты с этого устройства. Это можно отменить сразу после.', label: 'Удалить', danger: true });
    if (!ok) return;
    wipe('Все данные удалены');
  });
  FT.demo.clear = () => wipe('Демо-данные убраны. Можно вводить свои');
  ui.on('demo-clear', () => FT.demo.clear());

  FT.views.settings = settings;
})(window.FT = window.FT || {});
