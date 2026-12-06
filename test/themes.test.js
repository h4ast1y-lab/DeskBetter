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

const fs = require('fs');
const os = require('os');
const path = require('path');
const { createThemeStore } = require('../src/themes');

test('temas ficam nos dados do app: a pasta do app só dá os temas de partida, uma vez', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vitral-temas-'));
  const seedDir = path.join(root, 'app-themes');
  fs.mkdirSync(seedDir);
  fs.writeFileSync(path.join(seedDir, 'meu.json'), '﻿' + JSON.stringify({ name: 'Meu', userName: 'Ana' }));
  fs.writeFileSync(path.join(seedDir, 'quebrado.json'), '{');
  fs.writeFileSync(path.join(seedDir, 'leia.txt'), 'x');
  const dir = path.join(root, 'dados', 'themes');
  const s = createThemeStore({ dir, seedDir });
  assert.deepEqual(s.list().map((t) => [t.id, t.name, t.userName]), [['meu', 'Meu', 'Ana']]);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['meu.json', 'quebrado.json']);

  const novo = s.save({ name: 'Rei Ayanami' });
  assert.equal(novo.id, 'rei-ayanami');
  assert.equal(s.save({ name: 'Rei Ayanami' }).id, 'rei-ayanami-2');
  assert.equal(s.get('rei-ayanami').name, 'Rei Ayanami');
  assert.equal(s.get('../settings'), null);
  assert.throws(() => s.save({ id: '../x', name: 'x' }), /inválido/);

  // O app foi reinstalado (temas de partida de volta): os temas do usuário ficam como estão.
  s.remove('meu');
  fs.writeFileSync(path.join(seedDir, 'outro.json'), JSON.stringify({ name: 'Outro' }));
  assert.deepEqual(createThemeStore({ dir, seedDir }).list().map((t) => t.id).sort(), ['rei-ayanami', 'rei-ayanami-2']);
  assert.ok(!fs.readdirSync(dir).some((f) => f.endsWith('.tmp')));
});

test('papel de parede por monitor: tema antigo com monitor vira entrada daquele monitor', () => {
  const wp = { projectFile: 'C:/a/project.json', title: 'A', preview: 'C:/a/p.jpg' };
  const old = normalize({ wallpaper: wp, monitor: '1' });
  assert.equal(old.wallpaper, null);
  assert.deepEqual(old.wallpapers, { 1: wp });
  assert.equal(old.monitor, '');
  const plain = normalize({ wallpaper: wp, monitor: '' });
  assert.deepEqual(plain.wallpaper, wp);
  assert.deepEqual(plain.wallpapers, {});
  const mixed = normalize({ wallpapers: { 0: wp, x: wp, 2: null, '01': wp } });
  assert.deepEqual(Object.keys(mixed.wallpapers), ['0', '1']);
  const { themeWallpaper, themePreview } = require('../src/themes');
  assert.equal(themePreview(old), 'C:/a/p.jpg');
  assert.equal(themeWallpaper(normalize({})), null);
});

test('galeria: a 2ª imagem abre o leitor de PDF; tema antigo migra uma vez e depois respeita a escolha', () => {
  assert.deepEqual(defaults().galleryActions, ['tarefas', 'leitor', 'pasta', 'pasta']);
  // Tema salvo antes do leitor: a 2ª, que só abria a pasta, vira o leitor.
  const antigo = normalize({ galleryActions: ['tarefas', 'pasta', 'pasta', 'tarefas'] });
  assert.deepEqual(antigo.galleryActions, ['tarefas', 'leitor', 'pasta', 'tarefas']);
  assert.equal(antigo.galleryActionsV, 2);
  // Depois de migrado, se o usuário voltar a 2ª para a pasta, fica a pasta.
  const escolhido = normalize({ ...antigo, galleryActions: ['tarefas', 'pasta', 'leitor', 'pasta'] });
  assert.deepEqual(escolhido.galleryActions, ['tarefas', 'pasta', 'leitor', 'pasta']);
  // Função desconhecida volta ao padrão da posição.
  assert.deepEqual(normalize({ galleryActionsV: 2, galleryActions: ['x', 'y', 'leitor', null] }).galleryActions, ['tarefas', 'leitor', 'leitor', 'pasta']);
});
