// The values under the pointer, or under keyboard focus, in a chart. Stays in pages that are kept.
(() => {
  let tip = null;

  const make = (tag, className, text) => Object.assign(document.createElement(tag), { className, textContent: text ?? '' });

  function hide() {
    tip?.remove();
    tip = null;
    document.querySelectorAll('.crosshair').forEach((line) => line.setAttribute('visibility', 'hidden'));
  }

  function show(mark, x, y) {
    hide();
    const { label, rows } = JSON.parse(mark.dataset.tip);
    tip = make('div', 'tip');
    tip.setAttribute('data-live', '');
    tip.append(make('div', 'tip-label', label));
    for (const [value, name, slot] of rows) {
      const row = make('div', 'tip-row');
      row.append(make('span', `key s${slot}`), make('strong', '', value), make('span', '', name));
      tip.append(row);
    }
    document.body.append(tip);
    const { width, height } = tip.getBoundingClientRect();
    tip.style.left = `${Math.max(8, Math.min(x + 14, innerWidth - width - 8))}px`;
    tip.style.top = `${y - height - 12 < 8 ? y + 18 : y - height - 12}px`;

    if (mark.dataset.x) {
      const line = mark.closest('svg').querySelector('.crosshair');
      line.setAttribute('x1', mark.dataset.x);
      line.setAttribute('x2', mark.dataset.x);
      line.setAttribute('visibility', 'visible');
    }
  }

  const markOf = (event) => event.target.closest?.('[data-tip]');
  document.addEventListener('pointermove', (event) => {
    const mark = markOf(event);
    if (mark) show(mark, event.clientX, event.clientY);
    else if (tip) hide();
  });
  document.addEventListener('pointerleave', hide);
  document.addEventListener('focusin', (event) => {
    const mark = markOf(event);
    if (!mark) return hide();
    const box = mark.getBoundingClientRect();
    show(mark, box.left + box.width / 2, box.top + box.height / 2);
  });
  document.addEventListener('focusout', hide);
  document.addEventListener('scroll', hide, true);
})();
