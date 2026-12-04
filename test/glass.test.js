const test = require('node:test');
const assert = require('node:assert/strict');
const { glassMode, toAbgr } = require('../src/desktop/glass');

test('modo', () => {
  assert.equal(glassMode(true), 'acrylic');
  assert.equal(glassMode(false), 'tint');
});
test('abgr', () => assert.equal(toAbgr('#112233', 0x80), 0x80332211));
test('abgr com alfa máximo fica sem sinal', () => assert.equal(toAbgr('#ffffff', 255), 0xffffffff));
