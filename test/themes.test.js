const test = require('node:test');
const assert = require('node:assert/strict');
const { normalize, defaults } = require('../src/themes');

test('migra tema do v1', () => {
  const t = normalize({ rainmeter: { mode: 'vitral' }, widgets: { Dock: true }, dock: [{}] });
  assert.equal(t.rainmeter.mode, 'none');
  assert.equal('Dock' in t.widgets, false);
  assert.equal('dock' in t, false);
  assert.equal(t.boxes.iconSize, 'medio');
});

test('mantém layout do Rainmeter', () =>
  assert.equal(normalize({ rainmeter: { mode: 'layout', layout: 'Antes do Vitral' } }).rainmeter.layout, 'Antes do Vitral'));

test('tema novo já nasce no formato do v2', () => {
  const d = defaults();
  assert.equal(d.rainmeter.mode, 'none');
  assert.equal('dock' in d, false);
  assert.equal('Dock' in d.widgets, false);
});

const { isThemeId } = require('../src/themes');
test('id de tema é só um nome de arquivo (nada de pastas)', () => {
  assert.equal(isThemeId('vidro-claro'), true);
  assert.equal(isThemeId('Meu Tema'), true);
  assert.equal(isThemeId('../settings'), false);
  assert.equal(isThemeId(String.raw`..\..\x`), false);
  assert.equal(isThemeId('C:x'), false);
  assert.equal(isThemeId('..'), false);
  assert.equal(isThemeId(''), false);
  assert.equal(isThemeId(undefined), false);
});

test('tema com campos quebrados ainda abre no editor', () => {
  const t = normalize({ name: '   ', links: null, widgets: null, colors: null });
  assert.ok(Array.isArray(t.links));
  assert.equal(t.name, 'Tema sem nome');
  assert.equal(t.colors.accent, defaults().colors.accent);
});

test('tema antigo ganha tamanhos e posições padrão; valores inválidos são limpos', () => {
  const old = normalize({ boxes: { iconSize: 'grande' } });
  assert.deepEqual(old.desktopSizes, { all: 100, elements: {} });
  assert.deepEqual(old.widgetPositions, {});
  assert.equal(old.boxes.iconSize, 'grande');
  const t = normalize({
    boxes: { iconSize: 57.6 },
    desktopSizes: { all: 120, elements: { Relogio: 80, Nada: 90 } },
    widgetPositions: { Relogio: { x: 10.2, y: 20 }, Nada: { x: 1, y: 1 } },
  });
  assert.equal(t.boxes.iconSize, 58);
  assert.deepEqual(t.desktopSizes, { all: 120, elements: { Relogio: 80 } });
  assert.deepEqual(t.widgetPositions, { Relogio: { x: 10, y: 20 } });
  assert.equal(normalize({ boxes: { iconSize: 'enorme' } }).boxes.iconSize, 64);
  assert.equal(normalize({ boxes: { iconSize: 4 } }).boxes.iconSize, 32);
});
