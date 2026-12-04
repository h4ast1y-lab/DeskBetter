// Cores do tema ('#rrggbb') convertidas para CSS.

export function rgb(hex) {
  let h = String(hex || '#ffffff').replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const rgba = (hex, alpha) => `rgba(${rgb(hex).join(', ')}, ${Math.round(alpha * 1000) / 1000})`;

export function isLight(hex) {
  const [r, g, b] = rgb(hex);
  return 0.299 * r + 0.587 * g + 0.114 * b > 128;
}
