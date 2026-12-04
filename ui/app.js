const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const api = window.vitral;

const state = { status: null, themes: [], wallpapers: [], cur: null, selId: null, dirty: false };

const fileUrl = (p) => (p ? `vfile://local/${encodeURIComponent(p)}` : '');
const favicon = (site) => {
  try {
    const host = new URL(/^[a-z]+:\/\//i.test(site) ? site : 'https://' + site).hostname;
    return `https://www.google.com/s2/favicons?domain=${host}&sz=64`;
  } catch { return ''; }
};
const rgba = (hex, a) => {
  const n = parseInt((hex || '#ffffff').slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
};
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const PRESETS = [
  { name: 'Vidro claro', colors: { accent: '#8b7cf6', glass: '#ffffff', glassAlpha: 70, text: '#1e1e2a', card: '#1c1c22', cardText: '#ffffff' } },
  { name: 'Vidro escuro', colors: { accent: '#5ec8f2', glass: '#12121c', glassAlpha: 130, text: '#f4f4fa', card: '#0d0d14', cardText: '#e8e8f4' } },
  { name: 'Sakura', colors: { accent: '#f28bb5', glass: '#fff0f6', glassAlpha: 80, text: '#3a2230', card: '#3a2230', cardText: '#ffe6f0' } },
  { name: 'Menta', colors: { accent: '#3fbf8f', glass: '#eafff6', glassAlpha: 70, text: '#123329', card: '#123329', cardText: '#e6fff4' } },
];

// ---------------- início ----------------
async function init() {
  state.status = await api.status();
  renderChips();
  const wp = await api.wallpapers();
  state.wallpapers = wp.items;
  state.themes = await api.themes.list();
  if (!state.themes.length) await createStarterThemes();
  select(state.status.activeTheme && state.themes.some((t) => t.id === state.status.activeTheme)
    ? state.status.activeTheme : state.themes[0].id);
  renderPresets();
  bindForm();
  new ResizeObserver(([e]) => $('#preview').style.setProperty('--s', e.contentRect.width / 1920)).observe($('#preview'));
  setInterval(renderClock, 15000);
  api.media.onChange(renderMedia);
  renderMedia(await api.media.now());
  api.onApplied(({ id, steps }) => { state.status.activeTheme = id; renderList(); showLog(steps); });
}

async function createStarterThemes() {
  const base = await api.themes.defaults();
  const mine = state.wallpapers.find((w) => w.source === 'meus') || state.wallpapers[0];
  const space = state.wallpapers.find((w) => /deep space/i.test(w.title)) || state.wallpapers[1];
  const pick = (w) => (w ? { projectFile: w.projectFile, title: w.title, preview: w.preview } : null);
  await api.themes.save({ ...base, name: 'Vidro claro', wallpaper: pick(mine), colors: { ...PRESETS[0].colors, accent: '#3fa36b' } });
  await api.themes.save({ ...base, name: 'Noite estrelada', wallpaper: pick(space), colors: PRESETS[1].colors });
  state.themes = await api.themes.list();
}

function renderChips() {
  const s = state.status;
  $('#chips').innerHTML = [
    [s.wallpaperEngine, 'Wallpaper Engine'],
    [s.rainmeter.installed, 'Rainmeter'],
  ].map(([ok, n]) => `<span class="chip ${ok ? 'ok' : ''}">${n}${ok ? '' : ' não encontrado'}</span>`).join('');
}

// ---------------- lista de temas ----------------
function renderList() {
  $('#themeList').innerHTML = state.themes.map((t) => `
    <li data-id="${esc(t.id)}" class="${t.id === state.selId ? 'sel' : ''}">
      <div class="thumb" style="background-image:url('${fileUrl(t.wallpaper?.preview)}');--glass:${rgba(t.colors.glass, t.colors.glassAlpha / 255)}"></div>
      <div>
        <div class="name">${esc(t.name)}</div>
        <div class="meta"><span class="dot" style="background:${t.colors.accent}"></span>${esc(t.wallpaper?.title || 'sem papel de parede')}</div>
        ${t.id === state.status.activeTheme ? '<div class="badge">● em uso</div>' : ''}
      </div>
    </li>`).join('');
  $$('#themeList li').forEach((li) => li.addEventListener('click', () => {
    if (state.dirty && !confirm('Há alterações não salvas neste tema. Descartar?')) return;
    select(li.dataset.id);
  }));
}

function select(id) {
  const t = state.themes.find((x) => x.id === id);
  state.selId = id;
  state.cur = structuredClone(t);
  state.dirty = false;
  renderList();
  fillForm();
  renderPreview();
}

// ---------------- formulário ----------------
function fillForm() {
  const t = state.cur;
  $('#fName').value = t.name;
  $('#fUser').value = t.userName;
  $('#fClock').value = t.clock24 === false ? '12' : '24';
  $('#fSearch').value = t.searchUrl;
  $('#fGallery').value = t.galleryFolder || '';
  $('#fMonitor').value = t.monitor ?? '';
  $('#cAccent').value = t.colors.accent;
  $('#cGlass').value = t.colors.glass;
  $('#cAlpha').value = t.colors.glassAlpha;
  $('#cAlphaOut').value = `${Math.round((t.colors.glassAlpha / 255) * 100)}% opaco`;
  $('#cText').value = t.colors.text;
  $('#cCard').value = t.colors.card;
  $('#cCardText').value = t.colors.cardText;
  $('#fMode').value = t.rainmeter.mode;
  $('#fLayout').innerHTML = state.status.rainmeter.layouts.map((l) => `<option ${l === t.rainmeter.layout ? 'selected' : ''}>${esc(l)}</option>`).join('');
  $('#btnDelete').disabled = !t.id;
  renderWallpapers();
  renderToggles();
  renderLinks();
  renderDock();
}

function changed() {
  state.dirty = true;
  renderPreview();
}

function bindForm() {
  $$('#tabs button').forEach((b) => b.addEventListener('click', () => {
    $$('#tabs button').forEach((x) => x.classList.toggle('on', x === b));
    $$('.tab').forEach((x) => x.classList.toggle('on', x.dataset.tab === b.dataset.tab));
  }));
  const bind = (sel, fn, ev = 'input') => $(sel).addEventListener(ev, (e) => { fn(e.target.value); changed(); });
  bind('#fName', (v) => (state.cur.name = v));
  bind('#fUser', (v) => (state.cur.userName = v));
  bind('#fClock', (v) => (state.cur.clock24 = v === '24'), 'change');
  bind('#fSearch', (v) => (state.cur.searchUrl = v));
  bind('#fGallery', (v) => (state.cur.galleryFolder = v));
  bind('#fMonitor', (v) => (state.cur.monitor = v), 'change');
  bind('#cAccent', (v) => (state.cur.colors.accent = v));
  bind('#cGlass', (v) => (state.cur.colors.glass = v));
  bind('#cAlpha', (v) => {
    state.cur.colors.glassAlpha = Number(v);
    $('#cAlphaOut').value = `${Math.round((v / 255) * 100)}% opaco`;
  });
  bind('#cText', (v) => (state.cur.colors.text = v));
  bind('#cCard', (v) => (state.cur.colors.card = v));
  bind('#cCardText', (v) => (state.cur.colors.cardText = v));
  bind('#fMode', (v) => { state.cur.rainmeter.mode = v; renderToggles(); }, 'change');
  bind('#fLayout', (v) => (state.cur.rainmeter.layout = v), 'change');

  $('#btnGallery').addEventListener('click', async () => {
    const p = await api.pickFolder();
    if (p) { state.cur.galleryFolder = p; $('#fGallery').value = p; changed(); }
  });
  $('#btnAddLink').addEventListener('click', () => { state.cur.links.push({ name: 'Novo site', url: 'https://' }); renderLinks(); changed(); });
  $('#btnAddDock').addEventListener('click', async () => {
    const p = await api.pickProgram();
    if (!p) return;
    const name = p.split('\\').pop().replace(/\.[^.]+$/, '');
    (state.cur.dock ||= []).push({ name, run: p, args: '' });
    renderDock();
    changed();
  });
  $('#btnNew').addEventListener('click', async () => {
    if (state.dirty && !confirm('Há alterações não salvas neste tema. Descartar?')) return;
    const base = await api.themes.defaults();
    state.cur = { ...base, name: 'Novo tema', wallpaper: state.cur?.wallpaper || null };
    state.selId = null;
    state.dirty = true;
    renderList();
    fillForm();
    renderPreview();
    $('#fName').select();
  });
  $('#btnSave').addEventListener('click', save);
  $('#btnApply').addEventListener('click', async () => {
    await save();
    setBusy(true);
    showLog([{ ok: true, text: 'Aplicando…' }]);
    try { showLog(await api.themes.apply(state.selId)); } finally { setBusy(false); }
  });
  $('#btnDelete').addEventListener('click', async () => {
    if (!state.selId || !confirm(`Excluir o tema "${state.cur.name}"?`)) return;
    await api.themes.remove(state.selId);
    state.themes = await api.themes.list();
    state.dirty = false;
    if (state.themes.length) select(state.themes[0].id);
  });
}

async function save() {
  const saved = await api.themes.save({ ...state.cur, id: state.selId || undefined });
  state.themes = await api.themes.list();
  state.selId = saved.id;
  state.cur = structuredClone(state.themes.find((t) => t.id === saved.id));
  state.dirty = false;
  renderList();
  $('#btnDelete').disabled = false;
  showLog([{ ok: true, text: `Tema "${saved.name}" salvo` }]);
}

function setBusy(b) {
  $$('.actions .btn').forEach((x) => (x.disabled = b));
}

function showLog(steps) {
  $('#log').innerHTML = steps.map((s) => `<span class="${s.ok ? 'ok' : 'err'}">${s.ok ? '✓' : '!'} ${esc(s.text)}</span>`).join('');
}

// ---------------- abas ----------------
function renderWallpapers() {
  const sel = state.cur.wallpaper?.projectFile;
  $('#weHint').textContent = state.status.wallpaperEngine
    ? `${state.wallpapers.length} papéis de parede encontrados no Wallpaper Engine.`
    : 'O Wallpaper Engine não foi encontrado.';
  $('#wpGrid').innerHTML = `
    <div class="wp ${sel ? '' : 'sel'}" data-file="">
      <div class="img" style="display:grid;place-items:center;color:var(--muted)">manter o atual</div>
      <div class="cap"><span>Nenhum</span><span></span></div>
    </div>` + state.wallpapers.map((w) => `
    <div class="wp ${w.projectFile === sel ? 'sel' : ''}" data-file="${esc(w.projectFile)}" title="${esc(w.title)}">
      <div class="img" style="background-image:url('${fileUrl(w.preview)}')"></div>
      <div class="cap"><span>${esc(w.title)}</span><span>${esc(w.source)}</span></div>
    </div>`).join('');
  $$('#wpGrid .wp').forEach((el) => el.addEventListener('click', () => {
    const w = state.wallpapers.find((x) => x.projectFile === el.dataset.file);
    state.cur.wallpaper = w ? { projectFile: w.projectFile, title: w.title, preview: w.preview } : null;
    $$('#wpGrid .wp').forEach((x) => x.classList.toggle('sel', x === el));
    changed();
  }));
}

function renderPresets() {
  $('#presets').innerHTML = '<span class="hint" style="margin:0;align-self:center">Prontos:</span>' +
    PRESETS.map((p, i) => `<button data-i="${i}"><i style="background:linear-gradient(135deg, ${p.colors.glass}, ${p.colors.accent})"></i>${p.name}</button>`).join('');
  $$('#presets button').forEach((b) => b.addEventListener('click', () => {
    state.cur.colors = { ...PRESETS[b.dataset.i].colors };
    fillForm();
    changed();
  }));
}

function renderToggles() {
  const mode = state.cur.rainmeter.mode;
  $('#layoutPick').classList.toggle('hide', mode !== 'layout');
  $('#toggles').classList.toggle('hide', mode !== 'none');
  $('#toggles').innerHTML = state.status.widgets.map(([key, label]) => `
    <label class="toggle">${label}<input type="checkbox" data-k="${key}" ${state.cur.widgets[key] !== false ? 'checked' : ''}></label>`).join('');
  $$('#toggles input').forEach((c) => c.addEventListener('change', () => { state.cur.widgets[c.dataset.k] = c.checked; changed(); }));
}

function moveBtns(i) {
  return `<span><button class="mv" data-mv="-1" data-i="${i}" title="Subir">▲</button><button class="mv" data-mv="1" data-i="${i}" title="Descer">▼</button><button class="x" data-i="${i}" title="Remover">×</button></span>`;
}

function wireList(container, arr, rerender) {
  $$('.x', container).forEach((b) => b.addEventListener('click', () => { arr.splice(+b.dataset.i, 1); rerender(); changed(); }));
  $$('.mv', container).forEach((b) => b.addEventListener('click', () => {
    const i = +b.dataset.i;
    const j = i + +b.dataset.mv;
    if (j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]];
    rerender();
    changed();
  }));
  $$('input', container).forEach((inp) => inp.addEventListener('input', () => {
    arr[+inp.dataset.i][inp.dataset.f] = inp.value;
    changed();
  }));
  $$('input', container).forEach((inp) => inp.addEventListener('change', rerender));
}

function renderLinks() {
  const box = $('#linkList');
  box.innerHTML = state.cur.links.map((l, i) => `
    <div class="item link">
      <img src="${favicon(l.url)}" alt="">
      <input type="text" data-i="${i}" data-f="name" value="${esc(l.name)}" placeholder="Nome">
      <input type="text" data-i="${i}" data-f="url" value="${esc(l.url)}" placeholder="https://…">
      ${moveBtns(i)}
    </div>`).join('');
  wireList(box, state.cur.links, renderLinks);
}

function renderDock() {
  const box = $('#dockList');
  box.innerHTML = (state.cur.dock ||= []).map((d, i) => `
    <div class="item dock">
      <img src="${d.iconSite ? favicon(d.iconSite) : ''}" alt="">
      <input type="text" data-i="${i}" data-f="name" value="${esc(d.name)}" placeholder="Nome">
      <input type="text" data-i="${i}" data-f="run" value="${esc(d.run)}" placeholder="Caminho do programa">
      <input type="text" data-i="${i}" data-f="args" value="${esc(d.args)}" placeholder="Argumentos">
      <input type="text" data-i="${i}" data-f="iconSite" value="${esc(d.iconSite || '')}" placeholder="Site do ícone">
      ${moveBtns(i)}
    </div>`).join('');
  wireList(box, state.cur.dock, renderDock);
}

// ---------------- prévia ----------------
function renderPreview() {
  const t = state.cur;
  const pv = $('#preview');
  const c = t.colors;
  pv.style.setProperty('--pv-glass', rgba(c.glass, c.glassAlpha / 255));
  pv.style.setProperty('--pv-glass-border', rgba(c.glass, Math.min(255, c.glassAlpha + 70) / 255));
  pv.style.setProperty('--pv-text', c.text);
  pv.style.setProperty('--pv-card', rgba(c.card, 0.92));
  pv.style.setProperty('--pv-card-text', c.cardText);
  pv.style.setProperty('--pv-accent', c.accent);
  document.documentElement.style.setProperty('--accent', c.accent);
  $('#pvBg').style.backgroundImage = t.wallpaper?.preview ? `url('${fileUrl(t.wallpaper.preview)}')` : '';

  const vitral = t.rainmeter.mode === 'none';
  $$('.pv').forEach((el) => el.classList.toggle('off', !vitral || t.widgets[el.dataset.w] === false));
  $('#pvSide').innerHTML = '<i class="search"></i>' + t.links.map((l) => `<i style="background-image:url('${favicon(l.url)}')"></i>`).join('');
  $('#pvDock').innerHTML = (t.dock || []).map((d) => `<i style="background-image:url('${favicon(d.iconSite || d.name + '.com')}')"></i>`).join('');
  $('#pvName').textContent = t.userName;
  $('#pvInitial').textContent = (t.userName || 'V').trim().charAt(0).toUpperCase();
  renderClock();
}

function renderClock() {
  if (!state.cur) return;
  const now = new Date();
  const h = now.getHours();
  const hh = state.cur.clock24 === false ? String(h % 12 || 12).padStart(2, '0') : String(h).padStart(2, '0');
  $('#pvTime').textContent = `${hh}:${String(now.getMinutes()).padStart(2, '0')}`;
  const wd = now.toLocaleDateString('pt-BR', { weekday: 'long' });
  $('#pvDate').textContent = `${wd}  ${now.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}`;
  $('#pvMonth').textContent = now.toLocaleDateString('pt-BR', { month: 'long' });
  const greet = h < 5 ? 'Boa noite' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
  $('#pvHi').textContent = `${greet}, ${state.cur.userName}!`;

  const first = new Date(now.getFullYear(), now.getMonth(), 1).getDay();
  const total = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const cells = [...Array(first).fill('  '), ...Array.from({ length: total }, (_, i) => String(i + 1).padStart(2, ' '))];
  while (cells.length % 7) cells.push('  ');
  const rows = [' D  S  T  Q  Q  S  S'];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7).join(' '));
  const today = String(now.getDate()).padStart(2, ' ');
  $('#pvDays').innerHTML = rows.map((r, i) => (i === 0 ? `<span style="opacity:.6">${r}</span>` : esc(r).replace(new RegExp(`(^| )${today.trim()}(?= |$)`), `$1<u>${today.trim()}</u>`))).join('\n');
}

function renderMedia(np) {
  const playing = np && np.status !== 'Closed' && np.title;
  $('#pvTrack').textContent = playing ? np.title : 'Nada tocando';
  $('#pvArtist').textContent = playing ? np.artist : '';
}

init().catch((e) => showLog([{ ok: false, text: e.message }]));
