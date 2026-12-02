#!/usr/bin/env node
/* Hair Finance — мини-сервер для локального запуска (без зависимостей).

   node server.js           →  только этот компьютер:  http://localhost:5173
   node server.js --phone   →  ещё и телефон в той же Wi-Fi: http://<адрес компьютера>:5173
   node server.js --dir deploy  →  приложение из собранной папки deploy/ (как на хостинге); проверки tests/ — из проекта.
                                   Удобно вместе с другим портом:  PORT=5174 node server.js --dir deploy

   Отдаются только файлы приложения (index.html, privacy.html, css/, js/, fonts/) и страницы проверок
   tests/layout.html и tests/stress.html (открыть: http://localhost:5173/tests/layout.html) — не README и референсы. */
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const ROOT = __dirname;
const dirArg = process.argv.indexOf('--dir');
const APP = dirArg > 0 && process.argv[dirArg + 1] ? path.resolve(ROOT, process.argv[dirArg + 1]) : ROOT;   // откуда отдавать приложение
const portArg = process.argv.indexOf('--port');
const PORT = Number(portArg > 0 && process.argv[portArg + 1]) || Number(process.env.PORT) || 5173;
const PHONE = process.argv.includes('--phone') || process.argv.includes('--lan');
const HOST = PHONE ? '0.0.0.0' : '127.0.0.1';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2',
};
const PUBLIC = [/^\/sw\.js$/, /^\/(index|pro|privacy)\.html$/, /^\/tests\/(layout|stress|load)\.html$/, /^\/tests\/report\/states\.json$/, /^\/(css|js|fonts|icons)\/[\w./-]+$/, /^\/[\w-]+\.(ico|svg|png|webmanifest)$/, /^\/app\.[0-9a-f]{8}\.(js|css)$/];

const lanAddresses = () => Object.values(os.networkInterfaces()).flat()
  .filter((i) => i && i.family === 'IPv4' && !i.internal)
  .map((i) => i.address)
  .sort((a, b) => Number(/^(192\.168|10\.|172\.(1[6-9]|2\d|3[01]))/.test(b)) - Number(/^(192\.168|10\.|172\.(1[6-9]|2\d|3[01]))/.test(a)));

http.createServer((req, res) => {
  let rel;
  try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { res.writeHead(400).end('Bad request'); return; }
  if (rel === '/') rel = '/index.html';
  const base = rel.startsWith('/tests/') ? ROOT : APP;   // страницы проверок — всегда из проекта
  const file = path.normalize(path.join(base, rel));
  if (!file.startsWith(base + path.sep) || !PUBLIC.some((re) => re.test(rel))) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Не найдено');
    return;
  }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Не найдено'); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  });
}).listen(PORT, HOST, () => {
  console.log(`\nHair Finance запущен${APP !== ROOT ? ` (приложение из ${path.relative(ROOT, APP)}/)` : ''}\n`);
  console.log(`  На этом компьютере:  http://localhost:${PORT}`);
  if (PHONE) {
    const ips = lanAddresses();
    if (ips.length) ips.forEach((ip) => console.log(`  На телефоне (та же Wi-Fi):  http://${ip}:${PORT}`));
    else console.log('  Не нашёл адрес в локальной сети — проверьте, что компьютер подключён к Wi-Fi.');
    console.log('\n  Телефон и компьютер должны быть в одной Wi-Fi сети. Остановить: Ctrl+C.\n');
  } else {
    console.log('\n  Для проверки на телефоне запустите:  node server.js --phone\n');
  }
});
