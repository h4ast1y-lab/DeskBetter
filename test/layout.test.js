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
