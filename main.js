// Vitral: painel de controle dos temas do Windows.
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { Readable } = require('stream');
const { spawn } = require('child_process');
const { app, BrowserWindow, Tray, Menu, ipcMain, dialog, protocol, net, shell, Notification } = require('electron');

const themes = require('./src/themes');
const profileLib = require('./src/profile');
const { createAgenda } = require('./src/agenda');
const we = require('./src/wallpaperEngine');
const { fillPreviews } = require('./src/wallpaperPreview');
const rm = require('./src/rainmeter');
const media = require('./src/media');
const { applyTheme, siteIcon, galleryImages } = require('./src/apply');
const desktop = require('./src/desktop');
const surface = require('./src/desktop/surface');
const { toWebUrl } = require('./src/desktop/safe');
const { itemIcon } = require('./src/desktop/itemIcons');
const { createIconsGuard } = require('./src/desktop/iconsGuard');
const watchdog = require('./src/watchdog');
const { readItopBoxes, itopGroups } = require('./src/desktop/itopImport');
const { createStartup } = require('./src/startup');
const w32 = require('./src/native/win32');
const { createBrowser } = require('./src/browser');

const UI_DIR = path.join(__dirname, 'ui');
const APP_ICON = path.join(__dirname, 'installer', 'vitral.ico');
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
let icons = null; // guarda dos ícones do Windows
let browser = null; // navegador do Vitral (src/browser)

// Uma segunda cópia só chama a primeira e sai, sem tocar na área de trabalho nem nos ícones.
const isPrimary = app.requestSingleInstanceLock();
if (!isPrimary) app.quit();
app.on('second-instance', () => showWindow());

