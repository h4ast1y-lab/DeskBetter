// Integração com o Wallpaper Engine: acha a instalação, lista os papéis
// de parede e aplica um deles pela linha de comando oficial (-control).
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const STEAM_DEFAULT = 'C:\\Program Files (x86)\\Steam';

function steamLibraries() {
  const libs = new Set([STEAM_DEFAULT]);
  try {
    const vdf = fs.readFileSync(path.join(STEAM_DEFAULT, 'steamapps', 'libraryfolders.vdf'), 'utf8');
    for (const m of vdf.matchAll(/"path"\s+"([^"]+)"/g)) libs.add(m[1].replace(/\\\\/g, '\\'));
  } catch {}
  return [...libs];
}

function findInstall() {
  for (const lib of steamLibraries()) {
    const dir = path.join(lib, 'steamapps', 'common', 'wallpaper_engine');
    if (fs.existsSync(path.join(dir, 'wallpaper64.exe'))) {
      return { dir, exe: path.join(dir, 'wallpaper64.exe'), workshop: path.join(lib, 'steamapps', 'workshop', 'content', '431960') };
    }
  }
  return null;
}

function readProject(folder, source) {
  try {
    const projectFile = path.join(folder, 'project.json');
    const p = JSON.parse(fs.readFileSync(projectFile, 'utf8').replace(/^\uFEFF/, ''));
    const preview = p.preview ? path.join(folder, p.preview) : null;
    return {
      id: path.basename(folder),
      title: p.title || path.basename(folder),
      type: p.type || '?',
      projectFile,
      preview: preview && fs.existsSync(preview) ? preview : null,
      source,
    };
  } catch {
    return null;
  }
}

function listWallpapers() {
  const we = findInstall();
  if (!we) return { installed: false, items: [] };
  const sources = [
    [path.join(we.dir, 'projects', 'myprojects'), 'meus'],
    [we.workshop, 'workshop'],
    [path.join(we.dir, 'projects', 'defaultprojects'), 'padrão'],
  ];
  const items = [];
  for (const [dir, source] of sources) {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      const proj = readProject(path.join(dir, e.name), source);
      if (proj) items.push(proj);
    }
  }
  return { installed: true, items };
}

// monitor: número do monitor (0, 1...) ou null para deixar o Wallpaper Engine decidir
function applyWallpaper(projectFile, monitor = null) {
  const we = findInstall();
  if (!we) return Promise.reject(new Error('Wallpaper Engine não encontrado'));
  const args = ['-control', 'openWallpaper', '-file', projectFile];
  if (monitor !== null && monitor !== undefined && monitor !== '') args.push('-monitor', String(monitor));
  // Se o Wallpaper Engine estiver fechado, este comando o abre e continua
  // rodando; por isso não esperamos o processo terminar.
  return new Promise((resolve, reject) => {
    const child = spawn(we.exe, args, { detached: true, stdio: 'ignore', windowsHide: true });
    child.once('error', reject);
    child.once('spawn', () => { child.unref(); resolve(); });
  });
}

module.exports = { findInstall, listWallpapers, applyWallpaper };
