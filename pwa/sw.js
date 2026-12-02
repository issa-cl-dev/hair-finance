/* Generated with the complete, versioned application shell. Never caches user data or APIs. */
'use strict';
const CACHE = '__CACHE__';
const FILES = __FILES__;
const base = new URL('./', self.location.href);
const urls = FILES.map(file => new URL(file, base).href);
self.addEventListener('install', event => {
  // addAll is atomic: a missing file leaves the previous version usable.
  event.waitUntil((async () => {
    await caches.open(CACHE).then(cache => cache.addAll(urls.map(url => new Request(url, { cache: 'reload' }))));
    // Emergency migration only: broken 0.4.2 navigation cannot close/update itself.
    // Activate after the full replacement shell is ready. Never touches financial storage.
    if ((await caches.keys()).includes('hf-shell-96bcef46')) await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('hf-shell-') && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('message', event => {
  if (event.data?.type === 'HF_ACTIVATE') event.waitUntil(self.skipWaiting());
  if (event.data?.type === 'HF_STATUS') event.ports[0]?.postMessage({ fixed: true, cache: CACHE });
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== base.origin) return;
  const relative = url.pathname.slice(base.pathname.length);
  const page = request.mode === 'navigate' && ['', 'index.html', 'pro.html', 'privacy.html', 'pro', 'privacy'].includes(relative);
  const file = !relative ? 'index.html' : ['pro', 'privacy'].includes(relative) ? relative + '.html' : relative;
  const key = page ? new URL(file, base).href : url.href;
  if (!page && !urls.includes(key)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const response = await cache.match(key) || await fetch(request);
    // Cached .html requests follow Pages redirects. Their redirect history is invalid
    // for navigation requests (redirect: manual). A fresh Response preserves HTML,
    // status and headers without replaying that history to Safari/Chromium.
    return page && response.redirected
      ? new Response(response.body, { status: response.status, statusText: response.statusText, headers: response.headers })
      : response;
  })());
});
