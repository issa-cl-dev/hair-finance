'use strict';
(async () => {
  const status = document.getElementById('status');
  document.getElementById('retry').onclick = () => location.reload();
  try {
    if (!('serviceWorker' in navigator)) throw new Error('unsupported');
    const reg = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
    // This page is deliberately outside the shell allowlist, so the broken worker
    // lets it reach the network. Ask the new worker for an acknowledgement.
    const fixed = await new Promise((resolve, reject) => {
      const interval = setInterval(check, 500);
      const timeout = setTimeout(() => { clearInterval(interval); reject(new Error('timeout')); }, 45000);
      function check() {
        if (reg.waiting) reg.waiting.postMessage({ type: 'HF_ACTIVATE' });
        if (!reg.active) return;
        const channel = new MessageChannel();
        const cleanup = setTimeout(() => channel.port1.close(), 1500);
        channel.port1.onmessage = event => {
          clearTimeout(cleanup); channel.port1.close();
          if (!event.data?.fixed || reg.active.state !== 'activated') return;
          clearInterval(interval); clearTimeout(timeout); resolve(true);
        };
        reg.active.postMessage({ type: 'HF_STATUS' }, [channel.port2]);
      }
      reg.update().catch(() => {});
      check();
    });
    if (fixed) {
      status.textContent = 'Запуск восстановлен. Можно вернуться в приложение; ваши записи сохранены.';
      document.getElementById('open').hidden = false;
    }
  } catch (error) {
    status.textContent = 'Не удалось загрузить исправление. Проверьте интернет и нажмите «Повторить». Данные не удалены.';
    document.getElementById('retry').hidden = false;
  }
})();
