// Vigia dos ícones: processo separado que sobrevive se o Vitral cair ou for encerrado à força.
// Uso: ELECTRON_RUN_AS_NODE=1 electron.exe src/watchdog.js <pid> <flagFile>
// A cada 2 s olha se o Vitral ainda existe; quando ele some, mostra os ícones do Windows
// (só se o flag disser que estavam escondidos por nós) e encerra.
const { createIconsGuard } = require('./desktop/iconsGuard');

// true = o vigia pode parar.
function tick({ alive, guard }) {
  if (alive()) return false;
  guard.recoverIfNeeded();
  return true;
}

function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM'; // existe, só não temos permissão
  }
}

if (require.main === module) {
  const pid = Number(process.argv[2]);
  const flagFile = process.argv[3];
  if (!pid || !flagFile) process.exit(1);
  const w32 = require('./native/win32');
  const guard = createIconsGuard({ setVisible: (v) => w32.setDesktopIconsVisible(v), flagFile });
  setInterval(() => {
    if (tick({ alive: () => isAlive(pid), guard })) process.exit(0);
  }, 2000);
}

module.exports = { tick };
