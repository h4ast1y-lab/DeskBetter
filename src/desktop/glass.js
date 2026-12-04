// Decide o tipo de vidro e converte cores para o formato do Windows.

// Com "Efeitos de transparência" desligado o Windows não desfoca: usamos só uma película colorida.
const glassMode = (transparencyOn) => (transparencyOn ? 'acrylic' : 'tint');

// '#rrggbb' (ou '#rgb') -> número 0xRRGGBB.
function hexNumber(hex) {
  let h = String(hex || '').replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  return parseInt(h, 16) || 0;
}

// '#rrggbb' + alfa (0..255) -> número ABGR sem sinal, como o Windows espera.
function toAbgr(hex, alpha) {
  const n = hexNumber(hex);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return ((alpha & 255) << 24 | b << 16 | g << 8 | r) >>> 0;
}

// Cor clara pede o acrílico claro do Windows; escura, o escuro.
function isLight(hex) {
  const n = hexNumber(hex);
  const luma = 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  return luma > 128;
}

module.exports = { glassMode, toAbgr, isLight };
