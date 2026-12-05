// Prévia de um vídeo ou imagem do computador usado como papel de parede: a mesma miniatura que o
// Explorador mostra, em até 1280 px, guardada em userData/icon-cache/wallpapers (um JPG por arquivo;
// muda quando o arquivo muda). Um vídeo não tem outra prévia; uma imagem tem ela mesma, mas uma
// foto de 8K e 30 MB deixaria o editor lento.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { app, nativeImage } = require('electron');

const VERSION = 1;
const pending = new Map();

function cacheDir() {
  const dir = path.join(app.getPath('userData'), 'icon-cache', 'wallpapers');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// Caminho do JPG da prévia, ou null se o Windows não souber fazer a miniatura.
async function mediaPreview(file) {
  let st;
  try { st = fs.statSync(file); } catch { return null; }
  const key = crypto.createHash('sha1').update(JSON.stringify([VERSION, file, st.mtimeMs, st.size])).digest('hex').slice(0, 20);
  const out = path.join(cacheDir(), `${key}.jpg`);
  if (fs.existsSync(out)) return out;
  if (!pending.has(key)) {
    pending.set(key, nativeImage.createThumbnailFromPath(file, { width: 1280, height: 800 })
      .then((img) => {
        if (img.isEmpty()) return null;
        fs.writeFileSync(out, img.toJPEG(88));
        return out;
      })
      .catch(() => null)
      .finally(() => pending.delete(key)));
  }
  return pending.get(key);
}

// Troca a prévia dos vídeos e imagens do computador pela miniatura (se ela sair).
async function fillPreviews(list) {
  await Promise.all(list.items.map(async (w) => {
    if (w.source === 'local' && (w.type === 'video' || w.type === 'image')) w.preview = (await mediaPreview(w.projectFile)) || w.preview;
  }));
  return list;
}

module.exports = { mediaPreview, fillPreviews };
