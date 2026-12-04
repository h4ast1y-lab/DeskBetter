// Aplica um tema: papel de parede no Wallpaper Engine e widgets no Rainmeter.
const fs = require('fs');
const path = require('path');
const { app, net, nativeImage, screen } = require('electron');
const we = require('./wallpaperEngine');
const rm = require('./rainmeter');
const { buildSuite } = require('./skins');

const IMAGE_EXT = /\.(jpe?g|png|bmp|gif)$/i;

function cacheDir() {
  const dir = path.join(app.getPath('userData'), 'icon-cache');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// Baixa (uma vez) o ícone de um site.
async function siteIcon(siteOrUrl) {
  let host;
  try { host = new URL(/^[a-z]+:\/\//i.test(siteOrUrl) ? siteOrUrl : 'https://' + siteOrUrl).hostname; } catch { return null; }
  const file = path.join(cacheDir(), host.replace(/[^a-z0-9.-]/gi, '_') + '.png');
  if (fs.existsSync(file)) return file;
  const res = await net.fetch(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=128`);
  if (!res.ok) return null;
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  return file;
}

// Ícone de um programa: tenta a versão grande do Windows e cai para a pequena.
async function programIcon(target) {
  if (!target || !fs.existsSync(target)) return null;
  try {
    const img = await nativeImage.createThumbnailFromPath(target, { width: 256, height: 256 });
    if (!img.isEmpty()) return img.toPNG();
  } catch {}
  try {
    const img = await app.getFileIcon(target, { size: 'large' });
    if (!img.isEmpty()) return img.toPNG();
  } catch {}
  return null;
}

function galleryImages(folder, limit = 4) {
  const found = [];
  const walk = (dir, depth) => {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isFile() && IMAGE_EXT.test(e.name)) {
        try { found.push({ p, t: fs.statSync(p).mtimeMs }); } catch {}
      } else if (e.isDirectory() && depth > 0 && !/screenshot|captura/i.test(e.name)) walk(p, depth - 1);
    }
  };
  if (folder) walk(folder, 2);
  return found.sort((a, b) => b.t - a.t).slice(0, limit).map((f) => f.p);
}

async function buildAssets(theme, log) {
  const icons = rm.resetResourceDir('Icons');
  for (const [i, l] of (theme.links || []).entries()) {
    const src = await siteIcon(l.url).catch(() => null);
    if (src) fs.copyFileSync(src, path.join(icons, `link${i + 1}.png`));
    else log(false, `Sem ícone para o atalho "${l.name}"`);
  }
  for (const [i, d] of (theme.dock || []).entries()) {
    const dst = path.join(icons, `dock${i + 1}.png`);
    let png = d.iconFile && fs.existsSync(d.iconFile) ? fs.readFileSync(d.iconFile) : null;
    if (!png && !d.iconSite) png = await programIcon(d.run);
    if (png) { fs.writeFileSync(dst, png); continue; }
    const src = await siteIcon(d.iconSite || d.name + '.com').catch(() => null);
    if (src) fs.copyFileSync(src, dst);
    else log(false, `Sem ícone para "${d.name}" na dock`);
  }

  const gallery = rm.resetResourceDir('Gallery');
  const files = galleryImages(theme.galleryFolder).map((src, i) => {
    const name = `${i + 1}${path.extname(src).toLowerCase()}`;
    fs.copyFileSync(src, path.join(gallery, name));
    return name;
  });
  if (theme.widgets.Galeria !== false && !files.length) log(false, 'Nenhuma imagem encontrada para a galeria');
  return files;
}

function screenOrigin() {
  const d = screen.getPrimaryDisplay();
  const w = Math.round(d.bounds.width * d.scaleFactor);
  const h = Math.round(d.bounds.height * d.scaleFactor);
  return { x: Math.max(0, (w - 1920) / 2), y: Math.max(0, (h - 1080) / 2), w, h };
}

async function applyTheme(theme, { port }) {
  const steps = [];
  const log = (ok, text) => steps.push({ ok, text });

  // 1. Papel de parede
  const wp = theme.wallpaper;
  if (wp?.projectFile) {
    if (!fs.existsSync(wp.projectFile)) log(false, `Papel de parede não encontrado: ${wp.title}`);
    else {
      try { await we.applyWallpaper(wp.projectFile, theme.monitor); log(true, `Papel de parede: ${wp.title}`); }
      catch (e) { log(false, `Wallpaper Engine: ${e.message}`); }
    }
  } else log(true, 'Papel de parede mantido (o tema não escolhe um)');

  // 2. Widgets
  if (theme.rainmeter.mode === 'layout') {
    if (theme.rainmeter.layout) {
      await rm.loadLayout(theme.rainmeter.layout).then(
        () => log(true, `Rainmeter: layout "${theme.rainmeter.layout}"`),
        (e) => log(false, `Rainmeter: ${e.message}`),
      );
    }
  } else if (theme.rainmeter.mode === 'vitral') {
    try {
      rm.backupCurrentLayout();
      const galleryFiles = await buildAssets(theme, log);
      const origin = screenOrigin();
      const { files, skins } = buildSuite(theme, { port, galleryFiles, origin, suite: rm.SUITE });
      rm.writeSuite(files);
      rm.writeLayout(skins);
      await rm.loadLayout(rm.SUITE);
      log(true, `Rainmeter: ${skins.length} widgets do Vitral carregados`);
    } catch (e) {
      log(false, `Rainmeter: ${e.message}`);
    }
  }
  return steps;
}

module.exports = { applyTheme };
