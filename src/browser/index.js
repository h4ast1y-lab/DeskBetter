// Navegador do Vitral: janela com abas, cada aba numa WebContentsView isolada (sandbox, sem Node,
// sessão própria, separada da do Vitral). A barra de cima é uma página local que só fala com este módulo.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { BrowserWindow, WebContentsView, session, ipcMain, Menu, dialog, shell, clipboard, app, nativeImage, net } = require('electron');
const P = require('./privacy');
const { chromeTheme, folderName } = require('./chromeTheme');

const BAR = { normal: 84, compact: 72 }; // altura das abas + barra de endereço, em pixels
const SHIELD = path.join(__dirname, 'shield.js');
const BIG_LIST_URL = 'https://raw.githubusercontent.com/hagezi/dns-blocklists/main/wildcard/light-onlydomains.txt';
const WEEK = 7 * 24 * 3600 * 1000;
const LOOK = { bg: 'none', dim: 35, blur: 0, greeting: 'Navegar com calma', marks: true, compact: false, tabs: 'vitral' };
const PRIVACY = { fingerprint: true, clearOnClose: true, bigList: true, strictDns: false, sleepMin: 10 };
const PERSIST = 'persist:navegador';
const PRIVATE = 'navegador-privado'; // sem "persist:": fica só na memória
const ALLOW_ALWAYS = new Set(['fullscreen', 'clipboard-sanitized-write', 'pointerLock']);
const ASK = { media: 'usar a câmera ou o microfone', geolocation: 'saber a sua localização', notifications: 'mostrar notificações', 'clipboard-read': 'ler a área de transferência' };

