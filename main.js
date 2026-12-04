// Vitral: painel de controle dos temas do Windows.
const fs = require('fs');
const path = require('path');
const http = require('http');
const { pathToFileURL } = require('url');
const { app, BrowserWindow, Tray, Menu, ipcMain, dialog, protocol, net } = require('electron');

const themes = require('./src/themes');
const we = require('./src/wallpaperEngine');
const rm = require('./src/rainmeter');
const media = require('./src/media');
const { applyTheme } = require('./src/apply');
const { WIDGETS } = require('./src/skins');

const PORT = 47821;
let win = null;
let tray = null;
let quitting = false;

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => showWindow());

protocol.registerSchemesAsPrivileged([{ scheme: 'vfile', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

// ---------- configurações simples (tema ativo) ----------
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
const readSettings = () => { try { return JSON.parse(fs.readFileSync(settingsFile(), 'utf8')); } catch { return {}; } };
const writeSettings = (s) => fs.writeFileSync(settingsFile(), JSON.stringify({ ...readSettings(), ...s }, null, 2));

// ---------- servidor local para o widget de música do Rainmeter ----------
function startServer() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    if (url.pathname === '/np') {
      const np = media.now();
      const clean = (s) => String(s || '').replace(/[|\r\n]/g, ' ');
      const title = np.status === 'Closed' || !np.title ? 'Nada tocando' : np.title;
      return res.end(`${clean(title)}|${clean(np.artist)}|${np.status}`);
    }
    const m = url.pathname.match(/^\/media\/(toggle|next|prev)$/);
    if (m) { media.command(m[1]); return res.end('ok'); }
    res.statusCode = 404;
    res.end('?');
  });
  server.on('error', (e) => console.error('Servidor local:', e.message));
  server.listen(PORT, '127.0.0.1');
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
  const steps = await applyTheme(theme, { port: PORT });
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
    port: PORT,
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
  media.onChange((np) => win?.webContents.send('media', np));
}

app.whenReady().then(async () => {
  // Deixa a interface mostrar imagens locais (prévias do Wallpaper Engine) só por este protocolo.
  protocol.handle('vfile', (req) => {
    const p = decodeURIComponent(new URL(req.url).pathname.replace(/^\//, ''));
    if (!/\.(png|jpe?g|gif|bmp|webp)$/i.test(p)) return new Response('', { status: 403 });
    return net.fetch(pathToFileURL(p).toString());
  });
  registerIpc();
  startServer();
  media.start();
  createWindow();
  await createTray();
  // Para testes: VITRAL_APPLY=id-do-tema aplica o tema ao abrir e mostra o resultado.
  if (process.env.VITRAL_APPLY) console.log(JSON.stringify(await doApply(process.env.VITRAL_APPLY)));
});

app.on('before-quit', () => { quitting = true; media.stop(); });
app.on('window-all-closed', (e) => e.preventDefault());
