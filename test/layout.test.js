const test = require('node:test');
const assert = require('node:assert/strict');
const { computeLayout, cardRect, boxesRow, CARDS, REF } = require('../src/desktop/layout');

test('tela de referência', () => assert.deepEqual(computeLayout({ x: 0, y: 0, width: 1920, height: 1080 }), { origin: { x: 0, y: 0 }, scale: 1 }));
test('tela maior centraliza', () => assert.deepEqual(computeLayout({ x: 0, y: 0, width: 2560, height: 1440 }), { origin: { x: 320, y: 180 }, scale: 1 }));
test('125% encolhe', () => assert.deepEqual(computeLayout({ x: 0, y: 0, width: 1536, height: 864 }), { origin: { x: 0, y: 0 }, scale: 0.8 }));
test('cartão escala', () => assert.deepEqual(cardRect('Relogio', { origin: { x: 0, y: 0 }, scale: 0.8 }), { x: 164, y: 112, width: 240, height: 136 }));
test('caixas à direita', () => assert.deepEqual(boxesRow(2, { origin: { x: 0, y: 0 }, scale: 1 }).map((b) => b.x), [1292, 1604]));

test('display fora da origem soma o deslocamento', () =>
  assert.deepEqual(computeLayout({ x: 100, y: 50, width: 1920, height: 1080 }), { origin: { x: 100, y: 50 }, scale: 1 }));
test('altura da lateral depende dos sites', () =>
  assert.equal(cardRect('Lateral', { origin: { x: 0, y: 0 }, scale: 1 }, { links: 5 }).height, 44 + 6 * 62));
test('referência e cartões conhecidos', () => {
  assert.deepEqual(REF, { width: 1920, height: 1080 });
  assert.equal(CARDS.Painel.blur, false);
  assert.equal(CARDS.Player.radius, 24);
});

const { cardSpecs } = require('../src/desktop/layout');
test('cardSpecs: só os widgets ligados, raio escalado; o painel não tem janela (fica no palco)', () => {
  const s = cardSpecs({ Painel: true, Relogio: true, Galeria: false, Lateral: true }, 3, { origin: { x: 0, y: 0 }, scale: 0.8 });
  assert.deepEqual(Object.keys(s).sort(), ['Lateral', 'Relogio']);
  assert.deepEqual(s.Relogio, { rect: { x: 164, y: 112, width: 240, height: 136 }, radius: 20.8, blur: true, clickThrough: false });
  assert.equal(s.Lateral.rect.height, Math.round((44 + 4 * 62) * 0.8));
});

const { boxCell, boxSpecs } = require('../src/desktop/layout');
test('célula do ícone por tamanho', () => {
  assert.deepEqual(boxCell('pequeno'), { px: 48, w: 76, h: 88, cols: 3 });
  assert.deepEqual(boxCell('medio'), { px: 64, w: 92, h: 104, cols: 3 });
  assert.deepEqual(boxCell('grande'), { px: 96, w: 124, h: 136, cols: 2 });
  assert.deepEqual(boxCell('desconhecido'), boxCell('medio'));
});
test('boxSpecs: fechada, aberta e limite de 480', () => {
  const L = { origin: { x: 0, y: 0 }, scale: 1 };
  const boxes = [
    { id: 'novos', collapsed: true, items: ['a'] },
    { id: 'jogos', collapsed: false, items: ['a', 'b', 'c', 'd'] },
    { id: 'muitos', collapsed: false, items: Array.from({ length: 30 }, (_, i) => String(i)) },
  ];
  const s = boxSpecs(boxes, L, 'medio');
  assert.deepEqual(Object.keys(s), ['caixa:novos', 'caixa:jogos', 'caixa:muitos']);
  assert.deepEqual(s['caixa:novos'].rect, { x: 980, y: 10, width: 300, height: 36 });
  assert.equal(s['caixa:jogos'].rect.height, 36 + 1 + 10 + 2 * 104 + 10);
  assert.equal(s['caixa:muitos'].rect.height, 480);
  assert.equal(s['caixa:muitos'].rect.x, 1604);
  assert.equal(s['caixa:jogos'].blur, true);
  assert.equal(s['caixa:jogos'].clickThrough, false);
  assert.equal(s['caixa:jogos'].radius, 18);
});
test('boxSpecs: caixa aberta vazia tem uma linha; escala 0.8', () => {
  const s = boxSpecs([{ id: 'novos', collapsed: false, items: [] }], { origin: { x: 0, y: 0 }, scale: 0.8 }, 'medio');
  assert.equal(s['caixa:novos'].rect.height, Math.round((36 + 1 + 10 + 104 + 10) * 0.8));
  assert.equal(s['caixa:novos'].radius, 18 * 0.8);
});

