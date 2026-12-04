// Teste técnico descartável: janelas de vidro presas à área de trabalho.
// Variantes por ambiente: SPIKE_GLASS=G1|G2, SPIKE_CORNERS=C1|C2, SPIKE_PIN=F1|F2
const path = require('path');
const { app, BrowserWindow, protocol, net, screen } = require('electron');
const { pathToFileURL } = require('url');
const w32 = require('../src/native/win32');

const GLASS = process.env.SPIKE_GLASS || 'G2';
const CORNERS = process.env.SPIKE_CORNERS || 'C1';
const PIN = process.env.SPIKE_PIN || 'F1';
const ROOT = path.join(__dirname, '..');

protocol.registerSchemesAsPrivileged([{ scheme: 'vitral', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

const cards = new Map();

function adopt(win, name) {
  const hwnd = w32.hwndOf(win);
  const sf = screen.getPrimaryDisplay().scaleFactor;
  const [w, h] = win.getSize();
  const isPanel = name === 'panel';
  console.log('tamanho', name, w, h, 'transparente?', win.isTransparent?.() ?? '?');
  if (!isPanel && GLASS === 'G2') w32.setAccent(hwnd, 4, 0x30ffffff);
  if (!isPanel && GLASS === 'G3') w32.setAccent(hwnd, 3, 0x30ffffff);
  if (CORNERS === 'C1') w32.setRoundRegion(hwnd, w * sf, h * sf, (isPanel ? 38 : 26) * sf);
  else w32.setDwmCorner(hwnd, 'round');
  if (isPanel) win.setIgnoreMouseEvents(true);
  if (PIN === 'F1') w32.setOwner(hwnd, w32.findProgman());
  else {
    w32.sendToBottom(hwnd);
    win.on('focus', () => w32.sendToBottom(hwnd));
  }
  cards.set(name, win);
  console.log('adotada', name, { GLASS, CORNERS, PIN });
}

app.whenReady().then(() => {
  protocol.handle('vitral', (req) => {
    const rel = decodeURIComponent(new URL(req.url).pathname).replace(/^\/+/, '');
    return net.fetch(pathToFileURL(path.join(ROOT, rel)).toString());
  });

  const host = new BrowserWindow({ show: false, webPreferences: { contextIsolation: true, sandbox: true } });
  host.webContents.setWindowOpenHandler(({ frameName }) => {
    const isPanel = frameName === 'panel';
    const opts = {
      frame: false, skipTaskbar: true, resizable: false, focusable: false, hasShadow: false,
      backgroundColor: '#00000000',
      transparent: isPanel || GLASS !== 'G1',
    };
    if (!isPanel && GLASS === 'G1') opts.backgroundMaterial = 'acrylic';
    return { action: 'allow', overrideBrowserWindowOptions: opts };
  });
  host.webContents.on('did-create-window', (win, { frameName }) => {
    win.webContents.once('did-finish-load', () => adopt(win, frameName));
  });
  host.webContents.on('console-message', (e) => console.log('[host]', e.message));
  host.loadURL('vitral://app/spike/host.html');

  // Comparação: cartão criado direto pelo processo principal (não por window.open).
  const d = new BrowserWindow({
    x: 1090, y: 640, width: 300, height: 120, frame: false, skipTaskbar: true, resizable: false,
    focusable: false, hasShadow: false, backgroundColor: '#00000000', transparent: GLASS !== 'G1',
    ...(GLASS === 'G1' ? { backgroundMaterial: 'acrylic' } : {}),
  });
  d.loadURL('vitral://app/spike/card.html');
  d.webContents.once('did-finish-load', () => {
    d.webContents.executeJavaScript(`document.body.innerHTML='<div class="wrap">Cartão D (direto)</div>'`);
    adopt(d, 'd');
  });

  if (PIN === 'F2') setInterval(() => cards.forEach((w) => !w.isDestroyed() && w32.sendToBottom(w32.hwndOf(w))), 1000);
});
