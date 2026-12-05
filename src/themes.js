// Guarda os temas como arquivos .json, um por tema, na pasta "themes" do app.
const fs = require('fs');
const path = require('path');
const { normalizeSizes, normalizePositions, normalizeScreens, iconPixels, ICON } = require('./desktop/layout');

const DIR = path.join(__dirname, '..', 'themes');
const HOME = process.env.USERPROFILE || '';

const slug = (s) =>
  String(s || 'tema').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'tema';

// O id é o nome do arquivo sem ".json". Vem da interface: só um nome, nunca um caminho.
const isThemeId = (id) =>
  typeof id === 'string' && id !== '' && id.trim() === id && !/^\.+$/.test(id) && !/[\\/:*?"<>|\x00-\x1f]/.test(id);
const fileOf = (id) => path.join(DIR, `${id}.json`);

function defaults() {
  return {
    name: 'Novo tema',
    clock24: true,
    wallpaper: null, // { projectFile, title, preview }
    monitor: '',
    // mode: 'none' = widgets do Vitral; 'layout' = carregar um layout existente do Rainmeter
    rainmeter: { mode: 'none', layout: '' },
    colors: { accent: '#8b7cf6', glass: '#ffffff', glassAlpha: 70, text: '#1e1e2a', card: '#1c1c22', cardText: '#ffffff' },
    fonts: { text: 'Segoe UI Variable Display', clock: 'Consolas' },
    widgets: { Painel: true, Lateral: true, Relogio: true, Calendario: true, Saudacao: true, Galeria: true, Player: true },
    boxes: { iconSize: 'medio' }, // pixels (32 a 96) ou, nos temas antigos, 'pequeno', 'medio', 'grande'
    // Aba Arrumar do editor: tamanho de cada widget e caixa (em %) e lugar de cada widget na tela.
    desktopSizes: { all: 100, elements: {} },
    widgetPositions: {},
    // Outras telas: o que cada monitor extra mostra e que blocos o painel do sistema tem.
    screens: { blocks: { cpu: true, gpu: true, ram: true, disco: true, midia: false, rede: true }, byDisplay: {}, grid: {}, media: null },
    searchUrl: 'https://www.google.com',
    links: [
      { name: 'TikTok', url: 'https://www.tiktok.com' },
      { name: 'YouTube', url: 'https://www.youtube.com' },
      { name: 'Facebook', url: 'https://www.facebook.com' },
      { name: 'Instagram', url: 'https://www.instagram.com' },
      { name: 'X', url: 'https://x.com' },
    ],
    galleryFolder: path.join(HOME, 'Pictures'),
  };
}

// Tamanho dos ícones das caixas: um nome antigo ('medio'...) continua como está; o resto vira pixels válidos.
function iconSizeOf(v = 'medio') {
  return typeof v === 'string' && Object.hasOwn(ICON.presets, v) ? v : iconPixels(v);
}

// Completa um tema com os valores padrão que faltarem e migra temas do v1
// (widgets do Rainmeter e dock própria saíram no v2).
function normalize(t) {
  const d = defaults();
  const { dock: _dock, ...rest } = t;
  const rainmeter = { ...d.rainmeter, ...(t.rainmeter || {}) };
  if (rainmeter.mode === 'vitral') rainmeter.mode = 'none';
  const { Dock: _Dock, ...widgets } = { ...d.widgets, ...(t.widgets || {}) };
  return {
    ...d, ...rest,
    name: String(t.name ?? '').trim() || (t.name === undefined ? d.name : 'Tema sem nome'),
    links: Array.isArray(t.links) ? t.links.filter((l) => l && typeof l === 'object') : d.links,
    rainmeter,
    colors: { ...d.colors, ...(t.colors || {}) },
    fonts: { ...d.fonts, ...(t.fonts || {}) },
    widgets,
    boxes: { ...d.boxes, ...(t.boxes || {}), iconSize: iconSizeOf(t.boxes?.iconSize) },
    desktopSizes: normalizeSizes(t.desktopSizes),
    widgetPositions: normalizePositions(t.widgetPositions),
    screens: normalizeScreens(t.screens),
  };
}

function list() {
  fs.mkdirSync(DIR, { recursive: true });
  return fs.readdirSync(DIR)
    .filter((f) => f.endsWith('.json'))
    .map((f) => {
      try {
        return normalize({ ...JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')), id: f.replace(/\.json$/, '') });
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

function save(theme) {
  fs.mkdirSync(DIR, { recursive: true });
  let id = theme.id;
  if (id && !isThemeId(id)) throw new Error(`Tema inválido: ${id}`);
  if (!id) {
    id = slug(theme.name);
    let n = 2;
    while (fs.existsSync(fileOf(id))) id = `${slug(theme.name)}-${n++}`;
  }
  const { id: _omit, ...data } = normalize(theme);
  fs.writeFileSync(fileOf(id), JSON.stringify(data, null, 2), 'utf8');
  return { ...data, id };
}

// Apaga pelo id exato (o mesmo que list() devolve), também em arquivos com nome fora do padrão.
function remove(id) {
  if (isThemeId(id)) fs.rmSync(fileOf(id), { force: true });
}

module.exports = { list, save, remove, defaults, normalize, isThemeId };
