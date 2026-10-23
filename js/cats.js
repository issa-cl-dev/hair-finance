/* ==========================================================================
   Hair Finance — категории (расходы, доходы, долги, обязательства)
   Свои категории пользователь добавляет сам — они хранятся в состоянии.
   ========================================================================== */
(function (FT) {
  'use strict';

  const expense = [
    { id: 'food', name: 'Продукты', icon: 'cart' },
    { id: 'cafe', name: 'Кафе и доставка', icon: 'cup' },
    { id: 'transport', name: 'Транспорт', icon: 'car' },
    { id: 'home', name: 'Жильё и коммуналка', icon: 'key' },
    { id: 'comms', name: 'Связь и интернет', icon: 'wifi' },
    { id: 'subs', name: 'Подписки', icon: 'repeat' },
    { id: 'health', name: 'Здоровье', icon: 'pulse' },
    { id: 'clothes', name: 'Одежда', icon: 'shirt' },
    { id: 'fun', name: 'Развлечения', icon: 'ticket' },
    { id: 'edu', name: 'Образование', icon: 'cap' },
    { id: 'family', name: 'Семья и подарки', icon: 'gift' },
    { id: 'insurance', name: 'Страховка', icon: 'umbrella' },
    { id: 'other', name: 'Прочее', icon: 'tag' },
  ];

  const income = [
    { id: 'salary', name: 'Зарплата', icon: 'wallet' },
    { id: 'side', name: 'Подработка', icon: 'spark' },
    { id: 'business', name: 'Бизнес', icon: 'trend' },
    { id: 'gift_in', name: 'Подарок или помощь', icon: 'gift' },
    { id: 'refund', name: 'Возврат долга', icon: 'repeat' },
    { id: 'other_in', name: 'Прочее', icon: 'tag' },
  ];

  const debt = [
    { id: 'card', name: 'Кредитная карта', icon: 'card' },
    { id: 'loan', name: 'Кредит', icon: 'bank' },
    { id: 'mortgage', name: 'Ипотека', icon: 'key' },
    { id: 'install', name: 'Рассрочка', icon: 'repeat' },
    { id: 'micro', name: 'Микрозайм', icon: 'flame' },
    { id: 'personal', name: 'Друзьям и родным', icon: 'users' },
    { id: 'tax', name: 'Налоги и штрафы', icon: 'receipt' },
    { id: 'debt_other', name: 'Другое', icon: 'tag' },
  ];

  /* категории хотелок: id с приставкой w_, чтобы не пересекаться с остальными */
  const wish = [
    { id: 'w_tech', name: 'Техника', icon: 'device' },
    { id: 'w_style', name: 'Одежда и стиль', icon: 'shirt' },
    { id: 'w_fun', name: 'Развлечения', icon: 'ticket' },
    { id: 'w_trip', name: 'Поездки', icon: 'plane' },
    { id: 'w_home', name: 'Дом и уют', icon: 'home' },
    { id: 'w_hobby', name: 'Хобби и спорт', icon: 'spark' },
    { id: 'w_care', name: 'Красота и здоровье', icon: 'pulse' },
    { id: 'w_gift', name: 'Подарки', icon: 'gift' },
    { id: 'w_food', name: 'Еда и рестораны', icon: 'cup' },
    { id: 'w_other', name: 'Другое', icon: 'tag' },
  ];

  /* категории планов (небольших ближайших покупок): id с приставкой p_; свои («Зал», «Зима») — как у остальных видов */
  const plan = [
    { id: 'p_clothes', name: 'Одежда и обувь', icon: 'shirt' },
    { id: 'p_sport', name: 'Спорт', icon: 'spark' },
    { id: 'p_food', name: 'Питание', icon: 'cart' },
    { id: 'p_home', name: 'Дом и быт', icon: 'home' },
    { id: 'p_tech', name: 'Техника', icon: 'device' },
    { id: 'p_care', name: 'Здоровье и уход', icon: 'pulse' },
    { id: 'p_gift', name: 'Подарки', icon: 'gift' },
    { id: 'p_edu', name: 'Учёба', icon: 'cap' },
    { id: 'p_other', name: 'Другое', icon: 'tag' },
  ];

  const OBLIGATION_IDS = ['home', 'comms', 'subs', 'transport', 'edu', 'insurance', 'health', 'family', 'other'];
  const obligation = OBLIGATION_IDS.map((id) => expense.find((c) => c.id === id));

  const presets = { expense, income, debt, obligation, wish, plan };
  const GENERIC = { icon: 'tag' };

  const custom = (st, kind) => (st && st.customCategories && st.customCategories[kind]) || [];

  const cats = {
    presets,
    list(kind, st) {
      return presets[kind].concat(custom(st, kind).map((c) => ({ ...c, icon: 'tag', custom: true })));
    },
    /** Найти категорию по id среди всех видов (id глобально уникальны). */
    get(id, st) {
      for (const k of Object.keys(presets)) {
        const f = presets[k].find((c) => c.id === id);
        if (f) return f;
      }
      for (const k of Object.keys(presets)) {
        const f = custom(st, k).find((c) => c.id === id);
        if (f) return { ...f, ...GENERIC, custom: true };
      }
      return { id, name: id === 'debt' ? 'Платёж по долгу' : 'Прочее', icon: 'tag' };
    },
    name(id, st) { return cats.get(id, st).name; },
    icon(id, st) { return cats.get(id, st).icon; },
  };

  FT.CURRENCIES = [
    { code: 'RUB', name: 'Российский рубль' },
    { code: 'KZT', name: 'Казахстанский тенге' },
    { code: 'UZS', name: 'Узбекский сум' },
    { code: 'KGS', name: 'Киргизский сом' },
    { code: 'UAH', name: 'Украинская гривна' },
    { code: 'BYN', name: 'Белорусский рубль' },
    { code: 'AZN', name: 'Азербайджанский манат' },
    { code: 'GEL', name: 'Грузинский лари' },
    { code: 'AMD', name: 'Армянский драм' },
    { code: 'TRY', name: 'Турецкая лира' },
    { code: 'AED', name: 'Дирхам ОАЭ' },
    { code: 'USD', name: 'Доллар США' },
    { code: 'EUR', name: 'Евро' },
    { code: 'GBP', name: 'Фунт стерлингов' },
  ];

  FT.cats = cats;
})(window.FT = window.FT || {});
