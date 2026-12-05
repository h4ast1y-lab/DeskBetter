// Janelas de cartão presas à área de trabalho (resultado do teste em docs/spike-vidro.md):
// acrílico do sistema definido na criação, cantos do Windows nos cartões com desfoque,
// recorte arredondado nos sem desfoque, e todas "pertencendo" ao Progman.
// Não exige `electron` nem o módulo nativo no topo, para os testes rodarem em Node puro.

const specs = new Map(); // nome -> { rect, radius, blur, clickThrough, overlay }
const wins = new Map(); // nome -> BrowserWindow (cartões presos à área de trabalho)
const overlays = new Map(); // nome -> BrowserWindow (agenda aberta, por cima de tudo)
let mode = 'acrylic';

const native = () => require('../native/win32');
const scaleFactor = () => require('electron').screen.getPrimaryDisplay().scaleFactor;

const usesAcrylic = (spec, glass) => !!spec.blur && glass === 'acrylic';

// Opções de criação da janela de um cartão (usadas no setWindowOpenHandler do anfitrião).
function openOptions(spec, glass = mode) {
  const { x, y, width, height } = spec.rect;
  const base = {
    x, y, width, height,
    frame: false, show: true, skipTaskbar: true, resizable: false, movable: false,
    minimizable: false, maximizable: false, fullscreenable: false, focusable: false,
    hasShadow: false, backgroundColor: '#00000000',
  };
  // A agenda aberta recebe o teclado (para escrever tarefas e notas) e fica por cima das janelas.
  if (spec.overlay) return { ...base, transparent: true, focusable: true };
  return usesAcrylic(spec, glass)
    ? { ...base, transparent: false, backgroundMaterial: 'acrylic' }
    : { ...base, transparent: true };
}

function optionsFor(name) {
  const spec = specs.get(name);
  return spec ? openOptions(spec) : null;
}

function applyShape(win, spec) {
  const w32 = native();
  const hwnd = w32.hwndOf(win);
  if (usesAcrylic(spec, mode)) w32.setDwmCorner(hwnd, 'round');
  else {
    const sf = scaleFactor();
    const [w, h] = win.getSize();
    w32.setRoundRegion(hwnd, w * sf, h * sf, (spec.radius || 0) * sf);
  }
  win.setIgnoreMouseEvents(!!spec.clickThrough);
}

function pin(win) {
  const w32 = native();
  const progman = w32.findProgman();
  if (progman) w32.setOwner(w32.hwndOf(win), progman);
}

// "Minimizar tudo" do Windows (Win+M) minimiza até janelas sem botão de minimizar:
// o cartão volta na hora, sem pegar o foco. onRestored: chamado depois que ele volta.
function keepRestored(win, onRestored) {
  win.on('minimize', () => setTimeout(() => {
    if (win.isDestroyed()) return;
    win.showInactive();
    if (onRestored) onRestored();
  }, 0));
}

// Cartão novo ou que voltou de minimizado fica por cima de tudo. Mandando um a um para o
// fundo, do último aberto ao primeiro, eles ficam logo acima da área de trabalho (o Windows
// não deixa passar do Progman, que é o dono) e as caixas continuam acima dos widgets.
// names vai de baixo para cima (ordem de abertura).
const bottomOrder = (names) => [...names].reverse();

function restack() {
  const alive = new Map([...wins].filter(([, w]) => !w.isDestroyed()));
  const w32 = native();
  for (const name of bottomOrder([...alive.keys()])) w32.sendToBottom(w32.hwndOf(alive.get(name)));
}

let restackTimer = null;
function scheduleRestack() {
  clearTimeout(restackTimer);
  restackTimer = setTimeout(restack, 100);
}

// Guarda a janela no fim da ordem de abertura. Um Map.set num nome que já existe mantém a posição
// antiga: uma caixa reaberta ficaria "embaixo" na conta do restack e podia acabar sob um widget.
function remember(map, name, win) {
  map.delete(name);
  map.set(name, win);
}

// A agenda não é presa à área de trabalho nem vai para o fundo: aparece na frente e pega o foco.
function adoptOverlay(win, name) {
  overlays.set(name, win);
  win.on('closed', () => { if (overlays.get(name) === win) overlays.delete(name); });
  win.moveTop();
  win.focus();
}

// Chamado no did-create-window: prende a janela e aplica cantos e cliques.
function adopt(win, name) {
  if (specs.get(name)?.overlay) return adoptOverlay(win, name);
  remember(wins, name, win);
  win.on('closed', () => { if (wins.get(name) === win) wins.delete(name); });
  keepRestored(win, scheduleRestack);
  pin(win);
  const spec = specs.get(name);
  if (spec) applyShape(win, spec);
  scheduleRestack();
}

// Registra ou atualiza um cartão. Antes de abrir: guarda as opções; depois: reposiciona.
function setCard(name, spec) {
  const next = { ...(specs.get(name) || {}), ...spec };
  specs.set(name, next);
  const win = wins.get(name);
  if (win && !win.isDestroyed()) {
    win.setBounds(next.rect);
    applyShape(win, next);
  }
  const over = overlays.get(name);
  if (over && !over.isDestroyed()) over.setBounds(next.rect);
}

function forgetCard(name) {
  specs.delete(name);
}

// O desenho dos cartões caiu: as janelas antigas ficariam vazias na tela, embaixo das novas.
function closeAll() {
  for (const win of [...wins.values(), ...overlays.values()]) if (!win.isDestroyed()) win.destroy();
  wins.clear();
  overlays.clear();
}

const setMode = (m) => { mode = m; };
const getMode = () => mode;

// Quando o Explorador reinicia, o Progman muda de identificador e os cartões soltam.
function createRepinner({ findProgman, repin }) {
  let last;
  return {
    tick() {
      const h = findProgman();
      if (h == null) return;
      if (last !== undefined && h !== last) repin(h);
      last = h;
    },
  };
}

function repinAll() {
  for (const [name, win] of wins) {
    if (win.isDestroyed()) continue;
    pin(win);
    const spec = specs.get(name);
    if (spec) applyShape(win, spec);
  }
}

let repinTimer = null;
// onRestart: chamado depois de prender os cartões de novo (o Explorador reiniciou).
function startRepinLoop(onRestart) {
  if (repinTimer) return;
  const repin = () => {
    repinAll();
    if (onRestart) onRestart();
  };
  const r = createRepinner({ findProgman: () => native().findProgman(), repin });
  r.tick();
  repinTimer = setInterval(() => r.tick(), 5000);
}

// A janela de um cartão (para ancorar menus).
const windowOf = (name) => { const w = wins.get(name); return w && !w.isDestroyed() ? w : undefined; };

module.exports = {
  keepRestored, bottomOrder, remember, windowOf, openOptions, optionsFor, adopt, setCard, forgetCard, closeAll,
  setMode, getMode, createRepinner, startRepinLoop, repinAll,
};