protocol.registerSchemesAsPrivileged([
  { scheme: 'vfile', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
  { scheme: 'vitral', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

// ---------- configurações simples (tema ativo) ----------
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
const readSettings = () => { try { return JSON.parse(fs.readFileSync(settingsFile(), 'utf8')); } catch { return {}; } };
const writeSettings = (s) => fs.writeFileSync(settingsFile(), JSON.stringify({ ...readSettings(), ...s }, null, 2));

const vfileUrl = (file) => `vfile://local/${encodeURIComponent(file)}`;

// ---------- perfil (nome e foto da saudação, o mesmo em todos os temas) ----------
const profileDir = () => path.join(app.getPath('userData'), 'perfil');

// Antes do perfil, o nome ficava em cada tema: na primeira vez vale o do tema ativo.
function readProfile() {
  const s = readSettings();
  const legacy = s.profile ? null : themes.list().find((t) => t.id === s.activeTheme)?.userName;
  const p = profileLib.normalize(s.profile, legacy);
  const photoOk = p.photo && path.dirname(p.photo) === profileDir() && fs.existsSync(p.photo);
  return { name: p.name, photo: photoOk ? p.photo : null };
}

// O mesmo perfil, com a foto como endereço que as páginas conseguem abrir.
const profileView = (p = readProfile()) => ({ name: p.name, photo: p.photo ? vfileUrl(p.photo) : null });

function saveProfile(p) {
  writeSettings({ profile: { name: p.name, photo: p.photo } });
  desktop.setProfile(profileView(p)).catch((err) => console.error('[vitral] perfil:', err.message));
  return profileView(p);
}

// ---------- protocolos ----------
// Vídeos (bloco de mídia das outras telas): o player pede pedaços do arquivo (Range) para tocar em loop.
const VIDEO = /\.(mp4|m4v|webm)$/i;
const VIDEO_TYPES = { '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm' };
function videoResponse(file, range) {
  let size;
  try { size = fs.statSync(file).size; } catch { return new Response('', { status: 404 }); }
  const type = VIDEO_TYPES[path.extname(file).toLowerCase()];
  const m = /^bytes=(\d*)-(\d*)$/.exec(range || '');
  let start = 0;
  let end = size - 1;
  if (m && (m[1] || m[2])) {
    if (m[1]) { start = Number(m[1]); if (m[2]) end = Math.min(size - 1, Number(m[2])); }
    else start = Math.max(0, size - Number(m[2]));
    if (start > end || start >= size) return new Response('', { status: 416, headers: { 'content-range': `bytes */${size}` } });
  }
  const body = Readable.toWeb(fs.createReadStream(file, { start, end }));
  const headers = { 'content-type': type, 'accept-ranges': 'bytes', 'content-length': String(end - start + 1) };
  if (m) headers['content-range'] = `bytes ${start}-${end}/${size}`;
  return new Response(body, { status: m ? 206 : 200, headers });
}

function registerProtocols() {
  // Imagens locais (prévias do Wallpaper Engine, ícones de sites, galeria).
  protocol.handle('vfile', (req) => {
    const p = decodeURIComponent(new URL(req.url).pathname.replace(/^\//, ''));
    if (VIDEO.test(p)) return videoResponse(p, req.headers.get('range'));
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
    ...(fs.existsSync(APP_ICON) ? { icon: APP_ICON } : {}),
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
  win.on('closed', () => { win = null; });
}

function showWindow() {
  if (!win || win.isDestroyed()) return createWindow();
  if (win.isMinimized()) win.restore(); // show() sozinho não tira a janela da barra de tarefas
  win.show();
  win.focus();
}

async function createTray() {
  const icon = fs.existsSync(APP_ICON) ? APP_ICON : await app.getFileIcon(process.execPath, { size: 'small' });
  tray = new Tray(icon);
  tray.setToolTip('Vitral');
  tray.on('click', showWindow);
  refreshTrayMenu();
}

// ---------- ícones do Windows e início com o Windows ----------
// Os ícones ficam escondidos enquanto as caixas estão na tela. Um vigia separado os devolve se
// o Vitral cair; ao sair (ou ao desligar o PC) o próprio Vitral os devolve.
function startIconsGuard() {
  const flagFile = path.join(app.getPath('userData'), 'icones-escondidos.flag');
  icons = createIconsGuard({ setVisible: (v) => w32.setDesktopIconsVisible(v), flagFile });
  icons.recoverIfNeeded(); // a última sessão terminou sem devolver os ícones
  spawn(watchdog.ensureVigiaExe(process.execPath), [path.join(__dirname, 'src', 'watchdog.js'), '--launch', String(process.pid), flagFile], {
    ...watchdog.detachedOpts,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
  }).unref();
  showWindowsIcons(!!readSettings().showWindowsIcons);
}

// true: ícones do Windows à vista e caixas desligadas; false: o contrário.
function showWindowsIcons(show) {
  desktop.setBoxesEnabled(!show);
  if (show) icons.restore();
  else icons.hide();
}

function setWindowsIcons(show) {
  writeSettings({ showWindowsIcons: show });
  showWindowsIcons(show);
  refreshTrayMenu();
}

// Ao entrar no Windows o Vitral abre só na bandeja, sem a janela do editor. O atalho fica na pasta
// Inicializar (src/startup.js diz por que não a chave Run); legacyLoginItem é a entrada antiga.
const legacyLoginItem = () => ({ path: process.execPath, args: [app.getAppPath(), '--hidden'] });
let startup = null;
const getStartup = () => startup ??= createStartup({
  startupDir: path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup'),
  execPath: process.execPath,
  appPath: app.getAppPath(),
  writeShortcut: (file, operation, options) => shell.writeShortcutLink(file, operation, options),
  legacyIsOn: () => app.getLoginItemSettings(legacyLoginItem()).openAtLogin,
  removeLegacy: () => app.setLoginItemSettings({ openAtLogin: false, ...legacyLoginItem() }),
});
const startsWithWindows = () => getStartup().isOn();

function setStartWithWindows(on) {
  try { getStartup().setOn(!!on); } catch (err) { console.error('[vitral] iniciar com o Windows:', err.message); }
  refreshTrayMenu();
}

// Ligado por padrão uma única vez; se o usuário desmarcar, fica desmarcado.
function applyStartDefault() {
  if (readSettings().startDefaultApplied) {
    try { getStartup().refresh(); } catch (err) { console.error('[vitral] iniciar com o Windows:', err.message); }
    return;
  }
  setStartWithWindows(true);
  writeSettings({ startDefaultApplied: true });
}

function refreshTrayMenu() {
  if (!tray) return;
  const s = readSettings();
  const active = s.activeTheme;
  const items = themes.list().map((t) => ({
    label: t.name,
    type: 'radio',
    checked: t.id === active,
    click: () => doApply(t.id).catch((err) => console.error('[vitral] aplicar tema:', err.message)),
  }));
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Abrir o Vitral', click: showWindow },
    { label: 'Abrir o navegador (LibreWolf)', click: () => browser?.open() },
    { label: 'Personalizar o navegador…', click: () => browser?.openSettings() },
    { type: 'separator' },
    { label: 'Aplicar tema', enabled: false },
    ...items,
    { type: 'separator' },
    { label: 'Mostrar ícones do Windows', type: 'checkbox', checked: !!s.showWindowsIcons, click: (item) => setWindowsIcons(item.checked) },
    { label: 'Iniciar com o Windows', type: 'checkbox', checked: startsWithWindows(), click: (item) => setStartWithWindows(item.checked) },
    { label: 'Abrir links no navegador do Vitral', type: 'checkbox', checked: linksInBrowser(), click: (item) => { writeSettings({ linksInBrowser: item.checked }); refreshTrayMenu(); } },
    { label: 'Exportar tema para Brave/Helium…', click: () => exportBrowserTheme() },
    { type: 'separator' },
    { label: 'Sair', click: () => { quitting = true; app.quit(); } },
  ]));
}

// ---------- navegador do Vitral (LibreWolf com perfil do Vitral, src/browser) ----------
const activeThemeOrDefault = () => themes.list().find((t) => t.id === readSettings().activeTheme) || themes.defaults();
const linksInBrowser = () => readSettings().linksInBrowser !== false;
function exportBrowserTheme() {
  return browser?.exportChromeTheme(win && win.isVisible() ? win : null)
    .catch((err) => dialog.showErrorBox('Vitral', `Não deu para exportar o tema: ${err.message}`));
}

async function doApply(id) {
  const theme = themes.list().find((t) => t.id === id);
  if (!theme) return [{ ok: false, text: 'Tema não encontrado' }];
  let steps;
  try {
    steps = await applyTheme(theme);
  } catch (err) {
    return [{ ok: false, text: `Não deu para aplicar o tema: ${err.message}` }];
  }
  writeSettings({ activeTheme: id });
  refreshTrayMenu();
  browser?.applyTheme();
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
  ipcMain.handle('themes:save', (_e, t) => { const saved = themes.save(t); refreshTrayMenu(); browser?.applyTheme(); return saved; });
  const fromEditor = (e) => !!win && !win.isDestroyed() && e.sender === win.webContents;
  ipcMain.handle('browser:open', (e) => { if (fromEditor(e)) browser?.open(); });
  ipcMain.handle('browser:settings', (e) => { if (fromEditor(e)) browser?.openSettings(); });
  ipcMain.handle('browser:exportTheme', (e) => (fromEditor(e) ? exportBrowserTheme() : null));
  ipcMain.handle('themes:remove', (_e, id) => { themes.remove(id); refreshTrayMenu(); return true; });
  ipcMain.handle('themes:apply', (_e, id) => doApply(id));
  ipcMain.handle('wallpapers:list', () => fillPreviews(we.listWallpapers()));
  ipcMain.handle('media:now', () => media.now());
  ipcMain.handle('media:command', (_e, cmd) => media.command(cmd));
  ipcMain.handle('pick:folder', async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'] });
    return r.canceled ? null : r.filePaths[0];
  });
  media.onChange((np) => {
    win?.webContents.send('media', np);
    desktop.send('media', np);
  });
  registerProfileIpc();
  registerDesktopIpc();
}

// Perfil: só o editor muda. A foto chega já recortada (PNG quadrado) pelo próprio editor.
function registerProfileIpc() {
  const fromEditor = (e) => !!win && !win.isDestroyed() && e.sender === win.webContents;
  ipcMain.handle('profile:get', (e) => (fromEditor(e) ? profileView() : null));
  ipcMain.handle('profile:setName', (e, name) => {
    if (!fromEditor(e)) return null;
    return saveProfile({ ...readProfile(), name: profileLib.cleanName(name) || profileLib.DEFAULT_NAME });
  });
  ipcMain.handle('profile:pickPhoto', async (e) => {
    if (!fromEditor(e)) return null;
    const r = await dialog.showOpenDialog(win, {
      title: 'Escolher foto do perfil',
      properties: ['openFile'],
      filters: [{ name: 'Imagens', extensions: ['png', 'jpg', 'jpeg', 'gif', 'bmp', 'webp'] }],
    });
    if (r.canceled || !r.filePaths[0]) return null;
    try {
      return { dataUrl: profileLib.readSource(r.filePaths[0]) };
    } catch (err) {
      return { error: err.message };
    }
  });
  ipcMain.handle('profile:savePhoto', (e, dataUrl) => {
    if (!fromEditor(e)) return null;
    const buf = profileLib.decodePhoto(dataUrl);
    if (!buf) return { error: 'Não deu para guardar essa foto.' };
    return saveProfile({ ...readProfile(), photo: profileLib.writePhoto(profileDir(), buf) });
  });
  ipcMain.handle('profile:removePhoto', (e) => {
    if (!fromEditor(e)) return null;
    profileLib.removePhotos(profileDir());
    return saveProfile({ ...readProfile(), photo: null });
  });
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
  // Endereços sem "https://" (o editor aceita "youtube.com") ganham o https:// aqui.
  ipcMain.handle('desktop:openUrl', (e, url) => {
    const web = toWebUrl(url);
    if (!fromHost(e) || !web) return;
    if (linksInBrowser() && browser) browser.open(web);
    else shell.openExternal(web).catch(() => {});
  });
  ipcMain.handle('desktop:siteIcon', async (e, url) => {
    const web = toWebUrl(url);
    if (!fromHost(e) || !web) return null;
    const file = await siteIcon(web).catch(() => null);
    return file ? vfileUrl(file) : null;
  });
  ipcMain.handle('desktop:gallery', (e) =>
    (fromHost(e) ? galleryImages(desktop.currentTheme()?.galleryFolder).map(vfileUrl) : []));
  ipcMain.handle('desktop:openGallery', (e) => {
    const folder = desktop.currentTheme()?.galleryFolder;
    if (fromHost(e) && folder) shell.openPath(folder);
  });
  // Clique na pílula da saudação: abre o editor na aba Perfil.
  ipcMain.handle('desktop:openProfile', (e) => { if (fromHost(e)) openEditorTab({ tab: 'perfil' }); });
  ipcMain.handle('system:now', (e) => (fromHost(e) ? desktop.systemNow() : null));
  ipcMain.handle('system:procsWatch', (e, on) => { if (fromHost(e)) desktop.watchProcs(!!on); });
  ipcMain.handle('system:kill', (e, name) => (fromHost(e) ? desktop.killProcess(name) : null));
  ipcMain.handle('screens:list', () => desktop.listScreens());
  // GIF ou vídeo do bloco de mídia das outras telas.
  ipcMain.handle('screens:pickMedia', async (e) => {
    if (!win || win.isDestroyed() || e.sender !== win.webContents) return null;
    const r = await dialog.showOpenDialog(win, {
      title: 'Escolher GIF ou vídeo',
      properties: ['openFile'],
      filters: [{ name: 'GIF, imagens e vídeos', extensions: ['gif', 'webp', 'png', 'jpg', 'jpeg', 'mp4', 'm4v', 'webm'] }],
    });
    return r.canceled || !r.filePaths[0] ? null : { path: r.filePaths[0], url: vfileUrl(r.filePaths[0]) };
  });
  ipcMain.handle('agenda:raise', (e) => (fromHost(e) ? desktop.raiseStage() : false));
  ipcMain.handle('agenda:lower', (e) => { if (fromHost(e)) desktop.lowerStage(); });
  ipcMain.handle('agenda:range', (e, from, to) => (fromHost(e) && agenda ? agenda.range(from, to) : {}));
  ipcMain.handle('agenda:update', (e, op) => (fromHost(e) && agenda ? agenda.update(op) : { ok: false, error: 'Agenda indisponível' }));
  registerBoxIpc(fromHost);
}

// ---------- agenda e lembretes ----------
let agenda = null;
const notices = new Set(); // avisos na tela (sem referência, o clique no aviso se perde)

function showReminder(r) {
  if (!Notification.isSupported()) return;
  const n = new Notification({
    title: r.late ? `Lembrete das ${r.time} (atrasado)` : `Lembrete · ${r.time}`,
    body: r.text,
    ...(fs.existsSync(APP_ICON) ? { icon: APP_ICON } : {}),
  });
  notices.add(n);
  const forget = () => notices.delete(n);
  n.on('click', () => { forget(); desktop.send('agenda:open', r.day); });
  n.on('close', forget);
  n.on('failed', (_e, err) => { forget(); console.error('[vitral] lembrete:', err); });
  n.show();
}

function checkReminders() {
  if (!agenda) return;
  for (const r of agenda.due(new Date())) {
    agenda.notified(r.id, r.day);
    showReminder(r);
  }
}

function startAgenda() {
  agenda = createAgenda({
    file: path.join(app.getPath('userData'), 'agenda.json'),
    onChange: () => desktop.send('agenda:changed'),
  });
  setTimeout(checkReminders, 5000);
  setInterval(checkReminders, 20000);
}

// ---------- caixas ----------
const fromVitral = (e) => desktop.isHost(e.sender) || (win && !win.isDestroyed() && e.sender === win.webContents);
const boxItem = (id) => desktop.boxService()?.item(id);

function openItem(item) {
  if (!item) return;
  if (item.kind === 'recycle') {
    spawn('explorer.exe', ['shell:RecycleBinFolder'], { detached: true, stdio: 'ignore' }).unref();
  } else {
    shell.openPath(item.path);
  }
}

async function trashItem(item) {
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

// Abre o editor numa aba: { tab, action, boxId }. Renomear, criar e apagar caixas ficam na aba
// Caixas; nome e foto, na aba Perfil.
function openEditorTab(request) {
  showWindow();
  // Aberto escondido (início com o Windows), o editor acabou de ser criado: espera a página.
  const send = () => win.webContents.send('open-tab', request);
  if (win.webContents.isLoading()) win.webContents.once('did-finish-load', send);
  else send();
}
const openBoxesTab = (action, boxId) => openEditorTab({ tab: 'caixas', action, boxId });

function registerBoxIpc(fromHost) {
  ipcMain.handle('boxes:get', (e) => (fromHost(e) ? desktop.getBoxes() : fromVitral(e) ? desktop.boxService()?.state() : null));
  ipcMain.handle('boxes:update', (e, op) => (fromVitral(e) ? desktop.boxService()?.update(op) : null));
  ipcMain.handle('boxes:icon', async (e, id) => {
    if (!fromHost(e)) return null;
    const file = await itemIcon(boxItem(id)).catch(() => null);
    return file ? vfileUrl(file) : null;
  });
  ipcMain.handle('boxes:open', (e, id) => { if (fromHost(e)) openItem(boxItem(id)); });
  ipcMain.handle('boxes:itemMenu', (e, id) => {
    const item = boxItem(id);
    const svc = desktop.boxService();
    if (!fromHost(e) || !item) return;
    const box = svc.boxOf(id);
    const recycle = item.kind === 'recycle';
    Menu.buildFromTemplate([
      { label: 'Abrir', click: () => openItem(item) },
      { label: 'Mostrar no Explorador', enabled: !recycle, click: () => shell.showItemInFolder(item.path) },
      { type: 'separator' },
      { label: 'Mover para a Lixeira…', enabled: !recycle, click: () => trashItem(item) },
      { label: 'Tirar da caixa', enabled: !!box && box.id !== 'novos', click: () => svc.update({ type: 'move', itemId: id, toBoxId: 'novos' }) },
    ]).popup({ window: surface.windowOf(`caixa:${box?.id}`) });
  });
  ipcMain.handle('boxes:boxMenu', (e, id) => {
    if (!fromHost(e)) return;
    Menu.buildFromTemplate([
      { label: 'Renomear…', click: () => openBoxesTab('rename', id) },
      { label: 'Nova caixa…', click: () => openBoxesTab('create', id) },
      { type: 'separator' },
      { label: 'Apagar caixa…', enabled: id !== 'novos', click: () => openBoxesTab('delete', id) },
    ]).popup({ window: surface.windowOf(`caixa:${id}`) });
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

// Ao abrir, volta a mostrar os widgets e as caixas do tema ativo (o papel de parede o Wallpaper
// Engine já guarda). Sem tema ativo, mostra só as caixas, com as cores padrão.
async function restoreActiveTheme() {
  const active = themes.list().find((t) => t.id === readSettings().activeTheme);
  if (active && active.rainmeter.mode !== 'layout') await rm.deactivateSuite().catch(() => {});
  await desktop.applyDesktopTheme(active || { ...themes.defaults(), rainmeter: { mode: 'layout', layout: '' } });
}

app.whenReady().then(async () => {
  if (!isPrimary) return;
  registerProtocols();
  registerIpc();
  browser = createBrowser({ uiDir: UI_DIR, preload: path.join(__dirname, 'src', 'browser', 'preload.js'), icon: APP_ICON, getTheme: activeThemeOrDefault });
  media.start();
  // Primeira organização: as caixas do iTop, uma única vez.
  const firstOrganization = !readSettings().itopImported;
  await desktop.startDesktop({
    boxImport: firstOrganization ? itopGroups(readItopBoxes()) : null,
    preload: path.join(__dirname, 'preload.js'),
    onExplorerRestart: reapplyWallpaper,
    onSessionEnd: () => icons?.restore(),
    boxDirs: [app.getPath('desktop'), path.join(process.env.PUBLIC || 'C:\\Users\\Public', 'Desktop')],
    boxFile: path.join(app.getPath('userData'), 'boxes.json'),
  });
  if (firstOrganization) writeSettings({ itopImported: true });
  await desktop.setProfile(profileView());
  startAgenda();
  startIconsGuard();
  applyStartDefault();
  if (!process.argv.includes('--hidden')) createWindow();
  await createTray();
  // Para testes: VITRAL_APPLY=id-do-tema aplica o tema ao abrir e mostra o resultado.
  if (process.env.VITRAL_APPLY) console.log(JSON.stringify(await doApply(process.env.VITRAL_APPLY)));
  else await restoreActiveTheme();
});

app.on('before-quit', () => {
  quitting = true;
  media.stop();
  desktop.stopSystem();
  desktop.boxService()?.stop();
  icons?.restore();
});
app.on('window-all-closed', (e) => e.preventDefault());
