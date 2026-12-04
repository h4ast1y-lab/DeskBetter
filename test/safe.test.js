const test = require('node:test');
const assert = require('node:assert/strict');
const { isWebUrl } = require('../src/desktop/safe');

test('só abre http e https', () => {
  assert.equal(isWebUrl('https://www.youtube.com'), true);
  assert.equal(isWebUrl('http://exemplo.com/a?b=1'), true);
  assert.equal(isWebUrl('file:///C:/Windows/System32/calc.exe'), false);
  assert.equal(isWebUrl(String.raw`C:\Windows\notepad.exe`), false);
  assert.equal(isWebUrl('javascript:alert(1)'), false);
  assert.equal(isWebUrl(''), false);
  assert.equal(isWebUrl(null), false);
});
