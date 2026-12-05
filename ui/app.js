const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const api = window.vitral;

const state = {
  status: null, themes: [], wallpapers: [], cur: null, selId: null, dirty: false, boxes: null,
  profile: { name: 'Você', photo: null },
};
const view = window.boxesView;

// encodeURIComponent deixa ' ( ) passarem, e eles quebram um url('...') do CSS (pasta "O'Brien").
const fileUrl = (p) => (p ? `vfile://local/${encodeURIComponent(p).replace(/['()]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}` : '');
const bgImage = (url) => (url ? `background-image:url('${url}');` : '');
const favicon = (site) => {
  try {
    const host = new URL(/^[a-z]+:\/\//i.test(site) ? site : 'https://' + site).hostname;
    return host ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64` : '';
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
// Ouvintes registrados já ao carregar a página: o menu de uma caixa pode abrir o editor e mandar o
// pedido antes do init() terminar; ele espera aqui em vez de se perder.
let started = null;
const whenReady = (fn) => (...args) => started.then(() => fn(...args), () => {});
api.onOpenTab(whenReady((r) => openTab(r)));
api.onApplied(whenReady(({ id, steps }) => { state.status.activeTheme = id; renderList(); showLog(steps); }));

async function init() {
  state.status = await api.status();
  renderChips();
  const wp = await api.wallpapers();
  state.wallpapers = wp.items;
  state.themes = await api.themes.list();
  if (!state.themes.length) await createStarterThemes();
  $('#fIconSize').innerHTML = view.ICON_SIZES.map(([v, label]) => `<option value="${v}">${label}</option>`).join('');
  bindProfile();
  setProfile(await api.profile.get());
  select(state.status.activeTheme && state.themes.some((t) => t.id === state.status.activeTheme)
    ? state.status.activeTheme : state.themes[0].id);
  renderPresets();
  bindForm();
  new ResizeObserver(([e]) => $('#preview').style.setProperty('--s', e.contentRect.width / 1920)).observe($('#preview'));
  setInterval(renderClock, 15000);
  api.media.onChange(renderMedia);
  renderMedia(await api.media.now());
  // Voltando para a janela, as caixas podem ter mudado na área de trabalho (sem perder um nome sendo digitado).
  window.addEventListener('focus', () => { if (!document.activeElement?.closest('#boxList')) loadBoxes(); });
  await loadBoxes();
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
      <div class="thumb" style="${bgImage(fileUrl(t.wallpaper?.preview))}--glass:${rgba(t.colors.glass, t.colors.glassAlpha / 255)}"></div>
      <div class="info">
        <div class="name">${esc(t.name)}</div>
        <div class="meta"><span class="dot" style="background:${esc(t.colors.accent)}"></span><span class="wp-title">${esc(t.wallpaper?.title || 'sem papel de parede')}</span></div>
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
  if (!t) return;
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
  $('#fIconSize').value = t.boxes?.iconSize || 'medio';
  renderLayouts();
  $('#btnDelete').disabled = !t.id;
  renderWallpapers();
  renderToggles();
  renderLinks();
}

// O select mostrava o primeiro layout como escolhido mesmo com o tema sem layout nenhum: aplicar
// escondia os widgets e não carregava nada. Agora "Nenhum" aparece de verdade, e um layout que
// sumiu do Rainmeter continua visível (marcado), em vez de trocar sozinho por outro.
function renderLayouts() {
  const cur = state.cur.rainmeter.layout || '';
  const layouts = state.status.rainmeter.layouts;
  const opts = [['', 'Nenhum (só esconde os widgets)'], ...layouts.map((l) => [l, l])];
  if (cur && !layouts.includes(cur)) opts.push([cur, `${cur} (não encontrado)`]);
  $('#fLayout').innerHTML = opts.map(([v, label]) => `<option value="${esc(v)}">${esc(label)}</option>`).join('');
  $('#fLayout').value = cur;
}

function changed() {
  state.dirty = true;
  renderPreview();
}

function bindForm() {
  $$('#tabs button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
  const bind = (sel, fn, ev = 'input') => $(sel).addEventListener(ev, (e) => { fn(e.target.value); changed(); });
  bind('#fName', (v) => (state.cur.name = v));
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
  bind('#fIconSize', (v) => (state.cur.boxes = { ...state.cur.boxes, iconSize: v }), 'change');

  $('#btnGallery').addEventListener('click', async () => {
    const p = await api.pickFolder();
    if (p) { state.cur.galleryFolder = p; $('#fGallery').value = p; changed(); }
  });
  $('#btnAddLink').addEventListener('click', () => { state.cur.links.push({ name: 'Novo site', url: 'https://' }); renderLinks(); changed(); });
  $('#btnAddBox').addEventListener('click', createBox);
  $('#btnNew').addEventListener('click', async () => {
    if (state.dirty && !confirm('Há alterações não salvas neste tema. Descartar?')) return;
    await newTheme();
    showTab('geral'); // o campo do nome precisa estar à vista para ficar selecionado
    $('#fName').select();
  });
  $('#btnSave').addEventListener('click', () => busy(save));
  $('#btnApply').addEventListener('click', () => busy(async () => {
    await save();
    showLog([{ ok: true, text: 'Aplicando…' }]);
    showLog(await api.themes.apply(state.selId));
  }));
  $('#btnDelete').addEventListener('click', () => busy(async () => {
    if (!state.selId || !confirm(`Excluir o tema "${state.cur.name}"?`)) return;
    await api.themes.remove(state.selId);
    state.themes = await api.themes.list();
    state.dirty = false;
    if (state.themes.length) select(state.themes[0].id);
    else await newTheme(); // excluiu o último: o formulário não pode continuar mostrando o tema apagado
  }));
}

// Começa um tema novo no formulário (ainda não salvo).
async function newTheme() {
  const base = await api.themes.defaults();
  state.cur = { ...base, name: 'Novo tema', wallpaper: state.cur?.wallpaper || null };
  state.selId = null;
  state.dirty = true;
  renderList();
  fillForm();
  renderPreview();
}

// Um clique por vez: um segundo clique em Salvar ou Aplicar antes do primeiro terminar
// gravava o tema novo duas vezes ("novo-tema" e "novo-tema-2").
let working = false;
async function busy(fn) {
  if (working) return;
  working = true;
  setBusy(true);
  try {
    await fn();
  } catch (e) {
    showLog([{ ok: false, text: e.message }]);
  } finally {
    working = false;
    setBusy(false);
  }
}

async function save() {
  const saved = await api.themes.save({ ...state.cur, id: state.selId || undefined });
  state.themes = await api.themes.list();
  state.selId = saved.id;
  state.cur = structuredClone(state.themes.find((t) => t.id === saved.id) || saved);
  state.dirty = false;
  renderList();
  if ($('#fName').value !== state.cur.name) $('#fName').value = state.cur.name; // nome vazio vira "Tema sem nome"
  $('#btnDelete').disabled = false;
  showLog([{ ok: true, text: `Tema "${saved.name}" salvo` }]);
}

function setBusy(b) {
  $$('.actions .btn').forEach((x) => (x.disabled = b));
  if (!b) $('#btnDelete').disabled = !state.selId; // tema novo, ainda não salvo, não tem o que excluir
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
      <div class="img" style="${bgImage(fileUrl(w.preview))}"></div>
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

// list(): a lista atual, lida a cada clique. Antes a lista ficava presa ao tema de antes de
// "Salvar" (state.cur vira outro objeto): edições depois de salvar se perdiam e o × não fazia nada.
function wireList(container, list, rerender) {
  $$('.x', container).forEach((b) => b.addEventListener('click', () => { list().splice(+b.dataset.i, 1); rerender(); changed(); }));
  $$('.mv', container).forEach((b) => b.addEventListener('click', () => {
    const arr = list();
    const i = +b.dataset.i;
    const j = i + +b.dataset.mv;
    if (j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]];
    rerender();
    changed();
  }));
  $$('input', container).forEach((inp) => inp.addEventListener('input', () => {
    const item = list()[+inp.dataset.i];
    if (item) item[inp.dataset.f] = inp.value;
    changed();
  }));
}

function renderLinks() {
  const box = $('#linkList');
  box.innerHTML = state.cur.links.map((l, i) => `
    <div class="item link">
      <img ${favicon(l.url) ? `src="${esc(favicon(l.url))}"` : ''} alt="">
      <input type="text" data-i="${i}" data-f="name" value="${esc(l.name)}" placeholder="Nome">
      <input type="text" data-i="${i}" data-f="url" value="${esc(l.url)}" placeholder="https://…">
      ${moveBtns(i)}
    </div>`).join('');
  wireList(box, () => state.cur.links, renderLinks);
  // Endereço novo: só o ícone daquela linha muda. Redesenhar a lista inteira (como antes) tirava o
  // foco do campo seguinte ao passar com Tab.
  $$('input[data-f="url"]', box).forEach((inp) => inp.addEventListener('change', () => {
    const img = inp.closest('.item').querySelector('img');
    const src = favicon(inp.value);
    if (src) img.src = src;
    else img.removeAttribute('src');
  }));
}

// ---------------- caixas ----------------
// As caixas não fazem parte do tema: cada mudança vai direto para a área de trabalho.
function showTab(name) {
  $$('#tabs button').forEach((x) => x.classList.toggle('on', x.dataset.tab === name));
  $$('.tab').forEach((x) => x.classList.toggle('on', x.dataset.tab === name));
  if (name === 'caixas') loadBoxes();
}

function setBoxes(s) {
  if (!s) return;
  state.boxes = s;
  renderBoxes();
  renderPreviewBoxes();
}

async function loadBoxes() {
  setBoxes(await api.boxes.get());
}

async function updateBoxes(op) {
  setBoxes(await api.boxes.update(op));
}

function renderBoxes() {
  const list = $('#boxList');
  list.innerHTML = view.boxRows(state.boxes).map((b) => `
    <div class="item box">
      <input type="text" data-id="${esc(b.id)}" value="${esc(b.name)}" aria-label="Nome da caixa">
      <span class="count">${b.count === 1 ? '1 item' : `${b.count} itens`}</span>
      ${b.canDelete ? `<button class="x" data-id="${esc(b.id)}" title="Apagar caixa">×</button>` : '<span></span>'}
    </div>`).join('');
  $$('input', list).forEach((inp) => {
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') inp.blur();
      if (e.key === 'Escape') { renderBoxes(); }
    });
    inp.addEventListener('change', () => updateBoxes({ type: 'rename', id: inp.dataset.id, name: inp.value }));
  });
  $$('.x', list).forEach((b) => b.addEventListener('click', () => askDeleteBox(b.dataset.id)));
}

function focusBox(id) {
  const inp = $$('#boxList input').find((x) => x.dataset.id === id);
  if (inp) { inp.focus(); inp.select(); }
}

async function createBox() {
  const before = new Set((state.boxes?.boxes || []).map((b) => b.id));
  await updateBoxes({ type: 'create', name: view.newBoxName(state.boxes) });
  const added = (state.boxes?.boxes || []).find((b) => !before.has(b.id));
  if (added) focusBox(added.id);
}

function askDeleteBox(id) {
  const row = view.boxRows(state.boxes).find((b) => b.id === id);
  if (!row || !row.canDelete || !confirm(view.deleteQuestion(row))) return;
  updateBoxes({ type: 'delete', id });
}

// Pedido do menu de uma caixa na área de trabalho: { tab: 'caixas', action, boxId }.
async function openTab({ tab, action, boxId }) {
  showTab(tab);
  if (tab !== 'caixas') return;
  await loadBoxes();
  if (action === 'rename') focusBox(boxId);
  else if (action === 'create') createBox();
  else if (action === 'delete') askDeleteBox(boxId);
}

function renderPreviewBoxes() {
  $('#pvBoxes').innerHTML = view.previewBoxes(state.boxes).map((b) => `
    <div class="pv-box" style="left:calc(var(--s) * ${b.x}px);top:calc(var(--s) * ${b.y}px);width:calc(var(--s) * ${b.width}px);height:calc(var(--s) * ${b.height}px);border-radius:calc(var(--s) * ${b.radius}px)">${esc(b.name)}</div>`).join('');
}

// ---------------- perfil ----------------
// Nome e foto da saudação valem para todos os temas e mudam na hora na área de trabalho (como as caixas).
// A foto é recortada aqui mesmo: o editor manda só o quadrado final, em PNG de 320 px.
const CROP_FRAME = 168; // tamanho do círculo de recorte (style.css, .avatar-frame)
const CROP_OUT = 320;
const crop = { on: false, img: null, zoom: 1, ox: 0, oy: 0, drag: null };
const initialOf = (name) => (name || 'V').trim().charAt(0).toUpperCase() || 'V';
const greetingNow = () => {
  const h = new Date().getHours();
  return h >= 5 && h < 12 ? 'Bom dia' : h >= 12 && h < 18 ? 'Boa tarde' : 'Boa noite';
};

// Bolinha com a foto (ou a inicial, se não houver foto ou ela não abrir).
function fillAvatar(el, p) {
  el.textContent = initialOf(p.name);
  if (!p.photo) return;
  const img = document.createElement('img');
  img.alt = '';
  img.src = p.photo;
  img.addEventListener('error', () => img.remove());
  el.append(img);
}

function setProfile(p) {
  if (!p || p.error) return;
  state.profile = p;
  renderProfile();
}

function renderProfile() {
  const p = state.profile;
  if (document.activeElement !== $('#pName')) $('#pName').value = p.name;
  $('#pcName').textContent = p.name;
  fillAvatar($('#pcAvatar'), p);
  $('#ppName').textContent = p.name;
  fillAvatar($('#ppAvatar'), p);
  $('#ppHi').textContent = `${greetingNow()}, ${p.name}!`;
  $('#btnPhotoRemove').disabled = !p.photo;
  if (!crop.on) showStoredPhoto();
  if (state.cur) renderPreview();
}

function showStoredPhoto() {
  const p = state.profile;
  const img = $('#avImg');
  $('#avInitial').textContent = initialOf(p.name);
  img.removeAttribute('style');
  img.classList.toggle('hide', !p.photo);
  if (p.photo) img.src = p.photo;
  else img.removeAttribute('src');
}

let nameTimer = null;
async function saveName() {
  clearTimeout(nameTimer);
  setProfile(await api.profile.setName($('#pName').value));
}

function bindProfile() {
  $('#profileChip').addEventListener('click', () => showTab('perfil'));
  $('#pName').addEventListener('input', () => {
    // A prévia muda enquanto digita; a área de trabalho, meio segundo depois de parar.
    state.profile = { ...state.profile, name: $('#pName').value.replace(/\s+/g, ' ').trim() || 'Você' };
    renderProfile();
    clearTimeout(nameTimer);
    nameTimer = setTimeout(saveName, 500);
  });
  $('#pName').addEventListener('change', saveName);
  $('#pName').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#pName').blur(); });
  $('#btnPhoto').addEventListener('click', pickPhoto);
  $('#btnPhotoRemove').addEventListener('click', async () => {
    setProfile(await api.profile.removePhoto());
    showLog([{ ok: true, text: 'Foto do perfil removida' }]);
  });
  $('#btnCropCancel').addEventListener('click', endCrop);
  $('#btnCropSave').addEventListener('click', saveCrop);
  $('#avZoom').addEventListener('input', () => zoomTo(Number($('#avZoom').value)));

  const frame = $('#avFrame');
  frame.addEventListener('pointerdown', (e) => {
    if (!crop.on) return;
    frame.setPointerCapture(e.pointerId);
    crop.drag = { x: e.clientX, y: e.clientY, ox: crop.ox, oy: crop.oy };
  });
  frame.addEventListener('pointermove', (e) => {
    if (!crop.drag) return;
    crop.ox = crop.drag.ox + e.clientX - crop.drag.x;
    crop.oy = crop.drag.oy + e.clientY - crop.drag.y;
    layoutCrop();
  });
  const stop = () => { crop.drag = null; };
  frame.addEventListener('pointerup', stop);
  frame.addEventListener('pointercancel', stop);
  frame.addEventListener('wheel', (e) => {
    if (!crop.on) return;
    e.preventDefault();
    zoomTo(crop.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08));
  }, { passive: false });
}

async function pickPhoto() {
  const r = await api.profile.pickPhoto();
  if (!r) return;
  if (r.error) return showLog([{ ok: false, text: r.error }]);
  const img = new Image();
  img.src = r.dataUrl;
  try {
    await img.decode();
  } catch {
    return showLog([{ ok: false, text: 'Não deu para abrir essa imagem.' }]);
  }
  Object.assign(crop, { on: true, img, zoom: 1, ox: 0, oy: 0, drag: null });
  $('#avZoom').value = '1';
  $('#avImg').src = img.src;
  $('#avImg').classList.remove('hide');
  $('#avFrame').classList.add('cropping');
  $('#cropTools').classList.remove('hide');
  $('#photoActions').classList.add('hide');
  layoutCrop();
}

function endCrop() {
  Object.assign(crop, { on: false, img: null, drag: null });
  $('#avFrame').classList.remove('cropping');
  $('#cropTools').classList.add('hide');
  $('#photoActions').classList.remove('hide');
  showStoredPhoto();
}

// Tamanho da foto no círculo: cobre o círculo inteiro com zoom 1.
function cropSize() {
  const { naturalWidth: w, naturalHeight: h } = crop.img;
  const s = (CROP_FRAME / Math.min(w, h)) * crop.zoom;
  return { w: w * s, h: h * s };
}

function zoomTo(z) {
  if (!crop.on) return;
  const next = Math.min(4, Math.max(1, z));
  crop.ox *= next / crop.zoom;
  crop.oy *= next / crop.zoom;
  crop.zoom = next;
  $('#avZoom').value = String(next);
  layoutCrop();
}

// A foto nunca deixa um pedaço do círculo vazio.
function layoutCrop() {
  const { w, h } = cropSize();
  const mx = (w - CROP_FRAME) / 2;
  const my = (h - CROP_FRAME) / 2;
  crop.ox = Math.max(-mx, Math.min(mx, crop.ox));
  crop.oy = Math.max(-my, Math.min(my, crop.oy));
  Object.assign($('#avImg').style, {
    width: `${w}px`, height: `${h}px`, left: `${(CROP_FRAME - w) / 2 + crop.ox}px`, top: `${(CROP_FRAME - h) / 2 + crop.oy}px`,
  });
}

async function saveCrop() {
  const { w, h } = cropSize();
  const k = CROP_OUT / CROP_FRAME;
  const canvas = document.createElement('canvas');
  canvas.width = CROP_OUT;
  canvas.height = CROP_OUT;
  const g = canvas.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(crop.img, ((CROP_FRAME - w) / 2 + crop.ox) * k, ((CROP_FRAME - h) / 2 + crop.oy) * k, w * k, h * k);
  const r = await api.profile.savePhoto(canvas.toDataURL('image/png'));
  if (!r || r.error) return showLog([{ ok: false, text: r?.error || 'Não deu para guardar a foto.' }]);
  endCrop();
  setProfile(r);
  showLog([{ ok: true, text: 'Foto do perfil atualizada' }]);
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
  $('#pvSide').innerHTML = '<i class="search"></i>' + t.links.map((l) => `<i style="${bgImage(favicon(l.url))}"></i>`).join('');
  renderPreviewBoxes();
  $('#pvName').textContent = state.profile.name;
  fillAvatar($('#pvInitial'), state.profile);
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
  $('#pvHi').textContent = `${greetingNow()}, ${state.profile.name}!`;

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

started = init();
started.catch((e) => showLog([{ ok: false, text: e.message }]));
