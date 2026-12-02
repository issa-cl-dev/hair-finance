#!/usr/bin/env node
/* Hair Finance — сборка папки для хостинга.

   node make-deploy.js    →  создаёт папку deploy/ с файлами приложения.
   Эту папку (и только её) нужно загружать на хостинг: в ней нет тестов, референсов и служебных файлов.

   Две версии: deploy/index.html — Mini (её открывает бот), deploy/pro.html — Pro; у каждой свой app.<хэш>.js, стили общие.
   Скрипты и стили склеиваются в порядке index.html: app.<хэш>.js и app.<хэш>.css
   (было ~30 отдельных запросов — стало 2). Хэш в имени меняется вместе с содержимым, поэтому файлы можно кэшировать
   «навсегда»: новая версия придёт под новым именем, а index.html каждый раз проверяется заново.
   Исходники и index.html в корне не меняются — разработка без сборки остаётся как была.
   Минификации нет: код в сборке тот же, что в проекте (хостинг сам сжимает его при передаче). */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
const OUT = path.join(ROOT, 'deploy');
const DIRS = ['fonts', 'icons'];

const HEADERS = `# Заголовки для Netlify и Cloudflare Pages (другие хостинги этот файл просто игнорируют)
/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Strict-Transport-Security: max-age=31536000; includeSubDomains
  Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline' https://telegram.org; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'

/
  Cache-Control: no-cache, no-transform
/index.html
  Cache-Control: no-cache, no-transform
/pro.html
  Cache-Control: no-cache, no-transform
/privacy.html
  Cache-Control: no-cache, no-transform
/sw.js
  Cache-Control: no-cache, no-transform
/manifest.webmanifest
  Content-Type: application/manifest+json
  Cache-Control: no-cache
/app.*
  Cache-Control: public, max-age=31536000, immutable
/fonts/*
  Cache-Control: public, max-age=31536000, immutable
`;

const copyDir = (from, to) => {
  fs.mkdirSync(to, { recursive: true });
  for (const name of fs.readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const a = path.join(from, name), b = path.join(to, name);
    if (fs.statSync(a).isDirectory()) copyDir(a, b); else fs.copyFileSync(a, b);
  }
};
const hash8 = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 8);
const fail = (msg) => { console.error(`\n✖ Сборка остановлена: ${msg}\n`); process.exit(1); };

/* ---------- что подключает index.html (порядок важен) ---------- */
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const CSS_TAG = /^[ \t]*<link rel="stylesheet" href="(css\/[\w./-]+\.css)">[ \t]*\r?\n/gm;
const JS_TAG = /^[ \t]*<script src="(js\/[\w./-]+\.js)"><\/script>[ \t]*\r?\n/gm;
const cssFiles = [...html.matchAll(CSS_TAG)].map((m) => m[1]);
const jsFiles = [...html.matchAll(JS_TAG)].map((m) => m[1]);
if (!cssFiles.length || !jsFiles.length) fail('в index.html не нашлись <link rel="stylesheet" href="css/…"> или <script src="js/…">');
// всё, что лежит в css/ и js/, должно быть подключено — иначе файл забыли в index.html (или он лишний)
const onDisk = (dir) => fs.readdirSync(path.join(ROOT, dir), { recursive: true }).filter((f) => /\.(js|css)$/.test(f)).map((f) => `${dir}/${f.split(path.sep).join('/')}`);
const missing = [...onDisk('css'), ...onDisk('js')].filter((f) => !cssFiles.includes(f) && !jsFiles.includes(f));
if (missing.length) fail(`эти файлы не подключены в index.html: ${missing.join(', ')}`);

/* ---------- две версии: Mini (index.html — её открывает бот) и Pro (pro.html) ----------
   Из index.html проекта собираются обе страницы. Mini не подключает экраны, которых в нём нет (js/views/<экран>.js).
   В начало каждой страницы встаёт крошечный скрипт выбора версии (FT.mode.decide из js/mode.js): сохранённый выбор →
   прямая ссылка на Pro → «есть данные» = Pro → иначе Mini. Если нужна другая версия — переход сразу, до загрузки скриптов. */
