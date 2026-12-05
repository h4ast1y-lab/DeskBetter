// Calendário do mês com o dia de hoje destacado na cor de destaque. Dias com tarefas, lembretes
// ou notas ganham um pontinho (na cor do dia, se o dia tiver uma). Um clique abre a agenda grande.
import { monthGrid, monthName } from '../lib/time.mjs';
import { isoOf, monthSpan, MARK_COLORS } from '../lib/agendaView.mjs';

const SEMANA = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

// Dias que têm algo, a partir da resposta da agenda: Map 'aaaa-mm-dd' -> cor do pontinho (ou '').
export function busyDays(days) {
  const out = new Map();
  for (const [iso, d] of Object.entries(days || {})) {
    if (d.items.length || d.mark) out.set(iso, d.mark ? MARK_COLORS[d.mark] || '' : '');
  }
  return out;
}

// Conteúdo do cartão. Também é desenhado pela agenda, no lugar do cartão, ao abrir e ao fechar.
export function buildMini(doc, now, busy = new Map()) {
  const el = (tag, cls, text) => {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const y = now.getFullYear();
  const m = now.getMonth();
  const today = String(now.getDate());
  const grade = el('div', 'grade');
  for (const d of SEMANA) grade.append(el('span', 'sem', d));
  for (const row of monthGrid(y, m)) {
    for (const d of row) {
      const span = el('span', d === today ? 'hoje' : '', d);
      const iso = d && isoOf(new Date(y, m, Number(d)));
      if (iso && busy.has(iso)) {
        span.classList.add('tem');
        if (busy.get(iso)) span.style.setProperty('--ponto', busy.get(iso));
      }
      grade.append(span);
    }
  }
  const abrir = el('div', 'abrir');
  abrir.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>';
  return [el('div', 'mes', monthName(now)), el('hr'), grade, el('div', 'barra'), abrir];
}

export function render(root, theme, ctx) {
  const doc = root.ownerDocument;
  root.classList.add('calendario');
  root.title = 'Abrir a agenda';
  let busy = new Map();
  let shown = '';
  const draw = () => root.replaceChildren(...buildMini(doc, new Date(), busy));
  const refresh = async () => {
    const now = new Date();
    const { from, to } = monthSpan(now.getFullYear(), now.getMonth());
    try {
      busy = busyDays(await ctx.api.agendaRange(from, to));
    } catch {
      busy = new Map();
    }
    draw();
  };
  ctx.every(60000, () => {
    const now = new Date();
    if (now.toDateString() === shown) return;
    shown = now.toDateString();
    draw();
    refresh();
  });
  ctx.onAgenda?.(refresh);
  root.addEventListener('click', () => ctx.openAgenda?.());
}
