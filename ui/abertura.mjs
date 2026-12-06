// Abertura do editor: um enxame de cursores, nas cores do tema, desenha os painéis da janela e
// digita os títulos; depois a interface de verdade aparece por baixo e eles se espalham.
// A ideia vem do Swarm (Joel Califa) e do Swarm Rebuild (Dhvanil Patel); o código é todo nosso,
// porque nenhum dos dois tem licença. Canvas 2D, uns 30 cursores, ~2,5 s e o laço para sozinho.
// Clique, tecla ou "reduzir animações" do Windows pulam a abertura.

const N = 28;
const MAX_ALVOS = 26;
const ESPERA_MAX = 1500; // ms esperando o editor carregar antes de começar a montar
const MONTAR_MAX = 2000; // ms de montagem; o que não terminou some junto
const REVELAR = 550; // ms da interface aparecendo e do enxame indo embora

// Peças da janela que o enxame monta: caixas (contorno) e textos (digitados).
const PECAS = [
  ['.brand', 'texto'],
  ['.sidebar', 'caixa'],
  ['.sidebar-head h2', 'texto'],
  ['#themeList > li', 'caixa', 5],
  ['#profileChip', 'caixa'],
  ['.preview', 'caixa'],
  ['#preview > .pv', 'caixa', 6],
  ['#tabs > button', 'texto', 6],
  ['.tab.on label', 'caixa', 4],
  ['.actions .btn', 'caixa', 3],
];

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);

// Divide as peças entre os cursores e marca quando cada uma começa (ms após o início da montagem).
// Pura, para dar para testar: alvos = [{ x, y, w, h, texto? }].
export function planejar(alvos, n = N) {
  const ordem = [...alvos].sort((a, b) => a.y - b.y || a.x - b.x); // de cima para baixo, como quem monta
  const passo = ordem.length > 1 ? Math.min(60, 900 / (ordem.length - 1)) : 0;
  return ordem.map((alvo, i) => {
    const ir = 240;
    const arrastar = Math.round(Math.min(380, 180 + (alvo.w + alvo.h) * 0.25));
    const digitar = alvo.texto ? Math.min(alvo.texto.length, 14) * 32 : 0;
    return { alvo, cursor: i % n, inicio: Math.round(i * passo), ir, arrastar, digitar, fim: Math.round(i * passo) + ir + arrastar + digitar };
  });
}

function medir(doc) {
  const vw = doc.documentElement.clientWidth;
  const vh = doc.documentElement.clientHeight;
  const alvos = [];
  for (const [sel, tipo, max = 1] of PECAS) {
    for (const el of [...doc.querySelectorAll(sel)].slice(0, max)) {
      const r = el.getBoundingClientRect();
      if (r.width < 6 || r.height < 6 || r.bottom < 0 || r.right < 0 || r.top > vh || r.left > vw) continue;
      const alvo = { x: r.left, y: r.top, w: r.width, h: r.height, raio: parseFloat(getComputedStyle(el).borderTopLeftRadius) || 6 };
      if (tipo === 'texto') {
        const cs = getComputedStyle(el);
        const bruto = el.textContent.trim();
        const texto = cs.textTransform === 'uppercase' ? bruto.toUpperCase() : bruto;
        if (!texto) continue;
        const faixa = doc.createRange();
        faixa.selectNodeContents(el);
        const t = faixa.getBoundingClientRect();
        Object.assign(alvo, { texto, espaco: cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing, tw: t.width, tx: t.left, ty: t.top + t.height / 2, fonte: `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}` });
      }
      alvos.push(alvo);
      if (alvos.length >= MAX_ALVOS) return alvos;
    }
  }
  return alvos;
}

function cores(doc) {
  const cs = getComputedStyle(doc.documentElement);
  const accent = cs.getPropertyValue('--accent').trim() || '#8b7cf6';
  // As mesmas do logo do Vitral (shared/base.css, .logo), com o destaque do tema na frente.
  return [accent, '#5ec8f2', '#f2a7c8', `color-mix(in srgb, ${accent} 60%, #fff)`, accent, '#5ec8f2'];
}

function seta(g, x, y, cor) {
  g.save();
  g.translate(x, y);
  g.beginPath();
  g.moveTo(0, 0); g.lineTo(0, 15); g.lineTo(4, 11.4); g.lineTo(6.6, 17); g.lineTo(9, 16); g.lineTo(6.5, 10.4); g.lineTo(11.4, 10.4);
  g.closePath();
  g.fillStyle = cor;
  g.fill();
  g.lineWidth = 1.2;
  g.strokeStyle = 'rgba(255,255,255,.9)';
  g.stroke();
  g.restore();
}

function retangulo(g, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath();
  g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h);
}

