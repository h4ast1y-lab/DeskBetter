// Vitral: painel de controle dos temas do Windows.
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { app, BrowserWindow, Tray, Menu, ipcMain, dialog, protocol, net, shell } = require('electron');

const themes = require('./src/themes');
const we = require('./src/wallpaperEngine');
const rm = require('./src/rainmeter');
const media = require('./src/media');
const { applyTheme, siteIcon, galleryImages } = require('./src/apply');
const desktop = require('./src/desktop');
const surface = require('./src/desktop/surface');
const { isWebUrl } = require('./src/desktop/safe');

const UI_DIR = path.join(__dirname, 'ui');
const WIDGETS = [
  ['Painel', 'Painel de vidro'],
  ['Lateral', 'Barra de sites'],
  ['Relogio', 'Relógio e data'],
  ['Calendario', 'Calendário'],
  ['Saudacao', 'Saudação'],
  ['Galeria', 'Galeria de imagens'],
  ['Player', 'Player de música'],
];
let win = null;
let tray = null;
let quitting = false;

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => showWindow());

protocol.registerSchemesAsPrivileged([
  { scheme: 'vfile', privileges: { standard: true, secure: true, supportFetchAPI: true } },
  { scheme: 'vitral', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

// ---------- configurações simples (tema ativo) ----------
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
const readSettings = () => { try { return JSON.parse(fs.readFileSync(settingsFile(), 'utf8')); } catch { return {}; } };
const writeSettings = (s) => fs.writeFileSync(settingsFile(), JSON.stringify({ ...readSettings(), ...s }, null, 2));

const vfileUrl = (file) => `vfile://local/${encodeURIComponent(file)}`;

// ---------- protocolos ----------
function registerProtocols() {
  // Imagens locais (prévias do Wallpaper Engine, ícones de sites, galeria).
  protocol.handle('vfile', (req) => {
    const p = decodeURIComponent(new URL(req.url).pathname.replace(/^\//, ''));
    if (!/\.(png|jpe?g|gif|bmp|webp)$/i.test(p)) return new Response('', { status: 403 });
    return net.fetch(pathToFileURL(p).toString());
  });
  // Páginas dos cartões da área de trabalho: só arquivos dentro da pasta ui.
  protocol.handle('vitral', async (req) => {
    const url = new URL(req.url);
    const file = path.normalize(path.join(UI_DIR, decodeURIComponent(url.pathname)));
    if (url.host !== 'app' || !file.startsWith(UI_DIR + path.sep)) return new Response('', { status: 403 });
    const res = await net.fetch(pathToFileURL(file).toString());
    if (!/\.m?js$/i.test(file)) return res;
    return new Response(res.body, { status: res.status, headers: { 'content-type': 'text/javascript; charset=utf-8' } });
  });
}

// ---------- janela e bandeja ----------
function createWindow() {
  win = new BrowserWindow({
    width: 1240,
    height: 800,
    minWidth: 1020,
    minHeight: 640,
    show: false,
    title: 'Vitral',
    backgroundColor: '#00000000',
    backgroundMaterial: 'acrylic',
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#00000000', symbolColor: '#e8e6f0', height: 44 },
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true },
  });
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
  win.once('ready-to-show', () => win.show());
  // Para testes: VITRAL_SHOT=arquivo.png salva uma captura da janela depois de carregar.
  if (process.env.VITRAL_SHOT) {
    win.webContents.once('did-finish-load', () => setTimeout(async () => {
      const img = await win.webContents.capturePage();
      fs.writeFileSync(process.env.VITRAL_SHOT, img.toPNG());
      console.log('captura salva');
    }, 3000));
  }
  win.webContents.on('console-message', (e) => { if (e.level === 'error' || e.level === 3) console.log('[ui]', e.message); });
  win.on('close', (e) => {
    if (!quitting) { e.preventDefault(); win.hide(); }
  });
}

function showWindow() {
  if (!win) return createWindow();
  win.show();
  win.focus();
}

async function createTray() {
  const icon = await app.getFileIcon(process.execPath, { size: 'small' });
  tray = new Tray(icon);
  tray.setToolTip('Vitral');
  tray.on('click', showWindow);
  refreshTrayMenu();
}

function refreshTrayMenu() {
  if (!tray) return;
  const active = readSettings().activeTheme;
  const items = themes.list().map((t) => ({
    label: t.name,
    type: 'radio',
    checked: t.id === active,
    click: () => doApply(t.id),
  }));
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Abrir o Vitral', click: showWindow },
    { type: 'separator' },
    { label: 'Aplicar tema', enabled: false },
    ...items,
    { type: 'separator' },
    { label: 'Sair', click: () => { quitting = true; app.quit(); } },
  ]));
}

async function doApply(id) {
  const theme = themes.list().find((t) => t.id === id);
  if (!theme) return [{ ok: false, text: 'Tema não encontrado' }];
  const steps = await applyTheme(theme);
  writeSettings({ activeTheme: id });
  refreshTrayMenu();
  win?.webContents.send('theme-applied', { id, steps });
  return steps;
}

// ---------- comunicação com a interface ----------
function registerIpc() {
  ipcMain.handle('status', () => ({
    wallpaperEngine: !!we.findInstall(),
    rainmeter: rm.status(),
    activeTheme: readSettings().activeTheme || null,
    widgets: WIDGETS,
  }));
  ipcMain.handle('themes:list', () => themes.list());
  ipcMain.handle('themes:defaults', () => themes.defaults());
  ipcMain.handle('themes:save', (_e, t) => { const saved = themes.save(t); refreshTrayMenu(); return saved; });
  ipcMain.handle('themes:remove', (_e, id) => { themes.remove(id); refreshTrayMenu(); return true; });
  ipcMain.handle('themes:apply', (_e, id) => doApply(id));
  ipcMain.handle('wallpapers:list', () => we.listWallpapers());
  ipcMain.handle('media:now', () => media.now());
  ipcMain.handle('media:command', (_e, cmd) => media.command(cmd));
  ipcMain.handle('pick:folder', async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'] });
    return r.canceled ? null : r.filePaths[0];
  });
  ipcMain.handle('pick:program', async () => {
    const r = await dialog.showOpenDialog(win, {
      properties: ['openFile'],
      filters: [{ name: 'Programas e atalhos', extensions: ['exe', 'lnk', 'bat', 'cmd', 'url'] }, { name: 'Todos', extensions: ['*'] }],
    });
    return r.canceled ? null : r.filePaths[0];
  });
  media.onChange((np) => {
    win?.webContents.send('media', np);
    desktop.send('media', np);
  });
  registerDesktopIpc();
}

