// Integração com o Rainmeter: instala o conjunto de widgets "Vitral",
// escreve as variáveis do tema e carrega um layout com os widgets ativos.
const fs = require('fs');
const path = require('path');
const { spawn, execFile } = require('child_process');

const SUITE = 'Vitral';
const SETTINGS_DIR = path.join(process.env.APPDATA || '', 'Rainmeter');
const BACKUP_LAYOUT = 'Antes do Vitral';

function findExe() {
  const candidates = [
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Rainmeter', 'Rainmeter.exe'),
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Rainmeter', 'Rainmeter.exe'),
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

// Os .ini do Rainmeter podem estar em UTF-16 (com BOM) ou em ANSI/UTF-8.
function readIni(file) {
  const buf = fs.readFileSync(file);
  if (buf[0] === 0xff && buf[1] === 0xfe) return buf.toString('utf16le').slice(1);
  return buf.toString('utf8').replace(/^\uFEFF/, '');
}

// Gravamos sempre em UTF-16 LE com BOM: é o formato em que o Rainmeter lê acentos sem erro.
function writeIni(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text.replace(/\r?\n/g, '\r\n'), 'utf16le')]));
}

function skinPath() {
  try {
    const m = readIni(path.join(SETTINGS_DIR, 'Rainmeter.ini')).match(/^SkinPath=(.*)$/m);
    if (m) return m[1].trim();
  } catch {}
  return path.join(process.env.USERPROFILE || '', 'Documents', 'Rainmeter', 'Skins') + '\\';
}

function status() {
  const exe = findExe();
  return { installed: !!exe, exe, skinPath: skinPath(), layouts: listLayouts() };
}

function listLayouts() {
  try {
    return fs.readdirSync(path.join(SETTINGS_DIR, 'Layouts'), { withFileTypes: true })
      .filter((e) => e.isDirectory() && !e.name.startsWith('@') && e.name !== SUITE)
      .map((e) => e.name);
  } catch {
    return [];
  }
}

function suiteDir() {
  return path.join(skinPath(), SUITE);
}

function resourcesDir() {
  return path.join(suiteDir(), '@Resources');
}

// Grava os widgets gerados na pasta de skins do Rainmeter.
// .ini e .inc vão em UTF-16; o resto (scripts Lua) em UTF-8.
function writeSuite(files) {
  for (const [rel, text] of Object.entries(files)) {
    const dst = path.join(suiteDir(), rel);
    if (/\.(ini|inc)$/i.test(rel)) writeIni(dst, text);
    else {
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.writeFileSync(dst, text, 'utf8');
    }
  }
}

// Esvazia uma subpasta de @Resources (ícones, galeria) antes de gravar de novo.
function resetResourceDir(name) {
  const dir = path.join(resourcesDir(), name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// Guarda o layout atual do usuário uma única vez, para ele poder voltar.
function backupCurrentLayout() {
  const dst = path.join(SETTINGS_DIR, 'Layouts', BACKUP_LAYOUT, 'Rainmeter.ini');
  if (fs.existsSync(dst)) return;
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(path.join(SETTINGS_DIR, 'Rainmeter.ini'), dst);
}

// skins: [{ config: 'Vitral\\Relogio', x, y, clickThrough, order }]
function writeLayout(skins) {
  let text = `[Rainmeter]\nSkinPath=${skinPath()}\n\n`;
  for (const s of skins) {
    text += `[${s.config}]\nActive=1\nWindowX=${Math.round(s.x)}\nWindowY=${Math.round(s.y)}\n` +
      `ClickThrough=${s.clickThrough ? 1 : 0}\nDraggable=0\nSnapEdges=0\nKeepOnScreen=0\n` +
      `AlwaysOnTop=-2\nLoadOrder=${s.order || 0}\n\n`;
  }
  writeIni(path.join(SETTINGS_DIR, 'Layouts', SUITE, 'Rainmeter.ini'), text);
}

function bang(...args) {
  const exe = findExe();
  if (!exe) return Promise.reject(new Error('Rainmeter não encontrado'));
  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, { detached: true, stdio: 'ignore', windowsHide: true });
    child.once('error', reject);
    child.once('spawn', () => { child.unref(); resolve(); });
  });
}

const loadLayout = (name) => bang('!LoadLayout', name);

// Linhas do .ini com a seção a que cada uma pertence.
function iniLines(text) {
  let section = null;
  return String(text).split(/\r?\n/).map((line) => {
    const m = line.trim().match(/^\[(.+)\]$/);
    if (m) section = m[1];
    return { line, section, isHeader: !!m };
  });
}

const isSuite = (section) => !!section && section.toLowerCase().startsWith(SUITE.toLowerCase() + '\\');

// Seções "[Vitral\...]" com Active diferente de 0 no Rainmeter.ini.
function activeSuiteConfigs(iniText) {
  return iniLines(iniText)
    .filter(({ line, section, isHeader }) => !isHeader && isSuite(section) && /^\s*Active=\s*[1-9]/i.test(line))
    .map(({ section }) => section);
}

function isRunning() {
  return new Promise((resolve) => {
    execFile('tasklist', ['/FI', 'IMAGENAME eq Rainmeter.exe', '/NH'], { windowsHide: true }, (err, out) =>
      resolve(!err && /Rainmeter\.exe/i.test(out)));
  });
}

// Desliga os widgets do v1 (que agora são desenhados pelo próprio Vitral).
// Com o Rainmeter aberto, manda !DeactivateConfig; fechado, só marca Active=0 no .ini,
// para não abrir o Rainmeter à toa.
async function deactivateSuite() {
  const file = path.join(SETTINGS_DIR, 'Rainmeter.ini');
  let text;
  try { text = readIni(file); } catch { return []; }
  const configs = activeSuiteConfigs(text);
  if (!configs.length) return [];
  if (findExe() && (await isRunning())) {
    for (const c of configs) await bang('!DeactivateConfig', c);
  } else {
    const out = iniLines(text).map(({ line, section, isHeader }) =>
      (!isHeader && configs.includes(section) && /^\s*Active=/i.test(line) ? 'Active=0' : line));
    writeIni(file, out.join('\n'));
  }
  return configs;
}

module.exports = {
  SUITE, BACKUP_LAYOUT, status, skinPath, resourcesDir, writeSuite, resetResourceDir,
  backupCurrentLayout, writeLayout, loadLayout, bang, activeSuiteConfigs, deactivateSuite,
};
