/* Offline shell only exists in the production build; source development stays uncached. */
(function (FT) {
  'use strict';
  const host = document.getElementById('offline-status');
  if (!host || !document.documentElement.hasAttribute('data-offline') || !('serviceWorker' in navigator)) return;
  let ready = false, waiting = false, failed = false;
  const paint = () => {
    host.hidden = ready && navigator.onLine && !waiting && !location.hash.includes('/settings');
    host.textContent = waiting ? 'Доступно обновление. Закройте все окна Hair Finance и откройте приложение снова.'
      : ready ? (navigator.onLine ? 'Готово к работе без интернета. Записи сохраняются на этом устройстве.' : 'Без интернета. Можно записывать операции — они сохраняются на этом устройстве.')
      : failed ? 'Не удалось подготовить работу без интернета. Откройте приложение снова, когда сеть станет доступна.'
      : 'Подготавливаем работу без интернета…';
  };
  const start = async () => {
    paint();
    try {
      const reg = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
      const installed = () => { waiting = !!reg.waiting; paint(); };
      reg.addEventListener('updatefound', () => {
        const worker = reg.installing;
        if (worker) worker.addEventListener('statechange', () => {
          if (worker.state === 'installed' || worker.state === 'activated') installed();
          if (worker.state === 'redundant' && !ready) { failed = true; paint(); }
        });
      });
      installed();
      navigator.serviceWorker.ready.then(() => { ready = true; waiting = !!reg.waiting; paint(); });
      window.addEventListener('online', () => { paint(); reg.update().catch(() => {}); });
      document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
    } catch (error) { failed = true; paint(); }
  };
  window.addEventListener('hashchange', paint);
  window.addEventListener('offline', paint);
  window.addEventListener('online', paint);
  start();
})(window.FT = window.FT || {});
