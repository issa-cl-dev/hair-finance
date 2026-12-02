/* ==========================================================================
   Hair Finance — версия приложения: Pro или Mini
   Pro — все разделы. Mini — Главная, Нагрузка, Цели, Планы, Аналитика (+ Настройки).
   Расчёты и данные у версий общие: меняется лишь набор экранов. Ничего из данных Mini не удаляет —
   то, чего он не показывает (заметки, план), остаётся на месте и видно в Pro.
   Версию задаёт страница: <html data-mode="minimum">. Для проверки можно добавить ?mode=minimum к адресу
   (с ?mode= собранная страница не переадресует на другую версию — так работают проверки tests/…).
   ========================================================================== */
(function (FT) {
  'use strict';

  /* Pro временно выключен (2026-10-20): новому человеку и так много. Код Pro на месте — включить: PRO_ON = true.
     Пока выключен: переключателя версий нет, по умолчанию и на сайте открывается Mini, pro.html ведёт на index.html.
     Данные общие — у тех, кто сидел в Pro, ничего не пропадает (заметки и прочее Pro-шное просто не показываются).
     ?mode=pro в адресе при разработке по-прежнему открывает Pro — чтобы его можно было проверять. */
  const PRO_ON = false;
  const MODES = {                                                           // порядок — как в переключателе: «Mini | Pro»
    minimum: { label: 'Mini', screens: ['home', 'load', 'goals', 'plans', 'analytics', 'settings'] },
    pro: { label: 'Pro', screens: null },                                    // null — все экраны
  };
  const PAGES = { minimum: 'index.html', pro: 'pro.html' };                // страницы собранного сайта (make-deploy.js)
  const KEY = 'hf:mode';

  const root = typeof document !== 'undefined' && document.documentElement;
  // data-mode прямо в разметке ставит только сборка: значит, это сайт с двумя страницами, а не разработка
  const built = !!(root && root.hasAttribute && root.hasAttribute('data-mode'));
  const fromPage = () => {
    let id = '';
    try { id = new URLSearchParams(window.location.search).get('mode') || ''; } catch (e) { /* не в браузере */ }
    return id || (root && root.dataset.mode) || '';
  };

  /**
   * Какую версию открыть (на сайте: index.html — Mini, pro.html — Pro; см. make-deploy.js).
   * stored — выбор, сохранённый раньше (hf:mode); st — данные приложения (hf:v1); here — версия открытой страницы.
   * Сохранённый выбор главнее всего; прямая ссылка на Pro — это тоже выбор; у кого уже есть данные — Pro (привычный вид);
   * новые пользователи — Mini.
   * Функция самодостаточная (без внешних переменных): сборка вставляет её текст в начало страницы, до загрузки скриптов.
   */
  const decide = (stored, st, here) => {
    if (stored === 'pro' || stored === 'minimum') return stored;
    if (here === 'pro') return 'pro';
    const s = st && typeof st === 'object' ? st : {};
    const hasData = !!(s.settings && s.settings.onboarded) || Number(s.openingBalance) > 0 || Number(s.openingSavings) > 0
      || ['transactions', 'debts', 'obligations', 'goals', 'wishes', 'plans', 'notes'].some((k) => Array.isArray(s[k]) && s[k].length > 0);
    return hasData ? 'pro' : 'minimum';
  };

  const hasIn = (id, screen) => { const list = MODES[id].screens; return !list || list.includes(screen); };

  /**
   * Адрес другой версии. Раздел сохраняется, если он есть и там (#/load → #/load), иначе — Главная.
   * На собранном сайте — другая страница; при разработке (одна страница) — тот же index.html с ?mode=.
   * ?mode= в адресе (проверки) переносится, остальное после «?» — тоже (там бывают параметры запуска Telegram).
   */
  const urlFor = (to, route, search = '', isBuilt = built) => {
    const params = new URLSearchParams(search);
    const pinned = params.has('mode');
    params.delete('mode');
    if (!isBuilt || pinned) params.set('mode', to);
    const q = params.toString();
    return `${isBuilt ? PAGES[to] : 'index.html'}${q ? `?${q}` : ''}#/${hasIn(to, route) ? route : 'home'}`;
  };

  const DEFAULT = PRO_ON ? 'pro' : 'minimum';
  let current = DEFAULT;
  const set = (id) => {
    current = MODES[id] ? id : DEFAULT;
    if (root) root.dataset.mode = current;
    return current;
  };
  set(fromPage());

  /** Перейти в другую версию: запомнить выбор и открыть её страницу (replace — «Назад» не возвращает в прежнюю версию). */
  const switchTo = (to, route) => {
    if (!MODES[to] || to === current) return false;
    try { window.localStorage.setItem(KEY, to); } catch (e) { /* без хранилища — просто откроем другую версию */ }
    window.location.replace(urlFor(to, route, window.location.search));
    return true;
  };

  FT.mode = {
    KEY,
    PAGES,
    PRO_ON,
    SCREENS: ['home', 'load', 'plan', 'goals', 'plans', 'analytics', 'notes', 'settings'],
    /** Версии в переключателе; при одной версии переключатель не показывается. */
    LIST: Object.keys(MODES).filter((id) => PRO_ON || id === 'minimum').map((id) => ({ id, label: MODES[id].label })),
    decide,
    urlFor,
    switchTo,
    id: () => current,
    label: () => MODES[current].label,
    isMinimum: () => current === 'minimum',
    /** Есть ли такой экран в этой версии. */
    has: (screen) => hasIn(current, screen),
    set,
  };
})(window.FT = window.FT || {});
