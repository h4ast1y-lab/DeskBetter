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
