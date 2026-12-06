// O que dá para fazer com as caixas e os itens delas na área de trabalho: abrir, mostrar no
// Explorador, mandar para a Lixeira e os menus de clique direito. Renomear, criar e apagar caixas
// ficam na aba Caixas do editor (openBoxesTab).
const { spawn } = require('child_process');
const { Menu, dialog, shell } = require('electron');
const surface = require('../desktop/surface');
const { NOVOS_ID } = require('../desktop/boxes');

function createBoxActions({ boxService, openBoxesTab }) {
  const itemOf = (id) => boxService()?.item(id);

  function open(item) {
    if (!item) return;
    if (item.kind === 'recycle') spawn('explorer.exe', ['shell:RecycleBinFolder'], { detached: true, stdio: 'ignore' }).unref();
    else shell.openPath(item.path);
  }

  async function trash(item) {
    const { response } = await dialog.showMessageBox({
      type: 'warning',
      title: 'Vitral',
      message: `Mover "${item.name}" para a Lixeira?`,
      detail: 'O item sai da área de trabalho. Dá para recuperá-lo abrindo a Lixeira.',
      buttons: ['Mover para a Lixeira', 'Cancelar'],
      defaultId: 1,
      cancelId: 1,
      noLink: true,
    });
    if (response === 0) await shell.trashItem(item.path).catch((err) => dialog.showErrorBox('Vitral', err.message));
  }

  function itemMenu(id) {
    const svc = boxService();
    const item = itemOf(id);
    if (!svc || !item) return;
    const box = svc.boxOf(id);
    const recycle = item.kind === 'recycle';
    Menu.buildFromTemplate([
      { label: 'Abrir', click: () => open(item) },
      { label: 'Mostrar no Explorador', enabled: !recycle, click: () => shell.showItemInFolder(item.path) },
      { type: 'separator' },
      { label: 'Mover para a Lixeira…', enabled: !recycle, click: () => trash(item) },
      { label: 'Tirar da caixa', enabled: !!box && box.id !== NOVOS_ID, click: () => svc.update({ type: 'move', itemId: id, toBoxId: NOVOS_ID }) },
    ]).popup({ window: surface.windowOf(`caixa:${box?.id}`) });
  }

  function boxMenu(id) {
    Menu.buildFromTemplate([
      { label: 'Renomear…', click: () => openBoxesTab('rename', id) },
      { label: 'Nova caixa…', click: () => openBoxesTab('create', id) },
      { type: 'separator' },
      { label: 'Apagar caixa…', enabled: id !== NOVOS_ID, click: () => openBoxesTab('delete', id) },
    ]).popup({ window: surface.windowOf(`caixa:${id}`) });
  }

  return { open: (id) => open(itemOf(id)), itemMenu, boxMenu, itemOf };
}

module.exports = { createBoxActions };
