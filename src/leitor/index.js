// Leitor de PDF do Vitral: uma janela sem moldura, do tamanho da tela, onde o PDF fica sobre uma
// mesa de vidro. A página (ui/leitor) faz tudo com o pdf.js; aqui ficam a janela, os arquivos e os
// dados: %APPDATA%\vitral\leitor\leitor.json (recentes) e anotacoes\<impressão digital>.json.
// O PDF original nunca é alterado: anotações ficam nesses arquivos e só saem num PDF exportado.
const fs = require('fs');
const path = require('path');
const { BrowserWindow, ipcMain, dialog, shell, screen, Menu } = require('electron');
const store = require('../store');
const { hex, themePalette } = require('../color');
const { pageUrl } = require('../app/protocols');
const { brandWindow } = require('../app/identity');
const { cleanRecents, upsertRecent, isFingerprint, isPdfPath, MAX_PDF_BYTES } = require('./dados');

function createLeitor({ preload, icon, dataDir, getTheme, openUrl }) {
  let win = null;
  let fechando = false; // a página já gravou tudo e pode fechar
  let pedido = null; // PDF pedido antes da janela ficar pronta
  const permitidos = new Set(); // PDFs que a página pode ler (escolhidos, arrastados, recentes)

  const cfgFile = () => path.join(dataDir, 'leitor.json');
  const notasFile = (fp) => path.join(dataDir, 'anotacoes', `${fp.toLowerCase()}.json`);
  let cfg = null;
  const config = () => {
    if (cfg) return cfg;
    const raw = store.loadJson(cfgFile(), { check: (d) => (d && typeof d === 'object' ? d : null), fallback: () => ({}) });
    cfg = { recentes: cleanRecents(raw.recentes), ultimo: isFingerprint(raw.ultimo) ? raw.ultimo : null, leitura: ['normal', 'sepia', 'noite'].includes(raw.leitura) ? raw.leitura : 'normal',
      pastaExportar: typeof raw.pastaExportar === 'string' ? raw.pastaExportar : '' };
    for (const r of cfg.recentes) permitidos.add(path.resolve(r.arquivo).toLowerCase());
    return cfg;
  };
  const saveConfig = () => {
    try { store.saveJson(cfgFile(), config(), { backup: false }); } catch (err) { console.error('[leitor] salvar:', err.message); }
  };
  const alive = () => !!win && !win.isDestroyed();
  const send = (canal, dado) => { if (alive()) win.webContents.send(canal, dado); };
  const permitir = (file) => permitidos.add(path.resolve(file).toLowerCase());

  function tema() {
    const t = getTheme();
    const p = themePalette(t);
    return {
      fonte: t?.fonts?.text || '',
      cores: { card: hex(p.card), cardText: hex(p.cardText), accent: hex(p.accent), accentText: hex(p.accentText), frame: hex(p.frame), frameText: hex(p.frameText), field: hex(p.field) },
      escuro: !!p.dark,
    };
  }

  function recentesVisiveis() {
    return config().recentes.map((r) => ({ ...r, existe: fs.existsSync(r.arquivo) }));
  }

  // ---------- janela ----------
  function criar() {
    // Na tela onde está o mouse, ocupando a área de trabalho (como um app maximizado, sem moldura).
    const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
    const w = Math.round(area.width * 0.82);
    const h = Math.round(area.height * 0.86);
    fechando = false;
    win = new BrowserWindow({
      x: area.x + Math.round((area.width - w) / 2),
      y: area.y + Math.round((area.height - h) / 2),
      width: w,
      height: h,
      minWidth: 560,
      minHeight: 400,
      show: false,
      title: 'Leitor do Vitral',
      backgroundColor: '#00000000',
      backgroundMaterial: 'acrylic',
      titleBarStyle: 'hidden', // sem barra de título nem botões do Windows: a mesa vai até a borda
      ...(icon && fs.existsSync(icon) ? { icon } : {}),
      webPreferences: { preload, contextIsolation: true, sandbox: true, spellcheck: true },
    });
    brandWindow(win);
    win.loadURL(pageUrl('leitor/index.html'));
    win.once('ready-to-show', () => { win.maximize(); win.show(); win.focus(); });
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('console-message', (e) => { if (e.level === 'error' || e.level === 3) console.log('[leitor]', e.message); });
    win.webContents.on('context-menu', (_e, p) => menuDeContexto(p));
    for (const ev of ['maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen']) {
      win.on(ev, () => send('leitor:janela', { maximizada: win.isMaximized(), telaCheia: win.isFullScreen() }));
    }
    // Fechar: a página grava as anotações e a posição antes (com um limite, para nunca travar).
    win.on('close', (e) => {
      if (fechando) return;
      e.preventDefault();
      send('leitor:fechar');
      setTimeout(() => { if (alive()) { fechando = true; win.close(); } }, 2500);
    });
    win.on('closed', () => { win = null; });
  }

  // Corretor ortográfico nas notas e copiar/colar com o botão direito.
  function menuDeContexto(p) {
    const itens = [];
    if (p.isEditable) {
      for (const s of (p.dictionarySuggestions || []).slice(0, 5)) itens.push({ label: s, click: () => win.webContents.replaceMisspelling(s) });
      if (p.misspelledWord) {
        itens.push({ label: 'Adicionar ao dicionário', click: () => win.webContents.session.addWordToSpellCheckerDictionary(p.misspelledWord) });
        itens.push({ type: 'separator' });
      }
      itens.push({ label: 'Recortar', role: 'cut', enabled: p.editFlags.canCut }, { label: 'Copiar', role: 'copy', enabled: p.editFlags.canCopy },
        { label: 'Colar', role: 'paste', enabled: p.editFlags.canPaste }, { type: 'separator' }, { label: 'Selecionar tudo', role: 'selectAll' });
    } else if (p.selectionText) {
      itens.push({ label: 'Copiar', role: 'copy' });
    }
    if (itens.length) Menu.buildFromTemplate(itens).popup({ window: win });
  }

  // Abre a janela (ou traz para a frente). arquivo: um PDF para abrir nela.
  function open(arquivo = null) {
    if (arquivo && isPdfPath(arquivo)) { permitir(arquivo); pedido = arquivo; }
    if (!alive()) return criar();
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    if (pedido) { send('leitor:abrir', pedido); pedido = null; }
  }

  function ler(arquivo) {
    if (!isPdfPath(arquivo)) throw new Error('Só arquivos PDF.');
    const abs = path.resolve(arquivo);
    if (!permitidos.has(abs.toLowerCase())) throw new Error('Arquivo não autorizado.');
    const st = fs.statSync(abs);
    if (!st.isFile()) throw new Error('Não é um arquivo.');
    if (st.size > MAX_PDF_BYTES) throw new Error('PDF grande demais (mais de 1 GB).');
    return fs.readFileSync(abs);
  }

  async function salvarComo({ dados, nome, tipo, arquivo }) {
    const pdf = tipo === 'pdf';
    const pasta = config().pastaExportar || (isPdfPath(arquivo) ? path.dirname(arquivo) : '');
    const base = String(nome || 'documento').replace(/\.pdf$/i, '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '').slice(0, 120) || 'documento';
    const r = await dialog.showSaveDialog(win, {
      title: pdf ? 'Salvar PDF anotado' : 'Salvar as anotações',
      defaultPath: path.join(pasta, pdf ? `${base} (anotado).pdf` : `${base} (anotações).md`),
      filters: pdf ? [{ name: 'PDF', extensions: ['pdf'] }] : [{ name: 'Texto (Markdown)', extensions: ['md'] }, { name: 'Texto', extensions: ['txt'] }],
    });
    if (r.canceled || !r.filePath) return null;
    store.writeFileAtomic(r.filePath, pdf ? Buffer.from(dados) : String(dados));
    config().pastaExportar = path.dirname(r.filePath);
    saveConfig();
    shell.showItemInFolder(r.filePath);
    return r.filePath;
  }

  // A página só pode mandar comandos desta lista.
  const COMMANDS = {
    pronto: () => {
      const c = config();
      const ultimo = pedido ? null : c.recentes.find((r) => r.fp === c.ultimo && fs.existsSync(r.arquivo)) || null;
      const abrir = pedido;
      pedido = null;
      return { tema: tema(), recentes: recentesVisiveis(), ultimo, abrir, leitura: c.leitura, janela: { maximizada: win.isMaximized() } };
    },
    escolher: async () => {
      const r = await dialog.showOpenDialog(win, { title: 'Abrir PDF', properties: ['openFile'], filters: [{ name: 'PDF', extensions: ['pdf'] }] });
      const f = r.canceled ? null : r.filePaths[0];
      if (f) permitir(f);
      return f || null;
    },
    // Arquivo arrastado para a janela (o caminho vem do próprio Electron, no preload).
    arrastado: (f) => { if (!isPdfPath(f)) return false; permitir(f); return true; },
    ler: (f) => ler(f),
    anotacoes: (fp) => (isFingerprint(fp) ? store.loadJson(notasFile(fp), { check: (d) => (d && typeof d === 'object' ? d : null) }) : null),
    salvar: ({ fp, dados } = {}) => {
      if (!isFingerprint(fp) || !dados || typeof dados !== 'object') return false;
      const texto = JSON.stringify(dados);
      if (texto.length > 20 * 1024 * 1024) return false;
      store.saveJson(notasFile(fp), dados);
      return true;
    },
    // Abriu ou leu mais um pouco: entra (ou sobe) nos recentes, com a página e a capa.
    recente: (r = {}) => {
      const c = config();
      if (!isFingerprint(r.fp) || !isPdfPath(r.arquivo)) return false;
      c.recentes = upsertRecent(c.recentes, r);
      c.ultimo = r.fp;
      permitir(r.arquivo);
      saveConfig();
      return true;
    },
    esquecer: (fp) => {
      const c = config();
      c.recentes = c.recentes.filter((r) => r.fp !== fp);
      if (c.ultimo === fp) c.ultimo = null;
      saveConfig();
      return recentesVisiveis();
    },
    recentes: () => recentesVisiveis(),
    leitura: (modo) => { if (['normal', 'sepia', 'noite'].includes(modo)) { config().leitura = modo; saveConfig(); } },
    exportar: (p = {}) => salvarComo(p),
    fonte: () => {
      // Fonte para os acentos e outras letras no PDF exportado (a Liberation Sans do pdf.js).
      const f = path.join(__dirname, '..', '..', 'ui', 'leitor', 'vendor', 'pdfjs', 'standard_fonts', 'LiberationSans-Regular.ttf');
      return fs.existsSync(f) ? fs.readFileSync(f) : null;
    },
    link: (url) => {
      const u = String(url || '');
      if (/^https?:\/\//i.test(u)) openUrl(u);
      else if (/^mailto:/i.test(u)) shell.openExternal(u).catch(() => {});
    },
    mostrar: (f) => { if (isPdfPath(f) && permitidos.has(path.resolve(f).toLowerCase())) shell.showItemInFolder(f); },
    abrirFora: (f) => { if (isPdfPath(f) && permitidos.has(path.resolve(f).toLowerCase())) shell.openPath(f); },
    janela: (acao) => {
      if (!alive()) return null;
      if (acao === 'minimizar') win.minimize();
      else if (acao === 'maximizar') (win.isMaximized() ? win.unmaximize() : win.maximize());
      else if (acao === 'telaCheia') win.setFullScreen(!win.isFullScreen());
      else if (acao === 'fechar') win.close();
      else if (acao === 'fechada') { fechando = true; win.close(); }
      return { maximizada: win.isMaximized(), telaCheia: win.isFullScreen() };
    },
  };
  ipcMain.handle('leitor:cmd', async (e, name, arg) => {
    if (!alive() || e.sender !== win.webContents || !Object.hasOwn(COMMANDS, name)) return null;
    return COMMANDS[name](arg);
  });

  // Fecha gravando tudo antes (usado ao sair do Vitral).
  function close() {
    if (!alive()) return Promise.resolve();
    return new Promise((resolve) => { win.once('closed', resolve); win.close(); });
  }

  return {
    open,
    close,
    applyTheme: () => send('leitor:tema', tema()),
    isOpen: () => alive(),
  };
}

module.exports = { createLeitor };
