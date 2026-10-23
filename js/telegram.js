/* ==========================================================================
   Hair Finance — слой Telegram Mini App
   Приложение работает и в обычном браузере, и внутри Telegram. Этот файл —
   единственное место, которое знает про Telegram. Если мы не в Telegram,
   все методы безопасно ничего не делают.

   Что подключено: готовность и разворот на весь экран, тема (светлая/тёмная),
   безопасные зоны, кнопка «Назад», главная кнопка (в шторках), вибро-отклик,
   имя пользователя для приветствия.

   Заглушки на будущее (см. TODO): CloudStorage-синхронизация, deep-link через
   start_param, проверка initData на сервере, уведомления через бота.
   ========================================================================== */
(function (FT) {
  'use strict';

  const SRC = 'https://telegram.org/js/telegram-web-app.js';
  const tg = { active: false, app: null, user: null, platform: 'web' };

  // после перехода в другую версию (index.html ⇄ pro.html) параметров запуска в адресе уже нет — помним, что мы в Telegram
  const SESSION = 'arkad:tg';
  const remembered = () => { try { return sessionStorage.getItem(SESSION) === '1'; } catch (e) { return false; } };
  const hinted = () => /tgWebApp/i.test(location.hash + location.search)
    || typeof window.TelegramWebviewProxy !== 'undefined'
    || /Telegram/i.test(navigator.userAgent)
    || remembered();

  const loadScript = () => new Promise((resolve) => {
    if (window.Telegram && window.Telegram.WebApp) return resolve(true);
    const s = document.createElement('script');
    s.src = SRC;
    s.async = true;
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.head.appendChild(s);
    setTimeout(() => resolve(!!(window.Telegram && window.Telegram.WebApp)), 2000);
  });

  const at = (v) => !!(tg.app && tg.app.isVersionAtLeast && tg.app.isVersionAtLeast(v));

  /** Вызывается один раз при старте, до первой отрисовки. */
  tg.boot = async () => {
    if (!hinted()) return false;
    await loadScript();
    const app = window.Telegram && window.Telegram.WebApp;
    if (!app || (!app.initData && app.platform === 'unknown')) return false;
    tg.init(app);
    return true;
  };

  tg.init = (app) => {
    tg.app = app;
    tg.active = true;
    tg.platform = app.platform || 'unknown';
    try { sessionStorage.setItem(SESSION, '1'); } catch (e) { /* нет — не страшно */ }
    tg.user = (app.initDataUnsafe && app.initDataUnsafe.user) || null;
    document.documentElement.classList.add('in-telegram');
    try {
      app.ready();
      app.expand();
      if (at('7.7') && app.disableVerticalSwipes) app.disableVerticalSwipes();   // чтобы свайп внутри шторок не закрывал приложение
      tg.applyInsets();
      ['safeAreaChanged', 'contentSafeAreaChanged'].forEach((e) => app.onEvent(e, tg.applyInsets));
      app.onEvent('themeChanged', () => FT.theme && FT.theme.apply());
      app.onEvent('viewportChanged', () => {
        document.documentElement.style.setProperty('--tg-vh', `${app.viewportStableHeight || app.viewportHeight}px`);
      });
    } catch (e) { /* старый клиент: продолжаем без расширенных возможностей */ }
  };

  tg.applyInsets = () => {
    const a = tg.app;
    if (!a) return;
    const s = a.safeAreaInset || { top: 0, bottom: 0, left: 0, right: 0 };
    const c = a.contentSafeAreaInset || { top: 0, bottom: 0, left: 0, right: 0 };
    const root = document.documentElement.style;
    root.setProperty('--safe-top', `max(env(safe-area-inset-top, 0px), ${s.top + c.top}px)`);
    root.setProperty('--safe-bottom', `max(env(safe-area-inset-bottom, 0px), ${s.bottom + c.bottom}px)`);
  };

  tg.colorScheme = () => (tg.app && tg.app.colorScheme) || null;

  /** Красим шапку/фон Telegram под наш фон. */
  tg.syncColors = (bg) => {
    const a = tg.app;
    if (!a) return;
    try {
      if (at('6.1')) { a.setHeaderColor(bg); a.setBackgroundColor(bg); }
      if (at('7.10') && a.setBottomBarColor) a.setBottomBarColor(bg);
    } catch (e) { /* не критично */ }
  };

  /** Вибро-отклик: light | medium | select | success | warning | error */
  tg.haptic = (kind = 'light') => {
    const h = tg.app && tg.app.HapticFeedback;
    if (!h || !at('6.1')) return;
    try {
      if (kind === 'select') h.selectionChanged();
      else if (kind === 'success' || kind === 'warning' || kind === 'error') h.notificationOccurred(kind);
      else h.impactOccurred(kind);
    } catch (e) { /* ignore */ }
  };

  /* кнопка «Назад» Telegram */
  let backFn = null;
  const onBack = () => backFn && backFn();
  tg.setBack = (fn) => {
    const b = tg.app && tg.app.BackButton;
    if (!b || !at('6.1')) return;
    if (backFn) b.offClick(onBack);
    backFn = fn;
    if (fn) { b.onClick(onBack); b.show(); } else b.hide();
  };

  /* главная кнопка Telegram (используем как «Сохранить» в шторках) */
  let mainFn = null;
  const onMain = () => mainFn && mainFn();
  tg.setMain = ({ text, onClick }) => {
    const m = tg.app && tg.app.MainButton;
    if (!m || !at('6.0')) return false;
    if (mainFn) m.offClick(onMain);
    mainFn = onClick;
    const css = getComputedStyle(document.documentElement);
    const params = { text, is_visible: true, is_active: true };
    const ink = css.getPropertyValue('--ink').trim(), onInk = css.getPropertyValue('--on-ink').trim();
    if (/^#[0-9a-f]{6}$/i.test(ink) && /^#[0-9a-f]{6}$/i.test(onInk)) { params.color = ink; params.text_color = onInk; }
    m.setParams(params);
    m.onClick(onMain);
    return true;
  };
  tg.clearMain = () => {
    const m = tg.app && tg.app.MainButton;
    if (!m) return;
    if (mainFn) m.offClick(onMain);
    mainFn = null;
    m.hide();
  };

  tg.openLink = (url) => {
    if (tg.app && tg.app.openLink) tg.app.openLink(url); else window.open(url, '_blank', 'noopener');
  };

  /** Ссылка вида t.me/...: внутри Telegram открывается прямо в нём (чат, группа), вне — в новой вкладке. */
  tg.openTelegramLink = (url) => {
    if (tg.app && tg.app.openTelegramLink) tg.app.openTelegramLink(url); else tg.openLink(url);
  };

  /* ---------- скачивание файла (Bot API 8.0) ----------
     Встроенный браузер Telegram на Android не сохраняет файлы сам; Telegram.WebApp.downloadFile умеет, но только по
     https-ссылке — её выдаёт сервер сайта (/api/backup, netlify/functions/backup.mjs). Подпись initData — для сервера. */
  tg.initData = () => (tg.app && tg.app.initData) || '';
  tg.canDownloadFile = () => !!(tg.active && tg.app && typeof tg.app.downloadFile === 'function' && at('8.0'));
  /** Показать окно Telegram «Скачать файл?». Обещание: true — человек согласился, false — отказался или не вышло. */
  tg.downloadFile = (url, name) => new Promise((resolve) => {
    try { tg.app.downloadFile({ url, file_name: name }, (ok) => resolve(!!ok)); } catch (e) { resolve(false); }
  });

  tg.firstName = () => (tg.user && tg.user.first_name) || '';

  /* TODO (заглушки на будущее):
     tg.cloud.get/set — синхронизация состояния через Telegram CloudStorage (до 4096 знаков на ключ → чанки).
     tg.startParam    — переход на нужный раздел по ссылке t.me/бот/app?startapp=plan.
     tg.verify        — серверная проверка initData перед созданием личного кабинета. */

  FT.tg = tg;
})(window.FT = window.FT || {});