const { boxSlots, BOX } = require('../src/desktop/layout');
const L1 = { origin: { x: 0, y: 0 }, scale: 1 };
test('muitas caixas: todas ficam dentro da tela, sem se encostar', () => {
  for (let n = 1; n <= 24; n++) {
    const slots = boxSlots(n);
    assert.equal(slots.length, n);
    for (const s of slots) {
      assert.ok(s.x >= BOX.margin, `${n} caixas: x=${s.x} sai pela esquerda`);
      assert.ok(s.x + s.width <= REF.width - BOX.margin, `${n} caixas: sai pela direita`);
    }
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const a = slots[i];
        const b = slots[j];
        const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y !== b.y;
        assert.ok(apart, `${n} caixas: ${i} e ${j} se sobrepõem`);
      }
    }
  }
});
test('até 6 caixas mantêm a largura de 300; 8 ficam mais estreitas numa linha só', () => {
  assert.ok(boxSlots(6).every((s) => s.width === 300 && s.y === BOX.y));
  const eight = boxSlots(8);
  assert.ok(eight.every((s) => s.y === BOX.y && s.width < 300 && s.width >= BOX.minWidth));
  assert.equal(eight.at(-1).x + eight.at(-1).width, REF.width - BOX.margin);
});
test('caixas demais passam para uma segunda linha, acima dos widgets', () => {
  const slots = boxSlots(12);
  assert.ok(slots.some((s) => s.y > BOX.y));
  assert.ok(slots.every((s) => s.y + BOX.collapsedHeight < CARDS.Painel.y));
});
test('caixa aberta: a altura conta a borda da grade (sem barra de rolagem por 1 px)', () => {
  const s = boxSpecs([{ id: 'a', collapsed: false, items: ['1', '2', '3', '4'] }], L1, 'medio');
  // barra 36 + borda 1 + espaço 10 + 2 linhas de 104 + espaço 10
  assert.equal(s['caixa:a'].rect.height, 36 + 1 + 10 + 2 * 104 + 10);
});
test('caixa estreita calcula as colunas pela largura dela', () => {
  assert.equal(boxCell('medio', 200).cols, 2);
  assert.equal(boxCell('medio', 160).cols, 1);
});
test('barra lateral com muitos sites não passa do fim da tela', () => {
  const r = cardRect('Lateral', L1, { links: 30 });
  assert.ok(r.y + r.height <= REF.height - 52, `termina em ${r.y + r.height}`);
  assert.equal(cardRect('Lateral', L1, { links: 5 }).height, 44 + 6 * 62);
});

const { stageSpec, desktopCards, AGENDA } = require('../src/desktop/layout');
const ALL = { Painel: true, Lateral: true, Relogio: true, Calendario: true, Saudacao: true, Galeria: true, Player: true };
test('palco: janela na área útil, transparente e sem cliques, no lugar dos cartões', () => {
  const L = computeLayout({ x: 0, y: 0, width: 2560, height: 1440 });
  const s = stageSpec(L, { x: 0, y: 0, width: 2560, height: 1388 }, ALL);
  assert.deepEqual(s.rect, { x: 0, y: 0, width: 2560, height: 1388 });
  assert.equal(s.stage, true);
  assert.equal(s.clickThrough, true);
  assert.equal(s.blur, false);
  assert.deepEqual(s.palco.offset, { x: 320, y: 180 });
  assert.deepEqual(s.palco.calendar, { x: 205, y: 330, width: 300, height: 360, radius: 26 });
  assert.deepEqual(s.palco.panel, { x: 150, y: 110, width: 1620, height: 750, radius: 38 });
  assert.equal(s.palco.agenda.card.width, AGENDA.card.w);
});
test('palco: painel e calendário no lugar exato das janelas arredondadas (125%)', () => {
  const L = computeLayout({ x: 0, y: 0, width: 1536, height: 864 });
  const { palco } = stageSpec(L, { x: 0, y: 0, width: 1536, height: 816 }, ALL);
  const r = cardRect('Calendario', L);
  assert.deepEqual([palco.calendar.x * 0.8, palco.calendar.y * 0.8, palco.calendar.width * 0.8], [r.x, r.y, r.width]);
});
test('palco: barra de tarefas em cima desloca o palco; sem painel nem calendário', () => {
  const s = stageSpec(computeLayout({ x: 0, y: 0, width: 1920, height: 1080 }), { x: 0, y: 48, width: 1920, height: 1032 });
  assert.deepEqual(s.palco.offset, { x: 0, y: -48 });
  assert.equal(s.palco.panel, null);
  assert.equal(s.palco.calendar, null);
});
test('janelas abrem com o acrílico do calendário antes do palco, e o palco existe mesmo sem widgets', () => {
  const L = computeLayout({ x: 0, y: 0, width: 1920, height: 1080 });
  const wa = { x: 0, y: 0, width: 1920, height: 1032 };
  assert.deepEqual(Object.keys(desktopCards(ALL, 2, L, wa)), ['Calendario', 'Palco', 'Lateral', 'Relogio', 'Saudacao', 'Galeria', 'Player']);
  assert.deepEqual(Object.keys(desktopCards({ ...ALL, Calendario: false }, 2, L, wa))[0], 'Palco');
  assert.deepEqual(Object.keys(desktopCards(null, 2, L, wa)), ['Palco']);
  assert.equal(desktopCards({ ...ALL, Painel: false }, 2, L, wa).Palco.palco.panel, null);
});
test('agenda: o cartão parado cabe no cartão aberto (os furos do painel ficam sempre cobertos)', () => {
  const { panel, card } = AGENDA;
  const p = CARDS.Painel;
  assert.ok(card.x <= p.x && card.y <= p.y && card.x + card.w >= p.x + p.w && card.y + card.h >= p.y + p.h);
  assert.ok(panel.x <= card.x);
});
test('agenda grande cabe acima da barra de tarefas e dentro do painel', () => {
  const { panel, card } = AGENDA;
  assert.ok(panel.y + panel.h <= REF.height - 52 - 30);
  assert.ok(card.x >= panel.x && card.y >= panel.y);
  assert.ok(card.x + card.w <= panel.x + panel.w && card.y + card.h <= panel.y + panel.h);
});
