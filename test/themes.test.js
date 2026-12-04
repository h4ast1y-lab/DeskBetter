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
