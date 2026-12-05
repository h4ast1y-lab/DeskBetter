// Calendário grande (agenda). Abre numa janela transparente do tamanho da área útil da tela, por cima
// dos cartões. A animação parte de cópias exatas do painel de vidro e do calendário pequeno: o painel
// cresce, o calendário se expande até ocupar o painel e o resto da tela escurece. Fechar faz o caminho
// de volta e devolve a tela como estava. O anfitrião (host.js) desenha tudo daqui, como nos cartões.
import { rgba, isLight } from './lib/color.mjs';
import { buildMini, busyDays } from './widgets/calendario.mjs';
import * as V from './lib/agendaView.mjs';

const EASE = {
  out: 'cubic-bezier(.16, 1, .3, 1)', // sai rápido e pousa devagar (o "movimento" principal)
  inOut: 'cubic-bezier(.65, 0, .35, 1)',
  soft: 'cubic-bezier(.4, 0, .2, 1)',
  back: 'cubic-bezier(.34, 1.56, .64, 1)', // passa um pouco e volta
};

const svg = (body) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const ICON = {
  tarefa: svg('<circle cx="12" cy="12" r="8.5"/>'),
  feita: svg('<circle cx="12" cy="12" r="9.5" fill="currentColor" stroke="none"/><path d="m8.2 12.3 2.6 2.6 5-5.4" style="stroke: var(--accent-text)" stroke-width="2.4"/>'),
  lembrete: svg('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>'),
  nota: svg('<path d="M5 6h14M5 12h14M5 18h9"/>'),
  prev: svg('<path d="m15 18-6-6 6-6"/>'),
  next: svg('<path d="m9 18 6-6-6-6"/>'),
  close: svg('<path d="M18 6 6 18M6 6l12 12"/>'),
  trash: svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
  repeat: svg('<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>'),
  clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  sem: svg('<circle cx="12" cy="12" r="8"/><path d="m6.5 17.5 11-11"/>'),
  vazio: svg('<rect x="3" y="4.5" width="18" height="16" rx="3"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/><path d="M9.5 15h5" opacity=".6"/>'),
};
const LABEL = { tarefa: 'Tarefa', lembrete: 'Lembrete', nota: 'Nota' };
const TITLE = { lembrete: 'Lembretes', tarefa: 'Tarefas', nota: 'Notas' };
const PLACEHOLDER = {
  tarefa: (d) => `Nova tarefa para ${d}`,
  lembrete: (d) => `Lembrar de quê? (${d})`,
  nota: (d) => `Escreva uma nota para ${d}`,
};
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

let session = null; // agenda aberta ou abrindo

// day: 'aaaa-mm-dd' para abrir já nesse dia (aviso de lembrete). realCards(): as janelas do painel e do calendário pequeno.
export async function open({ api, theme, day, realCards }) {
  if (session) {
    session.reveal?.(day);
    return;
  }
  const mine = { reveal: null };
  session = mine;
  const forget = () => { if (session === mine) session = null; };
  try {
    const spec = await api.agendaSpec();
    if (!spec) throw new Error('a área de trabalho ainda não está pronta');
    const win = await openWindow(spec.rect);
    const agenda = await mount(win, spec, { api, theme, day: ISO.test(day || '') ? day : null, realCards, onClosed: forget });
    mine.reveal = agenda.reveal;
  } catch (e) {
    console.error(`Agenda: ${e.message}`);
    forget();
  }
}

function openWindow(r) {
  return new Promise((resolve, reject) => {
    const win = window.open('card.html', 'Agenda', `left=${r.x},top=${r.y},width=${r.width},height=${r.height}`);
    if (!win) return reject(new Error('a janela não abriu'));
    const done = () => { clearTimeout(timer); resolve(win); };
    const timer = setTimeout(done, 5000);
    win.addEventListener('load', done, { once: true });
  });
}

function addStyles(doc) {
  return new Promise((resolve) => {
    const link = doc.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'agenda.css';
    link.onload = link.onerror = () => resolve();
    doc.head.append(link);
  });
}

function setVars(doc, theme) {
  const c = theme.colors;
  const vars = {
    '--font': `'${theme.fonts.text}'`,
    '--accent': c.accent,
    '--accent-text': isLight(c.accent) ? '#1e1e2a' : '#ffffff',
    '--accent-soft': rgba(c.accent, 0.2),
    '--accent-line': rgba(c.accent, 0.6),
    '--card-text': c.cardText,
    '--card-text-soft': rgba(c.cardText, 0.6),
    '--card-text-line': rgba(c.cardText, 0.47),
    '--ag-card': rgba(c.card, 0.98),
    '--ink': c.cardText,
    '--ink-2': rgba(c.cardText, 0.66),
    '--ink-3': rgba(c.cardText, 0.4),
    '--line': rgba(c.cardText, 0.1),
    '--fill': rgba(c.cardText, 0.05),
    '--fill-2': rgba(c.cardText, 0.09),
    '--fill-3': rgba(c.cardText, 0.15),
    '--glass': rgba(c.glass, c.glassAlpha / 255),
    '--glass-edge': rgba(c.glass, Math.min(255, c.glassAlpha + 70) / 255),
  };
  const root = doc.documentElement.style;
  for (const [k, v] of Object.entries(vars)) root.setProperty(k, v);
}

