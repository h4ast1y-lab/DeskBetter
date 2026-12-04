// Caixas no processo principal: lê as pastas da área de trabalho, mantém a organização em dia,
// grava no disco e avisa quem desenha. Nunca mexe nos arquivos.
const { listItems, watchItems } = require('./items');
const boxes = require('./boxes');
const store = require('./boxStore');

function createBoxService({ dirs, file, onChange = () => {} }) {
  let state = store.load(file);
  let items = new Map(); // id -> item
  let stopWatch = null;

  const commit = (next) => {
    if (next === state) return state;
    state = next;
    store.save(file, state);
    onChange();
    return state;
  };

  function refresh() {
    const list = listItems(dirs);
    items = new Map(list.map((i) => [i.id, i]));
    const next = boxes.reconcile(state, list.map((i) => i.id));
    if (JSON.stringify(next) !== JSON.stringify(state)) commit(next);
    else onChange(); // os itens podem ter mudado (nome, ícone) sem mudar as caixas
  }

  // importGroups: organização trazida de fora (iTop), aplicada uma vez, na primeira partida.
  function start({ importGroups } = {}) {
    const list = listItems(dirs);
    items = new Map(list.map((i) => [i.id, i]));
    state = boxes.reconcile(state, list.map((i) => i.id));
    if (importGroups) state = boxes.importBoxes(state, importGroups);
    store.save(file, state);
    stopWatch = watchItems(dirs, refresh);
  }

  function stop() {
    if (stopWatch) stopWatch();
    stopWatch = null;
  }

  // op: { type: 'move', itemId, toBoxId, index } | { type: 'toggle', id } |
  //     { type: 'create', name } | { type: 'rename', id, name } | { type: 'delete', id }
  function update(op) {
    switch (op?.type) {
      case 'move':
        if (!items.has(op.itemId)) return state;
        return commit(boxes.moveItem(state, op.itemId, op.toBoxId, op.index));
      case 'toggle':
        return commit(boxes.toggleBox(state, op.id));
      case 'create':
        return commit(boxes.createBox(state, op.name).state);
      case 'rename':
        return commit(boxes.renameBox(state, op.id, op.name));
      case 'delete':
        return commit(boxes.deleteBox(state, op.id));
      case 'import':
        return commit(boxes.importBoxes(state, op.groups));
      default:
        return state;
    }
  }

  return {
    start,
    stop,
    update,
    state: () => state,
    item: (id) => items.get(id),
    items: () => [...items.values()],
    boxOf: (itemId) => state.boxes.find((b) => b.items.includes(itemId)),
  };
}

module.exports = { createBoxService };
