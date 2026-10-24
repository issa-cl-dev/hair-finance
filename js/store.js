/* ==========================================================================
   Hair Finance — хранилище состояния
   • одно состояние, сохраняется в localStorage (адаптер FT.storage заменяемый)
   • все изменения идут через действия ниже → подписчики перерисовывают экран
   • «снимки» для кнопки «Отменить»
   ========================================================================== */
(function (FT) {
  'use strict';

  const { uid, round2, today, sum } = FT.u;
  const KEY = 'hf:v1';
  /* Прежние имена (до переименования в Hair Finance): данные читаем оттуда и один раз копируем под новое имя, ничего не удаляя. */
  const LEGACY_KEY = 'arkad:v1';

  /* ---------- адаптер хранения ----------
     Сегодня: localStorage на устройстве.
     Завтра (заглушка): FT.storage = CloudStorage Telegram / свой сервер —
     достаточно подменить read()/write() до загрузки store.js или после, вызвав FT.store.reload(). */
  const memory = {};
  /** Сообщаем экрану о смене состояния записи: hf:storage-full — запись не удалась (квота, приватный режим), hf:storage-ok — снова удалась. */
  const emit = (name) => { try { if (window.dispatchEvent && typeof CustomEvent === 'function') window.dispatchEvent(new CustomEvent(name)); } catch (e) { /* без событий обойдёмся */ } };
  const storage = FT.storage = FT.storage || {
    name: 'localStorage',
    persistent: true,
    read() {
      try {
        const cur = localStorage.getItem(KEY);
        if (cur != null) return cur;
        const old = localStorage.getItem(LEGACY_KEY);     // первый запуск после переименования: переносим копией, старую запись не трогаем
        if (old != null) { try { localStorage.setItem(KEY, old); } catch (e) { /* места нет — читаем из старой */ } }
        return old;
      } catch (e) { this.persistent = false; return memory[KEY] || null; }
    },
    write(str) {
      try {
        localStorage.setItem(KEY, str);
        if (!this.persistent) { this.persistent = true; emit('hf:storage-ok'); }
      } catch (e) {
        const was = this.persistent;
        this.persistent = false;
        memory[KEY] = str;
        if (was) emit('hf:storage-full');   // один раз при переходе, а не на каждое сохранение
      }
    },
  };

  /* ---------- вторая копия в IndexedDB + просьба «не стирать» ----------
     localStorage иногда исчезает отдельно от остального (iOS чистит «забытые» сайты, чистка кэша в WebView).
     Поэтому после каждого сохранения кладём такую же копию в IndexedDB; если при запуске localStorage пуст,
     а копия там есть — возвращаем данные. Чужие данные не трогаем: восстанавливаем только в совсем пустое приложение. */
  const mirror = {
    DB: 'hairfinance', LEGACY_DB: 'arkad', STORE: 'kv',
    open(name = this.DB) {
      return new Promise((resolve, reject) => {
        if (typeof indexedDB === 'undefined') { reject(new Error('no idb')); return; }
        const req = indexedDB.open(name, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(this.STORE);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    },
    put(str) {
      this.open().then((db) => {
        const tx = db.transaction(this.STORE, 'readwrite');
        tx.objectStore(this.STORE).put(str, KEY);
        tx.oncomplete = tx.onerror = tx.onabort = () => db.close();
      }).catch(() => { /* IndexedDB недоступна (приватный режим) — обойдёмся localStorage */ });
    },
    read(name, key) {
      return this.open(name).then((db) => new Promise((resolve) => {
        if (!db.objectStoreNames.contains(this.STORE)) { db.close(); resolve(null); return; }
        const req = db.transaction(this.STORE).objectStore(this.STORE).get(key);
        req.onsuccess = () => { db.close(); resolve(typeof req.result === 'string' ? req.result : null); };
        req.onerror = () => { db.close(); resolve(null); };
      })).catch(() => null);
    },
    /** Копия под новым именем; нет её — копия под прежним (до переименования). */
    get() {
      return this.read(this.DB, KEY).then((str) => str || this.read(this.LEGACY_DB, LEGACY_KEY));
    },
  };
  /** Просим браузер не удалять данные сайта при нехватке места (Safari/Chrome сами решают, но с просьбой шансов больше). */
  const askPersistent = () => {
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) { /* не поддерживается */ }
  };

  const defaults = () => ({
    v: 1,
    settings: {
      currency: 'RUB',
      theme: 'auto',          // auto | light | dark
      onboarded: false,
      userName: '',
      lastName: '',           // для подписи в шапке (латиницей), пусто — только имя
      monthlyIncome: 0,       // ожидаемый доход в месяц (0 — считаем по истории)
      saveRate: 10,           // правило Аркада: % дохода — себе
      autoSave: true,         // предлагать откладывать % при каждом доходе
      bufferMonths: 3,        // цель запаса в месяцах обязательных расходов
      debtBudget: 0,          // сколько в месяц на долги (0 — по правилу Аркада)
      strategy: 'avalanche',  // avalanche | snowball | babylon
      hideAmounts: false,
      demo: false,
      lastBackup: '',         // когда последний раз сохраняли копию (ISO-дата)
      backupNudgeAt: '',      // когда последний раз напоминали про копию
      dataSince: '',          // с какого дня в приложении есть данные (точка отсчёта для напоминания)
      plansBudget: 0,         // бюджет на планы в месяц (0 — считать самим: что остаётся сверх обычной жизни)
    },
    openingBalance: 0,
    openingSavings: 0,
    transactions: [],
    debts: [],
    obligations: [],
    notes: [],
    goals: [],
    wishes: [],
    plans: [],              // ближайшие покупки (js/plans.js)
    incomeSources: [],
    migrated: { goalStart: true },   // одноразовые переносы старых данных (см. normalize)
    skips: [],              // пропущенные («не платил») платежи: ключи вида o:<id>:2026-09 / d:<id>:2026-09
    customCategories: { expense: [], income: [], debt: [], obligation: [], wish: [], plan: [] },
  });

  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const YM = /^\d{4}-\d{2}$/;
  /** Настоящая дата «ГГГГ-ММ-ДД» (не «2026-02-30» и не «2026-13-45»). */
  const isDate = (v) => typeof v === 'string' && ISO.test(v) && (() => { const [y, m, d] = v.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d; })();
  const isYm = (v) => typeof v === 'string' && YM.test(v) && +v.slice(5, 7) >= 1 && +v.slice(5, 7) <= 12;
  /** Конечное число (а не NaN, Infinity, строка «abc»); иначе def. */
  const fin = (v, def = 0) => { const n = typeof v === 'string' ? Number(v.replace(',', '.')) : Number(v); return typeof v !== 'boolean' && v !== null && v !== '' && Number.isFinite(n) ? n : def; };
  const str = (v, def = '', max = 1000) => (typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : def).slice(0, max);
  const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const clampInt = (v, lo, hi, def) => { const n = Math.round(fin(v, def)); return Math.min(hi, Math.max(lo, n)); };
  const normGoal = (g) => ({
    id: str(g.id) || uid(),
    name: (str(g.name) || 'Цель').slice(0, 60),
    type: str(g.type, 'other', 32) || 'other',
    target: Math.max(0, round2(fin(g.target, 0))),
    startAmount: Math.max(0, round2(fin(g.startAmount, 0))),
    deadline: isDate(g.deadline) ? g.deadline : today(),
    createdAt: isDate(g.createdAt) ? g.createdAt : today(),
    status: g.status === 'done' ? 'done' : 'active',
    doneAt: isDate(g.doneAt) ? g.doneAt : '',
    spent: Math.max(0, round2(fin(g.spent, 0))),
  });

  /* Источник дохода: регулярное поступление (зарплата, проект, аванс) — сумма и число месяца, когда деньги приходят. */
  const normIncomeSource = (x) => ({
    id: str(x.id) || uid(),
    name: (str(x.name) || 'Доход').slice(0, 60),
    amount: Math.max(0, round2(fin(x.amount, 0))),
    day: clampInt(x.day, 1, 31, 1),
    active: x.active !== false,
    note: (str(x.note) || '').slice(0, 160),
    createdAt: isDate(x.createdAt) ? x.createdAt : today(),
  });

  const normReward = (r) => {
    r = r && typeof r === 'object' ? r : {};
    return {
      type: ['goal', 'debt', 'savings', 'milestone'].includes(r.type) ? r.type : 'none',
      refId: (str(r.refId) || ''),
      amount: Math.max(0, round2(fin(r.amount, 0))),
      text: (str(r.text) || '').slice(0, 80),
      done: !!r.done,
    };
  };
  const normWish = (w) => ({
    id: str(w.id) || uid(),
    name: (str(w.name) || 'Хотелка').slice(0, 60),
    price: Math.max(0, round2(fin(w.price, 0))),
    category: str(w.category, 'w_other', 64) || 'w_other',
    priority: ['high', 'mid', 'low'].includes(w.priority) ? w.priority : 'mid',
    note: (str(w.note) || '').slice(0, 160),
    createdAt: isDate(w.createdAt) ? w.createdAt : today(),
    reward: normReward(w.reward),
    status: w.status === 'bought' ? 'bought' : 'wish',
    doneAt: isDate(w.doneAt) ? w.doneAt : '',
    spent: Math.max(0, round2(fin(w.spent, 0))),
    goalId: (str(w.goalId) || ''),
    notified: !!w.notified,
  });

  /** План покупки. at — момент добавления (для порядка внутри дня); txId — расход, записанный по «Куплено». */
  const normPlan = (p) => ({
    id: str(p.id) || uid(),
    name: (str(p.name) || '').trim().slice(0, 60) || 'Покупка',
    price: Math.max(0, round2(fin(p.price, 0))),
    category: str(p.category, 'p_other', 64) || 'p_other',
    month: isYm(p.month) ? p.month : '',
    important: p.important === true,
    note: (str(p.note) || '').slice(0, 160),
    createdAt: isDate(p.createdAt) ? p.createdAt : today(),
    at: Math.max(0, fin(p.at, 0)),
    status: p.status === 'bought' ? 'bought' : 'plan',
    doneAt: p.status === 'bought' && isDate(p.doneAt) ? p.doneAt : '',
    spent: p.status === 'bought' ? Math.max(0, round2(fin(p.spent, 0))) : 0,
    txId: p.status === 'bought' ? (str(p.txId) || '') : '',
  });

  /* ---------- проверка данных при загрузке ----------
     Данные могут прийти испорченными: старая или вручную отредактированная копия, оборванная запись. Раньше одна
     операция без даты роняла всё приложение (белый экран, нельзя даже сохранить копию). Теперь каждое поле проверяется:
     что можно — чинится, а то, что починить нельзя (операция без даты или суммы), не выбрасывается, а уходит в broken
     и остаётся в копии данных. */
  const TX_TYPES = new Set(['income', 'expense', 'save', 'unsave', 'debt_payment']);
  const normTx = (t) => {
    if (!isObj(t) || !TX_TYPES.has(t.type) || !isDate(t.date)) return null;
    const amount = fin(t.amount, NaN);
    if (!(amount >= 0)) return null;
    const o = { ...t, id: str(t.id) || uid(), type: t.type, amount: round2(amount), date: t.date, category: str(t.category, 'other', 64) || 'other', note: str(t.note, '', 1000), createdAt: fin(t.createdAt, 0) };
    ['goalId', 'debtId', 'obligationId', 'parentId', 'sourceId', 'wishId', 'planId'].forEach((k) => { if (o[k] != null && typeof o[k] !== 'string') { if (typeof o[k] === 'number' && Number.isFinite(o[k])) o[k] = String(o[k]); else delete o[k]; } });
    if (o.forYm != null && !isYm(o.forYm)) delete o.forYm;
    if (o.applied != null) o.applied = Math.max(0, fin(o.applied, 0));
    if (o.overpay != null) { o.overpay = Math.max(0, fin(o.overpay, 0)); if (!o.overpay) delete o.overpay; }
    if (o.fromOpening != null) o.fromOpening = o.fromOpening === true;
    return o;
  };
  const normDebt = (d) => {
    if (!isObj(d)) return null;
    const balance = Math.max(0, round2(fin(d.balance, 0)));
    return {
      ...d,
      id: str(d.id) || uid(),
      name: str(d.name, '', 60).trim() || 'Долг',
      creditor: str(d.creditor, '', 60),
      category: str(d.category, 'debt_other', 64) || 'debt_other',
      balance,
      principal: Math.max(balance, round2(fin(d.principal, balance))),
      rate: Math.min(1000, Math.max(0, fin(d.rate, 0))),
      minPayment: Math.max(0, round2(fin(d.minPayment, 0))),
      dueDay: clampInt(d.dueDay, 0, 31, 0),
      note: str(d.note, '', 1000),
      createdAt: isDate(d.createdAt) ? d.createdAt : today(),
      ...(d.archived ? { archived: true } : {}),
    };
  };
  const normObligation = (o) => {
    if (!isObj(o)) return null;
    return {
      ...o,
      id: str(o.id) || uid(),
      name: str(o.name, '', 60).trim() || 'Платёж',
      category: str(o.category, 'other', 64) || 'other',
      amount: Math.max(0, round2(fin(o.amount, 0))),
      period: o.period === 'yearly' ? 'yearly' : 'monthly',
      dueDay: clampInt(o.dueDay, 1, 31, 1),
      dueMonth: clampInt(o.dueMonth, 0, 12, 0),   // 0 — у ежемесячных месяца нет
      active: o.active !== false,
      note: str(o.note, '', 1000),
      createdAt: isDate(o.createdAt) ? o.createdAt : today(),
    };
  };
  const normNote = (n) => (isObj(n) && str(n.text).trim()
    ? { ...n, id: str(n.id) || uid(), text: str(n.text, '', 5000), tag: str(n.tag, '', 32), pinned: n.pinned === true, createdAt: fin(n.createdAt, 0) }
    : null);
  /** Настройки: каждое поле того же типа, что и по умолчанию; числа — в разумных пределах. */
  const normSettings = (raw, d) => {
    const src = isObj(raw) ? raw : {};
    const out = { ...src };
    Object.keys(d).forEach((k) => { if (typeof out[k] !== typeof d[k] || (typeof d[k] === 'number' && !Number.isFinite(out[k]))) out[k] = d[k]; });
    out.saveRate = Math.min(100, Math.max(0, out.saveRate));
    out.bufferMonths = Math.min(36, Math.max(1, Math.round(out.bufferMonths)));   // запас «на 0 месяцев» давал деление на ноль
    out.monthlyIncome = Math.max(0, out.monthlyIncome);
    out.debtBudget = Math.max(0, out.debtBudget);
    if (out.monthlySpend != null) out.monthlySpend = Math.max(0, fin(out.monthlySpend, 0));
    // необязательные поля: исправляем, только если они есть (иначе «Отменить» и «копия → загрузка» добавляли бы пустые)
    if (src.payDays !== undefined) out.payDays = Array.isArray(src.payDays) ? src.payDays.map((x) => Math.round(fin(x, 0))).filter((x) => x >= 1 && x <= 31) : [];
    if (src.debtPace !== undefined && !['min', 'ark', 'own'].includes(src.debtPace)) delete out.debtPace;
    if (src.debtOrder !== undefined) out.debtOrder = Array.isArray(src.debtOrder) ? src.debtOrder.filter((x) => typeof x === 'string') : [];
    ['lastBackup', 'backupNudgeAt', 'dataSince'].forEach((k) => { if (out[k] && !isDate(out[k])) out[k] = ''; });
    if (!/^[A-Z]{3}$/.test(out.currency)) out.currency = d.currency;
    return out;
  };
  const normCats = (raw, d) => {
    const src = isObj(raw) ? raw : {};
    const out = { ...d };
    Object.keys(src).forEach((k) => {
      out[k] = Array.isArray(src[k]) ? src[k].filter((c) => isObj(c) && typeof c.id === 'string' && typeof c.name === 'string').map((c) => ({ ...c, name: c.name.slice(0, 32) })) : (d[k] || []);
    });
    return out;
  };
  /** Пропускает список через norm; то, что не удалось починить, складывает в broken (вместе с тем, что там уже было). */
  const sanitize = (list, norm, broken, kind) => (Array.isArray(list) ? list : []).reduce((acc, x) => {
    const v = norm(x);
    if (v) acc.push(v);
    else if (x !== undefined) broken.push({ kind, value: x });
    return acc;
  }, []);

  /** «Уже было отложено» на цель — запись «в накопления» с пометкой fromOpening (с баланса не списывается). */
  const openingTx = (g, amount) => ({ id: uid(), type: 'save', amount, category: 'savings', goalId: g.id, fromOpening: true, date: isDate(g.createdAt) ? g.createdAt : today(), note: 'Было отложено до цели', createdAt: 0 });
  const syncGoalStart = (s, g) => {
    const t = s.transactions.find((x) => x.fromOpening && x.goalId === g.id);
    if (g.startAmount > 0 && t) t.amount = g.startAmount;
    else if (g.startAmount > 0) s.transactions.push(openingTx(g, g.startAmount));
    else if (t) s.transactions = s.transactions.filter((x) => x !== t);
  };

  const normalize = (raw) => {
    const d = defaults();
    if (!raw || typeof raw !== 'object') return d;
    const arr = (x) => (Array.isArray(x) ? x : []);
    const migrated = { ...(isObj(raw.migrated) ? raw.migrated : {}) };
    const broken = arr(raw.broken).slice();
    const out = {
      ...d,
      ...raw,
      v: 1,
      settings: normSettings(raw.settings, d.settings),
      openingBalance: round2(fin(raw.openingBalance, 0)),
      openingSavings: Math.max(0, round2(fin(raw.openingSavings, 0))),
      transactions: sanitize(raw.transactions, normTx, broken, 'transaction'),
      debts: sanitize(raw.debts, normDebt, broken, 'debt'),
      obligations: sanitize(raw.obligations, normObligation, broken, 'obligation'),
      notes: sanitize(raw.notes, normNote, broken, 'note'),
      goals: arr(raw.goals).filter((g) => g && typeof g === 'object').map(normGoal),
      wishes: arr(raw.wishes).filter((w) => w && typeof w === 'object').map(normWish),
      plans: arr(raw.plans).filter((p) => isObj(p)).map(normPlan),
      incomeSources: arr(raw.incomeSources).filter((x) => x && typeof x === 'object').map(normIncomeSource),
      skips: [...new Set(arr(raw.skips).filter((k) => typeof k === 'string' && /^[od]:.+:\d{4}-\d{2}$/.test(k)))],
      customCategories: normCats(raw.customCategories, d.customCategories),
      migrated,
    };
    if (broken.length) out.broken = broken.slice(-500); else delete out.broken;
    /* Раньше «уже было отложено» жило только в цели (startAmount) и не попадало в Сундук: Сундук мог уйти в минус,
       а цели — показывать больше, чем в нём есть (BUG-06/07). Один раз переносим эти деньги в Сундук записью. */
    if (!migrated.goalStart) {
      out.transactions = out.transactions.slice();
      out.goals.forEach((g) => { if (g.startAmount > 0 && !out.transactions.some((t) => t.fromOpening && t.goalId === g.id)) out.transactions.push(openingTx(g, g.startAmount)); });
      migrated.goalStart = true;
    }
    return out;
  };

  const load = () => {
    const str = storage.read();
    if (!str) return defaults();
    try { return normalize(JSON.parse(str)); } catch (e) {
      // запись повреждена (оборвалась на полуслове): сырой текст кладём рядом, чтобы при следующем сохранении он не пропал
      try { localStorage.setItem(`${KEY}:broken`, str); } catch (err) { /* места нет — что поделать */ }
      return defaults();
    }
  };

  let state = load();
  const loadedEmpty = !storage.read();
  const subs = new Set();
  let saveTimer = 0;

  const persist = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 120);
  };
  const flush = () => {
    clearTimeout(saveTimer);
    const str = JSON.stringify(state);
    storage.write(str);
    if (storage.name === 'localStorage') mirror.put(str);
  };
  const isPristine = (s) => !s.transactions.length && !s.debts.length && !s.obligations.length && !s.goals.length
    && !s.notes.length && !s.wishes.length && !(s.plans || []).length && !s.settings.onboarded && !s.openingBalance && !s.openingSavings;
  /* localStorage пуст при запуске, а копия в IndexedDB есть — значит localStorage стёрли: возвращаем данные */
  if (loadedEmpty && storage.name === 'localStorage') {
    mirror.get().then((str) => {
      if (!str || !isPristine(state)) return;   // человек уже начал заново — не затираем
      try {
        const back = normalize(JSON.parse(str));
        if (isPristine(back)) return;
        state = back;
        storage.write(str);
        notify({ reload: true });
        emit('hf:restored');
      } catch (e) { /* копия повреждена — остаёмся с пустым приложением */ }
    });
  }
  askPersistent();
  window.addEventListener('pagehide', flush);
  /* Приложение открыто в двух вкладках: другая вкладка записала свежие данные — берём их, а не затираем своей старой
     копией при следующем сохранении (раньше расход из одной вкладки пропадал после дохода из другой). */
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY || !e.newValue || storage.name !== 'localStorage') return;
    try {
      const next = normalize(JSON.parse(e.newValue));
      clearTimeout(saveTimer);
      state = next;
      notify({ reload: true });
    } catch (err) { /* чужая или битая запись — не трогаем своё */ }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });

  const notify = (meta) => subs.forEach((fn) => fn(state, meta));

  /** Единая точка изменения состояния. */
  const commit = (fn, meta) => {
    fn(state);
    persist();
    notify(meta);
  };

  const find = (list, id) => list.find((x) => x.id === id);
  /** Сундук (на сегодня) не в минусе и денег целей не больше, чем в нём (BUG-06/07). */
  const savingsOk = (s) => {
    const sav = FT.sel.savings(s);
    return sav >= -0.005 && FT.goals.totalSaved(s) <= Math.max(0, sav) + 0.005;
  };
  /** Снять из Сундука можно только сегодняшним или прошедшим числом: проверка «хватает ли денег» делается по сегодня,
      а к будущей дате деньги могут уже уйти — и Сундук окажется в минусе. */
  const outDate = (date) => { const t = today(); return date && date < t ? date : t; };
  const pos = (n) => Math.max(0, round2(fin(n, 0)));

  const store = {
    get: () => state,
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    flush,
    persistent: () => storage.persistent !== false,
    reload() { state = load(); notify({ reload: true }); },

    snapshot: () => JSON.stringify(state),
    /** «Отменить»: снимок сделан самим приложением из уже проверенных данных — возвращаем его ровно как был, без повторной проверки. */
    restore(snap) { clearTimeout(saveTimer); state = JSON.parse(snap); persist(); notify({ restore: true }); },
    reset() { state = defaults(); persist(); notify({ reset: true }); },
    replace(raw) { state = normalize(raw); persist(); notify({ replace: true }); },
    exportJSON: () => JSON.stringify(state, null, 2),

    /* ---------- настройки ---------- */
    /** quiet — сохранить, но не перерисовывать экран (для полей, в которые человек печатает прямо сейчас). */
    setSettings(patch, { quiet = false } = {}) { commit((s) => { Object.assign(s.settings, patch); }, { settings: true, quiet }); },
    setOpening({ balance, savings }, { quiet = false } = {}) {
      commit((s) => {
        if (balance != null) s.openingBalance = round2(balance);
        if (savings != null) s.openingSavings = pos(savings);
      }, { quiet });
    },

    /* ---------- операции ---------- */
    addIncome({ amount, category, date, note, saveAmount, sourceId }) {
      const id = uid();
      commit((s) => {
        s.transactions.push({ id, type: 'income', amount: pos(amount), category, date: date || today(), note: (note || '').trim(), createdAt: Date.now(), ...(sourceId ? { sourceId } : {}) });
        if (saveAmount > 0) {
          s.transactions.push({ id: uid(), type: 'save', amount: pos(saveAmount), category: 'savings', date: date || today(), note: 'Правило Аркада: себе первым', parentId: id, createdAt: Date.now() });
        }
      });
      return id;
    },
    addExpense({ amount, category, date, note }) {
      const id = uid();
      commit((s) => {
        s.transactions.push({ id, type: 'expense', amount: pos(amount), category, date: date || today(), note: (note || '').trim(), createdAt: Date.now() });
      });
      return id;
    },
    /**
     * В накопления / из накоплений. Снятие сначала берёт свободные деньги Сундука (не закреплённые за целями), а
     * недостающее — из целей: сначала из fromGoal, потом из целей с самым дальним сроком. Так деньги целей не «съедаются»
     * молча: снятое из цели записывается с её пометкой. Возвращает id первой записи.
     */
    addSaving({ dir, amount, date, note, fromGoal }) {
      const id = uid();
      commit((s) => {
        const base = { category: 'savings', date: dir === 'out' ? outDate(date) : date || today(), note: (note || '').trim(), createdAt: Date.now() };
        const amt = pos(amount);
        if (dir !== 'out') { s.transactions.push({ id, type: 'save', amount: amt, ...base }); return; }
        const parts = [];
        let rest = round2(amt - Math.min(amt, FT.goals.freeSavings(s)));
        if (rest > 0.005) {
          const goals = s.goals.filter((g) => g.status === 'active')
            .sort((a, b) => (a.id === fromGoal ? -1 : b.id === fromGoal ? 1 : a.deadline < b.deadline ? 1 : a.deadline > b.deadline ? -1 : 0));
          goals.forEach((g) => {
            const take = round2(Math.min(rest, FT.goals.saved(s, g)));
            if (take <= 0.005) return;
            parts.push({ type: 'unsave', amount: take, goalId: g.id });
            rest = round2(rest - take);
          });
        }
        const plain = round2(amt - sum(parts, (p) => p.amount));
        if (plain > 0.005) parts.unshift({ type: 'unsave', amount: plain });
        parts.forEach((p, i) => s.transactions.push({ id: i === 0 ? id : uid(), ...base, ...p, createdAt: base.createdAt + i }));
      });
      return id;
    },
    /** forYm — за какой (прошлый) месяц платёж: так просроченный платёж закрывается, а не засчитывается в текущий. */
    payDebt({ debtId, amount, date, note, forYm }) {
      const id = uid();
      commit((s) => {
        const d = find(s.debts, debtId);
        const amt = pos(amount);
        const applied = d ? Math.min(amt, d.balance) : 0;
        // сверх остатка — проценты, комиссия банка или опечатка: деньги с баланса ушли, поэтому сумму храним и показываем
        const overpay = d ? round2(amt - applied) : 0;
        if (d) d.balance = round2(Math.max(0, d.balance - amt));
        s.transactions.push({ id, type: 'debt_payment', amount: amt, applied, ...(overpay > 0.005 ? { overpay } : {}), category: 'debt', debtId, date: date || today(), note: (note || '').trim(), createdAt: Date.now(), ...(YM.test(forYm) ? { forYm } : {}) });
      });
      return id;
    },
    payObligation({ obligationId, amount, date, forYm }) {
      const id = uid();
      commit((s) => {
        const o = find(s.obligations, obligationId);
        if (!o) return;
        s.transactions.push({ id, type: 'expense', amount: pos(amount), category: o.category, obligationId, date: date || today(), note: o.name, createdAt: Date.now(), ...(YM.test(forYm) ? { forYm } : {}) });
      });
      return id;
    },
    /** «Не платил(а)»: закрыть платёж без денег — он перестаёт быть просроченным. kind: 'debt' | 'obligation'. */
    skipOccurrence({ kind, id, ym }) {
      const key = FT.sel.occKey(kind, id, ym);
      commit((s) => { if (!s.skips.includes(key)) s.skips.push(key); });
    },
    updateTx(id, patch) {
      commit((s) => {
        const t = find(s.transactions, id);
        if (!t || (t.type !== 'income' && t.type !== 'expense')) return;
        if (patch.amount != null) t.amount = pos(patch.amount);
        ['category', 'date'].forEach((k) => { if (patch[k]) t[k] = patch[k]; });
        if (patch.note != null) t.note = String(patch.note).trim();
        // расход по плану: «потрачено» в плане следует за суммой и датой
        if (t.planId) { const p = find(s.plans, t.planId); if (p && p.txId === t.id) { p.spent = t.amount; p.doneAt = t.date; } }
        // привязанная «себе первым» запись следует за суммой дохода
        if (t.type === 'income' && patch.saveAmount != null) {
          const child = s.transactions.find((x) => x.parentId === id);
          if (child) child.amount = pos(patch.saveAmount);
        }
        // и за датой дохода: иначе «себе первым» остаётся в старом месяце, и месяцы с правилом Аркада считаются неверно (BUG-08)
        const child = t.type === 'income' && patch.date && s.transactions.find((x) => x.parentId === id);
        if (child && child.date !== t.date) {
          const was = savingsOk(s);
          const old = child.date;
          child.date = t.date;
          if (was && !savingsOk(s)) child.date = old;   // «себе» уже снято или закреплено за целью — сдвиг уронил бы Сундук в минус, оставляем как есть
        }
      });
    },
    /**
     * Что будет при удалении операции. Деньги из Сундука могли уже снять или закрепить за целью — тогда запись
     * «в накопления» убирать нельзя, иначе Сундук уйдёт в минус или станет меньше денег целей (BUG-06/07):
     *  • blocked — это сам взнос в накопления, его удалить нельзя (сначала снятие или «забрать из цели»);
     *  • keepChild — удаляем доход, а его «себе первым» остаётся отдельной записью.
     */
    deleteImpact(id) {
      const s = state;
      const t = find(s.transactions, id);
      if (!t) return { blocked: false, keepChild: false };
      const ok = (ids) => {
        const rest = { ...s, transactions: s.transactions.filter((x) => !ids.has(x.id)) };
        const sav = FT.sel.savings(rest);
        return sav >= -0.005 && FT.goals.totalSaved(rest) <= Math.max(0, sav) + 0.005;
      };
      const before = ok(new Set());
      const child = s.transactions.find((x) => x.parentId === id);
      if (!before) return { blocked: false, keepChild: false };   // уже было не в порядке — не мешаем исправлять
      if (t.type === 'save' && !ok(new Set([id]))) return { blocked: true, keepChild: false };
      if (child && child.type === 'save' && !ok(new Set([id, child.id]))) return { blocked: false, keepChild: true };
      return { blocked: false, keepChild: false };
    },
    /** Удаление операции. Возвращает false, если удалить нельзя (см. deleteImpact). */
    deleteTx(id) {
      const impact = store.deleteImpact(id);
      if (impact.blocked) return false;
      commit((s) => {
        const ids = new Set([id]);
        s.transactions.forEach((t) => {
          if (t.parentId !== id) return;
          if (impact.keepChild) { delete t.parentId; t.note = t.note || 'Себе первым'; } else ids.add(t.id);
        });
        s.transactions.filter((t) => ids.has(t.id)).forEach((t) => {
          // удалили «было отложено до цели» — у цели больше нет стартовой суммы
          if (t.fromOpening && t.goalId) { const g = find(s.goals, t.goalId); if (g) g.startAmount = 0; }
          // удалили расход, записанный по «Куплено», — покупка снова в планах
          if (t.planId) { const p = find(s.plans, t.planId); if (p && p.status === 'bought' && (!p.txId || p.txId === t.id)) Object.assign(p, { status: 'plan', doneAt: '', spent: 0, txId: '' }); }
          if (t.type === 'debt_payment' && t.debtId) {
            const d = find(s.debts, t.debtId);
            if (d) {
              d.balance = round2(d.balance + (t.applied != null ? t.applied : t.amount));
              d.principal = Math.max(d.principal, d.balance);
            }
          }
        });
        s.transactions = s.transactions.filter((t) => !ids.has(t.id));
      });
      return { keptSave: impact.keepChild };
    },

    /* ---------- долги ---------- */
    upsertDebt(data) {
      let id = data.id;
      commit((s) => {
        const balance = pos(data.balance);
        const body = {
          name: String(data.name || '').trim() || 'Долг',
          creditor: String(data.creditor || '').trim(),
          category: data.category || 'debt_other',
          balance,
          principal: Math.max(pos(data.principal) || balance, balance),
          rate: Math.min(1000, Math.max(0, fin(data.rate, 0))),
          minPayment: pos(data.minPayment),
          dueDay: data.dueDay ? Math.min(31, Math.max(1, data.dueDay | 0)) : 0,
          note: String(data.note || '').trim(),
        };
        const cur = id && find(s.debts, id);
        if (cur) Object.assign(cur, body);
        else { id = uid(); s.debts.push({ id, createdAt: today(), ...body }); }
      });
      return id;
    },
    /**
     * Удаление долга. Закрытый долг не стираем, а архивируем (archived): из списков он пропадает, но остаётся в расчёте
     * «Погашено %» — иначе после удаления прогресс падает, и это выглядит как «долги выросли» (BUG-12).
     */
    deleteDebt(id) {
      commit((s) => {
        const d = find(s.debts, id);
        if (d && d.balance <= 0.004) { d.archived = true; return; }
        s.debts = s.debts.filter((x) => x.id !== id);
        s.skips = s.skips.filter((k) => !k.startsWith(`d:${id}:`));
        s.transactions.forEach((t) => { if (t.debtId === id) t.debtId = null; });
        s.wishes.forEach((w) => { if (w.reward.type === 'debt' && w.reward.refId === id) w.reward = normReward(null); });
      });
    },

    /* ---------- обязательства ---------- */
    upsertObligation(data) {
      let id = data.id;
      commit((s) => {
        const body = {
          name: String(data.name || '').trim() || 'Платёж',
          category: data.category || 'other',
          amount: pos(data.amount),
          period: data.period === 'yearly' ? 'yearly' : 'monthly',
          dueDay: Math.min(31, Math.max(1, data.dueDay | 0 || 1)),
          dueMonth: data.period === 'yearly' ? Math.min(12, Math.max(1, data.dueMonth | 0 || 1)) : 0,
          active: data.active !== false,
          note: String(data.note || '').trim(),
        };
        const cur = id && find(s.obligations, id);
        if (cur) Object.assign(cur, body);
        else { id = uid(); s.obligations.push({ id, createdAt: today(), ...body }); }
      });
      return id;
    },
    toggleObligation(id) {
      commit((s) => { const o = find(s.obligations, id); if (o) o.active = !o.active; });
    },
    deleteObligation(id) {
      commit((s) => {
        s.obligations = s.obligations.filter((o) => o.id !== id);
        s.skips = s.skips.filter((k) => !k.startsWith(`o:${id}:`));
        s.transactions.forEach((t) => { if (t.obligationId === id) t.obligationId = null; });
      });
    },

    /* ---------- заметки ---------- */
    addNote({ text, tag }) {
      const t = String(text || '').trim();
      if (!t) return null;
      const id = uid();
      commit((s) => { s.notes.push({ id, text: t, tag: tag || '', pinned: false, createdAt: Date.now() }); });
      return id;
    },
    deleteNote(id) { commit((s) => { s.notes = s.notes.filter((n) => n.id !== id); }); },
    togglePin(id) { commit((s) => { const n = find(s.notes, id); if (n) n.pinned = !n.pinned; }); },

    /* ---------- цели ----------
       Деньги цели живут внутри накоплений («Сундука Аркада»): взнос — это обычная запись «в накопления»,
       только с пометкой goalId. Поэтому отложенное по цели всегда выводится из операций, а не хранится отдельно. */
    upsertGoal(data) {
      let id = data.id;
      commit((s) => {
        const body = {
          name: String(data.name || '').trim().slice(0, 60) || 'Цель',
          type: data.type || 'other',
          target: pos(data.target),
          startAmount: pos(data.startAmount),
          deadline: data.deadline,
        };
        let g = id && find(s.goals, id);
        if (g) Object.assign(g, body);
        else { id = uid(); g = { id, createdAt: today(), status: 'active', doneAt: '', spent: 0, ...body }; s.goals.push(g); }
        syncGoalStart(s, g);   // «уже отложено» — сразу в Сундуке
      });
      return id;
    },
    /** Взнос в цель / забрать из цели. Забрать можно не больше, чем на цели и чем есть в Сундуке. */
    addGoalMoney({ goalId, dir, amount, date, note }) {
      const id = uid();
      commit((s) => {
        const g = find(s.goals, goalId);
        if (!g) return;
        let amt = pos(amount);
        if (dir === 'out') amt = round2(Math.min(amt, FT.goals.saved(s, g), Math.max(0, FT.sel.savings(s))));
        if (amt <= 0) return;
        s.transactions.push({ id, type: dir === 'out' ? 'unsave' : 'save', amount: amt, category: 'savings', goalId, date: dir === 'out' ? outDate(date) : date || today(), note: (note || '').trim(), createdAt: Date.now() });
      });
      return id;
    },
    /** Цель достигнута. spend — потратить накопленное: деньги уходят из накоплений и записывается расход. */
    completeGoal({ goalId, amount, spend, category, date }) {
      commit((s) => {
        const g = find(s.goals, goalId);
        if (!g) return;
        const when = date || today();
        const price = pos(amount);
        g.status = 'done';
        g.doneAt = when;
        g.spent = price;
        // хотелка, из которой родилась цель, тоже исполнена
        s.wishes.forEach((w) => { if (w.goalId === goalId && w.status === 'wish') { w.status = 'bought'; w.doneAt = when; w.spent = price; } });
        if (!spend || price <= 0) return;
        const out = Math.min(price, FT.goals.saved(s, g), Math.max(0, FT.sel.savings(s)));
        if (out > 0) s.transactions.push({ id: uid(), type: 'unsave', amount: pos(out), category: 'savings', goalId, date: when, note: `Цель достигнута: ${g.name}`, createdAt: Date.now() });
        s.transactions.push({ id: uid(), type: 'expense', amount: price, category: category || 'other', goalId, date: when, note: g.name, createdAt: Date.now() + 1 });
      });
    },
    reopenGoal(id) {
      commit((s) => { const g = find(s.goals, id); if (g) { g.status = 'active'; g.doneAt = ''; g.spent = 0; } });
    },
    /** Удаление цели: отложенные деньги остаются в накоплениях, просто теряют пометку. */
    deleteGoal(id) {
      commit((s) => {
        s.goals = s.goals.filter((g) => g.id !== id);
        s.transactions.forEach((t) => { if (t.goalId === id) t.goalId = null; });
        // награды, привязанные к удалённой цели, становятся «просто хочу»
        s.wishes.forEach((w) => {
          if (w.goalId === id) w.goalId = '';
          if (w.reward.type === 'goal' && w.reward.refId === id) w.reward = normReward(null);
        });
      });
    },

    /* ---------- хотелки и награды ---------- */
    upsertWish(data) {
      let id = data.id;
      commit((s) => {
        const body = {
          name: String(data.name || '').trim().slice(0, 60) || 'Хотелка',
          price: pos(data.price),
          category: data.category || 'w_other',
          priority: ['high', 'mid', 'low'].includes(data.priority) ? data.priority : 'mid',
          note: String(data.note || '').trim().slice(0, 160),
          reward: normReward(data.reward),
        };
        const cur = id && find(s.wishes, id);
        const w = cur || { id: (id = uid()), createdAt: today(), status: 'wish', doneAt: '', spent: 0, goalId: '', notified: false };
        Object.assign(w, body);
        // награда, которая уже заслужена на момент сохранения, не должна «всплывать» уведомлением
        w.notified = w.reward.type !== 'none' && FT.wishes.trigger(s, w).met;
        if (!cur) s.wishes.push(w);
      });
      return id;
    },
    deleteWish(id) { commit((s) => { s.wishes = s.wishes.filter((w) => w.id !== id); s.transactions.forEach((t) => { if (t.wishId === id) t.wishId = null; }); }); },
    /** Хотелка исполнена. spend — записать расход (деньги с основного баланса). */
    buyWish({ wishId, amount, spend, category, date }) {
      commit((s) => {
        const w = find(s.wishes, wishId);
        if (!w) return;
        const when = date || today();
        const price = pos(amount);
        w.status = 'bought';
        w.doneAt = when;
        w.spent = price;
        if (spend && price > 0) s.transactions.push({ id: uid(), type: 'expense', amount: price, category: category || 'other', wishId, date: when, note: w.name, createdAt: Date.now() });
      });
    },
    reopenWish(id) { commit((s) => { const w = find(s.wishes, id); if (w) { w.status = 'wish'; w.doneAt = ''; w.spent = 0; } }); },
    setWishMilestone(id, done) { commit((s) => { const w = find(s.wishes, id); if (w) w.reward.done = !!done; }); },
    linkWishGoal(wishId, goalId) { commit((s) => { const w = find(s.wishes, wishId); if (w) w.goalId = goalId || ''; }); },
    /** Отметить награды как «о них уже сообщили» — тихо, без перерисовки. */
    markWishesNotified(ids) { commit((s) => { s.wishes.forEach((w) => { if (ids.includes(w.id)) w.notified = true; }); }, { quiet: true }); },

    /* ---------- планы (ближайшие покупки, js/plans.js) ---------- */
    upsertPlan(data) {
      let id = data.id;
      commit((s) => {
        const body = {
          name: String(data.name || '').trim().slice(0, 60) || 'Покупка',
          price: pos(data.price),
          category: typeof data.category === 'string' && data.category ? data.category.slice(0, 64) : 'p_other',
          month: typeof data.month === 'string' && /^\d{4}-\d{2}$/.test(data.month) ? data.month : '',
          important: !!data.important,
          note: String(data.note || '').trim().slice(0, 160),
        };
        const cur = id && find(s.plans, id);
        if (cur) Object.assign(cur, body);
        else { id = uid(); s.plans.push({ id, createdAt: today(), at: Date.now(), status: 'plan', doneAt: '', spent: 0, txId: '', ...body }); }
      });
      return id;
    },
    togglePlanImportant(id) { commit((s) => { const p = find(s.plans, id); if (p) p.important = !p.important; }); },
    /** Удалить план. Записанный по нему расход остаётся в истории (это реальные деньги), просто без связи. */
    deletePlan(id) { commit((s) => { s.plans = s.plans.filter((p) => p.id !== id); s.transactions.forEach((t) => { if (t.planId === id) delete t.planId; }); }); },
    /** «Куплено». spend — записать расход (по умолчанию да); category — категория расхода; amount — сколько вышло на деле. */
    buyPlan({ planId, amount, date, category, spend = true }) {
      let txId = '';
      commit((s) => {
        const p = find(s.plans, planId);
        if (!p || p.status === 'bought') return;
        const price = pos(amount != null ? amount : p.price);
        const when = date || today();
        if (spend && price > 0) {
          txId = uid();
          s.transactions.push({ id: txId, type: 'expense', amount: price, category: category || FT.plans.expenseCategory(p.category), planId: p.id, date: when, note: p.name, createdAt: Date.now() });
        }
        Object.assign(p, { status: 'bought', doneAt: when, spent: price, txId });
      });
      return txId;
    },
    /** Вернуть купленное в планы: записанный по нему расход тоже убираем (иначе деньги «ушли» бы дважды). */
    reopenPlan(id) {
      commit((s) => {
        const p = find(s.plans, id);
        if (!p || p.status !== 'bought') return;
        s.transactions = s.transactions.filter((t) => !(t.planId === id && (!p.txId || t.id === p.txId)));
        Object.assign(p, { status: 'plan', doneAt: '', spent: 0, txId: '' });
      });
    },

    /* ---------- источники дохода ---------- */
    upsertIncomeSource(data) {
      let id = data.id;
      commit((s) => {
        const body = normIncomeSource({ ...data, id: id || 'x' });
        delete body.id; delete body.createdAt;
        const cur = id && s.incomeSources.find((x) => x.id === id);
        if (cur) Object.assign(cur, body);
        else { id = uid(); s.incomeSources.push({ id, createdAt: today(), ...body }); }
      });
      return id;
    },
    deleteIncomeSource(id) { commit((s) => { s.incomeSources = s.incomeSources.filter((x) => x.id !== id); s.transactions.forEach((t) => { if (t.sourceId === id) delete t.sourceId; }); }); },

    /* ---------- свои категории ---------- */
    addCustomCategory(kind, name) {
      const clean = String(name || '').trim().slice(0, 32);
      if (!clean) return null;
      const existing = FT.cats.list(kind, state).find((c) => c.name.toLowerCase() === clean.toLowerCase());
      if (existing) return existing.id;
      const id = 'c_' + uid();
      commit((s) => { (s.customCategories[kind] = s.customCategories[kind] || []).push({ id, name: clean }); });
      return id;
    },
  };

  FT.store = store;
})(window.FT = window.FT || {});
