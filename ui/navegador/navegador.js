// Barra do navegador do Vitral: só desenha o estado que o processo principal manda.
const api = window.navegador;
const $ = (id) => document.getElementById(id);
let state = null;

const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };

function setTheme({ colors = {}, fonts = {} }) {
  const r = document.documentElement.style;
  const hex = (v, d) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : d);
  const glass = hex(colors.glass, '#1d1d26');
  const a = Math.max(0.55, Math.min(0.95, (Number(colors.glassAlpha) || 140) / 255 + 0.25));
  const n = parseInt(glass.slice(1), 16);
  r.setProperty('--glass', `rgba(${n >> 16 & 255}, ${n >> 8 & 255}, ${n & 255}, ${a.toFixed(2)})`);
  r.setProperty('--text', hex(colors.text, '#f1f0f7'));
  r.setProperty('--card', hex(colors.card, '#16161d'));
  r.setProperty('--card-text', hex(colors.cardText, '#ececf4'));
  r.setProperty('--accent', hex(colors.accent, '#8b7cf6'));
  if (fonts.text) r.setProperty('--font', `"${String(fonts.text).replace(/["\\]/g, '')}", "Segoe UI", system-ui, sans-serif`);
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function renderTabs(s) {
  const ul = $('tabs');
  ul.replaceChildren(...s.tabs.map((t) => {
    const li = el('li', `tab${t.id === s.active ? ' on' : ''}${t.priv ? ' priv' : ''}${t.loading ? ' loading' : ''}${t.asleep ? ' asleep' : ''}`);
    li.title = (t.url ? `${t.title}\n${t.url}` : t.title) + (t.asleep ? '\nDormindo para poupar memória' : '');
    const ico = el('span', 'fav');
    if (t.favicon && !t.loading) { const img = el('img'); img.src = t.favicon; img.alt = ''; ico.append(img); }
    const close = el('button', 'x', '×');
    close.title = 'Fechar aba (Ctrl+W)';
    close.onclick = (e) => { e.stopPropagation(); api.cmd('close', t.id); };
    li.append(ico, el('span', 'name', t.title || hostOf(t.url) || 'Nova aba'), close);
    li.onclick = () => api.cmd('activate', t.id);
    li.onauxclick = (e) => { if (e.button === 1) api.cmd('close', t.id); };
    return li;
  }));
}

function renderMarks(s) {
  const box = $('marks');
  box.replaceChildren(...s.bookmarks.map((b) => {
    const a = el('button', 'mark');
    a.append(el('b', '', (b.title || hostOf(b.url)).slice(0, 40)), el('small', '', hostOf(b.url)));
    a.onclick = () => api.cmd('go', b.url);
    a.oncontextmenu = (e) => { e.preventDefault(); api.cmd('removeBookmark', b.url); };
    a.title = `${b.url}\nBotão direito: tirar dos favoritos`;
    return a;
  }));
  box.hidden = !s.bookmarks.length || !s.look.marks;
}

function renderLook(s) {
  const L = s.look;
  document.body.classList.toggle('compact', L.compact);
  document.body.classList.toggle('pill', L.tabs === 'pilula');
  document.body.classList.toggle('has-bg', L.bg !== 'none');
  const r = document.documentElement.style;
  r.setProperty('--dim', String(L.dim / 100));
  r.setProperty('--blur', `${L.blur}px`);
  $('greet').textContent = L.greeting;
  $('greet').hidden = !L.greeting.trim();
  for (const b of $('bgSeg').children) b.classList.toggle('on', b.dataset.bg === L.bg);
  for (const b of $('tabsSeg').children) b.classList.toggle('on', b.dataset.tabs === L.tabs);
  const set = (id, v) => { if (document.activeElement !== $(id)) $(id)[typeof v === 'boolean' ? 'checked' : 'value'] = v; };
  set('dim', String(L.dim)); set('blur', String(L.blur)); set('greeting', L.greeting);
  set('marksOn', L.marks); set('compact', L.compact);
  const P = s.privacy;
  set('fingerprint', P.fingerprint); set('bigList', P.bigList); set('clearOnClose', P.clearOnClose); set('strictDns', P.strictDns);
  set('sleepMin', String(P.sleepMin));
}

