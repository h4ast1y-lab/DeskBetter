// Guarda os temas como arquivos .json, um por tema, na pasta "themes" do app.
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..', 'themes');
const HOME = process.env.USERPROFILE || '';

const slug = (s) =>
  String(s || 'tema').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'tema';

function defaults() {
  return {
    name: 'Novo tema',
    userName: 'Você',
    clock24: true,
    wallpaper: null, // { projectFile, title, preview }
    monitor: '',
    // mode: 'none' = widgets do Vitral; 'layout' = carregar um layout existente do Rainmeter
    rainmeter: { mode: 'none', layout: '' },
    colors: { accent: '#8b7cf6', glass: '#ffffff', glassAlpha: 70, text: '#1e1e2a', card: '#1c1c22', cardText: '#ffffff' },
    fonts: { text: 'Segoe UI Variable Display', clock: 'Consolas' },
    widgets: { Painel: true, Lateral: true, Relogio: true, Calendario: true, Saudacao: true, Galeria: true, Player: true },
    boxes: { iconSize: 'medio' },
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
    rainmeter,
    colors: { ...d.colors, ...(t.colors || {}) },
    fonts: { ...d.fonts, ...(t.fonts || {}) },
    widgets,
    boxes: { ...d.boxes, ...(t.boxes || {}) },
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
  if (!id) {
    id = slug(theme.name);
    let n = 2;
    while (fs.existsSync(path.join(DIR, id + '.json'))) id = `${slug(theme.name)}-${n++}`;
  }
  const { id: _omit, ...data } = normalize(theme);
  fs.writeFileSync(path.join(DIR, id + '.json'), JSON.stringify(data, null, 2), 'utf8');
  return { ...data, id };
}

function remove(id) {
  fs.rmSync(path.join(DIR, slug(id) + '.json'), { force: true });
}

module.exports = { list, save, remove, defaults, normalize };
