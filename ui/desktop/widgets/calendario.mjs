// Calendário do mês com o dia de hoje destacado na cor de destaque.
import { monthGrid, monthName } from '../lib/time.mjs';

const SEMANA = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

export function render(root, theme, ctx) {
  const doc = root.ownerDocument;
  const el = (tag, cls, text) => {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  root.classList.add('calendario');
  let shown = '';
  ctx.every(60000, () => {
    const now = new Date();
    if (now.toDateString() === shown) return;
    shown = now.toDateString();
    const grade = el('div', 'grade');
    for (const d of SEMANA) grade.append(el('span', 'sem', d));
    const today = String(now.getDate());
    for (const row of monthGrid(now.getFullYear(), now.getMonth())) {
      for (const d of row) grade.append(el('span', d === today ? 'hoje' : '', d));
    }
    root.replaceChildren(el('div', 'mes', monthName(now)), el('hr'), grade, el('div', 'barra'));
  });
}
