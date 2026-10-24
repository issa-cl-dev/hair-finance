/* ==========================================================================
   Hair Finance — утилиты: даты, деньги, форматирование, экранирование
   Все файлы приложения — обычные скрипты в общем пространстве имён window.FT,
   поэтому проект открывается двойным кликом по index.html, без сборки и сервера.
   ========================================================================== */
(function (FT) {
  'use strict';

  const u = {};
  const MINUS = '−';

  /* ---------- общее ---------- */
  u.esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
  /** Кириллица → латиница для подписи в шапке: «Исса Гераев» → «Issa Geraev». Латиница и прочее — как есть. */
  const LAT = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya', і: 'i', ї: 'yi', є: 'ye', ә: 'a', ғ: 'g', қ: 'q', ң: 'n', ө: 'o', ұ: 'u', ү: 'u', һ: 'h' };
  u.latin = (s) => String(s == null ? '' : s).replace(/[\u0400-\u04ff]/g, (ch) => {
    const low = ch.toLowerCase();
    const t = LAT[low] != null ? LAT[low] : '';
    return ch !== low && t ? t[0].toUpperCase() + t.slice(1) : t;
  });
  u.uid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
  u.round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  u.clamp = (n, a, b) => Math.min(b, Math.max(a, n));
  u.sum = (arr, f) => arr.reduce((s, x) => s + (f ? f(x) : x), 0);
  u.debounce = (fn, ms) => {
    let t;
    return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  };

  /* ---------- даты (строки YYYY-MM-DD в локальной зоне, без сюрпризов с UTC) ---------- */
  const pad = (n) => String(n).padStart(2, '0');
  u.pad = pad;
  u.iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  u.today = () => u.iso(new Date());
  u.parse = (iso) => {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d);
  };
  u.ym = (iso) => iso.slice(0, 7);
  u.daysInMonth = (ym) => {
    const [y, m] = ym.split('-').map(Number);
    return new Date(y, m, 0).getDate();
  };
  u.addDays = (iso, n) => {
    const d = u.parse(iso);
    d.setDate(d.getDate() + n);
    return u.iso(d);
  };
  u.addMonths = (ym, n) => {
    const [y, m] = ym.split('-').map(Number);
    const d = new Date(y, m - 1 + n, 1);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  };
  u.diffDays = (a, b) => Math.round((u.parse(b) - u.parse(a)) / 86400000);
  /** Дата платежа в месяце ym; если в месяце нет 31-го — берём последний день. */
  u.dueDate = (ym, day) => `${ym}-${pad(Math.min(Math.max(1, day | 0), u.daysInMonth(ym)))}`;
  u.monthsBetween = (ymA, ymB) => {
    const [ya, ma] = ymA.split('-').map(Number);
    const [yb, mb] = ymB.split('-').map(Number);
    return (yb - ya) * 12 + (mb - ma);
  };

  /* ---------- деньги ---------- */
  let currency = 'RUB';
  const nfCache = {};
  const nf = (opts) => {
    const k = JSON.stringify(opts);
    return nfCache[k] || (nfCache[k] = new Intl.NumberFormat('ru-RU', opts));
  };
  u.setCurrency = (code) => { currency = code || 'RUB'; };
  u.currency = () => currency;
  u.currencySymbol = () => {
    try {
      const part = nf({ style: 'currency', currency, currencyDisplay: 'narrowSymbol' })
        .formatToParts(0).find((p) => p.type === 'currency');
      return part ? part.value : currency;
    } catch (e) { return currency; }
  };
  const fixMinus = (s) => s.replace('-', MINUS);
  /** 12 345 ₽ (знак — по желанию: sign:true покажет «+» у положительных). */
  u.money = (n, o = {}) => {
    n = Number(n) || 0;
    const frac = o.decimals != null ? o.decimals : (Number.isInteger(u.round2(n)) ? 0 : 2);
    let s;
    try {
      s = nf({ style: 'currency', currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: frac, maximumFractionDigits: frac }).format(Math.abs(n));
    } catch (e) { s = u.num(Math.abs(n), frac) + ' ' + currency; }
    // округлённый до показанных знаков ноль — без знака: не «−0 ₽» и не «+0 ₽»
    const zero = Math.round(Math.abs(n) * 10 ** frac) === 0;
    const sign = zero ? '' : n < 0 ? MINUS : (o.sign && n > 0 ? '+' : '');
    return sign + s;
  };
  u.num = (n, decimals = 0) => fixMinus(nf({ minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(n));
  u.compact = (n) => {
    const a = Math.abs(n);
    let s;
    if (a >= 1e6) s = (a / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace('.', ',').replace(',0', '') + ' млн';
    else if (a >= 1e3) s = (a / 1e3).toFixed(a >= 1e4 ? 0 : 1).replace('.', ',').replace(',0', '') + ' тыс';
    else s = String(Math.round(a));
    return (n < 0 ? MINUS : '') + s;
  };
  u.pct = (v, d = 0) => `${(v * 100).toFixed(d).replace('.', ',')}%`;
  u.plural = (n, f) => {
    n = Math.abs(Math.round(n));
    const m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return f[0];
    if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return f[1];
    return f[2];
  };
  u.n = (n, forms) => `${u.num(n)} ${u.plural(n, forms)}`;
  u.parseAmount = (str) => {
    if (str == null) return NaN;
    const s = String(str).replace(/[\s  ]/g, '').replace(',', '.').replace(MINUS, '-');
    if (s === '' || !/^-?\d*\.?\d*$/.test(s)) return NaN;
    return parseFloat(s);
  };

  /** Предел суммы в формах: больше — почти наверняка лишние цифры. */
  u.MAX_AMOUNT = 1e9;
  u.AMOUNT_TYPO = 'Похоже на опечатку — проверьте сумму';

  /**
   * Разбор вставленной или набранной суммы без молчаливых потерь. Возвращает { text } — аккуратная запись «1 234 567,5»,
   * или { text: исходная строка, issue: true }, если в строке что-то не так (буквы, знак внутри числа, лишние
   * разделители): тогда ничего не выбрасываем — поле остаётся как есть, а форма просит проверить.
   *  • точка и запятая вместе: десятичный тот, что правее («12,345.67» → 12 345,67, «12.345,67» → 12 345,67);
   *  • несколько одинаковых разделителей — тысячи, если после каждого ровно три цифры («1.000.000» → 1 000 000);
   *  • один разделитель — десятичный («12.50» → 12,5), а при вставке «1.000»/«12,345» (ровно три цифры) — тысячи;
   *  • лишние знаки после запятой: при наборе обрезаются (видно, что не набирается), при вставке — «опечатка».
   * Пробелы (в т. ч. неразрывные) и значки валют (₽ $ € …) по краям не мешают.
   */
  u.cleanAmount = (raw, maxDec = 2, { paste = false } = {}) => {
    const src = String(raw == null ? '' : raw);
    const bad = { text: src, issue: true };
    let s = src.replace(/[\u2212\u2013]/g, '-').replace(/[\s\u00a0\u202f]/g, '').replace(/[₽$€£¥₸₴]/g, '');
    if (s === '') return { text: '' };
    if (!/^-?[\d.,]*$/.test(s)) return bad;
    const neg = s[0] === '-';
    if (neg) s = s.slice(1);
    const thousands = (str, sep) => { const p = str.split(sep); return /^\d{1,3}$/.test(p[0]) && p.slice(1).every((x) => /^\d{3}$/.test(x)) ? p.join('') : null; };
    const seps = s.match(/[.,]/g) || [];
    let ip = s;
    let dp = null;
    if (seps.length) {
      const last = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
      const ch = s[last];
      const other = ch === '.' ? ',' : '.';
      const head = s.slice(0, last);
      const tail = s.slice(last + 1);
      if (s.includes(other)) {                                    // оба вида: правый — десятичный, левый — тысячи
        if (seps.filter((c) => c === ch).length !== 1) return bad;
        ip = thousands(head, other);
        if (ip === null) return bad;
        dp = tail;
      } else if (seps.length > 1) {                               // один вид несколько раз — только тысячи
        ip = thousands(s, ch);
        if (ip === null) return bad;
      } else if (paste && tail.length === 3 && /^[1-9]\d{0,2}$/.test(head)) {   // «1.000» при вставке — тысяча
        ip = head + tail;
      } else {
        ip = head;
        dp = tail;
      }
      if (dp !== null && dp.length > maxDec) { if (paste) return bad; dp = dp.slice(0, maxDec); }
    }
    ip = ip.replace(/^0+(?=\d)/, '');
    if (ip === '' && dp !== null) ip = '0';
    return { text: (neg ? '-' : '') + ip.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0') + (dp !== null ? ',' + dp : '') };
  };

  /**
   * Сумма «на лету»: «3000» → «3 000», «1234567.5» → «1 234 567,5». Разделитель — «,», до maxDec знаков после запятой.
   * Пробел между тысячами — неразрывный (U+00A0); parseAmount его понимает. Если строка сомнительная (см. cleanAmount),
   * возвращается без изменений — parseAmount тогда вернёт NaN, и форма попросит проверить сумму.
   */
  u.formatAmountInput = (raw, maxDec = 2, opts) => u.cleanAmount(raw, maxDec, opts).text;

  /* ---------- даты для людей ---------- */
  const dfCache = {};
  const df = (opts) => {
    const k = JSON.stringify(opts);
    return dfCache[k] || (dfCache[k] = new Intl.DateTimeFormat('ru-RU', opts));
  };
  u.fmtDay = (iso) => df({ day: 'numeric', month: 'long' }).format(u.parse(iso));
  u.fmtShort = (iso) => df({ day: 'numeric', month: 'short' }).format(u.parse(iso)).replace('.', '');
  u.fmtWeekday = (iso) => df({ weekday: 'short' }).format(u.parse(iso));
  u.monthName = (ym) => {
    const s = df({ month: 'long', year: 'numeric' }).format(u.parse(ym + '-01')).replace(/\s*г\.?$/, '');
    return s.charAt(0).toUpperCase() + s.slice(1);
  };
  u.monthOnly = (ym) => {
    const s = df({ month: 'long' }).format(u.parse(ym + '-01'));
    return s.charAt(0).toUpperCase() + s.slice(1);
  };
  /** «в октябре» — месяц в предложном падеже (без «в») */
  const IN = ['январе', 'феврале', 'марте', 'апреле', 'мае', 'июне', 'июле', 'августе', 'сентябре', 'октябре', 'ноябре', 'декабре'];
  u.monthIn = (ym) => IN[(+ym.slice(5, 7) || 1) - 1];
  u.monthShort = (ym) => df({ month: 'short' }).format(u.parse(ym + '-01')).replace('.', '');
  u.dayHeading = (iso, today) => {
    const d = u.diffDays(iso, today);
    if (d === 0) return 'Сегодня';
    if (d === 1) return 'Вчера';
    return `${u.fmtDay(iso)}, ${u.fmtWeekday(iso)}`;
  };
  /** «сегодня», «завтра», «через 3 дня», «просрочено на 2 дня» */
  u.relDays = (iso, today) => {
    const d = u.diffDays(today, iso);
    if (d === 0) return 'сегодня';
    if (d === 1) return 'завтра';
    if (d > 1) return `через ${d} ${u.plural(d, ['день', 'дня', 'дней'])}`;
    if (d === -1) return 'вчера';
    return `просрочено на ${-d} ${u.plural(-d, ['день', 'дня', 'дней'])}`;
  };
  u.fmtMonths = (m) => {
    const y = Math.floor(m / 12), mm = m % 12, out = [];
    if (y) out.push(`${y} ${u.plural(y, ['год', 'года', 'лет'])}`);
    if (mm || !y) out.push(`${mm} ${u.plural(mm, ['месяц', 'месяца', 'месяцев'])}`);
    return out.join(' ');
  };

  /* ---------- окно прокручиваемого списка (чистая математика, без DOM) ----------
     tops / heights — смещение сверху и высота каждой строки внутри списка, по порядку. */
  /** Высота окна: rows строк целиком + краешек следующей (чтобы было видно, что список продолжается), но не выше cap.
   *  null — все строки помещаются, окно не нужно. */
  u.boxHeight = (tops, heights, rows, cap = Infinity, peekMax = 40) => {
    if (tops.length <= rows) return null;
    const end = tops[rows - 1] + heights[rows - 1];
    const peek = Math.min(heights[rows] * 0.42, peekMax);
    return Math.round(Math.min(Math.max(tops[rows] + peek, end + 4), cap));
  };
  /** Сколько строк целиком скрыто ниже видимой части списка. */
  u.boxBelow = (tops, scrollTop, viewH) => tops.filter((t) => t >= scrollTop + viewH - 6).length;

  FT.u = u;
})(window.FT = window.FT || {});