// Campos de hora e barras de rolagem no claro ou no escuro, conforme o cartão. Só no cartão: na raiz,
// o Chromium pinta o fundo da página inteira e a tela ficaria escura de uma vez.
const schemeOf = (theme) => (isLight(theme.colors.card) ? 'light' : 'dark');

// Retângulos em pixels da tela de referência: { x, y, width, height, radius }.
const box = (r) => ({ left: `${r.x}px`, top: `${r.y}px`, width: `${r.width}px`, height: `${r.height}px`, borderRadius: `${r.radius}px` });
const shrink = (r, k) => ({ x: r.x + (r.width * (1 - k)) / 2, y: r.y + (r.height * (1 - k)) / 2, width: r.width * k, height: r.height * k, radius: r.radius });
const grow = (r, px) => ({ x: r.x - px, y: r.y - px, width: r.width + 2 * px, height: r.height + 2 * px, radius: r.radius + px });

async function mount(win, spec, { api, theme, day, realCards, onClosed }) {
  const doc = win.document;
  const T = win.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.35 : 1;
  await addStyles(doc);
  setVars(doc, theme);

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
  const first = day || today;
  const st = {
    sel: first,
    year: V.dateOf(first).getFullYear(),
    month0: V.dateOf(first).getMonth(),
    view: 'month',
    days: {},
    yearDays: {},
    kind: 'tarefa',
    repeat: 'nao',
    opened: false,
    closing: false,
    wantClose: false,
    hadFocus: false,
    wheelAt: 0,
  };

  // ---------- dados ----------
  const range = async (from, to) => {
    try { return (await api.agendaRange(from, to)) || {}; } catch { return {}; }
  };
  const loadMonth = async () => {
    const { from, to } = V.monthSpan(st.year, st.month0);
    st.days = await range(from, to);
  };
  const loadYear = async () => { st.yearDays = await range(`${st.year}-01-01`, `${st.year}-12-31`); };
  const loadMini = async () => {
    const now = new Date();
    const { from, to } = V.monthSpan(now.getFullYear(), now.getMonth());
    return busyDays(await range(from, to));
  };

  // ---------- estrutura ----------
  const dim = h('div', 'ag-dim');
  const stage = h('div', 'ag-stage');
  Object.assign(stage.style, { left: `${spec.stage.x}px`, top: `${spec.stage.y}px`, transform: `scale(${spec.stage.scale})` });
  const panel = h('div', 'ag-panel');
  const card = h('div', 'ag-card');
  const mini = h('div', 'calendario ag-mini');
  const big = h('div', 'ag-big');
  big.style.colorScheme = schemeOf(theme);
  stage.append(panel, card, mini, big);
  doc.body.classList.add('ag-body');
  doc.body.replaceChildren(dim, stage);

  const hasCard = !!spec.from.card;
  const hasPanel = !!spec.from.panel;
  const to = spec.to;
  const fromCard = spec.from.card || shrink(to.card, 0.5);
  const fromPanel = spec.from.panel || grow(fromCard, 30);

  // Cabeçalho: mês e ano (clicar mostra o ano inteiro), setas e "Hoje".
  const monthBtn = h('button', 'ag-month', '', { title: 'Ver o ano inteiro' });
  const yearBtn = h('button', 'ag-year', '', { title: 'Ver o ano inteiro' });
  const prevBtn = h('button', 'ag-round', { html: ICON.prev });
  const nextBtn = h('button', 'ag-round', { html: ICON.next });
  const todayBtn = h('button', 'ag-today', 'Hoje', { title: 'Voltar para hoje (Home)' });
  const head = h('header', 'ag-head', [h('div', 'ag-title', [monthBtn, yearBtn]), h('div', 'ag-nav', [prevBtn, todayBtn, nextBtn])]);
  const viewBox = h('div', 'ag-view');
  const left = h('section', 'ag-left', [head, viewBox]);

  // Lado direito: o dia escolhido.
  const dayNum = h('div', 'ag-daynum');
  const dayWeek = h('div', 'ag-weekday');
  const dayRel = h('span', 'ag-rel');
  const dayDate = h('div', 'ag-date');
  const dayHead = h('div', 'ag-dayhead', [dayNum, h('div', 'ag-dayinfo', [h('div', 'ag-weekline', [dayWeek, dayRel]), dayDate])]);
  const swatches = [null, ...Object.keys(V.MARK_COLORS)].map((c) => {
    const b = h('button', 'ag-swatch', c ? '' : { html: ICON.sem }, { title: c ? `Destacar o dia (${c})` : 'Sem cor' });
    b.dataset.c = c || '';
    if (c) b.style.setProperty('--sw', V.MARK_COLORS[c]);
    b.addEventListener('click', () => setMark(c));
    return b;
  });
  const marks = h('div', 'ag-marks', [h('span', 'ag-label', 'Cor do dia'), h('div', 'ag-swatches', swatches)]);
  const list = h('div', 'ag-list');

  const kindBtns = ['tarefa', 'lembrete', 'nota'].map((k) => {
    const b = h('button', 'ag-kind', { html: `${ICON[k]}<span>${LABEL[k]}</span>` });
    b.dataset.k = k;
    b.addEventListener('click', () => setKind(k));
    return b;
  });
  const input = h('textarea', 'ag-input', '', { rows: 1, spellcheck: false, maxLength: 5000 });
  const timeIn = h('input', 'ag-time', '', { type: 'time' });
  const timeBox = h('label', 'ag-timebox', [h('span', 'ag-ico', { html: ICON.clock }), timeIn], { title: 'Hora (opcional nas tarefas)' });
  const repeatBtn = h('button', 'ag-repeat', '', { title: 'Repetir' });
  const addBtn = h('button', 'ag-add', { html: `${ICON.plus}<span>Adicionar</span>` });
  addBtn.type = 'submit';
  const errBox = h('div', 'ag-err');
  const composer = h('form', 'ag-composer', [
    h('div', 'ag-kinds', kindBtns), input,
    h('div', 'ag-opts', [timeBox, repeatBtn, h('span', 'ag-grow'), addBtn]), errBox,
  ]);
  const right = h('section', 'ag-right', [dayHead, marks, list, composer]);
  const closeBtn = h('button', 'ag-close', { html: ICON.close }, { title: 'Fechar (Esc)' });
  big.append(left, h('div', 'ag-sep'), right, closeBtn);

  // ---------- mês ----------
  function monthView() {
    const week = h('div', 'ag-weekdays', V.WEEKDAYS_SHORT.map((d, i) => h('span', i === 0 || i === 6 ? 'fds' : '', d)));
    const grid = h('div', 'ag-grid');
    for (const c of V.monthCells(st.year, st.month0)) {
      const cell = h('button', 'ag-cell', [h('span', 'ag-num', String(c.day)), h('div', 'ag-chips')]);
      cell.dataset.iso = c.iso;
      if (!c.inMonth) cell.classList.add('out');
      if (c.iso === today) cell.classList.add('hoje');
      cell.addEventListener('click', () => select(c.iso));
      cell.addEventListener('dblclick', () => input.focus());
      grid.append(cell);
    }
    paintCells(grid);
    return h('div', 'ag-monthview', [week, grid]);
  }

  function chip(it) {
    const icon = it.kind === 'tarefa' && it.done ? ICON.feita : ICON[it.kind];
    const label = it.kind === 'nota' ? it.text.split('\n')[0] : `${it.time ? `${it.time} ` : ''}${it.text}`;
    return h('div', `ag-chip k-${it.kind}${it.done ? ' done' : ''}`, [h('i', '', { html: icon }), h('span', '', label)]);
  }

  function paintCells(grid = viewBox.querySelector('.ag-grid')) {
    if (!grid) return;
    for (const cell of grid.children) {
      const iso = cell.dataset.iso;
      const d = st.days[iso];
      cell.classList.toggle('sel', iso === st.sel);
      cell.classList.toggle('marcado', !!d?.mark);
      if (d?.mark) cell.style.setProperty('--mark', V.MARK_COLORS[d.mark]);
      else cell.style.removeProperty('--mark');
      const items = d?.items || [];
      const shown = items.length > 3 ? items.slice(0, 2) : items;
      const chips = shown.map(chip);
      if (items.length > shown.length) chips.push(h('div', 'ag-more', `+${items.length - shown.length} mais`));
      cell.querySelector('.ag-chips').replaceChildren(...chips);
    }
  }

  // ---------- ano ----------
  function yearView() {
    const wrap = h('div', 'ag-yearview');
    const now = new Date();
    for (let m = 0; m < 12; m++) {
      const g = h('div', 'ag-ym-grid', ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((l) => h('i', '', l)));
      for (const c of V.monthCells(st.year, m)) {
        const sp = h('span', c.inMonth ? '' : 'out', c.inMonth ? String(c.day) : '');
        const d = c.inMonth ? st.yearDays[c.iso] : null;
        if (c.inMonth && c.iso === today) sp.classList.add('hoje');
        if (c.inMonth && c.iso === st.sel) sp.classList.add('sel');
        if (d?.items.length) sp.classList.add('tem');
        if (d?.mark) {
          sp.classList.add('marcado');
          sp.style.setProperty('--mark', V.MARK_COLORS[d.mark]);
        }
        g.append(sp);
      }
      const b = h('button', 'ag-ym', [h('div', 'ag-ym-name', V.MONTHS[m]), g]);
      if (st.year === now.getFullYear() && m === now.getMonth()) b.classList.add('atual');
      b.addEventListener('click', () => toMonthView(m, b));
      wrap.append(b);
    }
    return wrap;
  }

  // ---------- troca de visão (com animação) ----------
  // how: 'slide' (mês ou ano vizinho, dir = -1 ou 1), 'out' (mês -> ano), 'in' (ano -> mês).
  function swapView(next, how, dir = 0, origin = null) {
    const old = viewBox.firstElementChild;
    if (old) {
      old.classList.add('ag-leaving');
      const leave = {
        slide: [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${-70 * dir}px)` }],
        out: [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.86)' }],
        in: [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(1.1)' }],
      }[how];
      play(old, leave, { duration: 240, easing: EASE.soft, fill: 'forwards' }).finished.then(() => old.remove(), () => old.remove());
    }
    if (origin) next.style.transformOrigin = origin;
    viewBox.append(next);
    const enter = {
      slide: [{ opacity: 0, transform: `translateX(${90 * dir}px)` }, { opacity: 1, transform: 'none' }],
      out: [{ opacity: 0, transform: 'scale(1.08)' }, { opacity: 1, transform: 'none' }],
      in: [{ opacity: 0, transform: 'scale(.3)' }, { opacity: 1, transform: 'none' }],
    }[how];
    play(next, enter, { duration: how === 'in' ? 620 : 480, delay: old ? 50 : 0, easing: EASE.out });
    if (how === 'out') {
      next.querySelectorAll('.ag-ym').forEach((el, i) => play(el, [{ opacity: 0, transform: 'translateY(18px)' }, { opacity: 1, transform: 'none' }], {
        duration: 520, delay: 80 + i * 28, easing: EASE.out,
      }));
    }
  }

  function setText(el, text, dir) {
    if (el.textContent === text) return;
    el.textContent = text;
    if (dir) play(el, [{ opacity: 0, transform: `translateY(${18 * dir}px)` }, { opacity: 1, transform: 'none' }], { duration: 420, easing: EASE.out });
  }

  function updateHead(dir = 0) {
    head.classList.toggle('ano', st.view === 'year');
    setText(monthBtn, V.MONTHS[st.month0], dir);
    setText(yearBtn, String(st.year), dir);
    prevBtn.title = st.view === 'year' ? 'Ano anterior (Page Up)' : 'Mês anterior (Page Up)';
    nextBtn.title = st.view === 'year' ? 'Próximo ano (Page Down)' : 'Próximo mês (Page Down)';
  }

  async function goMonth(year, month0, dir) {
    st.year = year;
    st.month0 = month0;
    await loadMonth();
    swapView(monthView(), 'slide', dir);
    updateHead(dir);
    renderDay(null, dir);
  }

  function shiftMonth(delta) {
    const { year, month0 } = V.shiftMonth(st.year, st.month0, delta);
    const now = new Date();
    st.sel = year === now.getFullYear() && month0 === now.getMonth() ? today : V.sameDayIn(st.sel, year, month0);
    return goMonth(year, month0, Math.sign(delta));
  }

  async function shiftYear(delta) {
    st.year += delta;
    await loadYear();
    swapView(yearView(), 'slide', delta);
    updateHead(delta);
  }

  async function toYearView() {
    if (st.view === 'year') return;
    st.view = 'year';
    await loadYear();
    swapView(yearView(), 'out');
    updateHead();
  }

  async function toMonthView(m, from) {
    const now = new Date();
    st.view = 'month';
    st.month0 = m;
    st.sel = st.year === now.getFullYear() && m === now.getMonth() ? today : V.sameDayIn(st.sel, st.year, m);
    await loadMonth();
    let origin = null;
    if (from) {
      const a = from.getBoundingClientRect();
      const b = viewBox.getBoundingClientRect();
      const s = spec.stage.scale;
      origin = `${(a.left + a.width / 2 - b.left) / s}px ${(a.top + a.height / 2 - b.top) / s}px`;
    }
    swapView(monthView(), 'in', 0, origin);
    updateHead();
    renderDay();
  }

  async function select(iso) {
    const d = V.dateOf(iso);
    const dir = iso > st.sel ? 1 : iso < st.sel ? -1 : 0;
    if (d.getFullYear() !== st.year || d.getMonth() !== st.month0) {
      st.sel = iso;
      await goMonth(d.getFullYear(), d.getMonth(), dir || 1);
      return;
    }
    if (iso === st.sel) return;
    st.sel = iso;
    paintCells();
    renderDay(null, dir);
  }

  function goToday() {
    if (st.view === 'year') {
      st.year = V.dateOf(today).getFullYear();
      return toMonthView(V.dateOf(today).getMonth(), viewBox.querySelector('.ag-ym.atual'));
    }
    return select(today);
  }

  // ---------- dia escolhido ----------
  function renderDay(newId = null, dir = 0) {
    const { weekday, date } = V.dayTitle(st.sel);
    dayNum.textContent = String(V.dateOf(st.sel).getDate());
    dayWeek.textContent = weekday;
    dayDate.textContent = date;
    const rel = V.relativeDay(st.sel, today);
    dayRel.textContent = rel;
    dayRel.hidden = !rel;
    dayRel.classList.toggle('hoje', rel === 'Hoje');
    paintMarks();
    list.replaceChildren(...sections(st.days[st.sel]?.items || [], newId));
    updateComposer();
    if (dir) {
      play(dayHead, [{ opacity: 0, transform: `translateY(${12 * dir}px)` }, { opacity: 1, transform: 'none' }], { duration: 380, easing: EASE.out });
      list.querySelectorAll('.ag-sec-title, .ag-item, .ag-empty').forEach((el, i) => play(el, [
        { opacity: 0, transform: 'translateX(18px)' }, { opacity: 1, transform: 'none' },
      ], { duration: 420, delay: 30 + i * 32, easing: EASE.out }));
    }
  }

  function paintMarks() {
    const mark = st.days[st.sel]?.mark || '';
    for (const b of swatches) b.classList.toggle('on', b.dataset.c === mark);
  }

  function sections(items, newId) {
    if (!items.length) {
      return [h('div', 'ag-empty', [
        h('div', 'ag-empty-ico', { html: ICON.vazio }),
        h('p', '', 'Nada marcado para este dia.'),
        h('p', 'ag-soft', 'Escreva abaixo uma tarefa, um lembrete ou uma nota.'),
      ])];
    }
    const out = [];
    for (const kind of ['lembrete', 'tarefa', 'nota']) {
      const its = items.filter((i) => i.kind === kind);
      if (!its.length) continue;
      const sec = h('div', 'ag-sec', [h('div', 'ag-sec-title', [h('span', '', TITLE[kind]), h('span', 'ag-count', String(its.length))])]);
      for (const it of its) sec.append(itemRow(it, it.id === newId));
      out.push(sec);
    }
    return out;
  }

  function itemRow(it, isNew) {
    const row = h('div', `ag-item k-${it.kind}${it.done ? ' done' : ''}`);
    if (it.kind === 'tarefa') {
      const check = h('button', 'ag-check', { html: it.done ? ICON.feita : ICON.tarefa }, { title: it.done ? 'Desmarcar' : 'Marcar como feita' });
      check.addEventListener('click', () => toggleDone(it, row, check));
      row.append(check);
    } else {
      row.append(h('span', 'ag-ico', { html: ICON[it.kind] }));
    }
    const text = h('div', 'ag-text', it.text);
    editable(text, it);
    const body = h('div', 'ag-body', [text]);
    if (it.kind !== 'nota') {
      const meta = h('div', 'ag-meta');
      if (it.kind === 'lembrete' || it.time) meta.append(timeChip(it));
      meta.append(repeatChip(it));
      body.append(meta);
    }
    const del = h('button', 'ag-del', { html: ICON.trash }, { title: it.repeat !== 'nao' ? 'Apagar (todas as repetições)' : 'Apagar' });
    del.addEventListener('click', () => removeItem(it, row));
    row.append(body, del);
    if (isNew) {
      play(row, [
        { opacity: 0, transform: 'translateY(-10px) scale(.97)', backgroundColor: 'var(--accent-soft)' },
        { opacity: 1, transform: 'none', backgroundColor: 'var(--accent-soft)', offset: 0.4 },
        { opacity: 1, transform: 'none' },
      ], { duration: 1100, easing: EASE.out });
    }
    return row;
  }

  function editable(el, it) {
    el.contentEditable = 'plaintext-only';
    el.spellcheck = false;
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (it.kind !== 'nota' || !e.shiftKey)) {
        e.preventDefault();
        el.blur();
      } else if (e.key === 'Escape') {
        e.stopPropagation();
        el.textContent = it.text;
        el.blur();
      }
    });
    el.addEventListener('blur', async () => {
      const v = el.innerText.trim();
      if (!v || v === it.text) {
        el.textContent = it.text;
        return;
      }
      const r = await act({ type: 'edit', id: it.id, text: v }, { quiet: true });
      if (r.ok) it.text = v;
      else el.textContent = it.text;
    });
  }

  function timeChip(it) {
    const t = h('input', 'ag-chiptime', '', { type: 'time', value: it.time, title: 'Mudar a hora' });
    const commit = async () => {
      if (t.value === it.time) return;
      const r = await act({ type: 'edit', id: it.id, time: t.value }, { quiet: true });
      if (r.ok) it.time = t.value;
      else t.value = it.time;
    };
    t.addEventListener('blur', commit);
    t.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') t.blur();
      if (e.key === 'Escape') { e.stopPropagation(); t.value = it.time; t.blur(); }
    });
    return t;
  }

  function repeatChip(it) {
    const b = h('button', `ag-chiprep${it.repeat === 'nao' ? ' off' : ''}`, { html: `${ICON.repeat}<span>${V.REPEAT_LABELS[it.repeat]}</span>` }, { title: 'Repetir: clique para trocar' });
    b.addEventListener('click', async () => {
      const next = V.nextRepeat(it.repeat);
      const r = await act({ type: 'edit', id: it.id, repeat: next }, { quiet: true });
      if (!r.ok) return;
      it.repeat = next;
      b.classList.toggle('off', next === 'nao');
      b.querySelector('span').textContent = V.REPEAT_LABELS[next];
      play(b, [{ transform: 'scale(.85)' }, { transform: 'none' }], { duration: 380, easing: EASE.back });
    });
    return b;
  }

  async function toggleDone(it, row, check) {
    const r = await act({ type: 'toggle', id: it.id, date: st.sel }, { quiet: true });
    if (!r.ok) return;
    it.done = !it.done;
    row.classList.toggle('done', it.done);
    check.innerHTML = it.done ? ICON.feita : ICON.tarefa;
    check.title = it.done ? 'Desmarcar' : 'Marcar como feita';
    play(check, [{ transform: 'scale(.6)' }, { transform: 'scale(1.18)', offset: 0.55 }, { transform: 'none' }], { duration: 420, easing: EASE.out });
  }

  async function removeItem(it, row) {
    const r = await act({ type: 'remove', id: it.id }, { quiet: true });
    if (!r.ok) return;
    const hgt = row.offsetHeight;
    await play(row, [
      { opacity: 1, transform: 'none', height: `${hgt}px` },
      { opacity: 0, transform: 'translateX(40px)', height: `${hgt}px`, offset: 0.55 },
      { opacity: 0, transform: 'translateX(40px)', height: '0px', paddingTop: '0px', paddingBottom: '0px', marginTop: '0px' },
    ], { duration: 420, easing: EASE.soft, fill: 'forwards' }).finished.catch(() => {});
    renderDay();
  }

  async function setMark(color) {
    const r = await act({ type: 'mark', date: st.sel, color }, { quiet: true });
    if (!r.ok) return;
    paintMarks();
    const b = swatches.find((x) => x.dataset.c === (color || ''));
    if (b) play(b, [{ transform: 'scale(.7)' }, { transform: 'none' }], { duration: 420, easing: EASE.back });
    const cell = viewBox.querySelector(`.ag-cell[data-iso="${st.sel}"]`);
    if (cell) play(cell, [{ transform: 'scale(.94)' }, { transform: 'none' }], { duration: 460, easing: EASE.back });
  }

  // Grava uma mudança e redesenha o mês. quiet: a lista do dia já foi atualizada no lugar.
  async function act(op, { quiet = false, newItem = false } = {}) {
    let r;
    try {
      r = await api.agendaUpdate(op);
    } catch (e) {
      r = { ok: false, error: e.message };
    }
    if (!r?.ok) {
      showError(r?.error || 'Não deu certo');
      return r || { ok: false };
    }
    await loadMonth();
    paintCells();
    if (!quiet) renderDay(newItem ? r.id : null);
    return r;
  }

  // ---------- escrever ----------
  function setKind(k) {
    st.kind = k;
    if (k === 'lembrete' && !timeIn.value) timeIn.value = V.suggestedTime(st.sel);
    updateComposer();
    input.focus();
  }

  function updateComposer() {
    for (const b of kindBtns) b.classList.toggle('on', b.dataset.k === st.kind);
    input.placeholder = PLACEHOLDER[st.kind](V.shortDate(st.sel));
    timeBox.hidden = st.kind === 'nota';
    repeatBtn.innerHTML = `${ICON.repeat}<span>${V.REPEAT_LABELS[st.repeat]}</span>`;
    repeatBtn.classList.toggle('on', st.repeat !== 'nao');
    composer.dataset.kind = st.kind;
  }

  function autoGrow() {
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, 120)}px`;
  }

  let errTimer = null;
  function showError(msg) {
    errBox.textContent = msg;
    errBox.classList.add('on');
    play(composer, [
      { transform: 'translateX(0)' }, { transform: 'translateX(-8px)' }, { transform: 'translateX(7px)' },
      { transform: 'translateX(-4px)' }, { transform: 'translateX(0)' },
    ], { duration: 360, easing: 'linear' });
    clearTimeout(errTimer);
    errTimer = setTimeout(() => errBox.classList.remove('on'), 3200);
  }

  async function submit() {
    const text = input.value.trim();
    if (!text) {
      showError(`Escreva ${st.kind === 'nota' ? 'a nota' : st.kind === 'tarefa' ? 'a tarefa' : 'o lembrete'} primeiro`);
      input.focus();
      return;
    }
    const r = await act({
      type: 'add', kind: st.kind, date: st.sel, text, time: st.kind === 'nota' ? '' : timeIn.value, repeat: st.repeat,
    }, { newItem: true });
    if (!r.ok) return;
    input.value = '';
    autoGrow();
    if (st.kind !== 'lembrete') timeIn.value = '';
    st.repeat = 'nao';
    updateComposer();
    const cell = viewBox.querySelector(`.ag-cell[data-iso="${st.sel}"] .ag-chips`);
    if (cell) play(cell, [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: EASE.out });
  }

  composer.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
  input.addEventListener('input', autoGrow);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    } else if (e.key === 'Escape') {
      // Com algo escrito, o Esc só sai do campo (o texto fica); com o campo vazio, fecha a agenda.
      e.stopPropagation();
      input.blur();
      if (!input.value.trim()) close();
    }
  });
  repeatBtn.addEventListener('click', () => {
    st.repeat = V.nextRepeat(st.repeat);
    updateComposer();
    play(repeatBtn, [{ transform: 'scale(.88)' }, { transform: 'none' }], { duration: 360, easing: EASE.back });
  });

  // ---------- navegação ----------
  prevBtn.addEventListener('click', () => (st.view === 'year' ? shiftYear(-1) : shiftMonth(-1)));
  nextBtn.addEventListener('click', () => (st.view === 'year' ? shiftYear(1) : shiftMonth(1)));
  todayBtn.addEventListener('click', goToday);
  monthBtn.addEventListener('click', toYearView);
  yearBtn.addEventListener('click', toYearView);
  // Rodinha do mouse sobre o calendário passa os meses (ou os anos).
  viewBox.addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaY) < 8 || performance.now() - st.wheelAt < 420) return;
    st.wheelAt = performance.now();
    const d = Math.sign(e.deltaY);
    if (st.view === 'year') shiftYear(d);
    else shiftMonth(d);
  }, { passive: true });

  doc.addEventListener('keydown', (e) => {
    if (st.closing || !st.opened) return;
    const t = e.target;
    const typing = t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName);
    if (e.key === 'Escape') {
      e.preventDefault();
      if (typing) t.blur();
      else if (st.view === 'year') toMonthView(st.month0, viewBox.querySelectorAll('.ag-ym')[st.month0]);
      else close();
      return;
    }
    if (typing) return;
    const moves = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (e.key in moves && st.view === 'month') {
      e.preventDefault();
      select(V.addDays(st.sel, moves[e.key]));
    } else if (e.key === 'PageUp' || e.key === 'PageDown') {
      e.preventDefault();
      const d = e.key === 'PageUp' ? -1 : 1;
      if (st.view === 'year') shiftYear(d);
      else shiftMonth(e.shiftKey ? 12 * d : d);
    } else if (e.key === 'Home') {
      e.preventDefault();
      goToday();
    } else if (e.key === 'Enter' && t.tagName !== 'BUTTON' && st.view === 'month') {
      e.preventDefault();
      input.focus();
    }
  });

  closeBtn.addEventListener('click', () => close());
  dim.addEventListener('click', () => close());
  // Clicou em outra janela (ou na barra de tarefas): a agenda fecha, como um menu.
  win.addEventListener('focus', () => { st.hadFocus = true; });
  win.addEventListener('blur', () => setTimeout(() => {
    if (st.hadFocus && !doc.hasFocus()) close();
  }, 120));

  // ---------- abrir e fechar ----------
  // As cópias do painel e do calendário assumem o lugar dos originais (que somem) e devolvem no fim.
  // Espera a janela da agenda pintar duas vezes, para a cópia já estar na tela quando o original sumir.
  const hideReal = (on) => {
    for (const w of realCards?.() || []) if (!w.closed) w.document?.body?.classList.toggle('agenda-aberta', on);
  };
  const painted = () => new Promise((r) => win.requestAnimationFrame(() => win.requestAnimationFrame(r)));

  function entrance(base, anims) {
    const add = (el, kf, o) => anims.push(play(el, kf, { ...o, delay: base + (o.delay || 0) }));
    [...head.children].forEach((el, i) => add(el, [{ opacity: 0, transform: 'translateY(20px)' }, { opacity: 1, transform: 'none' }], { duration: 620, delay: i * 70, easing: EASE.out }));
    viewBox.querySelectorAll('.ag-weekdays span').forEach((el, i) => add(el, [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 480, delay: 60 + i * 24, easing: EASE.out }));
    viewBox.querySelectorAll('.ag-cell').forEach((el, i) => {
      const r = Math.floor(i / 7);
      const c = i % 7;
      add(el, [{ opacity: 0, transform: 'translateY(16px) scale(.92)' }, { opacity: 1, transform: 'none' }], { duration: 640, delay: 110 + (r + c) * 18, easing: EASE.out });
    });
    add(big.querySelector('.ag-sep'), [{ opacity: 0, transform: 'scaleY(0)' }, { opacity: 1, transform: 'none' }], { duration: 700, delay: 120, easing: EASE.out });
    [...right.children].forEach((el, i) => add(el, [{ opacity: 0, transform: 'translateX(36px)' }, { opacity: 1, transform: 'none' }], { duration: 640, delay: 170 + i * 60, easing: EASE.out }));
    add(closeBtn, [{ opacity: 0, transform: 'scale(.4) rotate(-90deg)' }, { opacity: 1, transform: 'none' }], { duration: 620, delay: 300, easing: EASE.back });
  }

  async function animateOpen() {
    Object.assign(panel.style, box(to.panel));
    Object.assign(card.style, box(to.card));
    Object.assign(big.style, box(to.card));
    Object.assign(mini.style, box(fromCard));
    const anims = [];
    const add = (el, kf, o) => anims.push(play(el, kf, o));
    add(dim, [{ opacity: 0 }, { opacity: 1 }], { duration: 620, easing: EASE.soft });
    // Painel e calendário de verdade na tela: as cópias começam iguais a eles. Sem eles, surgem do meio.
    if (!hasPanel) add(panel, [{ opacity: 0 }, { opacity: 1 }], { duration: 480, easing: EASE.soft });
    add(panel, [box(fromPanel), box(to.panel)], { duration: 980, delay: 50, easing: EASE.out });
    if (!hasCard) add(card, [{ opacity: 0 }, { opacity: 1 }], { duration: 360, easing: EASE.soft });
    add(card, [box(fromCard), box(to.card)], { duration: 1000, delay: 110, easing: EASE.out });
    if (hasCard) {
      add(mini, [
        { opacity: 1, transform: 'none', filter: 'blur(0px)' },
        { opacity: 0, transform: 'scale(1.08)', filter: 'blur(10px)' },
      ], { duration: 320, delay: 120, easing: EASE.soft, fill: 'both' });
    } else {
      mini.style.visibility = 'hidden';
    }
    entrance(400, anims);
    painted().then(() => hideReal(true));
    await Promise.all(anims.map((a) => a.finished.catch(() => {})));
  }

  async function animateClose() {
    const anims = [];
    const add = (el, kf, o) => anims.push(play(el, kf, { fill: 'forwards', ...o }));
    // Se ainda houver algo entrando, para no lugar antes de começar a fechar.
    big.getAnimations({ subtree: true }).forEach((a) => a.finish());
    add(big, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.97)' }], { duration: 220, easing: EASE.soft });
    add(card, [box(to.card), box(fromCard)], { duration: 640, delay: 100, easing: EASE.inOut });
    add(panel, [box(to.panel), box(fromPanel)], { duration: 680, delay: 70, easing: EASE.inOut });
    if (hasCard) {
      mini.replaceChildren(...buildMini(doc, new Date(), await loadMini()));
      mini.getAnimations().forEach((a) => a.cancel());
      add(mini, [{ opacity: 0, transform: 'scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: 520, easing: EASE.out, fill: 'both' });
    } else {
      add(card, [{ opacity: 1 }, { opacity: 0 }], { duration: 320, delay: 420, easing: EASE.soft });
    }
    add(dim, [{ opacity: 1 }, { opacity: 0 }], { duration: 460, delay: 380, easing: EASE.soft });
    if (!hasPanel) add(panel, [{ opacity: 1 }, { opacity: 0 }], { duration: 460, delay: 380, easing: EASE.soft });
    await Promise.all(anims.map((a) => a.finished.catch(() => {})));
    // As cópias estão de novo no lugar dos originais: eles voltam e a janela da agenda fecha por cima.
    hideReal(false);
    await wait(60);
  }

  async function close() {
    if (st.closing) return;
    if (!st.opened) {
      st.wantClose = true;
      return;
    }
    st.closing = true;
    doc.activeElement?.blur?.(); // grava um texto que estava sendo editado
    try {
      await animateClose();
    } finally {
      hideReal(false);
      win.close();
      for (let i = 0; i < 50 && !win.closed; i++) await wait(20);
      onClosed();
    }
  }

  // ---------- começo ----------
  await loadMonth();
  mini.replaceChildren(...buildMini(doc, new Date(), await loadMini()));
  viewBox.append(monthView());
  updateHead();
  renderDay();
  try {
    await animateOpen();
  } finally {
    st.opened = true;
  }
  if (st.wantClose) close();

  return {
    reveal(iso) {
      if (st.closing) return;
      win.focus();
      if (ISO.test(iso || '') && st.opened) {
        if (st.view === 'year') {
          st.view = 'month';
          st.sel = iso;
          const d = V.dateOf(iso);
          st.year = d.getFullYear();
          goMonth(d.getFullYear(), d.getMonth(), 1);
        } else {
          select(iso);
        }
      }
    },
  };
}
