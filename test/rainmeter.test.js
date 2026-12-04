const test = require('node:test');
const assert = require('node:assert/strict');
const { activeSuiteConfigs } = require('../src/rainmeter');

const INI = String.raw`[Rainmeter]
SkinPath=C:\Users\x\Documents\Rainmeter\Skins\

[Vitral\Relogio]
Active=1
WindowX=215

[Vitral\Dock]
Active=0

[illustro\Clock]
Active=1

[Vitral\Painel]
WindowX=150
Active=2
`;

test('lista só as configs Vitral ativas', () =>
  assert.deepEqual(activeSuiteConfigs(INI), ['Vitral\\Relogio', 'Vitral\\Painel']));
test('aceita fim de linha do Windows', () =>
  assert.deepEqual(activeSuiteConfigs(INI.replace(/\n/g, '\r\n')), ['Vitral\\Relogio', 'Vitral\\Painel']));
test('ini vazio', () => assert.deepEqual(activeSuiteConfigs(''), []));
