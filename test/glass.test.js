const test = require('node:test');
const assert = require('node:assert/strict');
const { glassMode, toAbgr } = require('../src/desktop/glass');

test('modo', () => {
  assert.equal(glassMode(true), 'acrylic');
  assert.equal(glassMode(false), 'tint');
});
test('abgr', () => assert.equal(toAbgr('#112233', 0x80), 0x80332211));
test('abgr com alfa máximo fica sem sinal', () => assert.equal(toAbgr('#ffffff', 255), 0xffffffff));
const { isLight } = require('../src/desktop/glass');
test('vidro claro ou escuro', () => {
  assert.equal(isLight('#ffffff'), true);
  assert.equal(isLight('#1d0826'), false);
  assert.equal(isLight('#8b7cf6'), true);
});
test('cor de 3 dígitos vale como a de 6', () => {
  assert.equal(isLight('#fff'), true);
  assert.equal(toAbgr('#123', 0x80), toAbgr('#112233', 0x80));
});
