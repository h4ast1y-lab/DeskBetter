const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { scanItems, watchItems, RECYCLE_ID } = require('../src/desktop/items');
const listItems = (dirs) => scanItems(dirs).items;

function makeDesktops() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vitral-itens-'));
  const dirA = path.join(root, 'Usuario');
  const dirB = path.join(root, 'Publica');
  fs.mkdirSync(path.join(dirA, 'Projetos'), { recursive: true });
  fs.mkdirSync(dirB);
  for (const f of ['Steam.lnk', 'desktop.ini', 'Thumbs.db', '~$relatorio.docx', 'notas.txt', 'Site.url']) {
    fs.writeFileSync(path.join(dirA, f), 'x');
  }
  fs.writeFileSync(path.join(dirB, 'Steam.lnk'), 'x');
  return { root, dirA, dirB };
}

test('mesmo nome nas duas áreas de trabalho', () => {
  const { dirA, dirB } = makeDesktops();
  const it = listItems([dirA, dirB]).filter((i) => i.name === 'Steam');
  assert.equal(it.length, 2);
  assert.notEqual(it[0].id, it[1].id);
});

test('ignora desktop.ini e põe a Lixeira no fim', () => {
  const { dirA } = makeDesktops();
  const it = listItems([dirA]);
  assert.equal(it.some((i) => i.name === 'desktop.ini'), false);
  assert.equal(it.at(-1).id, '::lixeira');
  assert.equal(it.at(-1).kind, 'recycle');
  assert.equal(RECYCLE_ID, '::lixeira');
});

test('ignora thumbs.db e arquivos temporários do Office', () => {
  const { dirA } = makeDesktops();
  const names = listItems([dirA]).map((i) => i.name);
  assert.equal(names.includes('Thumbs.db'), false);
  assert.equal(names.some((n) => n.startsWith('~$')), false);
});

test('tipos, nomes sem .lnk/.url e id em minúsculas', () => {
  const { dirA } = makeDesktops();
  const byName = Object.fromEntries(listItems([dirA]).map((i) => [i.name, i]));
  assert.equal(byName.Projetos.kind, 'folder');
  assert.equal(byName.Steam.kind, 'shortcut');
  assert.equal(byName.Site.kind, 'shortcut');
  assert.equal(byName['notas.txt'].kind, 'file');
  assert.equal(byName.Steam.path, path.join(dirA, 'Steam.lnk'));
  assert.equal(byName.Steam.id, path.join(dirA, 'Steam.lnk').toLowerCase());
});

test('pasta que não existe é ignorada', () => {
  const { dirA, root } = makeDesktops();
  const it = listItems([dirA, path.join(root, 'nao-existe')]);
  assert.equal(it.filter((i) => i.name === 'Steam').length, 1);
});

test('watchItems avisa uma vez por rajada de mudanças', async () => {
  const { dirA } = makeDesktops();
  let calls = 0;
  const stop = watchItems([dirA], () => { calls++; });
  try {
    fs.writeFileSync(path.join(dirA, 'novo1.txt'), 'x');
    fs.writeFileSync(path.join(dirA, 'novo2.txt'), 'x');
    await new Promise((r) => setTimeout(r, 1200));
    assert.equal(calls, 1);
  } finally {
    stop();
  }
});
