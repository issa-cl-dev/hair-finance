'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..', 'deploy');
const code = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
function redirected(response) {
  Object.defineProperty(response, 'redirected', { value: true });
  const clone = response.clone.bind(response);
  response.clone = () => redirected(clone());
  return response;
}
function harness({ broken = false, legacy = false } = {}) {
  const listeners = {}, stores = new Map([['other-app', new Map()], ['hf-shell-old', new Map()]]);
  if (legacy) stores.set('hf-shell-96bcef46', new Map());
  let skipped = false;
  let online = true;
  const network = async request => {
    if (!online) throw new Error('offline');
    const url = typeof request === 'string' ? request : request.url;
    if (broken && url.endsWith('/privacy.html')) throw new Error('interrupted install');
    const file = path.join(root, new URL(url).pathname);
    assert.ok(fs.existsSync(file), `shell file exists: ${file}`);
    const response = new Response(fs.readFileSync(file));
    // Cloudflare canonicalizes /index.html to / and /privacy.html to /privacy.
    return url.endsWith('.html') ? redirected(response) : response;
  };
  const caches = {
    async keys() { return [...stores.keys()]; },
    async delete(key) { return stores.delete(key); },
    async open(key) {
      if (!stores.has(key)) stores.set(key, new Map());
      const store = stores.get(key);
      return {
        async addAll(requests) {
          const responses = await Promise.all(requests.map(network));
          requests.forEach((r, i) => store.set(r.url, responses[i]));
        },
        async match(key) { return store.get(key)?.clone(); },
      };
    },
  };
  vm.runInNewContext(code, { self: { location: { href: 'https://app.test/sw.js' }, clients: { claim: async () => {} }, skipWaiting: async () => { skipped = true; }, addEventListener: (type, fn) => { listeners[type] = fn; } }, URL, Request, Response, caches, fetch: network });
  return {
    stores, skipped: () => skipped, offline() { online = false; },
    lifecycle(type) { let done; listeners[type]({ waitUntil: p => { done = p; } }); return done; },
    fetch(pathname, mode = 'navigate', method = 'GET') {
      let response;
      listeners.fetch({ request: { url: 'https://app.test' + pathname, mode, method }, respondWith: p => { response = p; } });
      return response;
    },
  };
}
test('complete shell launches offline with queries, legacy pro link and all assets', async () => {
  const h = harness();
  await h.lifecycle('install'); await h.lifecycle('activate'); h.offline();
  const html = await (await h.fetch('/?source=homescreen')).text();
  assert.match(html, /data-offline/);
  const js = html.match(/src="(app\.[a-f0-9]+\.js)"/)[1];
  assert.match(await (await h.fetch('/' + js, 'cors')).text(), /FT/);
  assert.match(await (await h.fetch('/pro.html?old=1')).text(), /location.replace/);
  assert.match(await (await h.fetch('/privacy.html')).text(), /html/);
});
test('interrupted installation cannot remove the last working shell', async () => {
  const h = harness({ broken: true });
  await assert.rejects(h.lifecycle('install'), /interrupted/);
  assert.ok(h.stores.has('hf-shell-old'));
  const partial = [...h.stores.entries()].find(([key]) => key.startsWith('hf-shell-') && key !== 'hf-shell-old');
  assert.equal(partial[1].size, 0);
});
test('activation cleans only this app shell cache, never other caches', async () => {
  const h = harness(); await h.lifecycle('install'); await h.lifecycle('activate');
  assert.ok(h.stores.has('other-app')); assert.ok(!h.stores.has('hf-shell-old'));
});
test('API requests, writes and unknown paths are never intercepted', () => {
  const h = harness();
  assert.equal(h.fetch('/api/backup', 'cors', 'POST'), undefined);
  assert.equal(h.fetch('/api/user', 'cors'), undefined);
  assert.equal(h.fetch('/unknown'), undefined);
});

test('redirected HTML is safe for navigation on Safari and Chromium', async () => {
  const h = harness(); await h.lifecycle('install'); await h.lifecycle('activate'); h.offline();
  for (const url of ['/', '/index.html', '/privacy.html', '/privacy', '/pro.html', '/pro']) {
    const response = await h.fetch(url);
    assert.equal(response.redirected, false, `navigation must not carry redirect history: ${url}`);
    assert.match(await response.text(), /html/);
  }
});
test('hotfix immediately replaces the known broken 0.4.2 worker only after complete installation', async () => {
  const h = harness({ legacy: true }); await h.lifecycle('install'); assert.equal(h.skipped(), true);
  const fresh = harness(); await fresh.lifecycle('install'); assert.equal(fresh.skipped(), false);
  const failed = harness({ broken: true, legacy: true });
  await assert.rejects(failed.lifecycle('install')); assert.equal(failed.skipped(), false);
});