function render(s) {
  state = s;
  renderLook(s);
  const cur = s.tabs.find((t) => t.id === s.active);
  document.body.classList.toggle('priv', !!cur?.priv);
  renderTabs(s);
  renderMarks(s);
  $('back').disabled = !s.canBack;
  $('forward').disabled = !s.canForward;
  $('reload').classList.toggle('loading', !!cur?.loading);
  if (document.activeElement !== $('addr')) $('addr').value = s.url;
  $('shield').classList.toggle('off', !s.protected);
  $('blocked').textContent = cur?.blocked ? String(cur.blocked) : '';
  $('shield').title = !s.url ? 'Proteção ligada'
    : s.protected ? `Proteção ligada neste site: ${cur?.blocked || 0} rastreadores bloqueados. Clique para desligar aqui.`
      : 'Proteção desligada neste site. Clique para ligar.';
  $('star').classList.toggle('on', s.bookmarked);
  $('star').disabled = !s.url;
  $('big').placeholder = `Buscar com ${s.search} ou digitar endereço`;
  $('note').textContent = cur?.priv
    ? 'Aba privada: nada desta aba fica guardado quando você fechar a última aba privada.'
    : 'Rastreadores e cookies de terceiros bloqueados, conexão segura sempre que possível.';
  $('start').hidden = !!s.url;
  $('error').hidden = !s.error;
  if (s.error) {
    $('start').hidden = true;
    $('errText').textContent = `${hostOf(s.error.url)}: ${errorText(s.error)}`;
    $('insecure').hidden = !s.error.http;
  }
  if (s.focus) focusAddress();
}

const ERRORS = [
  [/NAME_NOT_RESOLVED|NAME_RESOLUTION/, 'site não encontrado. Confira o endereço.'],
  [/INTERNET_DISCONNECTED|NETWORK_CHANGED/, 'sem internet.'],
  [/CONNECTION_REFUSED|CONNECTION_RESET|CONNECTION_CLOSED|CONNECTION_FAILED|TUNNEL/, 'o site não respondeu.'],
  [/TIMED_OUT/, 'o site demorou demais para responder.'],
  [/CERT_|SSL_/, 'a conexão segura deste site tem um problema.'],
];
const errorText = (e) => (ERRORS.find(([re]) => re.test(String(e.desc)))?.[1]) || String(e.desc || e.code);

function focusAddress() {
  const target = state?.url ? $('addr') : $('big');
  target.focus();
  target.select();
}

// ---------- personalizar ----------
const openDrawer = (open) => { $('drawer').hidden = !open; };
$('customBtn').onclick = () => openDrawer($('drawer').hidden);
$('drawerClose').onclick = () => openDrawer(false);
for (const b of $('bgSeg').children) b.onclick = () => (b.dataset.bg === 'foto' && !state?.look.hasPhoto ? api.cmd('photo') : api.cmd('look', { bg: b.dataset.bg }));
for (const b of $('tabsSeg').children) b.onclick = () => api.cmd('look', { tabs: b.dataset.tabs });
$('pickPhoto').onclick = () => api.cmd('photo');
$('dim').oninput = () => document.documentElement.style.setProperty('--dim', String($('dim').value / 100));
$('dim').onchange = () => api.cmd('look', { dim: Number($('dim').value) });
$('blur').oninput = () => document.documentElement.style.setProperty('--blur', `${$('blur').value}px`);
$('blur').onchange = () => api.cmd('look', { blur: Number($('blur').value) });
$('greeting').oninput = () => { $('greet').textContent = $('greeting').value; };
$('greeting').onchange = () => api.cmd('look', { greeting: $('greeting').value });
$('marksOn').onchange = () => api.cmd('look', { marks: $('marksOn').checked });
$('compact').onchange = () => api.cmd('look', { compact: $('compact').checked });
for (const id of ['fingerprint', 'bigList', 'clearOnClose', 'strictDns']) $(id).onchange = () => api.cmd('privacy', { [id]: $(id).checked });
$('sleepMin').onchange = () => api.cmd('privacy', { sleepMin: Number($('sleepMin').value) });
api.onCustomize(() => openDrawer(true));
api.onBackground((img) => {
  // A imagem vem pronta (data:) do processo principal; aqui só vira fundo.
  $('bg').style.backgroundImage = img ? `url("${img}")` : '';
});

$('newTab').onclick = () => api.cmd('newTab');
$('back').onclick = () => api.cmd('back');
$('forward').onclick = () => api.cmd('forward');
$('reload').onclick = () => api.cmd($('reload').classList.contains('loading') ? 'stop' : 'reload');
$('menu').onclick = () => api.cmd('menu');
$('shield').onclick = () => state?.url && api.cmd('protection');
$('star').onclick = () => api.cmd('bookmark');
$('retry').onclick = () => api.cmd('reload');
$('insecure').onclick = () => api.cmd('insecure');
$('addrForm').onsubmit = (e) => { e.preventDefault(); api.cmd('go', $('addr').value); $('addr').blur(); };
$('bigForm').onsubmit = (e) => { e.preventDefault(); api.cmd('go', $('big').value); $('big').value = ''; };
$('addr').onfocus = () => $('addr').select();
$('addr').onkeydown = (e) => { if (e.key === 'Escape') { $('addr').value = state?.url || ''; $('addr').blur(); } };

api.onState(render);
api.onTheme(setTheme);
api.cmd('ready').then((r) => { if (!r) return; setTheme(r.theme); render(r.state); });
