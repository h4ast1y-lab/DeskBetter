// Regras dos dados do leitor (testadas em test/leitorDados.test.js): quais arquivos ele abre e a
// lista de PDFs recentes da Estante.
const path = require('path');

const MAX_RECENTES = 40;
const MAX_PDF_BYTES = 1024 * 1024 * 1024;

// Impressão digital do pdf.js (32 letras hexadecimais): o nome do arquivo de anotações do PDF. Assim
// as notas acompanham o PDF mesmo se ele mudar de pasta ou de nome.
const isFingerprint = (fp) => typeof fp === 'string' && /^[0-9a-f]{16,64}$/i.test(fp);
const isPdfPath = (f) => typeof f === 'string' && f.length < 4096 && path.isAbsolute(f) && /\.pdf$/i.test(f) && !f.includes('\0');

const num = (v, min, max, d = 0) => (Number.isFinite(Number(v)) ? Math.min(max, Math.max(min, Number(v))) : d);
const capaOk = (c) => typeof c === 'string' && c.length < 200000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(c);

function cleanRecent(r) {
  if (!r || typeof r !== 'object' || !isFingerprint(r.fp) || !isPdfPath(r.arquivo)) return null;
  return {
    fp: r.fp.toLowerCase(),
    arquivo: r.arquivo,
    nome: String(r.nome || path.basename(r.arquivo, path.extname(r.arquivo))).slice(0, 300),
    paginas: Math.round(num(r.paginas, 0, 1e6)),
    pagina: Math.round(num(r.pagina, 0, 1e6)),
    progresso: num(r.progresso, 0, 1),
    capa: capaOk(r.capa) ? r.capa : null,
    aberto: num(r.aberto, 0, 1e14),
  };
}

function cleanRecents(list) {
  const out = [];
  const vistos = new Set();
  for (const r of Array.isArray(list) ? list : []) {
    const c = cleanRecent(r);
    if (!c || vistos.has(c.fp)) continue;
    vistos.add(c.fp);
    out.push(c);
  }
  return out.sort((a, b) => b.aberto - a.aberto).slice(0, MAX_RECENTES);
}

// Põe (ou atualiza) um PDF no topo dos recentes. Campos que não vieram (a capa, por exemplo)
// continuam os de antes.
function upsertRecent(list, r) {
  const antes = list.find((x) => x.fp === String(r.fp).toLowerCase()) || {};
  const novo = cleanRecent({ ...antes, ...Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined && v !== null)), aberto: r.aberto ?? Date.now() });
  if (!novo) return list;
  return cleanRecents([novo, ...list.filter((x) => x.fp !== novo.fp)]);
}

module.exports = { MAX_RECENTES, MAX_PDF_BYTES, isFingerprint, isPdfPath, cleanRecents, upsertRecent };
