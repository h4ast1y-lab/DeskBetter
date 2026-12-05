// Ícones dos itens das caixas, extraídos do Windows em 256 px e guardados em
// userData/icon-cache/items (um PNG por item; muda quando o item ou o arquivo do ícone muda).
// Primeiro do jeito do Explorer (src/native/shellImage.js); se falhar, pelo Electron, que só dá
// 32 ou 48 px e às vezes o ícone genérico.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { app, shell, nativeImage } = require('electron');

const SIZE = 256;
// Sobe quando a escolha do ícone muda: os PNGs antigos (pequenos, ou com o ícone genérico) deixam
// de ser usados.
const VERSION = 3;
const pending = new Map();

function cacheDir() {
  const dir = path.join(app.getPath('userData'), 'icon-cache', 'items');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// Caminho escrito num atalho: sem aspas, com %VARIAVEIS% trocadas e, se for relativo, a partir da
// pasta do próprio atalho.
function resolveFrom(shortcut, p) {
  const clean = String(p || '').trim().replace(/^"(.*)"$/, '$1')
    .replace(/%([^%]+)%/g, (m, v) => process.env[v] ?? m);
  return clean ? path.resolve(path.dirname(shortcut), clean) : null;
}

// Arquivo de texto de um atalho de internet (.url), em UTF-8 ou UTF-16 (com BOM).
function readText(file) {
  const bytes = fs.readFileSync(file);
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return bytes.toString('utf16le');
  return bytes.toString('utf8');
}

// De onde tirar o ícone, em ordem de preferência. O próprio atalho fica por último: o Windows às
// vezes devolve para ele uma folha em branco com a setinha, mas é o único caminho para atalhos de
// apps da Loja e de pastas especiais (sem destino em arquivo).
function sources(item) {
  if (item.kind !== 'shortcut') return [item.path];
  try {
    if (/\.lnk$/i.test(item.path)) {
      const link = shell.readShortcutLink(item.path);
      // Ícone escolhido no atalho só serve se for o primeiro do arquivo (índice 0).
      const icon = link.iconIndex ? null : resolveFrom(item.path, link.icon);
      return [icon, resolveFrom(item.path, link.target), item.path];
    }
    const icon = readText(item.path).match(/^\s*IconFile[ \t]*=[ \t]*([^\r\n]+)/im)?.[1];
    return [resolveFrom(item.path, icon), item.path];
  } catch {
    return [item.path];
  }
}

// [caminho, data, tamanho] de cada fonte que existe: entra na chave do cache, para um ícone novo
// (programa atualizado, ícone trocado) aparecer sem precisar limpar nada.
function stamp(file) {
  try {
    const st = fs.statSync(file);
    return [file, st.mtimeMs, st.size];
  } catch {
    return null;
  }
}

let native;
function shellImage(...args) {
  if (native === undefined) {
    try {
      native = require('../native/shellImage').shellImage;
    } catch {
      native = null;
    }
  }
  return native ? native(...args) : null;
}

// Pastas e atalhos: só o ícone. Arquivos: a miniatura, como na área de trabalho (foto, vídeo).
function explorerIcon(item) {
  try {
    const raw = shellImage(item.path, SIZE, { thumbnail: item.kind === 'file' });
    return raw && nativeImage.createFromBitmap(raw.bgra, { width: raw.width, height: raw.height });
  } catch {
    return null;
  }
}

async function extract(item, files) {
  // A extração nativa é síncrona: deixa os outros pedidos e eventos andarem antes de cada uma.
  await new Promise((done) => setImmediate(done));
  const img = explorerIcon(item);
  if (img && !img.isEmpty()) return img;
  for (const file of files) {
    try {
      // .ico e imagens: lidos direto. A miniatura do Windows pode vir em branco para um .ico.
      if (/\.(ico|png|jpe?g)$/i.test(file)) {
        const img = nativeImage.createFromPath(file);
        if (!img.isEmpty()) return img;
      } else {
        const img = await nativeImage.createThumbnailFromPath(file, { width: SIZE, height: SIZE });
        if (!img.isEmpty()) return img;
      }
    } catch {}
    try {
      const img = await app.getFileIcon(file, { size: 'large' });
      if (!img.isEmpty()) return img;
    } catch {}
  }
  return null;
}

// Devolve o caminho do PNG do ícone (ou null: a caixa mostra a inicial do nome). A Lixeira tem ícone
// próprio na interface.
async function itemIcon(item) {
  if (!item || item.kind === 'recycle') return null;
  const found = [...new Set(sources(item).filter(Boolean))].map(stamp).filter(Boolean);
  if (!found.length) return null;
  const key = crypto.createHash('sha1').update(JSON.stringify([VERSION, item.path, found])).digest('hex').slice(0, 20);
  const file = path.join(cacheDir(), `${key}.png`);
  if (fs.existsSync(file)) return file;
  if (!pending.has(key)) {
    pending.set(key, extract(item, found.map(([f]) => f)).then((img) => {
      if (!img) return null;
      fs.writeFileSync(file, img.toPNG());
      return file;
    }).finally(() => pending.delete(key)));
  }
  return pending.get(key);
}

module.exports = { itemIcon };
