// Posições dos cartões, desenhadas para uma tela de 1920x1080.
// Em telas maiores tudo é centralizado; em menores (ou com escala > 100%) tudo encolhe.

const REF = { width: 1920, height: 1080 };

const CARDS = {
  Painel: { x: 150, y: 110, w: 1620, h: 750, radius: 38, blur: false, clickThrough: true },
  Lateral: { x: 40, y: 150, w: 76, h: null, radius: 38, blur: true },
  Relogio: { x: 205, y: 140, w: 300, h: 170, radius: 26, blur: true },
  Calendario: { x: 205, y: 330, w: 300, h: 360, radius: 26, blur: true },
  Saudacao: { x: 1440, y: 140, w: 300, h: 120, radius: 26, blur: true },
  Galeria: { x: 1380, y: 270, w: 380, h: 380, radius: 26, blur: true },
  Player: { x: 1390, y: 666, w: 360, h: 92, radius: 24, blur: true },
};

const BOX = { y: 10, width: 300, gap: 12, margin: 16, collapsedHeight: 36, radius: 18 };

const lateralHeight = (links) => 44 + (links + 1) * 62;

function computeLayout(display) {
  const scale = Math.min(1, display.width / REF.width, display.height / REF.height);
  return {
    origin: {
      x: display.x + (display.width - REF.width * scale) / 2,
      y: display.y + (display.height - REF.height * scale) / 2,
    },
    scale,
  };
}

const place = (layout, x, y, w, h) => ({
  x: Math.round(layout.origin.x + x * layout.scale),
  y: Math.round(layout.origin.y + y * layout.scale),
  width: Math.round(w * layout.scale),
  height: Math.round(h * layout.scale),
});

// extra: { w, h } para sobrescrever o tamanho; { links } para a altura da barra lateral.
function cardRect(name, layout, extra = {}) {
  const c = CARDS[name];
  if (!c) throw new Error(`Cartão desconhecido: ${name}`);
  const h = extra.h ?? (name === 'Lateral' ? lateralHeight(extra.links ?? 0) : c.h);
  return place(layout, c.x, c.y, extra.w ?? c.w, h);
}

// Caixas numa linha no topo, alinhadas à direita.
function boxesRow(count, layout) {
  const lastX = REF.width - BOX.margin - BOX.width;
  return Array.from({ length: count }, (_, i) => {
    const r = place(layout, lastX - (count - 1 - i) * (BOX.width + BOX.gap), BOX.y, BOX.width, BOX.collapsedHeight);
    return { x: r.x, y: r.y, width: r.width };
  });
}

// Opções de janela de cada cartão ligado no tema (em pixels de tela, já na escala).
function cardSpecs(widgets, links, layout) {
  const out = {};
  for (const [name, c] of Object.entries(CARDS)) {
    if (!widgets || widgets[name] === false || widgets[name] === undefined) continue;
    out[name] = {
      rect: cardRect(name, layout, { links }),
      radius: c.radius * layout.scale,
      blur: !!c.blur,
      clickThrough: !!c.clickThrough,
    };
  }
  return out;
}

const ICON_PX = { pequeno: 48, medio: 64, grande: 96 };
const BOX_PAD = 10;
const BOX_MAX_HEIGHT = 480;

// Tamanho de cada ícone numa caixa: ícone + 28 px de largura e + 40 px de altura (nome em 2 linhas).
function boxCell(iconSize) {
  const px = ICON_PX[iconSize] || ICON_PX.medio;
  const w = px + 28;
  return { px, w, h: px + 40, cols: Math.max(1, Math.floor((BOX.width - 2 * BOX_PAD) / w)) };
}

// Janela de cada caixa: linha no topo, à direita. Fechada só mostra a barra do título;
// aberta cresce com os itens até 480 px (depois rola).
function boxSpecs(boxes, layout, iconSize) {
  const cell = boxCell(iconSize);
  const row = boxesRow(boxes.length, layout);
  const out = {};
  boxes.forEach((b, i) => {
    const rows = Math.max(1, Math.ceil(b.items.length / cell.cols));
    const h = b.collapsed ? BOX.collapsedHeight
      : Math.min(BOX_MAX_HEIGHT, BOX.collapsedHeight + 2 * BOX_PAD + rows * cell.h);
    out[`caixa:${b.id}`] = {
      rect: { x: row[i].x, y: row[i].y, width: row[i].width, height: Math.round(h * layout.scale) },
      radius: BOX.radius * layout.scale,
      blur: true,
      clickThrough: false,
    };
  });
  return out;
}

module.exports = { REF, CARDS, BOX, computeLayout, cardRect, boxesRow, lateralHeight, cardSpecs, boxCell, boxSpecs };
