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

const { toWebUrl } = require('../src/desktop/safe');
test('endereço sem https:// ganha https://; o resto continua recusado', () => {
  assert.equal(toWebUrl('www.google.com'), 'https://www.google.com/');
  assert.equal(toWebUrl('  youtube.com/feed '), 'https://youtube.com/feed');
  assert.equal(toWebUrl('http://exemplo.com/a?b=1'), 'http://exemplo.com/a?b=1');
  assert.equal(toWebUrl('https://'), null);
  assert.equal(toWebUrl('file:///C:/Windows/System32/calc.exe'), null);
  assert.equal(toWebUrl('javascript:alert(1)'), null);
  assert.equal(toWebUrl(String.raw`C:\Windows\notepad.exe`), null);
  assert.equal(toWebUrl(''), null);
  assert.equal(toWebUrl(undefined), null);
});
