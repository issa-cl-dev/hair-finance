# Hair Finance — инструкция для Claude

Личный финансовый трекер «Hair Finance» (бывший Arkad; спокойные финансы, «Правило Аркада» 10/70/20 и «Сундук Аркада» — названия методики, остаются). Сейчас — Telegram Mini App
(новый бот и домен — по плану: hair-finans.ru (основной), хайр-финанс.рф (переадресация); Cloudflare Pages — проект `hair-finance`, адрес https://hair-finance-3e6.pages.dev/). Старая версия Arkad — папка `Finance-trac`, Cloudflare Pages https://arkad-ak9.pages.dev/ и Netlify https://finance-track-arkad.netlify.app/: не трогать без «да» владельца. Данные в браузере у каждого адреса свои — переносить копией-файлом. Ключи хранилища теперь `hf:*` (localStorage `hf:v1`, IndexedDB `hairfinance`); прежние `arkad:v1` и база `arkad` только читаются как запасные и один раз копируются под новое имя — их не удалять и не писать. Файлы копий `arkad-…json` импортируются по-прежнему.
Пользователь — владелец продукта, пишет по-русски, не программист: объяснять просто, шаги для него — по пунктам.

## Где что
- `docs/QA-REPORT.md` — отчёт о тестировании и **ТЗ на исправления** (BUG-01…BUG-17), нагрузка, план аккаунтов, план выпуска.
- `docs/CLAUDE-TASKS.md` — **очередь задач для тебя**: порядок, шаги, файлы, критерии приёмки. Начинай с неё.
- `README.md` — устройство приложения и формулы «Как считается». Обновляй вместе с кодом.
- `docs/BACKUP-SERVER.md` — копия файлом в Telegram на Android через сервер (выключено до одобрения юриста), шаги включения.
- Код: чистый HTML/CSS/JS без сборки, обычные скрипты в `window.FT`, порядок подключения в `index.html` важен.
  Движок: `js/selectors.js` (расчёты), `js/store.js` (состояние и действия), `js/plan.js`, `js/goals.js`, `js/wishes.js`.
  Экраны: `js/views/*.js`. Формы: `js/forms.js`, `js/goalforms.js`, `js/wishforms.js`, `js/incomeforms.js`. Telegram — только `js/telegram.js`.

## Команды
```bash
node --test tests/logic.test.js      # расчёты (должно быть 0 fail)
node --test tests/bugs.test.js       # воспроизведения ошибок: todo = ещё не исправлено
node tests/simulate.js --quick       # 150 виртуальных пользователей (~20 с); полный прогон без --quick — 1200 (~2 мин)
node server.js                       # http://localhost:5173 ; проверки в браузере: /tests/layout.html, /tests/stress.html, /tests/load.html (большие данные)
node make-deploy.js                  # собрать deploy/ (Pro сейчас выключен: pro.html переадресует на index.html). Выкладка на Cloudflare: npx wrangler pages deploy deploy --project-name hair-finance --branch main (без --force) — только по «да» владельца
                                     # проверки обеих версий: /tests/layout.html (Pro) и /tests/layout.html?mode=minimum
node server.js --dir deploy --port 5174   # собранная версия; те же /tests/… проверяют именно её
node --test tests/backup-server.test.mjs  # сервер копии данных (server/backup-core.mjs); всё сразу: npm test
npm run deploy                       # выкладка с серверной функцией (программа Netlify) — только по «да» владельца; см. docs/BACKUP-SERVER.md
```

## Как работать над задачей из очереди
1. Прочитай карточку задачи в `docs/CLAUDE-TASKS.md` и раздел ошибки в `docs/QA-REPORT.md`.
2. Сначала тест: в `tests/bugs.test.js` уже есть воспроизведение (или добавь). Убедись, что он падает.
3. Исправь в движке, затем в экранах. Меняешь формулу — меняй `README.md` («Как считается»).
4. Сними `{ todo: 'BUG-…' }` с теста — он должен пройти. Прогони: `logic`, `bugs`, `simulate.js --quick` (инвариант этой ошибки = 0),
   в браузере `layout.html` (все зелёные) и при изменении экранов — `stress.html?a=20&b=8&ops=20`.
5. Покажи результат в браузере на 390 px (телефон) и в тёмной теме, если менялся вид.
6. `node make-deploy.js`, проверь, что `deploy/` совпадает с исходниками. Отметь задачу в `docs/CLAUDE-TASKS.md` (✅ + дата).
   Закоммить: `git add -A && git commit -m "T… · BUG-…: суть"` — одна задача = один коммит (`deploy/` и `tests/report/` в git не входят).
7. Отчитайся пользователю коротко: что было, что сделано, чем проверено, что не проверено (реальный iPhone/Telegram), шаги выкладки.

## Правила
- Интерфейс и тексты — по-русски, тон спокойный, без пугающих красных блоков. Никаких внешних запросов (шрифты — свои, аналитики нет).
- Сетки со списками — `grid-template-columns: minmax(0,1fr)`; не ставить постоянные `transform`/`animation-fill-mode: both`
  на предков полей ввода (на iPhone «уезжает» каретка); плавные «усыхания» на touch не включать (замирают в WebView).
- Прокрутка — в `#scroller`, не `window.scrollY`. Клавиатура — `syncKbd`/`reveal` в `js/app.js`.
- Данные пользователя: формат хранения менять только с миграцией в `normalize()` (`js/store.js`) и тестом «старые данные читаются».
- **Нельзя без пользователя:** решения про сервер, хостинг, оплату, юр. вопросы (152-ФЗ), публикацию, удаление данных.
  Токен бота никогда не использовать и не сохранять (он светился в чате — должен быть перевыпущен).
- Превью-панель скрыта: `requestAnimationFrame` подменять на `setTimeout`, переходы CSS в тестах выключать, после правок —
  `location.reload()` (смена хэша не перезагружает). Если порт 5173 занят сервером пользователя — `navigate`, а не `preview_start`.
- Не публиковать артефакты с чужими брендами; отчёты — в `docs/`, по запросу — как Artifact.