function createBrowser({ uiDir, preload, icon, getTheme }) {
  let win = null;
  let tabs = [];
  let activeId = null;
  let nextId = 1;
  let pushTimer = null;
  let focusBar = false; // a barra pega o foco no próximo estado (aba nova, Ctrl+L)
  const httpOk = new Set(); // domínios que o usuário aceitou abrir sem https (até fechar o Vitral)
  const upgraded = new Map(); // id do webContents -> endereço http original que virou https
  const ready = new WeakSet();

  // ---------- configurações (buscador, sites sem proteção, favoritos) ----------
  const cfgFile = () => path.join(app.getPath('userData'), 'navegador.json');
  let cfg = null;
  const config = () => {
    if (cfg) return cfg;
    let raw = {};
    try { raw = JSON.parse(fs.readFileSync(cfgFile(), 'utf8')); } catch { /* primeira vez */ }
    cfg = {
      search: P.SEARCH[raw.search] ? raw.search : 'duckduckgo',
      allow: Array.isArray(raw.allow) ? raw.allow.filter((s) => typeof s === 'string') : [],
      bookmarks: Array.isArray(raw.bookmarks) ? raw.bookmarks.filter((b) => b && P.isWebUrl(b.url)).map((b) => ({ title: String(b.title || b.url).slice(0, 120), url: b.url })) : [],
      look: cleanLook(raw.look),
      privacy: cleanPrivacy(raw.privacy),
    };
    return cfg;
  };
  const saveConfig = () => {
    try { fs.writeFileSync(cfgFile(), JSON.stringify(config(), null, 2)); } catch (err) { console.error('[navegador] salvar:', err.message); }
  };
  const lookDir = () => path.join(app.getPath('userData'), 'navegador');
  const photoFile = () => path.join(lookDir(), 'fundo.jpg');
  const isAllowed = (url) => config().allow.includes(P.siteOf(P.hostOf(url)));

  const seed = crypto.randomBytes(4).readUInt32LE(0); // muda o ruído anti-fingerprint a cada sessão
  let bigList = null; // Set com a lista ampliada (HaGeZi Light), carregada sem travar a abertura

  // Lista ampliada de rastreadores: guardada no computador e atualizada uma vez por semana.
  async function loadBigList() {
    if (bigList || !config().privacy.bigList) return;
    bigList = new Set();
    const file = path.join(lookDir(), 'lista-rastreadores.txt');
    let stat = null;
    try { stat = fs.statSync(file); bigList = P.parseDomainList(await fs.promises.readFile(file, 'utf8')); } catch { /* ainda não baixou */ }
    if (stat && Date.now() - stat.mtimeMs < WEEK) return;
    try {
      const r = await net.fetch(BIG_LIST_URL);
      if (!r.ok) return;
      const text = await r.text();
      const set = P.parseDomainList(text);
      if (set.size < 1000) return; // resposta estranha: fica a lista antiga
      fs.mkdirSync(lookDir(), { recursive: true });
      await fs.promises.writeFile(file, text);
      bigList = set;
    } catch (err) { console.error('[navegador] lista:', err.message); }
  }
  const blockedHost = (host) => P.isTrackerIn(config().privacy.bigList ? bigList : null, host);

  const tabOf = (wc) => (wc ? tabs.find((t) => t.view && t.view.webContents === wc) : null);
  const active = () => tabs.find((t) => t.id === activeId) || null;

  // ---------- privacidade aplicada a cada sessão ----------
  function webSession(priv) {
    const s = session.fromPartition(priv ? PRIVATE : PERSIST);
    if (ready.has(s)) return s;
    ready.add(s);
    s.setUserAgent(P.cleanUserAgent(s.getUserAgent()));
    s.setSpellCheckerLanguages?.(['pt-BR']);

    s.webRequest.onBeforeRequest((d, cb) => {
      if (d.resourceType === 'mainFrame') {
        const to = P.cleanNavigation(d.url, httpOk);
        if (to && d.url.startsWith('http:') && d.webContentsId) upgraded.set(d.webContentsId, d.url);
        return cb(to ? { redirectURL: to } : {});
      }
      const wc = d.webContents;
      const top = wc && !wc.isDestroyed() ? wc.getURL() : '';
      if (!top || isAllowed(top)) return cb({});
      // "ping" é o rastreio de cliques em links (hyperlink auditing) e sendBeacon; cspReport manda dados ao site.
      const spy = d.resourceType === 'ping' || d.resourceType === 'cspReport';
      if (spy || (P.isThirdParty(d.url, top) && blockedHost(P.hostOf(d.url)))) {
        const tab = tabOf(wc);
        if (tab) { tab.blocked++; push(); }
        return cb({ cancel: true });
      }
      cb({});
    });

    // Sinal de "não venda meus dados" (GPC) e cookies de terceiros cortados.
    const thirdParty = (d) => {
      if (d.resourceType === 'mainFrame') return false;
      const wc = d.webContents;
      const top = wc && !wc.isDestroyed() ? wc.getURL() : '';
      return !!top && !isAllowed(top) && P.isThirdParty(d.url, top);
    };
    s.webRequest.onBeforeSendHeaders((d, cb) => {
      const h = { ...d.requestHeaders, 'Sec-GPC': '1' };
      const third = thirdParty(d);
      for (const k of Object.keys(h)) {
        const low = k.toLowerCase();
        if (P.HIGH_ENTROPY_HINTS.has(low) || (third && low === 'cookie')) delete h[k];
        else if (low === 'referer') {
          const r = P.trimReferrer(h[k], d.url);
          if (r) h[k] = r; else delete h[k];
        }
      }
      cb({ requestHeaders: h });
    });
    s.webRequest.onHeadersReceived((d, cb) => {
      if (!thirdParty(d) || !d.responseHeaders) return cb({});
      const h = { ...d.responseHeaders };
      for (const k of Object.keys(h)) if (k.toLowerCase() === 'set-cookie') delete h[k];
      cb({ responseHeaders: h });
    });

    s.setPermissionCheckHandler((_wc, perm) => ALLOW_ALWAYS.has(perm));
    s.setDevicePermissionHandler(() => false); // USB, serial, HID: nunca
    s.setPermissionRequestHandler((wc, perm, cb, details) => {
      if (ALLOW_ALWAYS.has(perm)) return cb(true);
      if (!ASK[perm] || !win) return cb(false);
      const host = P.hostOf(details?.requestingUrl || wc.getURL()) || 'Este site';
      dialog.showMessageBox(win, {
        type: 'question', buttons: ['Permitir', 'Bloquear'], defaultId: 1, cancelId: 1, noLink: true,
        title: 'Navegador Vitral', message: `${host} quer ${ASK[perm]}.`,
      }).then((r) => cb(r.response === 0)).catch(() => cb(false));
    });
    return s;
  }

  // ---------- abas ----------
  function newTab({ url = null, priv = false, activate = true } = {}) {
    const tab = { id: nextId++, priv, url: '', title: priv ? 'Aba privada' : 'Nova aba', favicon: null, loading: false, blocked: 0, error: null, fs: false, view: null, used: Date.now(), sleep: null };
    tabs.push(tab);
    if (url) load(tab, url);
    if (activate) setActive(tab.id);
    else push();
    return tab;
  }

  function ensureView(tab) {
    if (tab.view) return tab.view;
    const view = new WebContentsView({
      webPreferences: {
        session: webSession(tab.priv), sandbox: true, contextIsolation: true, nodeIntegration: false,
        // O escudo anti-fingerprint também roda nos iframes (sem Node: continua em sandbox).
        preload: SHIELD, nodeIntegrationInSubFrames: true,
        webSecurity: true, allowRunningInsecureContent: false, navigateOnDragDrop: false, safeDialogs: true,
        spellcheck: false, enableWebSQL: false, backgroundThrottling: true,
      },
    });
    view.setBackgroundColor('#ffffff');
    const wc = view.webContents;
    wc.setWebRTCIPHandlingPolicy('default_public_interface_only'); // chamadas de vídeo sem revelar o IP da rede local
    wc.setWindowOpenHandler(({ url }) => {
      if (P.isWebUrl(url)) newTab({ url, priv: tab.priv });
      return { action: 'deny' };
    });
    const onlyWeb = (e, url) => { if (!P.isWebUrl(e.url || url)) e.preventDefault(); };
    wc.on('will-navigate', onlyWeb);
    wc.on('will-redirect', onlyWeb);
    wc.on('page-title-updated', (_e, title) => { tab.title = title || tab.url; push(); });
    wc.on('page-favicon-updated', (_e, favs) => loadFavicon(tab, favs?.[0]));
    wc.on('did-start-loading', () => { tab.loading = true; push(); });
    wc.on('did-stop-loading', () => { tab.loading = false; push(); });
    wc.on('did-start-navigation', (e, _url, isInPlace, isMainFrame) => {
      const main = e.isMainFrame ?? isMainFrame;
      const same = e.isSameDocument ?? isInPlace;
      if (main && !same) { tab.blocked = 0; tab.favicon = null; tab.error = null; push(); }
    });
    wc.on('did-navigate', (_e, url) => { tab.url = url; upgraded.delete(wc.id); layout(); push(); });
    wc.on('did-navigate-in-page', (_e, url, isMain) => { if (isMain) { tab.url = url; push(); } });
    wc.on('did-fail-load', (_e, code, desc, url, isMain) => {
      if (!isMain || code === -3) return; // -3: carregamento cancelado (outra navegação começou)
      tab.error = { code, desc, url, http: upgraded.get(wc.id) || null };
      tab.loading = false;
      layout();
      push();
    });
    wc.on('render-process-gone', () => { tab.error = { code: 'crash', desc: 'A página parou de funcionar.', url: tab.url }; layout(); push(); });
    wc.on('enter-html-full-screen', () => { tab.fs = true; layout(); });
    wc.on('leave-html-full-screen', () => { tab.fs = false; layout(); });
    wc.on('before-input-event', (e, input) => { if (handleKey(input)) e.preventDefault(); });
    wc.on('context-menu', (_e, p) => pageMenu(tab, p));
    win.contentView.addChildView(view);
    view.setVisible(false);
    tab.view = view;
    return view;
  }

  async function loadFavicon(tab, url) {
    if (!url || !tab.view || !P.isWebUrl(url)) return;
    try {
      const r = await tab.view.webContents.session.fetch(url);
      const type = r.headers.get('content-type') || '';
      if (!r.ok || !/^image\//.test(type)) return;
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > 200000) return;
      tab.favicon = `data:${type.split(';')[0]};base64,${buf.toString('base64')}`;
      push();
    } catch { /* sem ícone */ }
  }

  // Aba dormindo: a página sai da memória, mas o histórico de voltar/avançar fica guardado.
  function sleepTab(tab) {
    const wc = tab.view?.webContents;
    if (!wc || tab.id === activeId || !tab.url || tab.error || wc.isCurrentlyAudible()) return;
    try { tab.sleep = { entries: wc.navigationHistory.getAllEntries(), index: wc.navigationHistory.getActiveIndex() }; } catch { tab.sleep = { entries: null }; }
    win?.contentView.removeChildView(tab.view);
    wc.close();
    tab.view = null;
    tab.loading = false;
    push();
  }
  function wake(tab) {
    const saved = tab.sleep;
    tab.sleep = null;
    if (!saved?.entries?.length) return load(tab, tab.url);
    const view = ensureView(tab);
    view.webContents.navigationHistory.restore({ entries: saved.entries, index: saved.index }).catch(() => load(tab, tab.url));
  }
  let sleepTimer = null;
  function sleepIdleTabs() {
    const min = config().privacy.sleepMin;
    if (!min) return;
    const limit = Date.now() - min * 60000;
    for (const t of tabs) if (t.view && t.used < limit) sleepTab(t);
  }

  function load(tab, url) {
    if (!P.isWebUrl(url)) return;
    tab.sleep = null;
    const view = ensureView(tab);
    upgraded.delete(view.webContents.id);
    tab.url = url;
    tab.error = null;
    view.webContents.loadURL(url).catch(() => {});
    layout();
    push();
  }

  function setActive(id) {
    if (!tabs.some((t) => t.id === id)) return;
    const prev = active();
    if (prev) prev.used = Date.now();
    activeId = id;
    const t = active();
    t.used = Date.now();
    if (t.sleep && !t.view) wake(t);
    layout();
    push();
    if (t?.view && t.url && !t.error) t.view.webContents.focus();
    else focusAddress();
  }

  function closeTab(id) {
    const i = tabs.findIndex((t) => t.id === id);
    if (i < 0) return;
    const [tab] = tabs.splice(i, 1);
    if (tab.view) {
      win?.contentView.removeChildView(tab.view);
      tab.view.webContents.close();
    }
    // Fechou a última aba privada: nada dela fica guardado.
    if (tab.priv && !tabs.some((t) => t.priv)) {
      const s = session.fromPartition(PRIVATE);
      s.clearStorageData().catch(() => {});
      s.clearCache().catch(() => {});
    }
    if (!tabs.length) { win?.close(); return; }
    if (activeId === id) setActive(tabs[Math.min(i, tabs.length - 1)].id);
    else push();
  }

  function layout() {
    if (!win) return;
    const [w, h] = win.getContentSize();
    const bar = config().look.compact ? BAR.compact : BAR.normal;
    for (const t of tabs) {
      if (!t.view) continue;
      const show = t.id === activeId && !!t.url && !t.error;
      t.view.setVisible(show);
      if (show) t.view.setBounds(t.fs ? { x: 0, y: 0, width: w, height: h } : { x: 0, y: bar, width: w, height: Math.max(0, h - bar) });
    }
  }

  // ---------- estado mandado para a barra ----------
  function state() {
    const t = active();
    const wc = t?.view?.webContents;
    const hist = wc?.navigationHistory;
    return {
      tabs: tabs.map(({ id, title, url, favicon, loading, priv, blocked, sleep }) => ({ id, title, url, favicon, loading, priv, blocked, asleep: !!sleep })),
      active: activeId,
      url: t?.url || '',
      error: t?.error || null,
      canBack: !!(hist ? hist.canGoBack() : wc?.canGoBack?.()),
      canForward: !!(hist ? hist.canGoForward() : wc?.canGoForward?.()),
      protected: !t?.url || !isAllowed(t.url),
      bookmarked: !!t?.url && config().bookmarks.some((b) => b.url === t.url),
      bookmarks: config().bookmarks,
      search: P.SEARCH[config().search].name,
      focus: focusBar,
      privacy: config().privacy,
      look: { ...config().look, hasPhoto: fs.existsSync(photoFile()) },
    };
  }
  function focusAddress() {
    if (!win) return;
    win.webContents.focus();
    focusBar = true;
    push();
  }
  function push() {
    if (pushTimer || !win) return;
    pushTimer = setTimeout(() => {
      pushTimer = null;
      if (win && !win.isDestroyed()) win.webContents.send('navegador:state', state());
      focusBar = false;
    }, 60);
  }

  function themePayload() {
    const t = getTheme();
    return { colors: t?.colors || {}, fonts: t?.fonts || {} };
  }
  function overlay() {
    const { colors } = themePayload();
    try { win.setTitleBarOverlay({ color: '#00000000', symbolColor: colors.text || '#e8e6f0', height: config().look.compact ? 32 : 38 }); } catch { /* sem sobreposição */ }
  }
  function applyTheme() {
    if (!win) return;
    overlay();
    win.webContents.send('navegador:theme', themePayload());
    if (config().look.bg === 'tema') sendBackground();
  }

  // ---------- fundo da nova aba (foto própria ou papel de parede do tema) ----------
  // A imagem vai reduzida (no máximo 1920 px, JPEG) para a barra não pesar.
  function imageData(file) {
    try {
      let img = nativeImage.createFromPath(file);
      if (img.isEmpty()) return null;
      const { width } = img.getSize();
      if (width > 1920) img = img.resize({ width: 1920, quality: 'good' });
      return `data:image/jpeg;base64,${img.toJPEG(82).toString('base64')}`;
    } catch { return null; }
  }
  function background() {
    const { bg } = config().look;
    if (bg === 'foto') return imageData(photoFile());
    if (bg === 'tema') {
      const prev = getTheme()?.wallpaper?.preview;
      return prev ? imageData(prev) : null;
    }
    return null;
  }
  function sendBackground() {
    if (win && !win.isDestroyed()) win.webContents.send('navegador:background', background());
  }
  async function pickPhoto() {
    const r = await dialog.showOpenDialog(win, { title: 'Foto de fundo', properties: ['openFile'], filters: [{ name: 'Imagens', extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp'] }] });
    if (r.canceled || !r.filePaths[0]) return;
    let img = nativeImage.createFromPath(r.filePaths[0]);
    if (img.isEmpty()) { dialog.showErrorBox('Navegador Vitral', 'Não deu para abrir essa imagem.'); return; }
    if (img.getSize().width > 2560) img = img.resize({ width: 2560, quality: 'good' });
    fs.mkdirSync(lookDir(), { recursive: true });
    fs.writeFileSync(photoFile(), img.toJPEG(88));
    setLook({ bg: 'foto' });
  }
  function setLook(part) {
    const c = config();
    const before = c.look;
    c.look = cleanLook({ ...before, ...part });
    saveConfig();
    if (c.look.compact !== before.compact) { overlay(); layout(); }
    if (c.look.bg !== before.bg || part.bg === 'foto') sendBackground();
    push();
  }
  function setPrivacy(part) {
    const c = config();
    const before = c.privacy;
    c.privacy = cleanPrivacy({ ...before, ...part });
    saveConfig();
    if (c.privacy.bigList && !before.bigList) loadBigList();
    if (!c.privacy.bigList) bigList = null;
    if (c.privacy.strictDns !== before.strictDns) configureDns();
    if (c.privacy.fingerprint !== before.fingerprint) for (const t of tabs) t.view?.webContents.reload();
    push();
  }

  // ---------- comandos ----------
  const wcOf = () => active()?.view?.webContents;
  function go(input) {
    const url = P.toNavigation(input, config().search);
    if (!url) return;
    const t = active() || newTab();
    load(t, url);
  }
  function toggleProtection() {
    const t = active();
    if (!t?.url) return;
    const site = P.siteOf(P.hostOf(t.url));
    const c = config();
    c.allow = c.allow.includes(site) ? c.allow.filter((s) => s !== site) : [...c.allow, site];
    saveConfig();
    t.view?.webContents.reload();
    push();
  }
  function toggleBookmark() {
    const t = active();
    if (!t?.url) return;
    const c = config();
    c.bookmarks = c.bookmarks.some((b) => b.url === t.url)
      ? c.bookmarks.filter((b) => b.url !== t.url)
      : [...c.bookmarks, { title: String(t.title || t.url).slice(0, 120), url: t.url }];
    saveConfig();
    push();
  }
  function zoom(delta) {
    const wc = wcOf();
    if (!wc) return;
    wc.setZoomLevel(delta === 0 ? 0 : Math.max(-5, Math.min(5, wc.getZoomLevel() + delta)));
  }
  function cycle(step) {
    if (tabs.length < 2) return;
    const i = tabs.findIndex((t) => t.id === activeId);
    setActive(tabs[(i + step + tabs.length) % tabs.length].id);
  }
  async function wipe(names) {
    for (const name of names) {
      const s = session.fromPartition(name);
      await s.clearStorageData().catch(() => {});
      await s.clearCache().catch(() => {});
      await s.clearHostResolverCache().catch(() => {});
    }
  }
  async function clearData() {
    const r = await dialog.showMessageBox(win, {
      type: 'warning', buttons: ['Apagar', 'Cancelar'], defaultId: 1, cancelId: 1, noLink: true, title: 'Navegador Vitral',
      message: 'Apagar cookies, logins salvos nos sites e arquivos temporários?', detail: 'Os favoritos ficam.',
    });
    if (r.response !== 0) return;
    await wipe([PERSIST, PRIVATE]);
    wcOf()?.reload();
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

  function mainMenu() {
    const t = active();
    const c = config();
    Menu.buildFromTemplate([
      { label: 'Nova aba', accelerator: 'Ctrl+T', click: () => newTab() },
      { label: 'Nova aba privada', accelerator: 'Ctrl+Shift+N', click: () => newTab({ priv: true }) },
      { type: 'separator' },
      { label: 'Proteção neste site', type: 'checkbox', enabled: !!t?.url, checked: !t?.url || !isAllowed(t.url), click: toggleProtection },
      { label: 'Buscador', submenu: Object.entries(P.SEARCH).map(([id, s]) => ({ label: s.name, type: 'radio', checked: c.search === id, click: () => { c.search = id; saveConfig(); push(); } })) },
      { label: 'Apagar dados de navegação…', click: clearData },
      { label: 'Personalizar…', click: () => openCustomize() },
      { type: 'separator' },
      { label: 'Aumentar zoom', accelerator: 'Ctrl+=', click: () => zoom(0.5) },
      { label: 'Diminuir zoom', accelerator: 'Ctrl+-', click: () => zoom(-0.5) },
      { label: 'Zoom normal', accelerator: 'Ctrl+0', click: () => zoom(0) },
      { type: 'separator' },
      { label: 'Exportar tema para Brave/Helium…', click: () => exportChromeTheme().catch((err) => dialog.showErrorBox('Navegador Vitral', err.message)) },
    ]).popup({ window: win });
  }

  function pageMenu(tab, p) {
    const wc = tab.view.webContents;
    const items = [];
    if (p.linkURL && P.isWebUrl(p.linkURL)) {
      items.push(
        { label: 'Abrir link em nova aba', click: () => newTab({ url: p.linkURL, priv: tab.priv, activate: false }) },
        { label: 'Abrir link em aba privada', click: () => newTab({ url: p.linkURL, priv: true, activate: false }) },
        { label: 'Copiar endereço do link', click: () => clipboard.writeText(p.linkURL) },
        { type: 'separator' },
      );
    }
    if (p.mediaType === 'image' && P.isWebUrl(p.srcURL)) {
      items.push({ label: 'Abrir imagem em nova aba', click: () => newTab({ url: p.srcURL, priv: tab.priv }) }, { label: 'Copiar imagem', click: () => wc.copyImageAt(p.x, p.y) }, { type: 'separator' });
    }
    if (p.isEditable) items.push({ role: 'cut', label: 'Recortar' }, { role: 'copy', label: 'Copiar' }, { role: 'paste', label: 'Colar' }, { role: 'selectAll', label: 'Selecionar tudo' });
    else if (p.selectionText) items.push({ label: 'Copiar', role: 'copy' }, { label: `Buscar "${p.selectionText.trim().slice(0, 30)}"`, click: () => newTab({ url: P.toNavigation(p.selectionText, config().search), priv: tab.priv }) });
    else {
      const hist = wc.navigationHistory;
      items.push(
        { label: 'Voltar', enabled: hist.canGoBack(), click: () => hist.goBack() },
        { label: 'Avançar', enabled: hist.canGoForward(), click: () => hist.goForward() },
        { label: 'Recarregar', click: () => wc.reload() },
      );
    }
    Menu.buildFromTemplate(items).popup({ window: win });
  }

  // Atalhos de teclado, valem com o foco na página ou na barra.
  function handleKey(input) {
    if (input.type !== 'keyDown') return false;
    const ctrl = input.control || input.meta;
    const k = String(input.key || '').toLowerCase();
    const run = (fn) => { fn(); return true; };
    if (ctrl && input.shift && k === 'n') return run(() => newTab({ priv: true }));
    if (ctrl && input.shift && k === 'tab') return run(() => cycle(-1));
    if (ctrl && k === 'tab') return run(() => cycle(1));
    if (ctrl && k === 't') return run(() => newTab());
    if (ctrl && k === 'w') return run(() => closeTab(activeId));
    if ((ctrl && k === 'l') || k === 'f6') return run(focusAddress);
    if ((ctrl && k === 'r') || k === 'f5') return run(() => wcOf()?.reload());
    if (ctrl && k === 'd') return run(toggleBookmark);
    if (ctrl && (k === '=' || k === '+')) return run(() => zoom(0.5));
    if (ctrl && k === '-') return run(() => zoom(-0.5));
    if (ctrl && k === '0') return run(() => zoom(0));
    if (input.alt && k === 'arrowleft') return run(() => wcOf()?.navigationHistory.goBack());
    if (input.alt && k === 'arrowright') return run(() => wcOf()?.navigationHistory.goForward());
    if (k === 'f11') return run(() => win.setFullScreen(!win.isFullScreen()));
    return false;
  }

  // ---------- janela ----------
  function createWindow() {
    const { colors } = themePayload();
    win = new BrowserWindow({
      width: 1280, height: 840, minWidth: 640, minHeight: 420, show: false,
      title: 'Navegador Vitral', backgroundColor: '#00000000', backgroundMaterial: 'acrylic',
      titleBarStyle: 'hidden', titleBarOverlay: { color: '#00000000', symbolColor: colors.text || '#e8e6f0', height: config().look.compact ? 32 : 38 },
      ...(icon && fs.existsSync(icon) ? { icon } : {}),
      webPreferences: { preload, contextIsolation: true, sandbox: true, spellcheck: false },
    });
    win.loadFile(path.join(uiDir, 'navegador', 'index.html'));
    win.once('ready-to-show', () => win.show());
    win.on('resize', layout);
    win.on('enter-full-screen', layout);
    win.on('leave-full-screen', layout);
    win.webContents.on('before-input-event', (e, input) => { if (handleKey(input)) e.preventDefault(); });
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.once('did-finish-load', sendBackground);
    sleepTimer = setInterval(sleepIdleTabs, 60000);
    win.on('closed', () => {
      for (const t of tabs) t.view?.webContents.close();
      tabs = [];
      activeId = null;
      win = null;
      clearInterval(sleepTimer);
      wipe(config().privacy.clearOnClose ? [PERSIST, PRIVATE] : [PRIVATE]);
    });
  }

  // A barra só pode mandar comandos desta lista, e só da janela do navegador.
  const COMMANDS = {
    ready: () => ({ theme: themePayload(), state: state() }),
    go: (input) => go(input),
    back: () => wcOf()?.navigationHistory.goBack(),
    forward: () => wcOf()?.navigationHistory.goForward(),
    reload: () => { const t = active(); if (t?.error) load(t, t.error.url || t.url); else wcOf()?.reload(); },
    stop: () => wcOf()?.stop(),
    newTab: () => { newTab(); },
    newPrivate: () => { newTab({ priv: true }); },
    close: (id) => closeTab(Number(id)),
    activate: (id) => setActive(Number(id)),
    protection: () => toggleProtection(),
    bookmark: () => toggleBookmark(),
    removeBookmark: (url) => { const c = config(); c.bookmarks = c.bookmarks.filter((b) => b.url !== url); saveConfig(); push(); },
    menu: () => mainMenu(),
    look: (part) => setLook(part && typeof part === 'object' ? part : {}),
    privacy: (part) => setPrivacy(part && typeof part === 'object' ? part : {}),
    photo: () => pickPhoto().catch((err) => dialog.showErrorBox('Navegador Vitral', err.message)),
    insecure: () => {
      const t = active();
      const http = t?.error?.http;
      if (!http) return;
      httpOk.add(P.hostOf(http));
      load(t, http);
    },
  };
  ipcMain.handle('navegador:cmd', (e, name, arg) => {
    if (!win || e.sender !== win.webContents || !Object.hasOwn(COMMANDS, name)) return null;
    const out = COMMANDS[name](typeof arg === 'string' ? arg.slice(0, 4000) : arg);
    return name === 'ready' ? out : null;
  });

  // Escudo anti-fingerprint: cada página pergunta, ao carregar, se ele está ligado para ela.
  ipcMain.on('navegador:shield', (e) => {
    const tab = tabOf(e.sender);
    const top = tab ? e.sender.getURL() : '';
    e.returnValue = { on: !!tab && config().privacy.fingerprint && !(top && isAllowed(top)), seed };
  });

  function openCustomize() {
    const t = active();
    if (!t || t.url) newTab();
    focusBar = false;
    win?.webContents.send('navegador:customize');
  }

  function configureDns() {
    try {
      app.configureHostResolver({
        secureDnsMode: config().privacy.strictDns ? 'secure' : 'automatic',
        secureDnsServers: ['https://dns.quad9.net/dns-query', 'https://cloudflare-dns.com/dns-query'],
      });
    } catch (err) { console.error('[navegador] dns:', err.message); }
  }

  // Abre o navegador (e um endereço, se vier um).
  let dnsDone = false;
  let wiped = null;
  async function open(url = null) {
    if (!wiped) wiped = config().privacy.clearOnClose ? wipe([PERSIST, PRIVATE]) : Promise.resolve();
    await wiped;
    // DNS cifrado (Quad9 e Cloudflare), com volta ao DNS comum se a rede bloquear.
    if (!dnsDone) {
      dnsDone = true;
      configureDns();
      loadBigList();
    }
    if (!win || win.isDestroyed()) {
      createWindow();
      const first = () => newTab(url && P.isWebUrl(url) ? { url } : {});
      win.webContents.once('did-finish-load', first);
      return;
    }
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    if (!url || !P.isWebUrl(url)) return;
    const t = active();
    if (t && !t.url && !t.priv) { load(t, url); setActive(t.id); } // aproveita a aba nova vazia
    else newTab({ url });
  }

  // Se o Vitral fechou (ou caiu) com o navegador aberto, a limpeza acontece na próxima abertura.

  return { open, applyTheme, exportChromeTheme, isOpen: () => !!win };
}

const clamp = (v, lo, hi, d) => (Number.isFinite(Number(v)) ? Math.max(lo, Math.min(hi, Math.round(Number(v)))) : d);
function cleanLook(raw = {}) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    bg: ['none', 'tema', 'foto'].includes(r.bg) ? r.bg : LOOK.bg,
    dim: clamp(r.dim, 0, 85, LOOK.dim),
    blur: clamp(r.blur, 0, 30, LOOK.blur),
    greeting: typeof r.greeting === 'string' ? r.greeting.slice(0, 60) : LOOK.greeting,
    marks: r.marks === undefined ? LOOK.marks : !!r.marks,
    compact: !!r.compact,
    tabs: r.tabs === 'pilula' ? 'pilula' : 'vitral',
  };
}
function cleanPrivacy(raw = {}) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const bool = (k) => (r[k] === undefined ? PRIVACY[k] : !!r[k]);
  return {
    fingerprint: bool('fingerprint'), clearOnClose: bool('clearOnClose'), bigList: bool('bigList'), strictDns: bool('strictDns'),
    sleepMin: [0, 5, 10, 30].includes(Number(r.sleepMin)) ? Number(r.sleepMin) : PRIVACY.sleepMin,
  };
}

module.exports = { createBrowser, cleanLook, cleanPrivacy };
