const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../ui/desktopLayout');
const { cpuUsage, parseNvidia } = require('../src/system');
const themes = require('../src/themes');

const displays = [
  { id: 1, label: 'Principal', bounds: { x: 0, y: 0, width: 1920, height: 1080 } },
  { id: 2, label: 'Lateral', bounds: { x: 1920, y: 0, width: 2560, height: 1440 } },
  { id: 3, bounds: { x: -1280, y: 0, width: 1280, height: 720 } },
];

test('telas extras: painel no mesmo retângulo do painel de vidro, na escala de cada tela', () => {
  const out = L.screenCards(displays, 1, null);
  assert.deepEqual(Object.keys(out), ['tela:2', 'tela:3']);
  const big = out['tela:2'];
  // 2560x1440: escala 1, centralizado.
  assert.deepEqual(big.rect, { x: 1920 + 320 + 150, y: 180 + 110, width: 1620, height: 750 });
  assert.equal(big.layoutScale, 1);
  assert.equal(big.screen.label, 'Lateral');
  const small = out['tela:3'];
  assert.equal(small.layoutScale, 1280 / 1920);
  assert.equal(small.rect.x, -1280 + 100);
  assert.equal(small.screen.label, 'Tela 3');
  assert.equal(small.clickThrough, true);
});

test('telas extras: "nada" tira a tela; tamanho e lugar do painel valem também', () => {
  const out = L.screenCards(displays, 1, { byDisplay: { 3: 'nada' } }, { sizes: { all: 100, elements: { Painel: 80 } }, positions: { Painel: { x: 0, y: 0 } } });
  assert.deepEqual(Object.keys(out), ['tela:2']);
  assert.equal(out['tela:2'].contentScale, 0.8);
  assert.deepEqual(out['tela:2'].rect, { x: 2240, y: 180, width: 1296, height: 600 });
  assert.deepEqual(L.screenCards(displays.slice(0, 1), 1, null), {});
});

test('configuração das telas: valores estranhos somem, blocos ligados por padrão', () => {
  const s = L.normalizeScreens({ blocks: { gpu: false, xyz: true }, byDisplay: { 2: 'nada', 3: 'foo', '../x': 'nada' } });
  assert.deepEqual(s, { blocks: { cpu: true, gpu: false, ram: true, disco: true, rede: true }, byDisplay: { 2: 'nada' } });
  assert.equal(L.screenMode(s, 2), 'nada');
  assert.equal(L.screenMode(s, 9), 'sistema');
  assert.deepEqual(themes.normalize({}).screens.byDisplay, {});
});

test('uso do processador entre duas leituras', () => {
  const t = (user, idle) => ({ user, nice: 0, sys: 0, irq: 0, idle });
  const r = cpuUsage([t(100, 100), t(0, 0)], [t(150, 150), t(100, 100)]);
  assert.deepEqual(r.cores, [50, 50]);
  assert.equal(r.total, 50);
  assert.deepEqual(cpuUsage(null, [t(1, 1)]).cores, [0]);
});

test('nvidia-smi: nome, uso, temperatura e memória', () => {
  const [g] = parseNvidia('NVIDIA GeForce RTX 3060, 37, 54, 2048, 12288\r\n');
  assert.deepEqual(g, { name: 'NVIDIA GeForce RTX 3060', util: 37, temp: 54, vramUsed: 2048 * 1048576, vramTotal: 12288 * 1048576 });
  assert.equal(parseNvidia('GPU X, [N/A], , 10, 20')[0].temp, null);
  assert.deepEqual(parseNvidia(''), []);
});
