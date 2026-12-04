// Pílula com o nome e a inicial, e a saudação conforme a hora.
import { greeting } from '../lib/time.mjs';

export function render(root, theme, ctx) {
  const doc = root.ownerDocument;
  const el = (cls, text) => {
    const e = doc.createElement('div');
    e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const nome = (theme.userName || 'Você').trim() || 'Você';
  root.classList.add('saudacao');
  const pilula = el('pilula');
  pilula.append(el('nome', nome), el('inicial', nome.charAt(0).toUpperCase()));
  const ola = el('ola');
  root.append(pilula, ola);
  ctx.every(60000, () => { ola.textContent = `${greeting(new Date().getHours())}, ${nome}!`; });
}
