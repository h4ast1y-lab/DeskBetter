const test = require('node:test');
const assert = require('node:assert/strict');
const { createRepinner, openOptions } = require('../src/desktop/surface');

test('repina quando o Progman muda', () => {
  let h = 1n;
  let n = 0;
  const r = createRepinner({ findProgman: () => h, repin: () => n++ });
  r.tick(); r.tick(); h = 2n; r.tick(); r.tick();
  assert.equal(n, 1);
});

test('não repina enquanto o Progman não existe', () => {
  let h = null;
  let n = 0;
  const r = createRepinner({ findProgman: () => h, repin: () => n++ });
  r.tick(); h = 5n; r.tick(); r.tick();
  assert.equal(n, 0);
});

const rect = { x: 10, y: 20, width: 300, height: 200 };

test('cartão com desfoque usa o acrílico do sistema', () => {
  const o = openOptions({ rect, blur: true }, 'acrylic');
  assert.equal(o.backgroundMaterial, 'acrylic');
  assert.equal(o.transparent, false);
  assert.equal(o.focusable, false);
  assert.deepEqual([o.x, o.y, o.width, o.height], [10, 20, 300, 200]);
});

test('sem efeitos de transparência o cartão fica transparente, sem acrílico', () => {
  const o = openOptions({ rect, blur: true }, 'tint');
  assert.equal(o.backgroundMaterial, undefined);
  assert.equal(o.transparent, true);
});

test('painel nunca desfoca', () => {
  const o = openOptions({ rect, blur: false }, 'acrylic');
  assert.equal(o.backgroundMaterial, undefined);
  assert.equal(o.transparent, true);
});