globalThis.window = globalThis;                       // js/mode.js — обычный скрипт для браузера; в Node ему нужен window
require('./js/mode.js');
const MODE = window.FT.mode;
const PAGES = MODE.PAGES;
const screenFile = (s) => `js/views/${s}.js`;
MODE.set('minimum');
const minSkip = MODE.SCREENS.filter((s) => !MODE.has(s)).map(screenFile);
MODE.set('pro');
minSkip.forEach((f) => { if (!jsFiles.includes(f)) fail(`экран ${f} не найден в index.html — проверьте список экранов в js/mode.js`); });
const pick = (mode) => (!MODE.PRO_ON ? '<!-- Pro выключен (js/mode.js, PRO_ON): выбор версии не нужен -->' : `<script>
    /* какую версию открыть — js/mode.js (FT.mode.decide); ?mode= в адресе — без переадресации (для проверок) */
    (function () {
      try {
        if (/[?&]mode=/.test(location.search)) return;
        var KEY = ${JSON.stringify(MODE.KEY)}, stored = localStorage.getItem(KEY), st = null;
        try { st = JSON.parse(localStorage.getItem('hf:v1') || localStorage.getItem('arkad:v1')); } catch (e) {}
        var want = (${MODE.decide.toString()})(stored, st, ${JSON.stringify(mode)});
        if (want !== stored) localStorage.setItem(KEY, want);
        if (want !== ${JSON.stringify(mode)}) location.replace(${JSON.stringify(PAGES)}[want] + location.search + location.hash);
      } catch (e) {}
    })();
  </script>`);
/* Pro выключен: на месте pro.html — переадресация на Mini (у кого Pro был на экране «Домой» или в закладках, откроется Mini
   с теми же данными) */
const PRO_REDIRECT = `<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Hair Finance</title>
<script>try { localStorage.setItem(${JSON.stringify(MODE.KEY)}, 'minimum'); } catch (e) {} location.replace('index.html' + location.search + location.hash);</script>
</head><body><a href="index.html">Открыть Hair Finance</a></body></html>
`;

/* ---------- склейка ---------- */
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
// стили лежали в css/, а склейка — в корне: «../fonts/…» превращается в «fonts/…»; стили у версий общие — один файл
const css = cssFiles.map((f) => `/* ===== ${f} ===== */\n${read(f).replace(/url\((["']?)\.\.\//g, 'url($1')}`).join('\n');
const cssName = `app.${hash8(css)}.css`;
// каждый файл — самостоятельный блок (IIFE) со своим 'use strict'; «;» между ними страхует от склейки выражений
const bundle = (files) => files.map((f) => `/* ===== ${f} ===== */\n${read(f)}\n;`).join('\n');

