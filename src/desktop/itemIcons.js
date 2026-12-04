// Ícones dos itens das caixas, extraídos do Windows em 256 px e guardados em
// userData/icon-cache/items (um PNG por item; muda quando o arquivo muda).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { app, shell, nativeImage } = require('electron');

const SIZE = 256;
const pending = new Map();

function cacheDir() {
  const dir = path.join(app.getPath('userData'), 'icon-cache', 'items');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

const expandEnv = (p) => p.replace(/%([^%]+)%/g, (m, v) => process.env[v] ?? m);
const exists = (p) => { try { return fs.existsSync(p); } catch { return false; } };

// De onde tirar o ícone, em ordem de preferência.
function sources(item) {
  if (item.kind === 'shortcut' && /\.lnk$/i.test(item.path)) {
    try {
      const link = shell.readShortcutLink(item.path);
      // Ícone escolhido no atalho só serve se for o primeiro do arquivo (índice 0).
      const icon = link.icon && !link.iconIndex ? expandEnv(link.icon) : null;
      return [icon, link.target && expandEnv(link.target), item.path].filter(Boolean);
    } catch {
      return [item.path];
    }
  }
  if (item.kind === 'shortcut') {
    try {
      const m = fs.readFileSync(item.path, 'utf8').match(/^IconFile=(.+)$/im);
      return [m && expandEnv(m[1].trim()), item.path].filter(Boolean);
    } catch {
      return [item.path];
    }
  }
  return [item.path];
}

async function extract(item) {
  const list = sources(item).filter(exists);
  for (const src of list) {
    try {
      const img = await nativeImage.createThumbnailFromPath(src, { width: SIZE, height: SIZE });
      if (!img.isEmpty()) return img;
    } catch {}
  }
  for (const src of list) {
    try {
      const img = await app.getFileIcon(src, { size: 'large' });
      if (!img.isEmpty()) return img;
    } catch {}
  }
  return null;
}

// Devolve o caminho do PNG do ícone (ou null). A Lixeira tem ícone próprio na interface.
async function itemIcon(item) {
  if (!item || item.kind === 'recycle') return null;
  let mtime = 0;
  try { mtime = fs.statSync(item.path).mtimeMs; } catch {}
  const key = crypto.createHash('sha1').update(`${item.path}|${mtime}`).digest('hex').slice(0, 20);
  const file = path.join(cacheDir(), `${key}.png`);
  if (exists(file)) return file;
  if (!pending.has(key)) {
    pending.set(key, extract(item).then((img) => {
      if (!img) return null;
      fs.writeFileSync(file, img.toPNG());
      return file;
    }).finally(() => pending.delete(key)));
  }
  return pending.get(key);
}

module.exports = { itemIcon };
