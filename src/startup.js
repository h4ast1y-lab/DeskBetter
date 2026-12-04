// "Iniciar com o Windows" por um atalho na pasta Inicializar do usuário.
// A chave Run (o que app.setLoginItemSettings usa) aceita no máximo 260 caracteres de comando, e o
// comando do Vitral passa disso (o caminho do electron.exe mais o da pasta do projeto): o Windows
// pulava a entrada sem aviso. No atalho, o programa e os argumentos ficam em campos separados.
const fs = require('fs');
const path = require('path');

const SHORTCUT_NAME = 'Vitral.lnk';

function createStartup({ startupDir, execPath, appPath, writeShortcut, legacyIsOn = () => false, removeLegacy }) {
  const file = path.join(startupDir, SHORTCUT_NAME);
  const options = () => ({ target: execPath, args: `"${appPath}" --hidden`, cwd: appPath, description: 'Vitral' });

  const isOn = () => fs.existsSync(file);

  function write() {
    fs.mkdirSync(startupDir, { recursive: true });
    if (!writeShortcut(file, 'create', options())) throw new Error(`não deu para criar o atalho ${file}`);
  }

  function setOn(on) {
    if (on) write();
    else fs.rmSync(file, { force: true });
    removeLegacy();
  }

  // Na partida: o atalho ligado passa a apontar para o caminho atual, e a entrada antiga sai.
  // Quem estava ligado só pela entrada antiga continua ligado, agora pelo atalho.
  function refresh() {
    if (isOn() || legacyIsOn()) write();
    removeLegacy();
  }

  return { isOn, setOn, refresh };
}

module.exports = { createStartup, SHORTCUT_NAME };