// Pedidos do anfitrião dos cartões; qualquer outra página é ignorada.
function registerDesktopIpc() {
  const fromHost = (e) => desktop.isHost(e.sender);
  ipcMain.handle('desktop:getLayout', (e) => (fromHost(e) ? desktop.getLayout() : null));
  ipcMain.handle('desktop:setCard', (e, name, spec) => {
    const r = spec?.rect;
    const ok = r && ['x', 'y', 'width', 'height'].every((k) => Number.isFinite(r[k]));
    if (!fromHost(e) || typeof name !== 'string' || !ok) return false;
    surface.setCard(name, {
      rect: { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) },
      radius: Number(spec.radius) || 0,
      blur: !!spec.blur,
      clickThrough: !!spec.clickThrough,
    });
    return true;
  });
  ipcMain.handle('desktop:openUrl', (e, url) => {
    if (fromHost(e) && isWebUrl(url)) shell.openExternal(url);
  });
  ipcMain.handle('desktop:siteIcon', async (e, url) => {
    if (!fromHost(e) || !isWebUrl(url)) return null;
    const file = await siteIcon(url).catch(() => null);
    return file ? vfileUrl(file) : null;
  });
  ipcMain.handle('desktop:gallery', (e) =>
    (fromHost(e) ? galleryImages(desktop.currentTheme()?.galleryFolder).map(vfileUrl) : []));
  ipcMain.handle('desktop:openGallery', (e) => {
    const folder = desktop.currentTheme()?.galleryFolder;
    if (fromHost(e) && folder) shell.openPath(folder);
  });
}

// Quando o Explorador reinicia, o Wallpaper Engine às vezes fica sem desenhar o papel de parede.
function reapplyWallpaper() {
  setTimeout(() => {
    const theme = themes.list().find((t) => t.id === readSettings().activeTheme);
    const file = theme?.wallpaper?.projectFile;
    if (file && fs.existsSync(file)) we.applyWallpaper(file, theme.monitor).catch(() => {});
  }, 3000);
}

// Ao abrir, volta a mostrar os widgets do tema ativo (o papel de parede o Wallpaper Engine já guarda).
async function restoreActiveTheme() {
  const theme = themes.list().find((t) => t.id === readSettings().activeTheme);
  if (!theme || theme.rainmeter.mode === 'layout') return;
  await rm.deactivateSuite().catch(() => {});
  await desktop.applyDesktopTheme(theme);
}

app.whenReady().then(async () => {
  registerProtocols();
  registerIpc();
  media.start();
  await desktop.startDesktop({ preload: path.join(__dirname, 'preload.js'), onExplorerRestart: reapplyWallpaper });
  createWindow();
  await createTray();
  // Para testes: VITRAL_APPLY=id-do-tema aplica o tema ao abrir e mostra o resultado.
  if (process.env.VITRAL_APPLY) console.log(JSON.stringify(await doApply(process.env.VITRAL_APPLY)));
  else await restoreActiveTheme();
});

app.on('before-quit', () => { quitting = true; media.stop(); });
app.on('window-all-closed', (e) => e.preventDefault());