// pronto: promessa que resolve quando o editor terminou de carregar (as peças já têm tamanho e cor).
export function abrir({ pronto = Promise.resolve(), doc = document, win = window } = {}) {
  const corpo = doc.body;
  const fim = () => corpo.classList.remove('abrindo');
  if (win.matchMedia?.('(prefers-reduced-motion: reduce)').matches || doc.hidden) return fim();

  const tela = doc.createElement('canvas');
  tela.className = 'abertura';
  tela.setAttribute('aria-hidden', 'true');
  corpo.append(tela);
  const g = tela.getContext('2d');
  const dpr = Math.min(win.devicePixelRatio || 1, 1.5); // a Iris Xe agradece
  let W = 0, H = 0;
  const ajustar = () => {
    W = doc.documentElement.clientWidth; H = doc.documentElement.clientHeight;
    tela.width = Math.round(W * dpr); tela.height = Math.round(H * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  ajustar();

  const logo = doc.querySelector('.brand .logo')?.getBoundingClientRect();
  const centro = logo ? { x: logo.left + logo.width / 2, y: logo.top + logo.height / 2 } : { x: 40, y: 22 };
  let paleta = cores(doc);
  const enxame = Array.from({ length: N }, (_, i) => {
    const a = (i / N) * Math.PI * 2;
    const d = Math.hypot(W, H) * (0.5 + Math.random() * 0.12);
    return { x: W / 2 + Math.cos(a) * d, y: H / 2 + Math.sin(a) * d, vx: 0, vy: 0, fase: a, tarefa: null };
  });

  let fase = 'reunir', t0 = performance.now(), tMontar = 0, tRevelar = 0, plano = [], raf = 0, mouse = null;

  const montar = () => {
    if (fase !== 'reunir') return;
    paleta = cores(doc);
    plano = planejar(medir(doc));
    fase = 'montar';
    tMontar = performance.now();
  };
  const revelar = () => {
    if (fase === 'revelar') return;
    fase = 'revelar';
    tRevelar = performance.now();
    fim(); // a interface aparece (transição no style.css) enquanto o desenho some
    for (const c of enxame) {
      const a = Math.atan2(c.y - H / 2, c.x - W / 2) + (Math.random() - 0.5) * 0.8;
      c.vx = Math.cos(a) * (6 + Math.random() * 6); c.vy = Math.sin(a) * (6 + Math.random() * 6);
    }
  };
  const encerrar = () => {
    cancelAnimationFrame(raf);
    tela.remove();
    for (const [ev, fn] of ouvintes) win.removeEventListener(ev, fn, true);
    fim();
  };
  const pular = () => { revelar(); tRevelar -= REVELAR * 0.6; };
  const ouvintes = [['pointerdown', pular], ['keydown', pular], ['resize', () => { ajustar(); if (fase === 'montar') pular(); }],
    ['pointermove', (e) => { mouse = { x: e.clientX, y: e.clientY }; }]];
  for (const [ev, fn] of ouvintes) win.addEventListener(ev, fn, true);

  const minimo = new Promise((r) => setTimeout(r, 350));
  Promise.race([Promise.all([Promise.resolve(pronto).catch(() => {}), minimo]), new Promise((r) => setTimeout(r, ESPERA_MAX))]).then(montar);

  function quadro(agora) {
    const dt = Math.min(2, (agora - (quadro.ant || agora)) / 16.7);
    quadro.ant = agora;
    g.clearRect(0, 0, W, H);
    const tm = fase === 'reunir' ? 0 : (fase === 'montar' ? agora : tRevelar) - tMontar;
    const sumir = fase === 'revelar' ? clamp01((agora - tRevelar) / REVELAR) : 0;

    // Peças: contorno crescendo atrás do cursor, depois o texto sendo digitado.
    let pendentes = 0;
    g.globalAlpha = 1 - sumir;
    for (const p of plano) {
      const { alvo: a } = p;
      const c = enxame[p.cursor];
      const cor = paleta[p.cursor % paleta.length];
      const t = tm - p.inicio;
      if (t < p.fim - p.inicio) pendentes++;
      if (t < p.ir) continue;
      const k = ease(clamp01((t - p.ir) / p.arrastar));
      if (p.alvo.texto) {
        const n = Math.floor(clamp01((t - p.ir - p.arrastar) / p.digitar) * Math.min(a.texto.length, 14));
        const shown = a.texto.length > 14 && n >= 14 ? a.texto : a.texto.slice(0, n);
        g.fillStyle = cor;
        g.globalAlpha = (1 - sumir) * 0.16 * k;
        retangulo(g, a.x, a.y, a.w * k, a.h, a.raio); g.fill();
        g.globalAlpha = 1 - sumir;
        g.font = a.fonte; g.letterSpacing = a.espaco; g.textBaseline = 'middle'; g.fillStyle = '#ecebf3';
        g.fillText(shown, a.tx, a.ty);
        g.letterSpacing = '0px';
        if (fase === 'montar' && n < Math.min(a.texto.length, 14) && k >= 1) {
          const cx = a.tx + g.measureText(shown).width + 1;
          g.fillStyle = cor; g.fillRect(cx, a.ty - 7, 1.5, 14);
        }
      } else {
        g.strokeStyle = cor; g.lineWidth = 1.5;
        retangulo(g, a.x + 0.75, a.y + 0.75, Math.max(1, a.w * k - 1.5), Math.max(1, a.h * k - 1.5), a.raio);
        g.stroke();
        g.globalAlpha = (1 - sumir) * 0.07; g.fillStyle = cor; g.fill(); g.globalAlpha = 1 - sumir;
        if (k > 0.05 && k < 1 && fase === 'montar') { // etiqueta de tamanho, como num editor de design
          const txt = `${Math.round(a.w * k)} × ${Math.round(a.h * k)}`;
          g.font = '600 10px "Segoe UI", system-ui, sans-serif';
          const lw = g.measureText(txt).width + 10;
          g.fillStyle = cor; retangulo(g, c.x + 14, c.y + 18, lw, 16, 4); g.fill();
          g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.fillText(txt, c.x + 19, c.y + 26);
        }
      }
    }
    g.globalAlpha = 1;

    // Cursores: quem tem peça vai até ela e arrasta; os outros voam juntos, perto do logo ou do mouse.
    const tarefas = new Map();
    if (fase === 'montar') {
      for (const p of plano) {
        const t = tm - p.inicio;
        if (t >= 0 && t < p.fim - p.inicio) tarefas.set(p.cursor, { p, t });
      }
    }
    const foco = fase === 'reunir' ? centro : (mouse || { x: W * 0.58, y: H * 0.45 });
    for (let i = 0; i < N; i++) {
      const c = enxame[i];
      const tf = tarefas.get(i);
      if (tf) {
        const { p, t } = tf, a = p.alvo;
        if (!c.tarefa || c.tarefa !== p) c.tarefa = Object.assign(p, { ox: c.x, oy: c.y });
        let x, y;
        if (t < p.ir) { const k = ease(t / p.ir); x = lerp(p.ox, a.x, k); y = lerp(p.oy, a.y, k); }
        else if (t < p.ir + p.arrastar) { const k = ease((t - p.ir) / p.arrastar); x = a.x + a.w * k; y = a.y + a.h * k; }
        else { x = a.texto ? a.tx + a.tw * clamp01((t - p.ir - p.arrastar) / p.digitar) : a.x + a.w; y = a.texto ? a.ty + 8 : a.y + a.h; }
        c.vx = (x - c.x) / Math.max(dt, 0.5); c.vy = (y - c.y) / Math.max(dt, 0.5);
        c.x = x; c.y = y;
      } else if (fase === 'revelar') {
        c.vx *= 1.04; c.vy *= 1.04; c.x += c.vx * dt; c.y += c.vy * dt;
      } else {
        c.fase += 0.035 * dt;
        const r = fase === 'reunir' ? 26 + (i % 4) * 9 : 46 + (i % 5) * 12;
        const tx = foco.x + Math.cos(c.fase + i) * r, ty = foco.y + Math.sin(c.fase * 1.3 + i) * r * 0.7;
        const mola = fase === 'reunir' ? 0.022 : 0.012;
        c.vx += (tx - c.x) * mola * dt; c.vy += (ty - c.y) * mola * dt;
        for (let j = 0; j < N; j++) { // afastamento: ninguém em cima de ninguém
          if (j === i) continue;
          const dx = c.x - enxame[j].x, dy = c.y - enxame[j].y, d2 = dx * dx + dy * dy;
          if (d2 < 324 && d2 > 0.01) { c.vx += (dx / d2) * 3 * dt; c.vy += (dy / d2) * 3 * dt; }
        }
        const vmax = fase === 'reunir' ? 26 : 14, v = Math.hypot(c.vx, c.vy);
        if (v > vmax) { c.vx *= vmax / v; c.vy *= vmax / v; }
        c.vx *= 0.9; c.vy *= 0.9;
        c.x += c.vx * dt; c.y += c.vy * dt;
      }
      g.globalAlpha = 1 - sumir;
      seta(g, c.x, c.y, paleta[i % paleta.length]);
    }
    g.globalAlpha = 1;

    if (fase === 'montar' && (pendentes === 0 || tm > MONTAR_MAX)) revelar();
    if (fase === 'revelar' && sumir >= 1) return encerrar();
    raf = requestAnimationFrame(quadro);
  }
  raf = requestAnimationFrame(quadro);
}
