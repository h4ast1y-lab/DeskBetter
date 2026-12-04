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
test('cardSpecs: só os widgets ligados, raio escalado', () => {
  const s = cardSpecs({ Painel: true, Relogio: true, Galeria: false, Lateral: true }, 3, { origin: { x: 0, y: 0 }, scale: 0.8 });
  assert.deepEqual(Object.keys(s).sort(), ['Lateral', 'Painel', 'Relogio']);
  assert.deepEqual(s.Relogio, { rect: { x: 164, y: 112, width: 240, height: 136 }, radius: 20.8, blur: true, clickThrough: false });
  assert.equal(s.Painel.clickThrough, true);
  assert.equal(s.Painel.blur, false);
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
  assert.equal(s['caixa:jogos'].rect.height, 36 + 10 + 2 * 104 + 10);
  assert.equal(s['caixa:muitos'].rect.height, 480);
  assert.equal(s['caixa:muitos'].rect.x, 1604);
  assert.equal(s['caixa:jogos'].blur, true);
  assert.equal(s['caixa:jogos'].clickThrough, false);
  assert.equal(s['caixa:jogos'].radius, 18);
});
test('boxSpecs: caixa aberta vazia tem uma linha; escala 0.8', () => {
  const s = boxSpecs([{ id: 'novos', collapsed: false, items: [] }], { origin: { x: 0, y: 0 }, scale: 0.8 }, 'medio');
  assert.equal(s['caixa:novos'].rect.height, Math.round((36 + 10 + 104 + 10) * 0.8));
  assert.equal(s['caixa:novos'].radius, 18 * 0.8);
});