const build = (mode) => {
  const files = mode === 'minimum' ? jsFiles.filter((f) => !minSkip.includes(f)) : jsFiles;
  const js = bundle(files);
  const jsName = `app.${hash8(js)}.js`;
  let page = html.replace(/<html([^>]*)>/, `<html$1 data-mode="${mode}" data-offline>`);
  page = page.replace(/(<meta charset="utf-8">\r?\n)/, `$1  ${pick(mode)}\n`);
  let first = true;
  page = page.replace(CSS_TAG, () => { const out = first ? `  <link rel="stylesheet" href="${cssName}">\n` : ''; first = false; return out; });
  first = true;
  page = page.replace(JS_TAG, () => { const out = first ? `  <script src="${jsName}"></script>\n` : ''; first = false; return out; });
  page = page.replace('<!-- Обычные скрипты: открывается двойным кликом, сборка не нужна. Порядок важен. -->', `<!-- Собрано make-deploy.js: версия ${mode === 'pro' ? 'Pro' : 'Mini'}, ${files.length} файлов js/ (порядок как в index.html проекта) -->`);
  if (/href="css\/|src="js\//.test(page)) fail(`в собранной ${PAGES[mode]} остались ссылки на css/ или js/`);
  if (!page.includes(`data-mode="${mode}"`) || (MODE.PRO_ON && !page.includes('location.replace(' + JSON.stringify(PAGES)))) fail(`в ${PAGES[mode]} не встала версия или выбор версии`);
  return { page, js, jsName, files };
};
const builds = MODE.PRO_ON ? { minimum: build('minimum'), pro: build('pro') } : { minimum: build('minimum') };

/* ---------- папка deploy ---------- */
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT);
Object.entries(builds).forEach(([mode, b]) => {
  fs.writeFileSync(path.join(OUT, PAGES[mode]), b.page);
  fs.writeFileSync(path.join(OUT, b.jsName), b.js);
});
if (!MODE.PRO_ON) fs.writeFileSync(path.join(OUT, PAGES.pro), PRO_REDIRECT);
fs.copyFileSync(path.join(ROOT, 'privacy.html'), path.join(OUT, 'privacy.html'));
fs.copyFileSync(path.join(ROOT, 'manifest.webmanifest'), path.join(OUT, 'manifest.webmanifest'));
fs.writeFileSync(path.join(OUT, cssName), css);
DIRS.forEach((d) => copyDir(path.join(ROOT, d), path.join(OUT, d)));
fs.writeFileSync(path.join(OUT, '_headers'), HEADERS);
fs.copyFileSync(path.join(ROOT, 'pwa/recovery.html'), path.join(OUT, 'recovery.html'));
fs.copyFileSync(path.join(ROOT, 'pwa/recovery.js'), path.join(OUT, 'recovery.js'));

// Fingerprint every shell file (including HTML/privacy/fonts), not just JS/CSS.
const listFiles = (dir, prefix = '') => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e =>
  e.isDirectory() ? listFiles(path.join(dir, e.name), prefix + e.name + '/') : [prefix + e.name]);
const shell = listFiles(OUT).filter(f => f !== '_headers' && !f.startsWith('recovery.')).sort();
const revision = hash8(read('pwa/sw.js') + shell.map(f => f + ':' + hash8(fs.readFileSync(path.join(OUT, f)))).join('\n'));
const worker = read('pwa/sw.js').replace('__CACHE__', `hf-shell-${revision}`).replace('__FILES__', JSON.stringify(shell));
fs.writeFileSync(path.join(OUT, 'sw.js'), worker);


const count = (dir) => fs.readdirSync(dir, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? count(path.join(dir, e.name)) : 1), 0);
const kb = (s) => `${Math.round(Buffer.byteLength(s) / 1024)} КБ`;
console.log(`\nГотово: ${path.relative(process.cwd(), OUT) || 'deploy'}/  (${count(OUT)} файлов)`);
Object.entries(builds).forEach(([mode, b]) => console.log(`   ${PAGES[mode].padEnd(10)} ${(mode === 'pro' ? 'Pro' : 'Mini').padEnd(4)}  ${b.jsName} — ${b.files.length} скриптов, ${kb(b.js)}`));
if (!MODE.PRO_ON) console.log(`   ${PAGES.pro.padEnd(10)} Pro выключен — переадресация на index.html (js/mode.js, PRO_ON)`);
console.log(`   стили общие: ${cssName} — ${cssFiles.length} файлов, ${kb(css)}`);

/* страховка: не выложить шаблон политики с незаполненными полями */
const privacy = fs.readFileSync(path.join(ROOT, 'privacy.html'), 'utf8');
const left = [...privacy.matchAll(/class="pf">(\[[^\]]+\])/g)].map((m) => m[1]);
const hasNote = /class="tpl-note"/.test(privacy);
if (left.length || hasNote) {
  console.log('\n⚠  privacy.html ещё не готова к публикации:');
  if (left.length) console.log(`   • не заполнены поля: ${[...new Set(left)].join(', ')}`);
  if (hasNote) console.log('   • остался блок «ШАБЛОН» (удалите его после проверки юристом)');
  console.log('   Для теста в Telegram можно выкладывать и так, но не отправляйте приложение в магазины.\n');
} else {
  console.log('   privacy.html заполнена.\n');
}
