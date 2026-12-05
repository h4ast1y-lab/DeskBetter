// Painel do sistema: o que as outras telas (monitores além do principal) mostram no lugar dos widgets.
// Fica no mesmo retângulo do painel de vidro da tela principal, com blocos no estilo do cartão do
// calendário: processador, placa de vídeo, memória, armazenamento e rede. Os dados chegam a cada 2 s
// (ctx.onSystem, src/system.js); a página é montada uma vez e só os números e gráficos mudam.
import { clockText, dateText } from '../lib/time.mjs';
import { rgba } from '../lib/color.mjs';

const NS = 'http://www.w3.org/2000/svg';
const num = (v, d = 0) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const ok = (v) => typeof v === 'number' && Number.isFinite(v);

// ---------- textos (testados) ----------
export function fmtBytes(b) {
  if (!ok(b) || b < 0) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let v = b;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${num(v, v >= 100 || i === 0 ? 0 : 1)} ${units[i]}`;
}

export function fmtRate(bps) {
  if (!ok(bps) || bps < 0) return '—';
  const bits = bps * 8;
  if (bits < 1000) return `${num(bits)} b/s`;
  if (bits < 1e6) return `${num(bits / 1e3, bits < 1e4 ? 1 : 0)} kb/s`;
  if (bits < 1e9) return `${num(bits / 1e6, bits < 1e7 ? 1 : 0)} Mb/s`;
  return `${num(bits / 1e9, 1)} Gb/s`;
}

export function fmtUptime(s) {
  if (!ok(s) || s < 0) return '';
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d) return `${d} d ${h} h`;
  if (h) return `${h} h ${m} min`;
  return `${m} min`;
}

// Caminho de um gráfico de área (viewBox 0 0 w h): os valores vão de 0 a max (ou ao maior deles).
export function sparkPath(values, w, h, max = null) {
  const vals = (values || []).filter(ok);
  if (vals.length < 2) return { line: '', area: '' };
  const top = max ?? Math.max(1, ...vals);
  const step = w / (vals.length - 1);
  const pts = vals.map((v, i) => [i * step, h - (Math.min(v, top) / top) * (h - 2) - 1]);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  return { line, area: `${line} L${w} ${h} L0 ${h} Z` };
}

// ---------- desenho ----------
const ICONS = {
  cpu: '<rect x="7" y="7" width="10" height="10" rx="2"/><path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3"/><rect x="4" y="4" width="16" height="16" rx="3"/>',
  gpu: '<rect x="2" y="6" width="20" height="12" rx="2.5"/><circle cx="9" cy="12" r="3"/><circle cx="16.5" cy="12" r="1.6"/><path d="M5 18v2M19 18v2"/>',
  ram: '<rect x="2" y="7" width="20" height="10" rx="1.5"/><path d="M6 10v4M10 10v4M14 10v4M18 10v4M5 17v2M19 17v2"/>',
  disco: '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  rede: '<path d="M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0"/><circle cx="12" cy="19.5" r="1"/>',
};

export function render(root, theme, ctx) {
  const doc = root.ownerDocument;
  const c = theme.colors;
  const scr = ctx.spec.screen || {};
  // Lugar e tamanho de cada bloco (layout.js, systemBlocks), dentro da área abaixo do título.
  const grid = scr.grid || {};
  const board = scr.board || { x: 36, y: 120, w: 1548, h: 596 };
  root.classList.add('sistema');
  root.style.setProperty('--tile', rgba(c.card, ctx.glassMode === 'acrylic' ? 0.86 : 0.92));
  root.style.setProperty('--tile-line', rgba(c.cardText, 0.08));
  root.style.setProperty('--track', rgba(c.cardText, 0.1));
  root.style.setProperty('--glow', rgba(c.accent, 0.2));

  const h = (tag, cls, text) => {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const svg = (tag, attrs = {}) => {
    const e = doc.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    return e;
  };
  let gid = 0;

  // Topo: nome do computador, sistema, tempo ligado e a hora.
  const top = h('div', 'sis-topo');
  const title = h('div', 'sis-titulo');
  const eyebrow = h('div', 'sis-sobre', 'Desempenho');
  const host = h('div', 'sis-nome', 'Este computador');
  const sub = h('div', 'sis-sub', '');
  title.append(eyebrow, host, sub);
  const clock = h('div', 'sis-relogio');
  const hora = h('div', 'sis-hora');
  const data = h('div', 'sis-data');
  clock.append(hora, data);
  top.append(title, clock);
  ctx.every(1000, () => {
    const now = new Date();
    const t = clockText(now, theme.clock24 !== false);
    const d = dateText(now);
    if (hora.textContent !== t) hora.textContent = t;
    if (data.textContent !== d) data.textContent = d;
  });

  const grade = h('div', 'sis-grade');
  Object.assign(grade.style, { left: `${board.x}px`, top: `${board.y}px`, width: `${board.w}px`, height: `${board.h}px` });
  root.append(top, grade);

  function tile(key, name) {
    const b = h('section', `sis-bloco b-${key}`);
    const r = grid[key];
    Object.assign(b.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
    const head = h('div', 'sis-cab');
    const ico = h('span', 'sis-ico');
    const icoSvg = svg('svg', { viewBox: '0 0 24 24' });
    icoSvg.innerHTML = ICONS[key];
    ico.append(icoSvg);
    const names = h('div', 'sis-nomes');
    const nm = h('div', 'sis-bloco-nome', name);
    const det = h('div', 'sis-bloco-det', '');
    names.append(nm, det);
    head.append(ico, names);
    b.append(head);
    grade.append(b);
    return { el: b, det };
  }

  // Anel de uso com marquinhas em volta.
  function ring(parent, label) {
    const wrap = h('div', 'sis-anel');
    const s = svg('svg', { viewBox: '0 0 160 160' });
    const R = 62;
    const C = 2 * Math.PI * R;
    const id = `g${++gid}`;
    const defs = svg('defs');
    const grad = svg('linearGradient', { id, x1: '0', y1: '0', x2: '1', y2: '1' });
    grad.append(svg('stop', { offset: '0', 'stop-color': rgba(c.accent, 0.65) }), svg('stop', { offset: '1', 'stop-color': c.accent }));
    defs.append(grad);
    const ticks = svg('circle', { cx: 80, cy: 80, r: 75, class: 'sis-marcas', 'stroke-dasharray': `1.2 ${(2 * Math.PI * 75) / 60 - 1.2}` });
    const track = svg('circle', { cx: 80, cy: 80, r: R, class: 'sis-trilho' });
    const arc = svg('circle', { cx: 80, cy: 80, r: R, class: 'sis-arco', stroke: `url(#${id})`, 'stroke-dasharray': `${C} ${C}`, 'stroke-dashoffset': C, transform: 'rotate(-90 80 80)' });
    s.append(defs, ticks, track, arc);
    const mid = h('div', 'sis-anel-meio');
    const val = h('div', 'sis-anel-valor', '—');
    const lab = h('div', 'sis-anel-rotulo', label);
    mid.append(val, lab);
    wrap.append(s, mid);
    parent.append(wrap);
    return (pct) => {
      const p = ok(pct) ? Math.max(0, Math.min(100, pct)) : 0;
      arc.setAttribute('stroke-dashoffset', String(C * (1 - p / 100)));
      val.innerHTML = ok(pct) ? `${Math.round(p)}<small>%</small>` : '—';
    };
  }

  // Lista de dados (rótulo e valor), com barrinha opcional.
  function facts(parent, rows) {
    const list = h('div', 'sis-dados');
    const out = {};
    for (const [key, label, withBar] of rows) {
      const r = h('div', 'sis-dado');
      const l = h('div', 'sis-dado-rotulo', label);
      const v = h('div', 'sis-dado-valor', '—');
      r.append(l, v);
      let bar = null;
      if (withBar) {
        const track = h('div', 'sis-barra');
        bar = h('i');
        track.append(bar);
        r.append(track);
      }
      list.append(r);
      out[key] = (text, pct) => {
        if (v.textContent !== text) v.textContent = text;
        if (bar) bar.style.width = `${ok(pct) ? Math.max(0, Math.min(100, pct)) : 0}%`;
      };
    }
    parent.append(list);
    return out;
  }

  // Gráfico dos últimos 2 minutos. lines: [{ cls }]; devolve update(values[], max).
  function chart(parent, lines) {
    const W = 300;
    const H = 60;
    const s = svg('svg', { class: 'sis-graf', viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none' });
    const id = `a${++gid}`;
    const defs = svg('defs');
    const grad = svg('linearGradient', { id, x1: '0', y1: '0', x2: '0', y2: '1' });
    grad.append(svg('stop', { offset: '0', 'stop-color': rgba(c.accent, 0.38) }), svg('stop', { offset: '1', 'stop-color': rgba(c.accent, 0) }));
    defs.append(grad);
    s.append(defs);
    const paths = lines.map((l, i) => {
      const area = i === 0 ? svg('path', { fill: `url(#${id})`, stroke: 'none' }) : null;
      const line = svg('path', { class: `sis-linha-graf ${l.cls || ''}`, fill: 'none', 'vector-effect': 'non-scaling-stroke' });
      if (area) s.append(area);
      s.append(line);
      return { area, line };
    });
    parent.append(s);
    return (series, max = null) => {
      const top = max ?? Math.max(1, ...series.flat().filter(ok));
      series.forEach((vals, i) => {
        const p = sparkPath(vals, W, H, top);
        paths[i].line.setAttribute('d', p.line);
        if (paths[i].area) paths[i].area.setAttribute('d', p.area);
      });
    };
  }

  // GIF ou vídeo escolhido no editor, rodando sem som, no lugar e tamanho do bloco.
  function mediaTile(url) {
    const b = h('section', 'sis-bloco sis-midia');
    const r = grid.midia;
    Object.assign(b.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
    const video = /\.(mp4|m4v|webm)$/i.test(decodeURIComponent(url));
    const m = h(video ? 'video' : 'img');
    if (video) Object.assign(m, { muted: true, loop: true, autoplay: true, playsInline: true, disablePictureInPicture: true });
    m.src = url;
    m.addEventListener('error', () => { b.classList.add('sem'); b.textContent = 'Não deu para abrir o arquivo da mídia.'; });
    b.append(m);
    grade.append(b);
    if (video) m.play?.().catch(() => {});
  }

  const updates = [];

  if (grid.cpu) {
    const t = tile('cpu', 'Processador');
    const body = h('div', 'sis-corpo');
    t.el.append(body);
    const setRing = ring(body, 'uso');
    const f = facts(body, [['mhz', 'Frequência'], ['threads', 'Núcleos lógicos'], ['procs', 'Processos'], ['temp', 'Temperatura']]);
    const cores = h('div', 'sis-nucleos');
    t.el.append(cores);
    let bars = [];
    updates.push((st) => {
      const cpu = st.cpu;
      t.det.textContent = cpu.model;
      setRing(cpu.pct);
      f.mhz(ok(cpu.mhz) ? `${num(cpu.mhz / 1000, 2)} GHz` : '—');
      f.threads(String(cpu.threads));
      f.procs(ok(cpu.procs) ? num(cpu.procs) : '—');
      f.temp(ok(cpu.temp) ? `${num(cpu.temp)} °C` : '—');
      if (bars.length !== cpu.cores.length) {
        cores.replaceChildren();
        bars = cpu.cores.map(() => { const b = h('span'); b.append(h('i')); cores.append(b); return b.firstChild; });
      }
      cpu.cores.forEach((v, i) => { bars[i].style.height = `${Math.max(3, v)}%`; });
    });
  }

  if (grid.gpu) {
    const t = tile('gpu', 'Placa de vídeo');
    const body = h('div', 'sis-corpo');
    t.el.append(body);
    const setRing = ring(body, 'uso');
    const f = facts(body, [['vram', 'Memória de vídeo', true], ['temp', 'Temperatura']]);
    const draw = chart(t.el, [{}]);
    updates.push((st) => {
      const g = st.gpu;
      t.det.textContent = g.name || 'Não identificada';
      setRing(g.pct);
      // Placa integrada: usa a memória do sistema (compartilhada), sem um total fixo.
      const vp = ok(g.vramUsed) && g.vramTotal && !g.shared ? (g.vramUsed / g.vramTotal) * 100 : null;
      f.vram(ok(g.vramUsed) ? `${fmtBytes(g.vramUsed)}${g.shared ? ' compartilhada' : g.vramTotal ? ` de ${fmtBytes(g.vramTotal)}` : ''}` : '—', vp);
      f.temp(ok(g.temp) ? `${num(g.temp)} °C` : '—');
      draw([st.history.gpu], 100);
    });
  }

  if (grid.ram) {
    const t = tile('ram', 'Memória RAM');
    const body = h('div', 'sis-corpo');
    t.el.append(body);
    const setRing = ring(body, 'em uso');
    const f = facts(body, [['used', 'Em uso'], ['free', 'Disponível'], ['total', 'Total']]);
    const draw = chart(t.el, [{}]);
    updates.push((st) => {
      const r = st.ram;
      t.det.textContent = `${fmtBytes(r.total)} instalados`;
      setRing(r.pct);
      f.used(fmtBytes(r.used));
      f.free(fmtBytes(r.total - r.used));
      f.total(fmtBytes(r.total));
      draw([st.history.ram], 100);
    });
  }

  if (grid.disco) {
    const t = tile('disco', 'Armazenamento');
    const list = h('div', 'sis-discos');
    t.el.append(list);
    let sig = '';
    let rows = {};
    updates.push((st) => {
      const ds = st.drives || [];
      const free = ds.reduce((a, d) => a + d.free, 0);
      t.det.textContent = ds.length ? `${ds.length} ${ds.length === 1 ? 'unidade' : 'unidades'} · ${fmtBytes(free)} livres` : 'Lendo as unidades…';
      const now = ds.map((d) => d.letter).join('');
      if (now !== sig) {
        sig = now;
        rows = {};
        list.replaceChildren();
        list.classList.toggle('muitas', ds.length > 3);
        for (const d of ds) {
          const r = h('div', 'sis-disco');
          const badge = h('div', 'sis-letra', `${d.letter}:`);
          const mid = h('div', 'sis-disco-meio');
          const txt = h('div', 'sis-disco-txt');
          const track = h('div', 'sis-barra grossa');
          const bar = h('i');
          track.append(bar);
          mid.append(txt, track);
          const pct = h('div', 'sis-disco-pct');
          r.append(badge, mid, pct);
          list.append(r);
          rows[d.letter] = { txt, bar, pct };
        }
      }
      for (const d of ds) {
        const r = rows[d.letter];
        const p = d.total ? ((d.total - d.free) / d.total) * 100 : 0;
        r.txt.textContent = `${fmtBytes(d.free)} livres de ${fmtBytes(d.total)}`;
        r.bar.style.width = `${p}%`;
        r.bar.classList.toggle('cheio', p >= 90);
        r.pct.textContent = `${Math.round(p)}%`;
      }
    });
  }

  if (grid.midia && scr.mediaUrl) mediaTile(scr.mediaUrl);

  if (grid.rede) {
    const t = tile('rede', 'Rede');
    const body = h('div', 'sis-rede');
    const down = h('div', 'sis-taxa');
    const up = h('div', 'sis-taxa sobe');
    const mk = (el, arrow, label) => {
      const a = h('span', 'sis-seta', arrow);
      const box = h('div');
      const v = h('div', 'sis-taxa-valor', '—');
      box.append(v, h('div', 'sis-dado-rotulo', label));
      el.append(a, box);
      return v;
    };
    const vDown = mk(down, '↓', 'Recebendo');
    const vUp = mk(up, '↑', 'Enviando');
    body.append(down, up);
    t.el.append(body);
    const draw = chart(t.el, [{}, { cls: 'sobe' }]);
    updates.push((st) => {
      t.det.textContent = 'Todas as conexões';
      vDown.textContent = fmtRate(st.net.rx);
      vUp.textContent = fmtRate(st.net.tx);
      draw([st.history.rx, st.history.tx]);
    });
  }

  if (!grade.childElementCount) grade.append(h('div', 'sis-vazio', 'Nenhum bloco ligado para esta tela.'));

  ctx.onSystem?.((st) => {
    host.textContent = st.host || 'Este computador';
    const up = fmtUptime(st.uptime);
    sub.textContent = [st.os, up && `ligado há ${up}`].filter(Boolean).join(' · ');
    for (const fn of updates) {
      try { fn(st); } catch (e) { console.error(`Painel do sistema: ${e.message}`); }
    }
  });
}
