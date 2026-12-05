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

// minWidth: com muitas caixas elas ficam mais estreitas, até aqui; depois disso vão para outra linha.
const BOX = { y: 10, width: 300, minWidth: 200, gap: 12, margin: 16, collapsedHeight: 36, radius: 18 };

// A barra lateral cresce com os sites, mas para antes da barra de tarefas (o resto rola).
const LATERAL_MAX_HEIGHT = REF.height - 52 - CARDS.Lateral.y - 18;
const lateralHeight = (links) => Math.min(LATERAL_MAX_HEIGHT, 44 + (links + 1) * 62);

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

// Lugar de cada caixa na tela de referência: uma linha no topo, alinhada à direita. Se não cabem
// todas com 300 px, ficam mais estreitas (até BOX.minWidth); se nem assim, sobram para outra linha.
// ui/boxesView.js repete esta conta para a prévia do editor (o teste compara as duas).
function boxSlots(count) {
  const room = REF.width - 2 * BOX.margin + BOX.gap;
  const fits = (w) => Math.max(1, Math.floor(room / (w + BOX.gap)));
  const width = count <= fits(BOX.width) ? BOX.width : Math.max(BOX.minWidth, Math.floor(room / count) - BOX.gap);
  const perRow = fits(width);
  return Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / perRow);
    const inRow = Math.min(perRow, count - row * perRow);
    const col = i - row * perRow;
    return {
      x: REF.width - BOX.margin - width - (inRow - 1 - col) * (width + BOX.gap),
      y: BOX.y + row * (BOX.collapsedHeight + BOX.gap),
      width,
    };
  });
}

// As mesmas posições, em pixels de tela.
function boxesRow(count, layout) {
  return boxSlots(count).map((s) => {
    const r = place(layout, s.x, s.y, s.width, BOX.collapsedHeight);
    return { x: r.x, y: r.y, width: r.width };
  });
}

// O painel de vidro não tem janela própria: é desenhado no palco (stageSpec), junto com o cartão do
// calendário, para os dois crescerem ali mesmo quando a agenda abre.
const IN_STAGE = new Set(['Painel']);

// Opções de janela de cada cartão ligado no tema (em pixels de tela, já na escala).
function cardSpecs(widgets, links, layout) {
  const out = {};
  for (const [name, c] of Object.entries(CARDS)) {
    if (IN_STAGE.has(name)) continue;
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
// Grade de uma caixa aberta (ui/desktop/card.css, .caixa .grade): borda de 1 px em cima,
// 10 px de espaço em cima e embaixo, 10 px à esquerda e 6 px à direita.
const GRID_BORDER = 1;
const GRID_PAD_Y = 10;
const GRID_PAD_X = 16;
const BOX_MAX_HEIGHT = 480;

// Tamanho de cada ícone numa caixa: ícone + 28 px de largura e + 40 px de altura (nome em 2 linhas).
// cols: quantos cabem por linha numa caixa com essa largura.
function boxCell(iconSize, width = BOX.width) {
  const px = ICON_PX[iconSize] || ICON_PX.medio;
  const w = px + 28;
  return { px, w, h: px + 40, cols: Math.max(1, Math.floor((width - GRID_PAD_X) / w)) };
}

// Janela de cada caixa: linha no topo, à direita. Fechada só mostra a barra do título;
// aberta cresce com os itens até 480 px (depois rola).
function boxSpecs(boxes, layout, iconSize) {
  const slots = boxSlots(boxes.length);
  const out = {};
  boxes.forEach((b, i) => {
    const slot = slots[i];
    const cell = boxCell(iconSize, slot.width);
    const rows = Math.max(1, Math.ceil(b.items.length / cell.cols));
    const h = b.collapsed ? BOX.collapsedHeight
      : Math.min(BOX_MAX_HEIGHT, BOX.collapsedHeight + GRID_BORDER + 2 * GRID_PAD_Y + rows * cell.h);
    out[`caixa:${b.id}`] = {
      rect: place(layout, slot.x, slot.y, slot.width, h),
      radius: BOX.radius * layout.scale,
      blur: true,
      clickThrough: false,
    };
  });
  return out;
}

// Calendário grande (agenda): o painel de vidro cresce e o calendário ocupa quase todo ele. Sobra
// uma margem da tela em volta, escurecida, para o foco ficar no calendário. Fica acima da barra de
// tarefas (52 px) numa tela de 1920x1080.
const AGENDA = {
  panel: { x: 96, y: 58, w: 1728, h: 908, radius: 46 },
  card: { x: 124, y: 86, w: 1672, h: 852, radius: 32 },
};

const refRect = (c) => ({ x: c.x, y: c.y, width: c.w, height: c.h, radius: c.radius });

const on = (widgets, name) => !!widgets && widgets[name] !== false && widgets[name] !== undefined;

// Um cartão em pixels da tela de referência, no lugar exato da janela dele (já arredondada).
function stageRect(name, layout) {
  const r = cardRect(name, layout);
  const k = layout.scale;
  return {
    x: (r.x - layout.origin.x) / k,
    y: (r.y - layout.origin.y) / k,
    width: r.width / k,
    height: r.height / k,
    radius: CARDS[name].radius,
  };
}

// O palco: janela transparente do tamanho da área útil da tela (sem a barra de tarefas), presa à
// área de trabalho e que deixa os cliques passarem. Dentro dela, um palco de 1920x1080 na mesma
// posição e escala dos cartões (offset, em pixels da tela de referência) com o painel de vidro e o
// cartão do calendário (null quando desligados). Quando a agenda abre, a janela vem para a frente e
// os dois crescem até o tamanho de agenda.
function stageSpec(layout, workArea, widgets = null) {
  return {
    rect: { x: workArea.x, y: workArea.y, width: workArea.width, height: workArea.height },
    radius: 0,
    blur: false,
    clickThrough: true,
    stage: true,
    palco: {
      offset: { x: (layout.origin.x - workArea.x) / layout.scale, y: (layout.origin.y - workArea.y) / layout.scale },
      panel: on(widgets, 'Painel') ? stageRect('Painel', layout) : null,
      calendar: on(widgets, 'Calendario') ? stageRect('Calendario', layout) : null,
      agenda: { panel: refRect(AGENDA.panel), card: refRect(AGENDA.card) },
    },
  };
}

// Todas as janelas da área de trabalho, na ordem em que abrem: o acrílico do calendário, o palco
// (que precisa ficar por cima dele) e os outros widgets. widgets: null quando o tema não usa os
// widgets do Vitral (o palco fica, para a agenda abrir pelo aviso de um lembrete).
function desktopCards(widgets, links, layout, workArea) {
  const cards = widgets ? cardSpecs(widgets, links, layout) : {};
  const { Calendario, ...rest } = cards;
  return {
    ...(Calendario ? { Calendario } : {}),
    Palco: stageSpec(layout, workArea, widgets),
    ...rest,
  };
}

module.exports = {
  REF, CARDS, BOX, AGENDA, computeLayout, cardRect, boxSlots, boxesRow, lateralHeight, cardSpecs, boxCell, boxSpecs,
  stageSpec, desktopCards,
};
