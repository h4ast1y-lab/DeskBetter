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

// Atalhos "Vitral" no Menu Iniciar e na Área de Trabalho, direto para o electron.exe com a pasta do
// app. Antes apontavam para o Vitral.exe (lançador compilado sem assinatura), que o Defender
// apaga como falso positivo. O do Iniciar é sempre refeito; o da Área de Trabalho só é criado na
// primeira vez (firstRun) e, depois, só refeito se ainda existir: apagado pelo usuário, fica apagado.
function createLaunchShortcuts({ menuDir, desktopDir, execPath, appPath, icon, writeShortcut }) {
  const options = () => ({ target: execPath, args: `"${appPath}"`, cwd: appPath, description: 'Abrir o Vitral', icon, iconIndex: 0 });

  function write(dir) {
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, SHORTCUT_NAME);
    if (!writeShortcut(file, 'create', options())) throw new Error(`não deu para criar o atalho ${file}`);
  }

  function ensure({ firstRun = false } = {}) {
    write(menuDir);
    if (firstRun || fs.existsSync(path.join(desktopDir, SHORTCUT_NAME))) write(desktopDir);
  }

  return { ensure };
}

module.exports = { createStartup, createLaunchShortcuts };
