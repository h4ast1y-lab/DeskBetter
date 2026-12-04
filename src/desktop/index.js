// Widgets da área de trabalho desenhados pelo próprio Vitral.
// Uma página anfitriã invisível abre os cartões; aqui decidimos onde ficam e que vidro usam.
const path = require('path');
const { BrowserWindow, screen, nativeTheme } = require('electron');
const surface = require('./surface');
const { computeLayout, cardSpecs } = require('./layout');
const { glassMode, isLight } = require('./glass');
const w32 = require('../native/win32');

const HOST_URL = 'vitral://app/desktop/host.html';

let host = null;
let ready = null;
let theme = null; // tema mostrado agora (null = cartões escondidos)
let mode = 'acrylic';
let cards = {};
let layout = null;

const currentLayout = () => computeLayout(screen.getPrimaryDisplay().bounds);

function send(channel, payload) {
  if (host && !host.isDestroyed()) host.webContents.send(channel, payload);
}

async function publish() {
  await ready;
  send('desktop:theme', { theme, glassMode: mode, cards, layout });
}

// Mostra os cartões do tema (ou atualiza os que já estão abertos).
async function applyDesktopTheme(t) {
  theme = t;
  layout = currentLayout();
  const next = cardSpecs(t.widgets, (t.links || []).length, layout);
  for (const name of Object.keys(cards)) if (!next[name]) surface.forgetCard(name);
  for (const [name, spec] of Object.entries(next)) surface.setCard(name, spec);
  cards = next;
  // O acrílico do Windows segue o tema claro/escuro do app: acompanha a cor do vidro.
  nativeTheme.themeSource = isLight(t.colors.glass) ? 'light' : 'dark';
  await publish();
  return Object.keys(cards);
}

// Esconde todos os cartões (tema que usa um layout do Rainmeter).
async function hideDesktop() {
  theme = null;
  for (const name of Object.keys(cards)) surface.forgetCard(name);
  cards = {};
  await publish();
}

// "Efeitos de transparência" mudou: os cartões precisam ser recriados com o outro tipo de janela.
function checkGlass() {
  const next = glassMode(w32.isTransparencyEnabled());
  if (next === mode) return;
  mode = next;
  surface.setMode(mode);
  if (theme) applyDesktopTheme(theme);
}

// onExplorerRestart: o Explorador reiniciou (o Wallpaper Engine pode ter perdido o papel de parede).
function startDesktop({ preload, onExplorerRestart }) {
  mode = glassMode(w32.isTransparencyEnabled());
  surface.setMode(mode);
  host = new BrowserWindow({
    show: false,
    webPreferences: { preload, contextIsolation: true, sandbox: true, backgroundThrottling: false },
  });
  host.webContents.setWindowOpenHandler(({ frameName }) => {
    const options = surface.optionsFor(frameName);
    return options ? { action: 'allow', overrideBrowserWindowOptions: options } : { action: 'deny' };
  });
  host.webContents.on('did-create-window', (win, { frameName }) => {
    win.webContents.once('did-finish-load', () => surface.adopt(win, frameName));
  });
  host.webContents.on('console-message', (e) => {
    if (e.level === 'error' || e.level === 'warning' || e.level === 2 || e.level === 3) console.log('[área de trabalho]', e.message);
  });
  host.webContents.on('render-process-gone', () => {
    // Se o desenho dos cartões cair, recarrega e mostra o tema de novo.
    ready = host.loadURL(HOST_URL);
    ready.then(publish, () => {});
  });
  ready = host.loadURL(HOST_URL);
  surface.startRepinLoop(onExplorerRestart);
  setInterval(checkGlass, 30000);
  screen.on('display-metrics-changed', () => { if (theme) applyDesktopTheme(theme); });
  return ready;
}

const isHost = (sender) => !!host && !host.isDestroyed() && sender === host.webContents;
const currentTheme = () => theme;
const getLayout = () => ({ layout, cards });

module.exports = { startDesktop, applyDesktopTheme, hideDesktop, isHost, currentTheme, getLayout, send };
