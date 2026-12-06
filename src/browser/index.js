// Navegador do Vitral: o LibreWolf (motor Gecko, do Firefox) com um perfil só do Vitral. O Vitral escreve
// nesse perfil as cores do tema (userChrome.css), a nova aba (userContent.css) e a privacidade (user.js),
// e abre os links nele. Esta janela pequena é só para personalizar e baixar/atualizar o LibreWolf.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { BrowserWindow, ipcMain, dialog, shell, app, nativeImage, net } = require('electron');
const LW = require('./librewolf');
const PF = require('./profile');
const { chromeTheme, folderName } = require('./chromeTheme');

const UPDATE_EVERY = 3 * 24 * 3600 * 1000; // procura versão nova do LibreWolf a cada 3 dias
const BG_FILE = 'vitral-fundo.jpg';

function createBrowser({ uiDir, preload, icon, getTheme }) {
  let win = null; // janela "Personalizar o navegador"
  let busy = null; // { phase, pct } enquanto baixa/instala
  let lastError = null;
  let pendingUrls = []; // links pedidos enquanto o LibreWolf ainda baixa
  let systemExe = null; // LibreWolf instalado no Windows (procurado uma vez)
  let systemSearched = false;
  let changedWhileOpen = false;

  const userData = () => app.getPath('userData');
  const root = () => path.join(userData(), 'librewolf');
  const profileDir = () => path.join(root(), 'perfil');
  const lookDir = () => path.join(userData(), 'navegador');
  const photoFile = () => path.join(lookDir(), 'fundo.jpg');
  const fetchFn = (url, opts) => net.fetch(url, opts);

  // ---------- configurações (as mesmas do navegador antigo, no mesmo arquivo) ----------
  const cfgFile = () => path.join(userData(), 'navegador.json');
  let cfg = null;
  const config = () => {
    if (cfg) return cfg;
    let raw = {};
    try { raw = JSON.parse(fs.readFileSync(cfgFile(), 'utf8')); } catch { /* primeira vez */ }
    cfg = {
      look: PF.cleanLook(raw.look),
      privacy: PF.cleanPrivacy(raw.privacy),
      // Favoritos do navegador antigo viram atalhos da nova aba na primeira abertura.
      bookmarks: PF.cleanMarks(raw.bookmarks),
      // Ajustes de uma vez só que já foram para o LibreWolf (o antigo pinsDone = atalhos).
      applied: Array.isArray(raw.applied) ? raw.applied.filter((k) => PF.ONCE.includes(k)) : raw.pinsDone ? ['pins'] : [],
      extensions: PF.cleanExtensions(raw.extensions),
      // Extensões que o Vitral já pôs no perfil. Se o usuário tirar uma pelo LibreWolf, ela não volta sozinha.
      extDone: Array.isArray(raw.extDone) ? raw.extDone.filter((id) => PF.EXTENSIONS.some((e) => e.id === id)) : [],
      exePath: typeof raw.exePath === 'string' ? raw.exePath : null,
      lastCheck: Number(raw.lastCheck) || 0,
      oldCleaned: !!raw.oldCleaned,
    };
    return cfg;
  };
  const saveConfig = () => {
    try { fs.writeFileSync(cfgFile(), JSON.stringify(config(), null, 2)); } catch (err) { console.error('[navegador] salvar:', err.message); }
  };

  // ---------- qual LibreWolf usar ----------
  // 1) o que o usuário escolheu; 2) o portátil baixado pelo Vitral; 3) o instalado no Windows.
  async function findSystem() {
    if (systemSearched) return systemExe;
    systemSearched = true;
    systemExe = LW.systemCandidates().find(LW.exists) || null;
    if (!systemExe) {
      const reg = await LW.registryPath().catch(() => null);
      if (LW.exists(reg)) systemExe = reg;
    }
    return systemExe;
  }
  function current() {
    const c = config();
    if (LW.exists(c.exePath)) return { exe: c.exePath, source: 'escolhido' };
    const st = LW.readState(root());
    if (LW.exists(st.exe)) return { exe: st.exe, source: 'vitral', tag: st.tag };
    if (LW.exists(systemExe)) return { exe: systemExe, source: 'sistema' };
    return null;
  }
  const running = () => LW.profileInUse(profileDir());

  // ---------- perfil ----------
  // Fundo da nova aba: a foto do usuário ou o papel de parede do tema, reduzido (no máximo 2560 px).
  function writeBackground(chromeDir) {
    const { bg } = config().look;
    const src = bg === 'foto' ? photoFile() : bg === 'tema' ? getTheme()?.wallpaper?.preview : null;
    const dest = path.join(chromeDir, BG_FILE);
    if (!src || !fs.existsSync(src)) { fs.rmSync(dest, { force: true }); return null; }
    try {
      let img = nativeImage.createFromPath(src);
      if (img.isEmpty()) return null;
      if (img.getSize().width > 2560) img = img.resize({ width: 2560, quality: 'good' });
      fs.writeFileSync(dest, img.toJPEG(86));
      return `${BG_FILE}?v=${Date.now().toString(36)}`;
    } catch (err) {
      console.error('[navegador] fundo:', err.message);
      return null;
    }
  }

  function writeProfile() {
    const c = config();
    const dir = profileDir();
    const chromeDir = path.join(dir, 'chrome');
    fs.mkdirSync(chromeDir, { recursive: true });
    const theme = getTheme();
    const background = writeBackground(chromeDir);
    const once = PF.ONCE.filter((k) => !c.applied.includes(k));
    fs.writeFileSync(path.join(dir, 'user.js'), PF.userJs({ theme, look: c.look, privacy: c.privacy, marks: c.bookmarks, once }));
    fs.writeFileSync(path.join(chromeDir, 'userChrome.css'), PF.userChrome({ theme, look: c.look }));
    fs.writeFileSync(path.join(chromeDir, 'userContent.css'), PF.userContent({ theme, look: c.look, background }));
    return once.length > 0;
  }

  // O navegador antigo (Electron) guardava cookies e uma lista de rastreadores: sai tudo, uma vez.
  function cleanOldBrowser() {
    const c = config();
    if (c.oldCleaned) return;
    for (const p of [path.join(userData(), 'Partitions', 'navegador'), path.join(lookDir(), 'lista-rastreadores.txt')]) {
      try { fs.rmSync(p, { recursive: true, force: true }); } catch { /* fica para a próxima */ }
    }
    c.oldCleaned = true;
    saveConfig();
  }

  // ---------- extensões ----------
  // Baixadas do addons.mozilla.org para uma pasta de espera; na hora de abrir o LibreWolf (fechado),
  // são copiadas para a pasta "extensions" do perfil. Depois o próprio LibreWolf as atualiza.
  const extCache = () => path.join(root(), 'extensoes');
  const extFile = (dir, e) => path.join(dir, `${e.id}.xpi`);
  const missing = () => PF.EXTENSIONS.filter((e) => config().extensions[e.key] && !config().extDone.includes(e.id) && !LW.exists(extFile(extCache(), e)));
  let prefetching = null;
  function prefetchExtensions() {
    if (prefetching) return prefetching;
    const list = missing();
    if (!list.length) return Promise.resolve();
    fs.mkdirSync(extCache(), { recursive: true });
    prefetching = Promise.all(list.map(async (e) => {
      try {
        const r = await fetchFn(PF.amoUrl(e.id));
        if (!r.ok) throw new Error(`resposta ${r.status}`);
        const buf = Buffer.from(await r.arrayBuffer());
        // Um .xpi é um zip; o LibreWolf ainda confere a assinatura da Mozilla ao instalar.
        if (buf.length < 1000 || buf.length > 80 * 1048576 || buf.readUInt32LE(0) !== 0x04034b50) throw new Error('arquivo estranho');
        const tmp = `${extFile(extCache(), e)}.baixando`;
        fs.writeFileSync(tmp, buf);
        fs.renameSync(tmp, extFile(extCache(), e));
      } catch (err) { console.error(`[navegador] extensão ${e.name}:`, err.message); }
    })).finally(() => { prefetching = null; push(); });
    return prefetching;
  }
  // Só com o LibreWolf fechado: põe as que faltam e tira as que o usuário desligou no Vitral.
  function placeExtensions() {
    const c = config();
    const dir = path.join(profileDir(), 'extensions');
    for (const e of PF.EXTENSIONS) {
      const want = c.extensions[e.key];
      const done = c.extDone.includes(e.id);
      try {
        if (want && !done && LW.exists(extFile(extCache(), e))) {
          fs.mkdirSync(dir, { recursive: true });
          fs.copyFileSync(extFile(extCache(), e), extFile(dir, e));
          c.extDone.push(e.id);
        } else if (!want && done) {
          fs.rmSync(extFile(dir, e), { force: true });
          c.extDone = c.extDone.filter((id) => id !== e.id);
        }
      } catch (err) { console.error(`[navegador] extensão ${e.name}:`, err.message); }
    }
    saveConfig();
  }
  const waitAtMost = (p, ms) => Promise.race([p, new Promise((res) => setTimeout(res, ms))]);

  // ---------- abrir ----------
  function launch(exe, urls) {
    const args = ['-profile', profileDir(), '-allow-downgrade'];
    for (const u of urls) args.push('-new-tab', u);
    const child = spawn(exe, args, { detached: true, stdio: 'ignore', windowsHide: false, cwd: path.dirname(exe) });
    child.on('error', (err) => {
      lastError = `Não deu para abrir o LibreWolf: ${err.message}`;
      push();
    });
    child.unref();
  }

  // Abre o navegador (e os endereços, se vierem). Sem LibreWolf, mostra a janela para baixar.
  let launching = null;
  async function open(url = null) {
    // Dois cliques seguidos enquanto ele ainda prepara: o segundo espera e só leva o link.
    if (launching) {
      await launching.catch(() => {});
      return url ? open(url) : true;
    }
    launching = openNow(url);
    try { return await launching; } finally { launching = null; }
  }
  async function openNow(url) {
    const urls = url && PF.isWebUrl(url) ? [url] : [];
    await findSystem();
    const cur = current();
    if (!cur) {
      pendingUrls.push(...urls);
      openSettings();
      return false;
    }
    const wasRunning = running();
    let exe = cur.exe;
    // Com o LibreWolf aberto, o pedido vai para a mesma cópia que está rodando.
    const st = LW.readState(root());
    if (wasRunning && LW.exists(st.lastExe)) exe = st.lastExe;
    try {
      if (!wasRunning) {
        cleanOldBrowser();
        await waitAtMost(prefetchExtensions(), 20000);
        placeExtensions();
        if (writeProfile()) { config().applied = [...PF.ONCE]; saveConfig(); }
        changedWhileOpen = false;
        if (cur.source === 'vitral' && !busy) LW.cleanOld(root(), [path.dirname(exe)]);
      }
      launch(exe, urls);
      LW.writeState(root(), { ...LW.readState(root()), lastExe: exe });
      lastError = null;
    } catch (err) {
      lastError = `Não deu para preparar o navegador: ${err.message}`;
      openSettings();
      return false;
    }
    if (cur.source === 'vitral') autoUpdate();
    push();
    return true;
  }

  // ---------- baixar e atualizar ----------
  async function install(tag = null, { launch: openAfter = true } = {}) {
    if (busy) return;
    busy = { phase: 'versão', pct: 0 };
    lastError = null;
    push();
    try {
      await LW.installPortable({ root: root(), fetchFn, tag, onProgress: (p) => { busy = p; push(); } });
      config().lastCheck = Date.now();
      saveConfig();
      busy = null;
      push();
      // Baixou porque o usuário pediu: já abre (com os links que estavam esperando).
      if (openAfter) {
        const urls = pendingUrls.splice(0);
        if (urls.length) for (const u of urls) await open(u); else await open();
      }
    } catch (err) {
      busy = null;
      lastError = `Não deu para baixar o LibreWolf: ${err.message}`;
      push();
    }
  }

  // Versão nova do LibreWolf (correções de segurança): baixa em segundo plano, sem mexer na que está
  // aberta. A nova passa a valer na próxima vez que o navegador abrir.
  let checking = false;
  async function autoUpdate(force = false) {
    const c = config();
    if (checking || busy || (!force && Date.now() - c.lastCheck < UPDATE_EVERY)) return null;
    checking = true;
    try {
      const st = LW.readState(root());
      const tag = await LW.latestTag(fetchFn);
      c.lastCheck = Date.now();
      saveConfig();
      if (st.tag && !LW.newer(tag, st.tag)) return false;
      await install(tag, { launch: false });
      return !lastError;
    } catch (err) {
      console.error('[navegador] atualizar:', err.message);
      if (force) { lastError = `Não deu para procurar atualização: ${err.message}`; push(); }
      return null;
    } finally { checking = false; }
  }

  async function pickExe() {
    const r = await dialog.showOpenDialog(win || undefined, {
      title: 'Onde está o librewolf.exe?', properties: ['openFile'],
      filters: process.platform === 'win32' ? [{ name: 'LibreWolf', extensions: ['exe'] }] : [],
    });
    const f = r.filePaths?.[0];
    if (r.canceled || !f) return;
    if (path.basename(f).toLowerCase() !== LW.EXE) {
      dialog.showErrorBox('Navegador Vitral', 'Escolha o arquivo librewolf.exe (fica na pasta onde o LibreWolf foi instalado).');
      return;
    }
    config().exePath = f;
    saveConfig();
    push();
  }
  function useAutomatic() {
    config().exePath = null;
    saveConfig();
    push();
  }

  // ---------- personalizar ----------
  async function pickPhoto() {
    const r = await dialog.showOpenDialog(win, { title: 'Foto de fundo', properties: ['openFile'], filters: [{ name: 'Imagens', extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp'] }] });
    if (r.canceled || !r.filePaths[0]) return;
    let img = nativeImage.createFromPath(r.filePaths[0]);
    if (img.isEmpty()) { dialog.showErrorBox('Navegador Vitral', 'Não deu para abrir essa imagem.'); return; }
    if (img.getSize().width > 2560) img = img.resize({ width: 2560, quality: 'good' });
    fs.mkdirSync(lookDir(), { recursive: true });
    fs.writeFileSync(photoFile(), img.toJPEG(88));
    setLook({ bg: 'foto' }, true);
  }
  // Grava o perfil de novo; com o LibreWolf aberto, vale quando ele for reaberto.
  function refreshProfile() {
    try {
      if (!fs.existsSync(profileDir()) && !current()) return;
      writeProfile();
      if (running()) changedWhileOpen = true;
    } catch (err) { console.error('[navegador] perfil:', err.message); }
  }
  function setLook(part, newPhoto = false) {
    const c = config();
    const before = c.look;
    c.look = PF.cleanLook({ ...before, ...part });
    saveConfig();
    refreshProfile();
    if (c.look.bg !== before.bg || newPhoto) sendBackground();
    push();
  }
  function setExtension({ key, on } = {}) {
    const c = config();
    if (!PF.EXTENSIONS.some((e) => e.key === key)) return;
    c.extensions = PF.cleanExtensions({ ...c.extensions, [key]: !!on });
    saveConfig();
    if (on) prefetchExtensions();
    if (running()) changedWhileOpen = true;
    push();
  }
  function setPrivacy(part) {
    const c = config();
    c.privacy = PF.cleanPrivacy({ ...c.privacy, ...part });
    saveConfig();
    refreshProfile();
    push();
  }

  // Prévia na janela: a imagem vai reduzida (no máximo 1280 px) para não pesar.
  function previewImage() {
    const { bg } = config().look;
    const src = bg === 'foto' ? photoFile() : bg === 'tema' ? getTheme()?.wallpaper?.preview : null;
    if (!src || !fs.existsSync(src)) return null;
    try {
      let img = nativeImage.createFromPath(src);
      if (img.isEmpty()) return null;
      if (img.getSize().width > 1280) img = img.resize({ width: 1280, quality: 'good' });
      return `data:image/jpeg;base64,${img.toJPEG(80).toString('base64')}`;
    } catch { return null; }
  }
  function sendBackground() {
    if (win && !win.isDestroyed()) win.webContents.send('navegador:background', previewImage());
  }

  function themePayload() {
    const t = getTheme();
    const p = PF.palette(t);
    const hex = (c) => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
    return {
      name: t?.name || 'Vitral',
      font: t?.fonts?.text || '',
      colors: { card: hex(p.card), cardText: hex(p.cardText), accent: hex(p.accent), accentText: hex(p.accentText), frame: hex(p.frame), frameText: hex(p.frameText), field: hex(p.field) },
    };
  }
  function applyTheme() {
    refreshProfile();
    if (!win || win.isDestroyed()) return;
    win.webContents.send('navegador:theme', themePayload());
    if (config().look.bg === 'tema') sendBackground();
    push();
  }

  function state() {
    const cur = current();
    const st = LW.readState(root());
    const isOpen = !!cur && running();
    return {
      found: !!cur,
      source: cur?.source || null,
      exe: cur?.exe || null,
      version: cur ? (cur.tag || LW.versionOf(cur.exe)) : null,
      chosen: !!config().exePath,
      managed: LW.exists(st.exe),
      running: isOpen,
      pending: isOpen && changedWhileOpen,
      busy,
      error: lastError,
      look: { ...config().look, hasPhoto: fs.existsSync(photoFile()) },
      privacy: config().privacy,
      extensions: PF.EXTENSIONS.map((e) => ({
        key: e.key, name: e.name, about: e.about, on: config().extensions[e.key],
        installed: config().extDone.includes(e.id),
        ready: LW.exists(extFile(extCache(), e)),
      })),
      fetching: !!prefetching,
    };
  }
  let pushTimer = null;
  function push() {
    if (pushTimer || !win) return;
    pushTimer = setTimeout(() => {
      pushTimer = null;
      if (win && !win.isDestroyed()) win.webContents.send('navegador:state', state());
    }, 80);
  }

  async function exportChromeTheme(parent = win) {
    const theme = getTheme();
    const r = await dialog.showOpenDialog(parent || undefined, { title: 'Onde salvar o tema para o Brave/Helium?', properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    const dir = path.join(r.filePaths[0], folderName(theme));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(chromeTheme(theme), null, 2));
    await dialog.showMessageBox(parent || undefined, {
      type: 'info', title: 'Tema exportado', noLink: true,
      message: 'Tema salvo. Para usar no Brave, Helium ou Chromium:',
      detail: '1. Abra brave://extensions (ou chrome://extensions).\n2. Ligue o "Modo do desenvolvedor".\n3. Clique em "Carregar sem compactação" e escolha a pasta:\n' + dir,
    });
    shell.showItemInFolder(path.join(dir, 'manifest.json'));
    return dir;
  }

  // ---------- janela "Personalizar o navegador" ----------
  function openSettings() {
    if (win && !win.isDestroyed()) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
      push();
      return;
    }
    findSystem().then(push);
    win = new BrowserWindow({
      width: 1180, height: 760, minWidth: 900, minHeight: 600, show: false,
      title: 'Navegador do Vitral', backgroundColor: '#16161d', autoHideMenuBar: true,
      ...(icon && fs.existsSync(icon) ? { icon } : {}),
      webPreferences: { preload, contextIsolation: true, sandbox: true, spellcheck: false },
    });
    win.removeMenu?.();
    win.loadFile(path.join(uiDir, 'navegador', 'index.html'));
    win.once('ready-to-show', () => win.show());
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.once('did-finish-load', sendBackground);
    // Enquanto a janela está aberta, acompanha se o LibreWolf abriu ou fechou.
    const watch = setInterval(push, 2500);
    win.on('closed', () => { clearInterval(watch); win = null; });
  }

  // A janela só pode mandar comandos desta lista.
  const COMMANDS = {
    ready: () => ({ theme: themePayload(), state: state() }),
    open: () => open(),
    install: () => install(),
    update: () => autoUpdate(true).then((r) => { if (r === false) { lastError = null; push(); } return r; }),
    pickExe: () => pickExe(),
    automatic: () => useAutomatic(),
    downloadPage: () => shell.openExternal('https://librewolf.net/installation/windows/'),
    look: (part) => setLook(part && typeof part === 'object' ? part : {}),
    privacy: (part) => setPrivacy(part && typeof part === 'object' ? part : {}),
    extension: (part) => setExtension(part && typeof part === 'object' ? part : {}),
    photo: () => pickPhoto().catch((err) => dialog.showErrorBox('Navegador Vitral', err.message)),
    exportTheme: () => exportChromeTheme().catch((err) => dialog.showErrorBox('Navegador Vitral', err.message)),
  };
  ipcMain.handle('navegador:cmd', async (e, name, arg) => {
    if (!win || e.sender !== win.webContents || !Object.hasOwn(COMMANDS, name)) return null;
    const out = await COMMANDS[name](typeof arg === 'string' ? arg.slice(0, 200) : arg);
    return name === 'ready' || name === 'update' ? out : null;
  });

  // Deixa as extensões baixadas antes da primeira abertura, sem atrasar o início do Vitral.
  setTimeout(() => { findSystem().then(() => { if (current()) prefetchExtensions(); }).catch(() => {}); }, 30000);

  return { open, openSettings, applyTheme, exportChromeTheme, isOpen: () => running() };
}

module.exports = { createBrowser };
