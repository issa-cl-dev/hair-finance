/* ==========================================================================
   Hair Finance — цели: расчёт ежемесячного взноса
   Берём доход, вычитаем обязательства, платежи по долгам и обычные траты — остаётся «свободно в месяц».
   Эти деньги делятся между целями по срокам: чем ближе срок, тем раньше цель получает деньги.
   Для каждой цели считаем нужный взнос, оцениваем «влезает ли он» и, если нет, предлагаем реальный срок.
   ========================================================================== */
(function (FT) {
  'use strict';

  const { round2, sum, clamp, addMonths, monthsBetween, dueDate } = FT.u;
  const S = FT.sel;
  const G = {};

  /** Доля свободных денег, которую считаем «спокойным» темпом; остальное — запас на неожиданности. */
  G.COMFORT = 0.7;
  /** Дольше этого срока (в месяцах) подсказывать новую дату бессмысленно. */
  const FAR = 120;

  G.TYPES = [
    { id: 'tech', name: 'Техника', icon: 'device', words: ['ipad', 'iphone', 'macbook', 'airpods', 'телефон', 'смартфон', 'ноутбук', 'компьютер', 'планшет', 'наушник', 'телевизор', 'камер', 'приставк', 'playstation', 'консоль', 'гаджет', 'часы'] },
    { id: 'trip', name: 'Поездка', icon: 'plane', words: ['поездк', 'путешеств', 'отпуск', 'тур ', 'билет', 'отель', 'отеле', 'море', 'визу', 'визы', 'перелёт', 'перелет', 'каникул', 'грузи', 'турци', 'таиланд', 'тайланд', 'европ', 'дубай', 'страну', 'страны', 'заграниц'] },
    { id: 'home', name: 'Дом', icon: 'home', words: ['квартир', 'ремонт', 'ипотек', 'первоначальн', 'мебел', 'диван', 'кухн', 'переезд', 'дачу', 'дача'] },
    { id: 'car', name: 'Авто', icon: 'car', words: ['машин', 'автомобил', 'авто', 'велосипед', 'мотоцикл', 'самокат'] },
    { id: 'edu', name: 'Учёба', icon: 'cap', words: ['курс', 'обучен', 'универ', 'институт', 'егэ', 'диплом', 'магистр', 'mba', 'репетитор', 'учёб', 'учеб'] },
    { id: 'safety', name: 'Подушка', icon: 'shield', words: ['подушк', 'резерв', 'запас', 'безопасност', 'чёрный день', 'черный день'] },
    { id: 'event', name: 'Праздник', icon: 'gift', words: ['свадьб', 'подар', 'день рожд', 'юбиле', 'праздник', 'помолв', 'кольц', 'выпускн'] },
    { id: 'health', name: 'Здоровье', icon: 'pulse', words: ['лечени', 'операци', 'стоматолог', 'зуб', 'здоровь', 'очки', 'линзы', 'медицин', 'санатор'] },
    { id: 'other', name: 'Другое', icon: 'target', words: [] },
  ];
  G.type = (id) => G.TYPES.find((t) => t.id === id) || G.TYPES[G.TYPES.length - 1];
  /** Угадывает значок по названию («iPad» → техника, «Поездка в Грузию» → поездка). */
  const starts = (w) => new RegExp(`(^|[^a-zа-яё])${w}`);
  G.guessType = (name) => {
    const s = String(name || '').toLowerCase();
    if (!s.trim()) return '';
    // слово должно НАЧИНАТЬСЯ с шаблона: «хотел» не считается за «отель», «сдача» — за «дачу»
    const hit = G.TYPES.find((t) => t.words.some((w) => starts(w).test(s)));
    return hit ? hit.id : '';
  };

  /** Метки вердиктов. Тон спокойный: «не вписывается» — это повод сдвинуть срок, а не повод для тревоги. */
  G.VERDICT = {
    ok: { label: 'Комфортно', tone: 'pos' },
    tight: { label: 'Впритык', tone: 'warn' },
    over: { label: 'Сдвиньте срок', tone: 'warn' },
    overdue: { label: 'Срок прошёл', tone: 'warn' },
    unknown: { label: 'Нет оценки', tone: '' },
    done: { label: 'Собрано', tone: 'pos' },
  };

  /* ---------- даты ---------- */
  const dfFull = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
  /** «8 апреля 2027» */
  G.fmtDate = (iso) => dfFull.format(FT.u.parse(iso)).replace(/\s*г\.?$/, '');
  /** Дата через n месяцев от today (день месяца сохраняется; в коротких месяцах — последний день). */
  G.termDate = (today, n) => dueDate(addMonths(today.slice(0, 7), n), +today.slice(8, 10));
  /**
   * Сколько месячных взносов осталось: считаем календарные месяцы, текущий — первый.
   * Срок в этом же месяце → 1 (вносим всё сейчас). Срок в прошлом → 0.
   */
  G.monthsLeft = (deadline, today) => (deadline < today ? 0 : Math.max(1, monthsBetween(today.slice(0, 7), deadline.slice(0, 7))));
  /** «осталось 6 месяцев», «остался 1 год» */
  G.leftText = (months) => {
    const t = FT.u.fmtMonths(months);
    return /^1 (месяц|год)$/.test(t) ? `остался ${t}` : `осталось ${t}`;
  };

  /* ---------- сколько отложено ---------- */
  const flow = (t, id) => (t.goalId === id ? (t.type === 'save' ? t.amount : t.type === 'unsave' ? -t.amount : 0) : 0);
  /**
   * Отложено на цель: взносы − снятия (запланированные на будущие дни — ещё нет, как и в Сундуке). «Уже было отложено»
   * лежит в Сундуке записью «в накопления» с пометкой fromOpening (store.upsertGoal), поэтому деньги цели всегда есть
   * в Сундуке. Черновик из формы (__draft) ещё без записи — для него берём startAmount из формы.
   */
  G.saved = (st, g, today = FT.u.today()) => round2(Math.max(0, (g.__draft ? g.startAmount || 0 : 0)
    + sum(st.transactions, (t) => (t.date <= today && !(g.__draft && t.fromOpening) ? flow(t, g.id) : 0))));
  /** Чистые взносы в цель за месяц ym (только наступившие; «уже было отложено» — не взнос месяца). */
  G.paidIn = (st, id, ym, today = FT.u.today()) => round2(sum(st.transactions, (t) => (t.date.startsWith(ym) && t.date <= today && !t.fromOpening ? flow(t, id) : 0)));
  /** Сколько в Сундуке не закреплено за целями. */
  G.freeSavings = (st, today = FT.u.today()) => round2(Math.max(0, S.savings(st, today) - G.totalSaved(st, today)));
  /**
   * Деньги всех целей за один проход по операциям (а не проход на каждую цель): id → { all, opening, month }.
   * all — взносы − снятия по сегодня; opening — из них «было отложено до цели»; month — чистые взносы за месяц ym.
   */
  const goalFlows = (st, today, ym) => {
    const m = new Map();
    st.transactions.forEach((t) => {
      if (!t.goalId || t.date > today || (t.type !== 'save' && t.type !== 'unsave')) return;
      const v = t.type === 'save' ? t.amount : -t.amount;
      const r = m.get(t.goalId) || { all: 0, opening: 0, month: 0 };
      r.all += v;
      if (t.fromOpening) r.opening += v;
      else if (ym && t.date.startsWith(ym)) r.month += v;
      m.set(t.goalId, r);
    });
    return m;
  };
  /** То же, что G.saved и G.paidIn, но по готовому goalFlows (результат совпадает до копейки). */
  const savedFrom = (flows, g) => {
    const r = flows.get(g.id) || { all: 0, opening: 0, month: 0 };
    return round2(Math.max(0, g.__draft ? (g.startAmount || 0) + r.all - r.opening : r.all));
  };
  /** Сколько накоплений («Сундука») закреплено за активными целями. */
  G.totalSaved = (st, today = FT.u.today()) => {
    const flows = goalFlows(st, today);
    return round2(sum(st.goals.filter((g) => g.status === 'active'), (g) => savedFrom(flows, g)));
  };

  /* ---------- сколько денег свободно в месяц ----------
     Из S.monthBudget (то же, что в «Плане»): на цели идут «себе» (оно копится в Сундуке, где лежат деньги целей)
     и то, что свободно сверх него. raw = self + free. */
  G.capacity = (st, today) => {
    const b = S.monthBudget(st, today);
    return { ...b, raw: b.forGoals, surplus: Math.max(0, Math.floor(b.forGoals)) };
  };

  /* ---------- план по всем активным целям ---------- */
  /* Порядок строго определённый (срок → кто создан раньше → черновик последним → id): иначе при равных
     сроках «проверка срока» и итоговый расчёт могли бы расходиться. */
  const cmp = (x, y) => (x < y ? -1 : x > y ? 1 : 0);
  const byDeadline = (a, b) => cmp(a.deadline, b.deadline) || cmp(a.createdAt || '', b.createdAt || '') || cmp(a.__draft ? 1 : 0, b.__draft ? 1 : 0) || cmp(a.id, b.id);

  /**
   * Раздача свободных денег по очереди сроков. goals — уже отсортированные цели, known(g) — сумма
   * на цели и взносы за месяц. Возвращает позиции без «предложенного срока».
   */
  const allocate = (cap, goals, today, known) => {
    let avail = cap.surplus;
    return goals.map((g) => {
      const { saved, paidNow } = known(g);
      const remaining = round2(Math.max(0, g.target - saved));
      const collected = remaining <= 0.004;
      const months = G.monthsLeft(g.deadline, today);
      const overdue = !collected && months === 0;
      // взнос считаем от остатка «на начало месяца», иначе после оплаты он бы «таял» на глазах
      const monthly = collected ? 0 : Math.ceil((remaining + paidNow) / Math.max(1, months));
      const toPay = collected ? 0 : Math.max(0, monthly - paidNow);
      let verdict;
      if (collected) verdict = 'done';
      else if (overdue) verdict = 'overdue';
      else if (!cap.known) verdict = 'unknown';
      else if (monthly <= avail * G.COMFORT + 0.5) verdict = 'ok';
      else if (monthly <= avail + 0.5) verdict = 'tight';
      else verdict = 'over';
      const availBefore = avail;
      const planned = collected || overdue ? 0 : Math.min(monthly, avail);
      avail = Math.max(0, avail - planned);
      return {
        id: g.id, goal: g, saved, remaining, collected, months, overdue, paidNow, monthly, toPay, verdict, fit: null,
        availBefore, planned, share: cap.surplus > 0 ? monthly / cap.surplus : null,
        progress: g.target > 0 ? clamp(saved / g.target, 0, 1) : 0,
      };
    });
  };

  /**
   * Ближайший срок, при котором цель будет «комфортной» — с учётом того, что поздний срок ставит её
   * в конец очереди, где свободных денег остаётся меньше. Иначе совет «поставьте март» мог бы не сработать.
   */
  const findFit = (cap, list, g, today, known, fromMonths) => {
    const cur = today.slice(0, 7);
    const day = +g.deadline.slice(8, 10) || 1;
    /* Цели, которые стоят в очереди раньше g, получают свои деньги так же, как и без неё: поэтому один раз раздаём
       деньги очереди без g и запоминаем, сколько свободно перед каждой позицией (availAt[p]). Для каждого срока
       остаётся найти позицию g и сравнить её взнос с availAt[p] — результат тот же, что у полной раздачи на каждый
       срок, но без сотен пересчётов (на 40 целях было ~75 000 вызовов). */
    const others = list.filter((x) => x.id !== g.id);
    const base = allocate(cap, others, today, known);
    const availAt = base.map((it) => it.availBefore).concat([base.length ? Math.max(0, base[base.length - 1].availBefore - base[base.length - 1].planned) : cap.surplus]);
    const { saved, paidNow } = known(g);
    const remaining = round2(Math.max(0, g.target - saved));
    for (let m = Math.max(1, fromMonths); m <= FAR; m++) {
      const ym = addMonths(cur, m);
      const date = dueDate(ym, day);
      const cand = { ...g, deadline: date };
      let p = others.findIndex((x) => byDeadline(cand, x) < 0);
      if (p < 0) p = others.length;
      const months = G.monthsLeft(date, today);
      const monthly = Math.ceil((remaining + paidNow) / Math.max(1, months));
      if (remaining > 0.004 && months > 0 && monthly <= availAt[p] * G.COMFORT + 0.5) return { months: m, monthly, ym, date };
    }
    return null;
  };

  /**
   * draft — черновик цели из формы (подменяет цель с тем же id или добавляется как новая);
   * exclude — id цели, которую надо выкинуть из расчёта (чтобы сравнить «с ней» и «без неё»).
   * Возвращает items в порядке приоритета (ближайший срок — первым) и сводку.
   */
  G.plan = (st, today, draft, exclude) => {
    const cap = G.capacity(st, today);
    const cur = today.slice(0, 7);
    let list = st.goals.filter((g) => g.status === 'active' && g.id !== exclude);
    if (draft) list = list.filter((g) => g.id !== draft.id).concat([{ ...draft, __draft: true }]);
    list = list.sort(byDeadline);

    const flows = goalFlows(st, today, cur);
    const cache = new Map();
    const known = (g) => {
      if (!cache.has(g.id)) cache.set(g.id, { saved: savedFrom(flows, g), paidNow: Math.max(0, round2((flows.get(g.id) || { month: 0 }).month)) });
      return cache.get(g.id);
    };
    const items = allocate(cap, list, today, known);
    if (cap.known) {
      items.forEach((it) => {
        if (it.verdict === 'tight' || it.verdict === 'over' || it.verdict === 'overdue') it.fit = findFit(cap, list, it.goal, today, known, it.months);
      });
    }

    const live = items.filter((i) => !i.collected && !i.overdue);
    const totalMonthly = sum(live, (i) => i.monthly);
    const planned = sum(items, (i) => i.planned);
    const overall = !items.length ? null
      : !cap.known ? 'unknown'
        : items.some((i) => i.verdict === 'over') ? 'over'
          : items.some((i) => i.verdict === 'tight' || i.verdict === 'overdue') ? 'tight' : 'ok';
    return {
      cap, items, overall,
      totalMonthly, totalToPay: sum(items, (i) => i.toPay),
      planned, unfunded: Math.max(0, totalMonthly - planned),
      free: cap.known ? Math.max(0, cap.surplus - planned) : null,
      collected: sum(items, (i) => i.saved), needed: sum(items, (i) => i.goal.target),
    };
  };

  /** Насколько «плохо» вердикт: чтобы заметить, что новая цель ухудшила остальные. */
  const RANK = { done: 0, unknown: 0, ok: 0, tight: 1, over: 2, overdue: 2 };
  /** Какие другие цели станут хуже, если добавить draft. Возвращает названия. */
  G.squeezed = (st, today, draft) => {
    const without = G.plan(st, today, null, draft.id);
    const withIt = G.plan(st, today, draft);
    return withIt.items
      .filter((it) => it.id !== draft.id)
      .filter((it) => { const was = without.items.find((x) => x.id === it.id); return was && RANK[it.verdict] > RANK[was.verdict]; })
      .map((it) => it.goal.name);
  };

  /* ---------- человеческое объяснение ---------- */
  /** Текст о том, как цель вписывается в бюджет. fit — предложение «поставить такой срок». */
  G.advice = (it, plan) => {
    const m = (n) => FT.u.money(n, { decimals: 0 });
    const c = plan.cap;
    const fit = it.fit;
    const date = fit ? G.fmtDate(fit.date) : '';
    const pct = c.surplus > 0 ? Math.round((it.monthly / c.surplus) * 100) : 0;
    let text = '';
    switch (it.verdict) {
      case 'done': text = 'Нужная сумма собрана.'; break;
      case 'unknown': text = 'Укажите доход в настройках или запишите доходы — тогда скажу, реально ли это при ваших расходах и долгах.'; break;
      case 'overdue': text = `Срок уже прошёл, не хватает ${m(it.remaining)}. Выберите новую дату — пересчитаю взнос.${fit ? ` По вашим цифрам реально успеть до ${date} (по ${m(fit.monthly)} в месяц).` : ''}`; break;
      case 'ok': {
        const rest = Math.max(0, it.availBefore - it.monthly);
        text = `Это около ${pct}% свободных денег (${m(c.surplus)} в месяц). Останется ${m(rest)} на другие цели и непредвиденное — спокойный темп.`;
        break;
      }
      case 'tight': text = `Впритык: нужно ${m(it.monthly)} при свободных ${m(it.availBefore)} в месяц. Получится, но без запаса на неожиданности.${fit ? ` Спокойнее — ${m(fit.monthly)} в месяц, тогда срок — до ${date}.` : ''}`; break;
      default: {
        const many = plan.items.length > 1;
        if (it.availBefore <= 0) text = 'Свободные деньги в месяц уже распределены — на другие цели или их просто нет. Освободите их: загляните в «Аналитику» (пробоины) и «План», либо сдвиньте сроки других целей.';
        else {
          const tail = fit ? ` Реальный срок — до ${date} (по ${m(fit.monthly)} в месяц).`
            : many ? ' Рядом с другими целями она не уместится ни при каком разумном сроке: свободных денег на всё не хватает. Сдвиньте сроки других целей или освободите деньги — «Аналитика» (пробоины), «План».'
              : ' При таком остатке цель отодвигается на годы — стоит увеличить свободные деньги.';
          text = `Пока не вписывается: нужно ${m(it.monthly)}, а свободно около ${m(it.availBefore)} в месяц.${tail}`;
        }
      }
    }
    // короткий вариант для карточек: суть в одну-две строки, подробности — в окне цели
    let short = '';
    if (it.verdict === 'tight') short = `Впритык: нужно ${m(it.monthly)} при свободных ${m(it.availBefore)} в месяц.`;
    else if (it.verdict === 'over') short = it.availBefore <= 0 ? 'Свободные деньги в месяц уже распределены.' : fit ? `Не вписывается: свободно около ${m(it.availBefore)} в месяц.` : plan.items.length > 1 ? 'Рядом с другими целями не уместится — свободные деньги заняты.' : `Не вписывается: свободно около ${m(it.availBefore)} в месяц.`;
    else if (it.verdict === 'overdue') short = 'Срок прошёл — выберите новую дату.';
    return { text, short, fit };
  };

  /* ---------- подсказки для «Аналитики» ---------- */
  G.insights = (st, today) => {
    const out = [];
    const p = G.plan(st, today);
    if (!p.items.length) return out;
    const m = (n) => FT.u.money(n, { decimals: 0 });
    const late = p.items.find((i) => i.overdue);
    if (late) out.push({ id: 'goal-late', tone: 'warn', icon: 'target', title: `Срок цели «${late.goal.name}» прошёл`, text: `Не хватает ${m(late.remaining)}. Назначьте новую дату — пересчитаю взнос.`, action: { label: 'К целям', href: '#/goals' } });
    if (p.overall === 'over') out.push({ id: 'goal-over', tone: 'warn', icon: 'target', title: 'Цели просят больше, чем у вас свободно', text: `На цели нужно ${m(p.totalMonthly)} в месяц, свободно около ${m(p.cap.surplus)}. Сдвиньте срок самой дальней цели или найдите «пробоины» в расходах.`, action: { label: 'К целям', href: '#/goals' } });
    const next = p.items.find((i) => i.toPay > 0 && !i.overdue);
    if (next) out.push({ id: 'goal-pay', tone: 'info', icon: 'flag', title: `Взнос в цель «${next.goal.name}»: ${m(next.toPay)}`, text: 'Заплатите себе в начале месяца — так цель не зависит от настроения и остатка в конце.', action: { label: 'Внести', act: 'goal-add', id: next.goal.id } });
    return out;
  };

  FT.goals = G;
})(window.FT = window.FT || {});
