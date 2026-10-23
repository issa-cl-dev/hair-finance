/* ==========================================================================
   Hair Finance — Заметки
   Чат с самим собой (как «Избранное» в Telegram): цели, идеи, напоминания.
   Рядом — витрина будущего ИИ-помощника (заглушка).
   ========================================================================== */
(function (FT) {
  'use strict';

  const { esc, today: todayFn } = FT.u;
  const { icon, ui, store, fx } = FT;
  const st = () => store.get();
  const notes = { title: 'Заметки' };
  /** limit — сколько последних заметок в ленте: на сотнях заметок рисовать всё сразу долго, ранние — по кнопке. */
  const PAGE = 200;
  const local = { draft: '', tag: '', refocus: false, limit: PAGE };

  const TAGS = [
    { id: '', name: 'Без метки', icon: 'tag' },
    { id: 'goal', name: 'Цель', icon: 'target' },
    { id: 'idea', name: 'Идея', icon: 'spark' },
    { id: 'remind', name: 'Напоминание', icon: 'bell' },
  ];
  const tagOf = (id) => TAGS.find((t) => t.id === id) || null;
  const legacy = { идея: 'idea', цель: 'goal', напоминание: 'remind' };

  const stamp = (ms) => {
    const d = new Date(ms);
    const iso = FT.u.iso(d);
    const hm = `${FT.u.pad(d.getHours())}:${FT.u.pad(d.getMinutes())}`;
    const diff = FT.u.diffDays(iso, todayFn());
    return diff === 0 ? hm : diff === 1 ? `вчера, ${hm}` : `${FT.u.fmtShort(iso)}, ${hm}`;
  };

  const bubble = (n) => {
    const tag = tagOf(legacy[n.tag] || n.tag);
    return `<li class="bubble${n.pinned ? ' is-pinned' : ''}">
      <div class="bubble__body">${esc(n.text)}</div>
      <div class="bubble__meta">
        ${n.pinned ? `<span class="pill pill--lime">${icon('pin')}закреплено</span>` : ''}
        ${tag && tag.id ? `<span class="pill">${icon(tag.icon)}${esc(tag.name)}</span>` : ''}
        <time>${esc(stamp(n.createdAt))}</time>
        <span class="bubble__acts">
          <button class="icon-btn icon-btn--sm" data-action="note-pin" data-id="${n.id}" aria-label="${n.pinned ? 'Открепить' : 'Закрепить'}" aria-pressed="${n.pinned}">${icon('pin')}</button>
          <button class="icon-btn icon-btn--sm" data-action="note-del" data-id="${n.id}" aria-label="Удалить заметку">${icon('trash')}</button>
        </span>
      </div></li>`;
  };

  const feed = (s) => {
    const sorted = s.notes.slice().sort((a, b) => a.createdAt - b.createdAt);
    const pinned = sorted.filter((n) => n.pinned);
    const rest = sorted.filter((n) => !n.pinned);
    if (!sorted.length) {
      return FT.v.empty({ icon: 'note', title: 'Здесь пока пусто', text: 'Запишите цель, идею или обещание себе — например, «закрыть микрозайм до декабря». Заметки видите только вы.' });
    }
    const hidden = Math.max(0, rest.length - local.limit);
    const more = hidden ? `<button type="button" class="link-btn feed__more" data-action="notes-more">Показать ранние · ещё ${hidden}</button>` : '';
    return `${pinned.length ? `<div class="feed__label">Закреплено</div><ul class="feed__list">${pinned.map(bubble).join('')}</ul><div class="feed__label">Лента</div>` : ''}${more}<ul class="feed__list">${rest.slice(hidden).map(bubble).join('')}</ul>`;
  };

  notes.render = (s) => `<div class="page notes">
      <header class="page-head" style="--i:0"><h1 class="page-title">Заметки</h1>
        <p class="page-sub">Пишите себе, как в чате: цели, идеи, обещания. Заметки хранятся только на этом устройстве.</p></header>
      <section class="card t-feed" style="--i:1" aria-labelledby="h-feed">
        <h2 class="sr-only" id="h-feed">Лента заметок</h2>
        <div class="feed" data-keep-scroll tabindex="0" aria-label="Лента заметок" id="feed">${feed(s)}</div>
        <form class="composer" id="composer" novalidate>
          <div class="chips" role="radiogroup" aria-label="Метка заметки">${TAGS.map((t) => `<label class="chip"><input type="radio" name="tag" value="${t.id}"${local.tag === t.id ? ' checked' : ''}><span>${icon(t.icon)}${esc(t.name)}</span></label>`).join('')}</div>
          <div class="composer__row">
            <label class="sr-only" for="note-text">Новая заметка</label>
            <textarea id="note-text" name="text" rows="1" maxlength="1000" placeholder="Напишите заметку…" enterkeyhint="send">${esc(local.draft)}</textarea>
            <button class="icon-btn composer__send" type="submit" aria-label="Сохранить заметку">${icon('send')}</button>
          </div>
        </form>
      </section>
      <aside class="card card--tone-calm t-bot" style="--i:2" data-level="none" aria-labelledby="h-bot">
        <div class="card__head"><h2 class="card__title" id="h-bot">${icon('bot')}Помощник Hair Finance</h2><span class="pill pill--soon">Скоро</span></div>
        <div class="bot">
          <p class="bot__msg">Привет! Я разберу ваши траты, найду пробоины и помогу составить план — прямо здесь, в чате.</p>
          <div class="bot__ask" aria-hidden="true"><span>Куда ушла зарплата?</span><span>Сколько могу отложить?</span><span>План на 6 месяцев</span></div>
          <div class="bot__input" aria-disabled="true">${icon('lock')}<span>Появится в следующей версии</span></div>
        </div>
      </aside>
    </div>`;

  notes.mount = (root) => {
    const feedEl = root.querySelector('#feed');
    if (feedEl && !feedEl.dataset.touched) feedEl.scrollTop = feedEl.scrollHeight;
    const form = root.querySelector('#composer');
    const ta = root.querySelector('#note-text');
    const fit = () => { ta.style.height = 'auto'; ta.style.height = `${Math.min(ta.scrollHeight, 160)}px`; };
    fit();
    ta.addEventListener('input', () => { local.draft = ta.value; fit(); });
    form.addEventListener('change', (e) => { if (e.target.name === 'tag') local.tag = e.target.value; });
    const fine = window.matchMedia && window.matchMedia('(pointer: fine)').matches;
    ta.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing && ((fine && !e.shiftKey) || e.metaKey || e.ctrlKey)) { e.preventDefault(); form.requestSubmit(); }
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = ta.value.trim();
      if (!text) { ta.focus(); return; }
      FT.tg.haptic('light');
      local.draft = '';
      local.refocus = true;
      store.addNote({ text, tag: local.tag });
    });
    if (local.refocus) {
      local.refocus = false;
      ta.focus({ preventScroll: true });
      if (feedEl) feedEl.scrollTop = feedEl.scrollHeight;
    }
  };

  ui.on('note-pin', (el) => store.togglePin(el.dataset.id));
  ui.on('notes-more', () => { local.limit += PAGE; FT.app.render({ animate: false }); });
  ui.on('note-del', (el) => ui.undoable('Заметка удалена', () => store.deleteNote(el.dataset.id)));

  FT.views.notes = notes;
})(window.FT = window.FT || {});
