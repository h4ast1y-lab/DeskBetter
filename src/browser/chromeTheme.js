// Tema do Chrome (serve para Brave, Helium e Ungoogled Chromium) gerado a partir de um tema do Vitral.
const rgb = (hex, fallback = [30, 30, 40]) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return fallback;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

function chromeTheme(theme) {
  const c = theme?.colors || {};
  const card = rgb(c.card, [28, 28, 34]);
  const cardText = rgb(c.cardText, [255, 255, 255]);
  const accent = rgb(c.accent, [139, 124, 246]);
  const glass = rgb(c.glass, [40, 40, 50]);
  // O vidro do Vitral fica sobre o papel de parede; aqui ele vira uma cor sólida sobre o fundo dos cartões.
  const frame = mix(card, glass, Math.min(1, (Number(c.glassAlpha) || 70) / 255));
  const name = String(theme?.name || 'Vitral').slice(0, 40);
  return {
    manifest_version: 3,
    name: `Vitral - ${name}`,
    version: '1.0',
    description: `Cores do tema "${name}" do Vitral.`,
    theme: {
      colors: {
        frame,
        frame_inactive: mix(frame, card, 0.5),
        frame_incognito: mix(frame, [0, 0, 0], 0.35),
        frame_incognito_inactive: mix(frame, [0, 0, 0], 0.5),
        toolbar: card,
        toolbar_text: cardText,
        toolbar_button_icon: cardText,
        tab_text: cardText,
        tab_background_text: mix(cardText, frame, 0.3),
        bookmark_text: cardText,
        omnibox_background: mix(card, [0, 0, 0], 0.25),
        omnibox_text: cardText,
        button_background: accent,
        ntp_background: frame,
        ntp_text: cardText,
        ntp_link: accent,
      },
      properties: { ntp_background_alignment: 'bottom' },
    },
  };
}

// Nome de pasta seguro para o Windows.
const folderName = (theme) =>
  `Vitral - ${String(theme?.name || 'tema').replace(/[\\/:*?"<>|\x00-\x1f]/g, '').trim() || 'tema'}`;

module.exports = { chromeTheme, folderName, rgb, mix };
