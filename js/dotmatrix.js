/* ==========================================================================
   Hair Finance — точечные LED-цифры (фирменный приём из референсов Superpower)
   Цифры рисуются SVG-точками 5×7 поверх бледной сетки. Для скринридеров
   рядом всегда лежит обычный текст. Счётчик плавно «докручивается» до значения.
   ========================================================================== */
(function (FT) {
  'use strict';

  const CELL = 10;
  const R = 3.05;

  const F = {
    0: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
    1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
    2: ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
    3: ['11111', '00010', '00100', '00010', '00001', '10001', '01110'],
    4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
    5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
    6: ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
    7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
    8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
    9: ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
    '-': ['0000', '0000', '0000', '1110', '0000', '0000', '0000'],
    '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
    '.': ['0', '0', '0', '0', '0', '0', '1'],
    ',': ['0', '0', '0', '0', '0', '0', '1'],
    '%': ['11001', '11010', '00010', '00100', '01000', '01011', '10011'],
    ' ': ['0', '0', '0', '0', '0', '0', '0'],
  };

  /** Строка → SVG с точками. */
  const dots = (text) => {
    let x = 0;
    let lit = '';
    const chars = [...String(text).replace(/−/g, '-').replace(/[  ]/g, ' ')];
    chars.forEach((ch, ci) => {
      const g = F[ch];
      if (!g) { x += 2 * CELL; return; }
      g.forEach((row, ry) => {
        for (let rx = 0; rx < row.length; rx++) {
          if (row[rx] === '1') lit += `<circle cx="${x + rx * CELL + CELL / 2}" cy="${ry * CELL + CELL / 2}" r="${R}"/>`;
        }
      });
      x += (g[0].length + (ci < chars.length - 1 ? 1 : 0)) * CELL;
    });
    const w = Math.max(x, CELL);
    const h = 7 * CELL;
    return `<svg class="dm" viewBox="0 0 ${w} ${h}" style="--dm-ratio:${(w / h).toFixed(3)}" preserveAspectRatio="xMinYMid meet" aria-hidden="true" focusable="false"><rect width="${w}" height="${h}" fill="url(#dm-grid)"/><g fill="currentColor">${lit}</g></svg>`;
  };

  /** Целое число с пробелами между тысячами → строка для dots(). */
  const fmt = (v) => {
    const r = Math.round(v);
    return (r < 0 ? '-' : '') + FT.u.num(Math.abs(r));
  };

  const fx = {};
  const last = new Map();
  const reduced = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /**
   * Крупное число. opts: key (для анимации между перерисовками), size (xl|lg|md|sm),
   * unit (текст рядом, по умолчанию символ валюты), plain (строка для скринридера).
   */
  fx.hero = (value, opts = {}) => {
    const size = opts.size || 'lg';
    const unit = opts.unit === undefined ? FT.u.currencySymbol() : opts.unit;
    const neg = Math.round(value) < 0;
    const aria = opts.plain || (unit === FT.u.currencySymbol() ? FT.u.money(value) : `${FT.u.num(value)} ${unit || ''}`);
    return `<div class="hero-num dm-${size}${neg ? ' hero-num--neg' : ''}${opts.sensitive === false ? '' : ' sensitive'}" data-dmn data-key="${opts.key || ''}" data-value="${value}">`
      + `<span class="dm-holder">${dots(fmt(value))}</span>`
      + (unit ? `<span class="dm-unit" aria-hidden="true">${FT.u.esc(unit)}</span>` : '')
      + `<span class="sr-only">${FT.u.esc(aria)}</span></div>`;
  };

  const ease = (t) => 1 - Math.pow(1 - t, 3);

  /** Запускает счётчики внутри root. fromZero — при входе на экран, иначе от прошлого значения. */
  fx.run = (root, { fromZero = false } = {}) => {
    root.querySelectorAll('[data-dmn]').forEach((el) => {
      const value = Number(el.dataset.value);
      const key = el.dataset.key;
      const holder = el.querySelector('.dm-holder');
      let from = fromZero ? 0 : (key && last.has(key) ? last.get(key) : value);
      if (key) last.set(key, value);
      if (reduced() || from === value || !holder) return;
      const t0 = performance.now();
      const dur = fromZero ? 900 : 650;
      const frame = (now) => {
        if (!el.isConnected) return;
        const p = Math.min(1, (now - t0) / dur);
        const v = from + (value - from) * ease(p);
        holder.innerHTML = dots(fmt(v));
        el.classList.toggle('hero-num--neg', Math.round(v) < 0);
        if (p < 1) requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
  };

  FT.dots = dots;
  FT.fx = fx;
})(window.FT = window.FT || {});
