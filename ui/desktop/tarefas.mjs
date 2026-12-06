// Bloco de tarefas do dia. Abre no palco (widgets/palco.mjs), como a agenda, mas sem cobrir nada: a
// imagem da galeria que foi clicada voa até o maior espaço livre da tela (lib/areaLivre.mjs) e cresce
// só até ali. Calendário, relógio e o resto continuam à mostra. As tarefas são as da agenda
// (agenda.json), com um turno: manhã, tarde ou noite. Fechar faz o caminho de volta.
import { rgba, textOn, isLight } from '../shared/color.mjs';
import { geometry } from './widgets/palco.mjs';
import { holesMask } from './agenda.mjs';
import * as V from './lib/agendaView.mjs';
import { turnoOf } from './lib/turno.mjs';

const EASE = {
  out: 'cubic-bezier(.16, 1, .3, 1)',
  inOut: 'cubic-bezier(.65, 0, .35, 1)',
  soft: 'cubic-bezier(.4, 0, .2, 1)',
  back: 'cubic-bezier(.34, 1.56, .64, 1)',
};

const svg = (body) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const ICON = {
  manha: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
  tarde: svg('<path d="M12 3v2M5.6 5.6l1.4 1.4M3 13h2M19 13h2M17 7l1.4-1.4"/><path d="M7 17a5 5 0 0 1 10 0"/><path d="M3 21h18"/>'),
  noite: svg('<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>'),
  sem: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  close: svg('<path d="M18 6 6 18M6 6l12 12"/>'),
  trash: svg('<path d="M18 6 6 18M6 6l12 12"/>'),
  repeat: svg('<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>'),
  trazer: svg('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
};
const TURNOS = [
  { id: 'manha', nome: 'Manhã' },
  { id: 'tarde', nome: 'Tarde' },
  { id: 'noite', nome: 'Noite' },
];

let session = null;
export const isOpen = () => !!session;

// Fecha com a animação (outra coisa vai abrir no palco).
export async function close() {
  await session?.close?.();
}
// Tarefas mudaram em outro lugar (agenda grande, outro dia): redesenha.
export function changed() {
  session?.changed?.();
}
// Fecha na hora, sem animação: o palco vai ser redesenhado.
export async function dismiss() {
  await session?.dismiss?.();
}

function addStyles(doc) {
  if (doc.querySelector('link[data-tarefas]')) return Promise.resolve();
  return new Promise((resolve) => {
    const link = doc.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'tarefas.css';
    link.dataset.tarefas = '';
    link.onload = link.onerror = () => resolve();
    doc.head.append(link);
  });
}

function setVars(el, theme) {
  const c = theme.colors;
  const vars = {
    '--accent': c.accent,
    '--accent-text': textOn(c.accent),
    '--accent-soft': rgba(c.accent, 0.2),
    '--accent-line': rgba(c.accent, 0.6),
    '--card': rgba(c.card, 0.9),
    '--card-2': rgba(c.card, 0.97),
    '--ink': c.cardText,
    '--ink-2': rgba(c.cardText, 0.66),
    '--ink-3': rgba(c.cardText, 0.4),
    '--line': rgba(c.cardText, 0.1),
    '--fill': rgba(c.cardText, 0.05),
    '--fill-2': rgba(c.cardText, 0.09),
    '--fill-3': rgba(c.cardText, 0.15),
  };
  for (const [k, v] of Object.entries(vars)) el.style.setProperty(k, v);
  el.style.colorScheme = isLight(c.card) ? 'light' : 'dark';
}

// api: window.vitral.desktop. stage: elementos do palco. target: retângulo do bloco (pixels da tela
// de referência). from: { src, rect, radius, img } da imagem clicada, ou null (abre do meio).
// holes(): janelas acima do palco.
export async function open({ api, theme, stage, target, from, holes }) {
  if (session) return;
  const mine = { close: null, dismiss: null };
  session = mine;
  const forget = () => { if (session === mine) session = null; };
  try {
    await mount({ api, theme, stage, target, from, holes, mine, onClosed: forget });
  } catch (e) {
    console.error(`Tarefas: ${e.message}`);
    await mine.dismiss?.().catch(() => {});
    forget();
  }
}

async function mount({ api, theme, stage, target, from, holes, mine, onClosed }) {
  const { win, doc, furos, palco } = stage;
  const T = win.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.35 : 1;
  const life = new AbortController();
  const live = { signal: life.signal };
  await addStyles(doc);

  const h = (tag, cls, content, attrs) => {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (tag === 'button') e.type = 'button';
    if (typeof content === 'string') e.textContent = content;
    else if (Array.isArray(content)) e.append(...content.filter(Boolean));
    else if (content?.html !== undefined) e.innerHTML = content.html; // só os ícones fixos daqui
    if (attrs) Object.assign(e, attrs);
    return e;
  };
  const play = (el, keyframes, o = {}) => el.animate(keyframes, {
    fill: 'backwards', ...o, duration: (o.duration ?? 400) * T, delay: (o.delay ?? 0) * T,
  });

  const today = V.isoOf(new Date());
  const st = { day: today, items: [], pending: [], opened: false, closing: false, hadFocus: false };

  // ---------- estrutura ----------
  const box = h('div', 'tf');
  setVars(box, theme);
  const foto = from?.src ? h('img', 'tf-foto', null, { src: from.src, alt: '', draggable: false }) : null;
  const veu = h('div', 'tf-veu');
  const body = h('div', 'tf-corpo');
  box.append(...[foto, veu, body].filter(Boolean));

  const kicker = h('div', 'tf-kicker', 'Tarefas do dia');
  const title = h('div', 'tf-titulo');
  const sub = h('div', 'tf-sub');
  const tabs = ['Hoje', 'Amanhã'].map((label, i) => {
    const b = h('button', 'tf-tab', label);
    b.addEventListener('click', () => setDay(V.addDays(today, i)));
    return b;
  });
  const closeBtn = h('button', 'tf-fechar', { html: ICON.close }, { title: 'Fechar (Esc)' });
  const head = h('header', 'tf-head', [
    h('div', 'tf-titulos', [kicker, title, sub]),
    h('div', 'tf-acoes', [h('div', 'tf-tabs', tabs), closeBtn]),
  ]);

  const atrasList = h('div', 'tf-atras-lista');
  const atrasAll = h('button', 'tf-atras-todas', 'Trazer todas para hoje');
  const atras = h('section', 'tf-atras', [
    h('div', 'tf-atras-head', [h('span', 'tf-atras-titulo', 'Ficou para trás'), atrasAll]),
    atrasList,
  ]);

  const semTurno = h('section', 'tf-semturno');
  const cols = TURNOS.map((t) => {
    const list = h('ul', 'tf-lista');
    const count = h('span', 'tf-conta');
    const input = h('input', 'tf-novo', null, { type: 'text', maxLength: 300, placeholder: 'Adicionar e Enter' });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); add(t.id, input); }
    });
    const col = h('section', `tf-col tf-${t.id}`, [
      h('div', 'tf-col-head', [h('span', 'tf-col-icon', { html: ICON[t.id] }), h('span', 'tf-col-nome', t.nome), count]),
      list,
      h('label', 'tf-add', [h('span', 'tf-add-icon', { html: ICON.plus }), input]),
    ]);
    return { ...t, col, list, count, input };
  });
  const grid = h('div', 'tf-grade', cols.map((c) => c.col));
  const barra = h('div', 'tf-barra', [h('i')]);
  const resumo = h('span', 'tf-resumo');
  const foot = h('footer', 'tf-pe', [barra, resumo]);
  body.append(head, atras, semTurno, grid, foot);

  // ---------- dados ----------
  async function load() {
    const [days, pend] = await Promise.all([
      api.agendaRange(st.day, st.day).catch(() => ({})),
      st.day === today ? api.agendaPending(today).catch(() => []) : [],
    ]);
    st.items = (days?.[st.day]?.items || []).filter((it) => it.kind === 'tarefa');
    st.pending = pend || [];
  }

  function itemRow(it) {
    const li = h('li', `tf-item${it.done ? ' feita' : ''}`);
    const check = h('button', 'tf-check', null, { title: it.done ? 'Desmarcar' : 'Marcar como feita' });
    const text = h('span', 'tf-texto', it.text);
    const extra = [];
    if (it.time) extra.push(h('span', 'tf-hora', it.time));
    if (it.repeat && it.repeat !== 'nao') extra.push(h('span', 'tf-rep', { html: ICON.repeat }, { title: V.REPEAT_LABELS[it.repeat] }));
    const del = h('button', 'tf-apagar', { html: ICON.trash }, { title: it.repeat !== 'nao' ? 'Apagar (todas as repetições)' : 'Apagar' });
    const toggle = () => update({ type: 'toggle', id: it.id, date: st.day });
    check.addEventListener('click', toggle);
    text.addEventListener('click', toggle);
    del.addEventListener('click', () => update({ type: 'remove', id: it.id }));
    li.append(check, text, ...extra, del);
    return li;
  }

  function render() {
    const t = V.dayTitle(st.day);
    title.textContent = st.day === today ? 'Hoje' : 'Amanhã';
    sub.textContent = `${t.weekday}, ${t.date.replace(/ de \d{4}$/, '')}`;
    tabs.forEach((b, i) => b.classList.toggle('on', V.addDays(today, i) === st.day));

    atras.hidden = !st.pending.length;
    atrasList.replaceChildren(...st.pending.map((it) => {
      const quando = V.relativeDay(it.date, today) || V.shortDate(it.date);
      const b = h('button', 'tf-trazer', { html: ICON.trazer }, { title: 'Trazer para hoje' });
      b.addEventListener('click', () => update({ type: 'move', ids: [it.id], date: today }));
      return h('div', 'tf-atras-item', [h('span', 'tf-texto', it.text), h('span', 'tf-quando', quando), b]);
    }));
    atrasAll.hidden = st.pending.length < 2;

    const by = { manha: [], tarde: [], noite: [], '': [] };
    for (const it of st.items) by[turnoOf(it)].push(it);
    semTurno.hidden = !by[''].length;
    semTurno.replaceChildren(
      h('div', 'tf-col-head', [h('span', 'tf-col-icon', { html: ICON.sem }), h('span', 'tf-col-nome', 'A qualquer hora')]),
      h('ul', 'tf-lista', by[''].map(itemRow)),
    );
    for (const c of cols) {
      const list = by[c.id];
      c.list.replaceChildren(...list.map(itemRow));
      const feitas = list.filter((it) => it.done).length;
      c.count.textContent = list.length ? `${feitas}/${list.length}` : '';
      c.col.classList.toggle('vazia', !list.length);
    }
    const total = st.items.length;
    const feitas = st.items.filter((it) => it.done).length;
    barra.firstChild.style.width = total ? `${(feitas / total) * 100}%` : '0%';
    resumo.textContent = !total
      ? (st.day === today ? 'Nada planejado ainda. O que você vai fazer hoje?' : 'Planeje o dia de amanhã.')
      : feitas === total ? `Tudo feito: ${total} de ${total}` : `${feitas} de ${total} feitas`;
  }

  let busy = Promise.resolve();
  function update(op) {
    busy = busy.then(async () => {
      const r = await api.agendaUpdate(op).catch(() => null);
      if (!r?.ok) return;
      await load();
      render();
    });
    return busy;
  }
  async function add(turno, input) {
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    await update({ type: 'add', kind: 'tarefa', date: st.day, text, turno });
    input.focus();
  }
  async function setDay(day) {
    if (day === st.day) return;
    st.day = day;
    await load();
    render();
    body.querySelectorAll('.tf-col, .tf-semturno, .tf-atras').forEach((el, i) => {
      play(el, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 360, delay: i * 40, easing: EASE.out });
    });
  }
  atrasAll.addEventListener('click', () => update({ type: 'move', ids: st.pending.map((it) => it.id), date: today }));
  // Mudou na agenda grande, num lembrete ou noutra janela: redesenha.
  const onChanged = async () => {
    if (st.closing) return;
    await load();
    render();
  };
  mine.changed = onChanged;

  // ---------- abrir e fechar ----------
  const start = from?.rect
    ? { ...from.rect, radius: from.radius ?? 22 }
    : { x: target.x + target.width * 0.04, y: target.y + target.height * 0.04, width: target.width * 0.92, height: target.height * 0.92, radius: 30 };
  const end = { ...target, radius: 30 };
  Object.assign(box.style, geometry(end));

  const holeList = stage.panelOn ? holes?.() || [] : [];
  const furado = holeList.length > 0;
  const held = [];
  const hold = (el, kf, o) => {
    const a = play(el, kf, { fill: 'both', ...o });
    held.push(a);
    return a;
  };
  const frame = () => new Promise((r) => win.requestAnimationFrame(r));
  const painted = async (n = 2, ms = 0) => {
    for (let i = 0; i < n; i++) await frame();
    if (ms) await new Promise((r) => win.setTimeout(r, ms));
  };
  const settle = (anims) => Promise.all(anims.map((a) => a.finished.catch(() => {})));
  const borda = (a) => `0 0 0 0 transparent, inset 0 0 0 3px rgba(255, 255, 255, ${a})`;
  const sombra = `0 40px 110px rgba(0, 0, 0, .38), inset 0 0 0 1px rgba(255, 255, 255, .08)`;

  async function animateOpen() {
    const anims = [];
    const add = (el, kf, o) => anims.push(hold(el, kf, o));
    if (from?.rect) {
      add(box, [geometry(start), geometry(end)], { duration: 900, easing: EASE.out });
      add(box, [{ boxShadow: borda(0.9) }, { boxShadow: sombra }], { duration: 700, delay: 120, easing: EASE.soft });
      if (foto) add(foto, [{ filter: 'blur(0px) saturate(1)' }, { filter: 'blur(0px) saturate(1)', offset: 0.35 }, { filter: 'blur(14px) saturate(1.2)' }], { duration: 900, easing: EASE.soft });
      add(veu, [{ opacity: 0 }, { opacity: 1 }], { duration: 520, delay: 380, easing: EASE.soft });
    } else {
      add(box, [{ ...geometry(start), opacity: 0 }, { ...geometry(end), opacity: 1 }], { duration: 640, easing: EASE.out });
      add(box, [{ boxShadow: borda(0) }, { boxShadow: sombra }], { duration: 640, easing: EASE.soft });
    }
    const base = from?.rect ? 560 : 260;
    [...head.children, atras, semTurno, ...cols.map((c) => c.col), foot].forEach((el, i) => {
      if (el.hidden) return;
      anims.push(play(el, [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 560, delay: base + i * 55, easing: EASE.out }));
    });
    add(closeBtn, [{ opacity: 0, transform: 'rotate(-90deg)' }, { opacity: 1, transform: 'none' }], { duration: 560, delay: base + 120, easing: EASE.back });
    await settle(anims);
  }

  async function animateClose() {
    box.getAnimations({ subtree: true }).forEach((a) => a.finish());
    held.splice(0).forEach((a) => a.cancel());
    const anims = [];
    const add = (el, kf, o) => anims.push(hold(el, kf, o));
    add(body, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(8px)' }], { duration: 200, easing: EASE.soft });
    if (from?.rect) {
      add(veu, [{ opacity: 1 }, { opacity: 0 }], { duration: 320, delay: 80, easing: EASE.soft });
      if (foto) add(foto, [{ filter: 'blur(14px) saturate(1.2)' }, { filter: 'blur(0px) saturate(1)' }], { duration: 420, delay: 80, easing: EASE.soft });
      add(box, [{ ...geometry(end), boxShadow: sombra }, { ...geometry(start), boxShadow: borda(0.9) }], { duration: 640, delay: 140, easing: EASE.inOut });
    } else {
      add(box, [{ ...geometry(end), opacity: 1 }, { ...geometry(start), opacity: 0 }], { duration: 380, delay: 80, easing: EASE.soft });
    }
    await settle(anims);
  }

  let raised = false;
  let ended = null;
  function finish({ instant = false } = {}) {
    ended ??= (async () => {
      st.closing = true;
      life.abort();
      if (instant) held.splice(0).forEach((a) => a.cancel());
      // A imagem da galeria volta a aparecer antes de a cópia sumir (estão no mesmo lugar).
      if (from?.img) from.img.style.visibility = '';
      if (raised) {
        raised = false;
        try { await api.agendaLower(); } catch (e) { console.error(`Tarefas: ${e.message}`); }
      }
      if (furado && !instant) {
        await play(furos, [{ '--tapa': 0 }, { '--tapa': 1 }], { duration: 260, easing: EASE.soft, fill: 'forwards' }).finished.catch(() => {});
      }
      held.splice(0).forEach((a) => a.cancel());
      furos.getAnimations().forEach((a) => a.cancel());
      furos.classList.remove('furado');
      furos.style.removeProperty('--furos');
      box.remove();
      doc.body.classList.remove('tarefas-aberto');
      onClosed();
    })();
    return ended;
  }

  async function close() {
    if (st.closing) return ended;
    if (!st.opened) {
      st.wantClose = true;
      return null;
    }
    st.closing = true;
    doc.activeElement?.blur?.();
    try {
      await animateClose();
    } finally {
      await finish();
    }
    return ended;
  }

  closeBtn.addEventListener('click', () => close());
  // Clique fora do bloco (no papel de parede, em outro widget) fecha.
  doc.addEventListener('pointerdown', (e) => { if (st.opened && !box.contains(e.target)) close(); }, live);
  doc.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); }, live);
  win.addEventListener('focus', () => { st.hadFocus = true; }, live);
  win.addEventListener('blur', () => setTimeout(() => {
    if (st.hadFocus && !doc.hasFocus()) close();
  }, 120), live);

  mine.dismiss = () => finish({ instant: true });
  mine.close = () => close();

  // ---------- começo ----------
  await load();
  if (ended) return;
  render();
  doc.body.classList.add('tarefas-aberto');
  box.style.visibility = 'hidden';
  stage.stage.append(box);
  box.getBoundingClientRect();
  if (furado) {
    furos.style.setProperty('--furos', holesMask(holeList, palco.panel));
    furos.classList.add('furado');
    await painted(3, 40);
  } else {
    await painted();
  }
  if (ended) return;
  const up = !!(await api.agendaRaise());
  if (ended) {
    if (up) await api.agendaLower();
    return;
  }
  raised = up;
  if (!raised) throw new Error('o palco não veio para a frente');
  box.style.visibility = '';
  if (from?.img) from.img.style.visibility = 'hidden';
  try {
    await animateOpen();
  } finally {
    st.opened = true;
  }
  if (st.wantClose) close();
  else cols[0].input.focus({ preventScroll: true });
}
