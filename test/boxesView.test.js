const test = require('node:test');
const assert = require('node:assert/strict');
const { boxRows, deleteQuestion, newBoxName, previewBoxes, ICON_SIZES } = require('../ui/boxesView');
const { boxesRow } = require('../src/desktop/layout');

const state = {
  boxes: [
    { id: 'novos', name: 'Novos', collapsed: false, items: ['a', 'b', 'c'] },
    { id: 'b1', name: 'Programas', collapsed: true, items: ['d'] },
    { id: 'b2', name: 'Pastas', collapsed: false, items: [] },
  ],
};

test('aba Caixas: lista as caixas na ordem, com quantos itens têm, e Novos não pode ser apagada', () => {
  assert.deepEqual(boxRows(state), [
    { id: 'novos', name: 'Novos', count: 3, canDelete: false },
    { id: 'b1', name: 'Programas', count: 1, canDelete: true },
    { id: 'b2', name: 'Pastas', count: 0, canDelete: true },
  ]);
  assert.deepEqual(boxRows(null), []);
});

test('apagar: a pergunta diz para onde vão os itens e que nenhum arquivo é apagado', () => {
  const [, programas, pastas] = boxRows(state);
  assert.equal(deleteQuestion(programas), 'Apagar a caixa "Programas"?\n\nO item dela volta para Novos. Nenhum arquivo é apagado.');
  assert.equal(deleteQuestion(pastas), 'Apagar a caixa "Pastas"?\n\nEla está vazia. Nenhum arquivo é apagado.');
  assert.equal(deleteQuestion({ name: 'Jogos', count: 5 }), 'Apagar a caixa "Jogos"?\n\nOs 5 itens dela voltam para Novos. Nenhum arquivo é apagado.');
});

test('nova caixa ganha um nome que ainda não existe', () => {
  assert.equal(newBoxName(state), 'Nova caixa');
  const withNew = { boxes: [...state.boxes, { id: 'x', name: 'nova caixa', items: [] }, { id: 'y', name: 'Nova caixa 2', items: [] }] };
  assert.equal(newBoxName(withNew), 'Nova caixa 3');
});

test('prévia: caixas fechadas no topo, à direita, nas mesmas posições da área de trabalho', () => {
  const pv = previewBoxes(state);
  const real = boxesRow(3, { origin: { x: 0, y: 0 }, scale: 1 });
  assert.deepEqual(pv.map((b) => b.name), ['Novos', 'Programas', 'Pastas']);
  assert.deepEqual(pv.map((b) => ({ x: b.x, y: b.y, width: b.width })), real);
  assert.ok(pv.every((b) => b.height === 36 && b.radius === 18));
});

test('tamanhos de ícone do tema: Pequeno, Médio e Grande', () => {
  assert.deepEqual(ICON_SIZES, [['pequeno', 'Pequeno'], ['medio', 'Médio'], ['grande', 'Grande']]);
});

const { boxSlots } = require('../src/desktop/layout');
test('prévia: com muitas caixas, as mesmas posições e larguras da área de trabalho', () => {
  for (let n = 1; n <= 20; n++) {
    const s = { boxes: Array.from({ length: n }, (_, i) => ({ id: `b${i}`, name: `B${i}`, items: [] })) };
    assert.deepEqual(previewBoxes(s).map((b) => ({ x: b.x, y: b.y, width: b.width })), boxSlots(n), `${n} caixas`);
  }
});
