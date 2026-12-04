// Decide o tipo de vidro e converte cores para o formato do Windows.

// Com "Efeitos de transparência" desligado o Windows não desfoca: usamos só uma película colorida.
const glassMode = (transparencyOn) => (transparencyOn ? 'acrylic' : 'tint');

// '#rrggbb' + alfa (0..255) -> número ABGR sem sinal, como o Windows espera.
function toAbgr(hex, alpha) {
  const n = parseInt(String(hex).replace('#', ''), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return ((alpha & 255) << 24 | b << 16 | g << 8 | r) >>> 0;
}

module.exports = { glassMode, toAbgr };
