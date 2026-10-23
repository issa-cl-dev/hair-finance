/* ==========================================================================
   Hair Finance — копия данных файлом для Telegram на Android (серверная часть)

   Зачем: встроенный браузер Telegram на Android не сохраняет файлы, а Telegram.WebApp.downloadFile принимает только
   https-ссылку. Поэтому копия на минуты кладётся на сервер сайта и скачивается оттуда настоящим файлом.

   Как устроено (две ручки на одном адресе /api/backup):
   • POST — приложение присылает копию, ЗАШИФРОВАННУЮ на телефоне (AES-256-GCM, ключ знает только телефон):
     тело = 12 байт iv + шифротекст с тегом. Запрос подписан Telegram (заголовок X-Telegram-Init-Data, проверка по токену
     бота). Сервер кладёт шифротекст в хранилище на 10 минут и отвечает { id }.
   • GET ?id=…&k=…&name=… — эту ссылку открывает сам Telegram (downloadFile). Ключ k приходит только в этот момент:
     сервер расшифровывает и отдаёт файл hair-finance-ГГГГ-ММ-ДД.json. Не больше 3 скачиваний, потом копия удаляется;
     просроченные удаляются при следующих загрузках.
   Ограничения: до 5 МБ, 20 загрузок в час на человека, подпись Telegram не старше суток.
   Здесь нет ничего про Netlify: хранилище и токен передаются снаружи (netlify/functions/backup.mjs и тесты).
   ========================================================================== */
import { createHmac, createDecipheriv, randomBytes, timingSafeEqual } from 'node:crypto';

export const LIMITS = {
  maxBytes: 5 * 1024 * 1024,
  ttlMs: 10 * 60 * 1000,
  perHour: 20,
  maxDownloads: 3,
  authMaxAgeSec: 24 * 3600,
};

const json = (status, body) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});

/**
 * Проверка подписи Telegram (initData): HMAC-SHA256 по правилам Telegram Mini Apps.
 * Возвращает { userId } или null, если подпись неверна, просрочена или токена нет.
 */
export const checkInitData = (initData, botToken, nowSec) => {
  if (!initData || !botToken) return null;
  const p = new URLSearchParams(initData);
  const hash = p.get('hash') || '';
  if (!/^[0-9a-f]{64}$/.test(hash)) return null;
  p.delete('hash');
  const check = [...p.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => `${k}=${v}`).join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(botToken).digest();
  const calc = createHmac('sha256', secret).update(check).digest();
  const got = Buffer.from(hash, 'hex');
  if (got.length !== calc.length || !timingSafeEqual(got, calc)) return null;
  const auth = Number(p.get('auth_date'));
  if (!auth || nowSec - auth > LIMITS.authMaxAgeSec) return null;
  let user = null;
  try { user = JSON.parse(p.get('user') || 'null'); } catch (e) { user = null; }
  return { userId: user && user.id != null ? String(user.id) : 'anon' };
};

const ID = /^[A-Za-z0-9_-]{24}$/;
const KEY = /^[A-Za-z0-9_-]{43}$/;                       // 32 байта в base64url
const NAME = /^(?:arkad|hair-finance)-\d{4}-\d{2}-\d{2}\.json$/;

/** Удалить просроченные копии (не больше 50 за раз — их и так единицы). */
const purge = async (store, now) => {
  const { blobs = [] } = await store.list({ prefix: 'b/' });
  for (const b of blobs.slice(0, 50)) {
    const m = await store.getMetadata(b.key);
    if (!m || !m.metadata || m.metadata.exp < now) await store.delete(b.key);
  }
};

const upload = async (req, { store, botToken, now }) => {
  const who = checkInitData(req.headers.get('x-telegram-init-data'), botToken, Math.floor(now / 1000));
  if (!who) return json(401, { error: 'telegram' });
  const declared = Number(req.headers.get('content-length') || 0);
  if (declared > LIMITS.maxBytes) return json(413, { error: 'size' });
  const body = Buffer.from(await req.arrayBuffer());
  if (body.length > LIMITS.maxBytes) return json(413, { error: 'size' });
  if (body.length < 12 + 16 + 2) return json(400, { error: 'empty' });

  const rlKey = `rl/${who.userId}`;
  const rl = (await store.get(rlKey, { type: 'json' })) || { n: 0, since: now };
  const window = now - rl.since > 3600 * 1000 ? { n: 0, since: now } : rl;
  if (window.n >= LIMITS.perHour) return json(429, { error: 'rate' });
  await store.setJSON(rlKey, { n: window.n + 1, since: window.since });

  await purge(store, now);
  const id = randomBytes(18).toString('base64url');
  await store.set(`b/${id}`, body, { metadata: { exp: now + LIMITS.ttlMs, left: LIMITS.maxDownloads } });
  return json(200, { id, ttl: LIMITS.ttlMs / 1000 });
};

const download = async (req, { store, now }) => {
  const url = new URL(req.url);
  const id = url.searchParams.get('id') || '';
  const k = url.searchParams.get('k') || '';
  const name = NAME.test(url.searchParams.get('name') || '') ? url.searchParams.get('name') : 'hair-finance.json';
  if (!ID.test(id) || !KEY.test(k)) return json(400, { error: 'params' });
  const key = `b/${id}`;
  const got = await store.getWithMetadata(key, { type: 'arrayBuffer' });
  if (!got || !got.metadata || got.metadata.exp < now) { if (got) await store.delete(key); return json(404, { error: 'gone' }); }
  const data = Buffer.from(got.data);
  let plain;
  try {
    const d = createDecipheriv('aes-256-gcm', Buffer.from(k, 'base64url'), data.subarray(0, 12));
    d.setAuthTag(data.subarray(data.length - 16));
    plain = Buffer.concat([d.update(data.subarray(12, data.length - 16)), d.final()]);
  } catch (e) {
    return json(400, { error: 'key' });
  }
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Disposition': `attachment; filename="${name}"`,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  };
  if (req.method === 'HEAD') return new Response(null, { status: 200, headers });
  const left = (got.metadata.left || 1) - 1;
  if (left <= 0) await store.delete(key);
  else await store.set(key, data, { metadata: { ...got.metadata, left } });
  return new Response(plain, { status: 200, headers });
};

/** Обработчик запроса. ctx: { store (хранилище с API Netlify Blobs), botToken, now? }. */
export const handle = async (req, ctx) => {
  const c = { ...ctx, now: ctx.now || Date.now() };
  if (!c.botToken) return json(503, { error: 'not-configured' });
  if (req.method === 'POST') return upload(req, c);
  if (req.method === 'GET' || req.method === 'HEAD') return download(req, c);
  return json(405, { error: 'method' });
};
