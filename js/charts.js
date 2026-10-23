/* ==========================================================================
   Hair Finance — диаграмма (без библиотек: SVG и CSS)
   donut — мягкое колесо долей: единственный вид диаграммы в приложении (полос, дуг и линий нет).
   Не больше 6 долей (мелкие сливаются в «Прочее»), самая большая сверху, в центре итог; касание доли или строки легенды
   показывает её сумму и процент. Значения — в легенде рядом: цвет не единственный носитель смысла.
   ========================================================================== */
(function (FT) {
  'use strict';

  const { esc, money } = FT.u;
  const C = {};

  /* ---------- колесо (кольцевая диаграмма) ----------
     Мягкое кольцо: скруглённые доли с зазором, под каждой — тот же цвет шире и прозрачнее (ореол без фильтров — дёшево
     для телефона). Самая большая доля — сверху (12 часов), дальше по часовой. Не больше 6 долей: мелкие сливаются в «Прочее».
     В центре — итог; касание доли или строки легенды подсвечивает её и показывает сумму и долю в центре.
     items: [{ label, value, color? }] — color: CSS-цвет или var(--…); без него — по палитре --d1…--d6. */
  const PALETTE = ['var(--d1)', 'var(--d2)', 'var(--d3)', 'var(--d4)', 'var(--d5)', 'var(--d6)'];
  const pct = (p) => (p > 0 && p < 0.005 ? '<1%' : `${Math.round(p * 100)}%`);
  C.donut = (items, { center = '', sub = '', label = 'Кольцевая диаграмма', fmt = (n) => money(n, { decimals: 0 }) } = {}) => {
    let list = items.filter((x) => x.value > 0.004).map((x, i) => ({ ...x, color: x.color || PALETTE[i % PALETTE.length] }))
      .sort((a, b) => b.value - a.value);
    if (list.length > 6) {
      const rest = list.slice(5);
      list = list.slice(0, 5).concat({ label: 'Прочее', value: rest.reduce((a, x) => a + x.value, 0), color: 'var(--d-rest)' });
    }
    const total = list.reduce((a, x) => a + x.value, 0);
    const R = 84, SW = 22, CX = 110, CY = 110;
    const capDeg = ((SW / 2) / R) * (180 / Math.PI);           // скруглённый край «добавляет» к доле — вычитаем
    const gapDeg = list.length > 1 ? 5 : 0;
    const pt = (a) => { const r = ((a - 90) * Math.PI) / 180; return `${(CX + R * Math.cos(r)).toFixed(2)} ${(CY + R * Math.sin(r)).toFixed(2)}`; };
    const arc = (a0, a1) => {
      if (a1 - a0 >= 359.99) return `M${pt(0)}A${R} ${R} 0 1 1 ${pt(179.99)}A${R} ${R} 0 1 1 ${pt(359.98)}`;
      return `M${pt(a0)}A${R} ${R} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${pt(a1)}`;
    };
    let a = 0;
    const slices = list.map((x, i) => {
      const span = (x.value / total) * 360;
      let a0 = a + gapDeg / 2, a1 = a + span - gapDeg / 2;
      const round = a1 - a0 > capDeg * 2 + 0.5;
      if (round && list.length > 1) { a0 += capDeg; a1 -= capDeg; }
      if (a1 <= a0) a1 = a0 + 0.6;
      a += span;
      const d = arc(a0, a1);
      return `<g class="donut__slice" data-i="${i}" style="--c:${x.color};--i:${i}">`
        + `<path class="donut__halo" d="${d}"/>`
        + `<path class="donut__arc${round ? '' : ' donut__arc--flat'}" pathLength="1" d="${d}"/></g>`;
    }).join('');
    const legend = list.map((x, i) => `<button type="button" class="donut__key" data-i="${i}" style="--c:${x.color}">`
      + `<i></i><span class="donut__name">${esc(x.label)}${x.badge ? ` <em class="donut__chip">${esc(x.badge)}</em>` : ''}</span><b class="num sensitive">${esc(fmt(x.value))}</b><span class="donut__pct num">${pct(x.value / total)}</span></button>`).join('');
    const data = esc(JSON.stringify(list.map((x) => [x.label, fmt(x.value), pct(x.value / total)])));
    return `<div class="donut-box"><div class="donut${total ? '' : ' donut--empty'}" data-donut="${data}" data-center="${esc(center)}" data-sub="${esc(sub)}">`
      + `<div class="donut__wheel"><svg viewBox="0 0 220 220" role="img" aria-label="${esc(label)}: ${esc(list.map((x) => `${x.label} ${pct(x.value / total)}`).join(', ') || 'нет данных')}">`
      + `<circle class="donut__track" cx="${CX}" cy="${CY}" r="${R}"/>${slices}</svg>`
      + `<div class="donut__center"><b class="num sensitive donut__value">${esc(center)}</b><span class="donut__sub">${esc(total ? sub : 'Пока нет данных')}</span></div></div>`
      + (list.length ? `<div class="donut__legend">${legend}</div>` : '')
      + `</div></div>`;
  };


  /* колесо: касание доли / строки легенды — подсветить, в центре сумма и доля; повторное касание или уход — итог */
  const bindDonut = (el) => {
    if (el._bound) return;
    el._bound = true;
    let data = [];
    try { data = JSON.parse(el.dataset.donut || '[]'); } catch (e) { data = []; }
    const val = el.querySelector('.donut__value'), sub = el.querySelector('.donut__sub');
    let on = -1;
    const set = (i) => {
      on = i;
      el.classList.toggle('has-active', i >= 0);
      el.querySelectorAll('[data-i]').forEach((n) => n.classList.toggle('is-on', +n.dataset.i === i));
      if (i >= 0 && data[i]) { val.textContent = data[i][1]; sub.textContent = `${data[i][0]} · ${data[i][2]}`; }
      else { val.textContent = el.dataset.center; sub.textContent = el.dataset.sub; }
    };
    el.addEventListener('click', (e) => {
      const n = e.target.closest('[data-i]');
      if (!n || !el.contains(n)) return;
      set(+n.dataset.i === on ? -1 : +n.dataset.i);
    });
    el.addEventListener('pointerover', (e) => {
      if (e.pointerType !== 'mouse') return;
      const n = e.target.closest('[data-i]');
      if (n && el.contains(n)) set(+n.dataset.i);
    });
    el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') set(-1); });
  };

  C.bind = (root) => { root.querySelectorAll('[data-donut]').forEach(bindDonut); };

  FT.charts = C;
})(window.FT = window.FT || {});
