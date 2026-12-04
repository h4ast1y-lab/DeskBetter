// Aplica um tema: papel de parede no Wallpaper Engine e widgets desenhados pelo Vitral
// (ou, se o tema pedir, um layout salvo do Rainmeter).
const fs = require('fs');
const path = require('path');
const { app, net } = require('electron');
const we = require('./wallpaperEngine');
const rm = require('./rainmeter');
const desktop = require('./desktop');

const IMAGE_EXT = /\.(jpe?g|png|bmp|gif|webp)$/i;

function cacheDir() {
  const dir = path.join(app.getPath('userData'), 'icon-cache');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// Baixa (uma vez) o ícone de um site e devolve o arquivo guardado.
async function siteIcon(siteOrUrl) {
  let host;
  try { host = new URL(/^[a-z]+:\/\//i.test(siteOrUrl) ? siteOrUrl : 'https://' + siteOrUrl).hostname; } catch { return null; }
  if (!host) return null;
  const file = path.join(cacheDir(), host.replace(/[^a-z0-9.-]/gi, '_') + '.png');
  if (fs.existsSync(file)) return file;
  const res = await net.fetch(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=128`);
  if (!res.ok) return null;
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  return file;
}

// As imagens mais recentes da pasta (e de até 2 níveis de subpastas, menos capturas de tela).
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

async function applyTheme(theme) {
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
    await desktop.applyDesktopTheme(theme);
    log(true, 'Widgets do Vitral escondidos (as caixas continuam)');
    if (theme.rainmeter.layout) {
      await rm.loadLayout(theme.rainmeter.layout).then(
        () => log(true, `Rainmeter: layout "${theme.rainmeter.layout}"`),
        (e) => log(false, `Rainmeter: ${e.message}`),
      );
    }
  } else {
    try {
      const off = await rm.deactivateSuite();
      if (off.length) log(true, `Rainmeter: ${off.length} widgets antigos do Vitral desligados`);
    } catch (e) {
      log(false, `Rainmeter: ${e.message}`);
    }
    const shown = await desktop.applyDesktopTheme(theme);
    log(true, `Widgets do Vitral: ${shown.length} cartões`);
  }
  return steps;
}

module.exports = { applyTheme, siteIcon, galleryImages };
