/* Запуск: node --test tests/backup-server.test.mjs — серверная часть копии данных (server/backup-core.mjs) без Netlify:
   хранилище — в памяти, копия шифруется так же, как на телефоне (WebCrypto AES-GCM), подпись Telegram — по правилам Telegram. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { handle, checkInitData, LIMITS } from '../server/backup-core.mjs';

const TOKEN = '123456:TEST-ONLY-NOT-A-REAL-TOKEN';
const NOW = Date.UTC(2026, 9, 16, 12, 0, 0);

/** Хранилище с тем же API, что у Netlify Blobs (только то, что нужно ядру). */
const memStore = () => {
  const m = new Map();
  return {
    m,
    async get(key, o = {}) { const x = m.get(key); if (!x) return null; return o.type === 'json' ? JSON.parse(Buffer.from(x.data).toString()) : x.data; },
    async setJSON(key, v) { m.set(key, { data: Buffer.from(JSON.stringify(v)), metadata: {} }); },
    async set(key, data, o = {}) { m.set(key, { data: Buffer.from(data), metadata: o.metadata || {} }); },
    async getWithMetadata(key) { const x = m.get(key); return x ? { data: x.data.buffer.slice(x.data.byteOffset, x.data.byteOffset + x.data.length), metadata: x.metadata } : null; },
    async getMetadata(key) { const x = m.get(key); return x ? { metadata: x.metadata } : null; },
    async delete(key) { m.delete(key); },
    async list({ prefix = '' } = {}) { return { blobs: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })) }; },
  };
};

/** initData, подписанный «ботом» TOKEN — как его присылает Telegram. */
const initData = ({ userId = 42, authSec = Math.floor(NOW / 1000), token = TOKEN } = {}) => {
  const p = new URLSearchParams({ query_id: 'AAE', user: JSON.stringify({ id: userId, first_name: 'Тест' }), auth_date: String(authSec) });
  const check = [...p.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}=${v}`).join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(token).digest();
  p.set('hash', createHmac('sha256', secret).update(check).digest('hex'));
  return p.toString();
};

/** Шифрование как на телефоне: ключ 32 байта, iv 12 байт, тело = iv + шифротекст с тегом. */
const encrypt = async (text) => {
  const key = crypto.getRandomValues(new Uint8Array(32));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ck = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, ck, new TextEncoder().encode(text)));
  const body = new Uint8Array(12 + ct.length); body.set(iv); body.set(ct, 12);
  return { body, k: Buffer.from(key).toString('base64url') };
};

const post = (body, headers = {}) => new Request('https://hair-finance.test/api/backup', { method: 'POST', body, headers: { 'X-Telegram-Init-Data': initData(), ...headers } });
const get = (id, k, name = 'hair-finance-2026-10-16.json') => new Request(`https://hair-finance.test/api/backup?id=${id}&k=${k}&name=${name}`);

const COPY = JSON.stringify({ v: 1, transactions: [{ id: 'a', amount: 500 }], settings: { currency: 'RUB' } });

test('копия: загрузка → скачивание файлом → после 3 скачиваний удаляется; на сервере только шифротекст', async () => {
  const store = memStore();
  const { body, k } = await encrypt(COPY);
  const up = await handle(post(body), { store, botToken: TOKEN, now: NOW });
  assert.equal(up.status, 200);
  const { id } = await up.json();
  const saved = store.m.get(`b/${id}`).data.toString();
  assert.ok(!saved.includes('transactions') && !saved.includes('RUB'), 'на сервере не должно быть открытого текста копии');
  for (let i = 0; i < LIMITS.maxDownloads; i++) {
    const r = await handle(get(id, k), { store, botToken: TOKEN, now: NOW + 1000 });
    assert.equal(r.status, 200);
    assert.equal(await r.text(), COPY);
    assert.match(r.headers.get('content-disposition'), /attachment; filename="hair-finance-2026-10-16\.json"/);
  }
  assert.equal((await handle(get(id, k), { store, botToken: TOKEN, now: NOW + 2000 })).status, 404);
  assert.equal(store.m.has(`b/${id}`), false);
});

test('копия: без подписи Telegram, с чужим токеном или со старой подписью — отказ', async () => {
  const store = memStore();
  const { body } = await encrypt(COPY);
  const ctx = { store, botToken: TOKEN, now: NOW };
  assert.equal((await handle(post(body, { 'X-Telegram-Init-Data': '' }), ctx)).status, 401);
  assert.equal((await handle(post(body, { 'X-Telegram-Init-Data': initData({ token: '999:OTHER' }) }), ctx)).status, 401);
  assert.equal((await handle(post(body, { 'X-Telegram-Init-Data': initData({ authSec: Math.floor(NOW / 1000) - 2 * 86400 }) }), ctx)).status, 401);
  const forged = initData().replace(/user=[^&]+/, `user=${encodeURIComponent(JSON.stringify({ id: 7 }))}`);
  assert.equal((await handle(post(body, { 'X-Telegram-Init-Data': forged }), ctx)).status, 401);
  assert.equal(store.m.size, 0);
  assert.equal((await handle(post(body), { store, botToken: '', now: NOW })).status, 503);   // токен не задан — сервер не работает
});

test('копия: неверный ключ, чужой id, просрочка — файл не отдаётся', async () => {
  const store = memStore();
  const { body, k } = await encrypt(COPY);
  const { id } = await (await handle(post(body), { store, botToken: TOKEN, now: NOW })).json();
  const wrong = Buffer.alloc(32, 7).toString('base64url');
  assert.equal((await handle(get(id, wrong), { store, botToken: TOKEN, now: NOW })).status, 400);
  assert.equal((await handle(get('A'.repeat(24), k), { store, botToken: TOKEN, now: NOW })).status, 404);
  assert.equal((await handle(get('bad', k), { store, botToken: TOKEN, now: NOW })).status, 400);
  assert.equal((await handle(get(id, k), { store, botToken: TOKEN, now: NOW + LIMITS.ttlMs + 1 })).status, 404);
  assert.equal(store.m.has(`b/${id}`), false, 'просроченная копия удаляется');
});

test('копия: лимиты — размер до 5 МБ, не больше 20 загрузок в час; просроченные чистятся', async () => {
  const store = memStore();
  const big = new Uint8Array(LIMITS.maxBytes + 1);
  assert.equal((await handle(post(big), { store, botToken: TOKEN, now: NOW })).status, 413);
  const { body } = await encrypt(COPY);
  for (let i = 0; i < LIMITS.perHour; i++) assert.equal((await handle(post(body), { store, botToken: TOKEN, now: NOW + i })).status, 200);
  assert.equal((await handle(post(body), { store, botToken: TOKEN, now: NOW + 100 })).status, 429);
  const later = NOW + 3600 * 1000 + 1;                                                       // через час лимит снова доступен
  assert.equal((await handle(post(body), { store, botToken: TOKEN, now: later })).status, 200);
  const left = [...store.m.keys()].filter((key) => key.startsWith('b/')).length;
  assert.equal(left, 1, 'копии старше 10 минут удалены при новой загрузке');
});

test('подпись Telegram: проверка по правилам Mini Apps', () => {
  const now = Math.floor(NOW / 1000);
  assert.deepEqual(checkInitData(initData({ userId: 555 }), TOKEN, now), { userId: '555' });
  assert.equal(checkInitData('hash=zz', TOKEN, now), null);
  assert.equal(checkInitData(initData(), '', now), null);
});
