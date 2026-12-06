// Integração com o Wallpaper Engine: acha a instalação, lista os papéis
// de parede e aplica um deles pela linha de comando oficial (-control).
// A lista é lida sem travar o processo principal: o editor pede de novo a cada vez que volta à frente.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { readJson } = require('./store');

const fsp = fs.promises;
const exists = (p) => fsp.access(p).then(() => true, () => false);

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

async function readProject(folder, source) {
  const projectFile = path.join(folder, 'project.json');
  let p;
  try { p = JSON.parse((await fsp.readFile(projectFile, 'utf8')).replace(/^\uFEFF/, '')); } catch { return null; }
  if (!p || typeof p !== 'object') return null;
  const preview = typeof p.preview === 'string' && p.preview ? path.join(folder, p.preview) : null;
  return {
    id: path.basename(folder),
    title: String(p.title || path.basename(folder)),
    type: String(p.type || '?'),
    projectFile,
    preview: preview && (await exists(preview)) ? preview : null,
    source,
  };
}

const VIDEO_EXT = /\.(mp4|webm|mkv|avi|mov|wmv|m4v)$/i;
const IMAGE_EXT = /\.(jpe?g|png|bmp|gif|webp)$/i;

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
async function localItem(file) {
  const full = path.normalize(file.trim());
  let st;
  try { st = await fsp.stat(full); } catch { return null; }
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
  return readProject(path.dirname(full), 'local');
}

async function listWallpapers(we = findInstall()) {
  if (!we) return { installed: false, items: [] };
  const sources = [
    [path.join(we.dir, 'projects', 'myprojects'), 'meus'],
    [we.workshop, 'workshop'],
    [path.join(we.dir, 'projects', 'defaultprojects'), 'padrão'],
  ];
  const projects = (await Promise.all(sources.map(async ([dir, source]) => {
    let entries = [];
    try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { return []; }
    return Promise.all(entries.filter((e) => e.isDirectory()).map((e) => readProject(path.join(dir, e.name), source)));
  }))).flat().filter(Boolean);
  // Os do computador vêm primeiro; um que já apareceu (ou que está numa pasta do Wallpaper Engine)
  // não se repete.
  const key = (w) => path.normalize(w.projectFile).toLowerCase();
  const seen = new Set(projects.map(key));
  const local = [];
  const files = localFiles(readJson(path.join(we.dir, 'config.json')));
  for (const item of await Promise.all(files.map(localItem))) {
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
