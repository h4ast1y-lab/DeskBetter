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

const VIDEO_EXT = /\.(mp4|webm|mkv|avi|mov|wmv|m4v)$/i;
const IMAGE_EXT = /\.(jpe?g|png|bmp|gif|webp)$/i;

// O config.json do Wallpaper Engine (às vezes com BOM), ou null.
function readConfig(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
}

// Arquivos do computador que o Wallpaper Engine conhece fora das pastas dele: o que foi aberto
// pelo "Abrir do arquivo" (vídeos, imagens, projetos de outra pasta) fica em general.localfiles de
// cada usuário do config.json; o que está na tela agora também entra.
function localFiles(config) {
  const files = [];
  for (const user of Object.values(config && typeof config === 'object' ? config : {})) {
    const g = user?.general;
    if (!g || typeof g !== 'object') continue;
    if (Array.isArray(g.localfiles)) files.push(...g.localfiles);
    for (const sel of Object.values(g.wallpaperconfig?.selectedwallpapers || {})) files.push(sel?.file);
  }
  return files.filter((f) => typeof f === 'string' && f.trim());
}

// Um desses arquivos como papel de parede, ou null se ele sumiu. Vídeo e imagem vão direto para o
// Wallpaper Engine (o -file aceita o arquivo); a miniatura deles é feita à parte (wallpaperPreview).
function localItem(file) {
  const full = path.normalize(file.trim());
  let st;
  try { st = fs.statSync(full); } catch { return null; }
  if (st.isDirectory()) return readProject(full, 'local');
  if (VIDEO_EXT.test(full) || IMAGE_EXT.test(full)) {
    const video = VIDEO_EXT.test(full);
    return {
      id: path.basename(full),
      title: path.parse(full).name,
      type: video ? 'video' : 'image',
      projectFile: full,
      preview: video ? null : full,
      source: 'local',
    };
  }
  // project.json, scene.pkg, index.html...: o projeto é a pasta em volta.
  const dir = path.dirname(full);
  return fs.existsSync(path.join(dir, 'project.json')) ? readProject(dir, 'local') : null;
}

function listWallpapers(we = findInstall()) {
  if (!we) return { installed: false, items: [] };
  const sources = [
    [path.join(we.dir, 'projects', 'myprojects'), 'meus'],
    [we.workshop, 'workshop'],
    [path.join(we.dir, 'projects', 'defaultprojects'), 'padrão'],
  ];
  const projects = [];
  for (const [dir, source] of sources) {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      const proj = readProject(path.join(dir, e.name), source);
      if (proj) projects.push(proj);
    }
  }
  // Os do computador vêm primeiro; um que já apareceu (ou que está numa pasta do Wallpaper Engine)
  // não se repete.
  const key = (w) => path.normalize(w.projectFile).toLowerCase();
  const seen = new Set(projects.map(key));
  const local = [];
  for (const file of localFiles(readConfig(path.join(we.dir, 'config.json')))) {
    const item = localItem(file);
    if (!item || seen.has(key(item))) continue;
    seen.add(key(item));
    local.push(item);
  }
  return { installed: true, items: [...local, ...projects] };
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

module.exports = { findInstall, listWallpapers, applyWallpaper, localFiles, localItem };
