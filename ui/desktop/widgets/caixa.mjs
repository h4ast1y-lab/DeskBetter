// Uma caixa: barra com o nome e a contagem; aberta, a grade com os ícones.
// Arrastar entre caixas usa o estado guardado no anfitrião (ctx.drag), comum a todas as janelas.
const SETA = '<svg viewBox="0 0 16 16"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" '
  + 'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const TIPO = 'application/x-vitral-item';

export function render(root, theme, ctx) {
  const { box, items, cell, api, drag } = ctx;
  const doc = root.ownerDocument;
  const el = (tag, cls, text) => {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  root.classList.add('caixa');
  root.classList.toggle('fechada', box.collapsed);
  root.style.setProperty('--cel-w', `${cell.w}px`);
  root.style.setProperty('--cel-h', `${cell.h}px`);
  root.style.setProperty('--icone', `${cell.px}px`);

  const visible = box.items.filter((id) => items[id]);
  const soltar = (index) => {
    const d = drag.get();
    drag.set(null);
    if (d) api.updateBoxes({ type: 'move', itemId: d.itemId, toBoxId: box.id, index });
  };
  const aceitar = (alvo) => {
    alvo.addEventListener('dragover', (e) => {
      if (!drag.get()) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      root.classList.add('alvo');
    });
    alvo.addEventListener('dragleave', (e) => {
      if (!alvo.contains(e.relatedTarget)) root.classList.remove('alvo');
    });
  };

  // Ícone de um item. Enquanto o ícone do Windows não chega (ou se ele não existir), fica a inicial do
  // nome no lugar. Ícone que já veio antes (api.knownIcon) aparece direto, sem a letra piscar.
  const icon = (it, id) => {
    const img = el('img', 'icone');
    img.alt = '';
    img.draggable = false;
    if (it.kind === 'recycle') {
      img.src = 'img/lixeira.svg';
      return img;
    }
    const letra = el('span', 'icone icone-letra', [...it.name.trim()][0]?.toLocaleUpperCase('pt-BR') || '?');
    letra.setAttribute('aria-hidden', 'true');
    const show = (src) => {
      if (!src) return;
      img.addEventListener('load', () => letra.replaceWith(img), { once: true });
      img.src = src;
    };
    img.addEventListener('error', () => img.replaceWith(letra), { once: true });
    const known = api.knownIcon?.(id);
    if (known) {
      img.src = known;
      return img;
    }
    if (known === undefined) api.itemIcon(id).then(show, () => {});
    return letra;
  };

  // ---- barra do título ----
  const barra = el('div', 'barra');
  const seta = el('span', 'seta');
  seta.innerHTML = SETA;
  barra.append(el('span', 'nome', box.name), el('span', 'conta', String(visible.length)), seta);
  barra.title = box.collapsed ? 'Abrir caixa' : 'Fechar caixa';
  barra.addEventListener('click', () => api.updateBoxes({ type: 'toggle', id: box.id }));
  barra.addEventListener('contextmenu', (e) => { e.preventDefault(); api.boxMenu(box.id); });
  aceitar(barra);
  barra.addEventListener('drop', (e) => { e.preventDefault(); root.classList.remove('alvo'); soltar(); });
  root.append(barra);
  if (box.collapsed) return;

  // ---- grade de ícones ----
  const grade = el('div', 'grade');
  const select = (c) => {
    grade.querySelectorAll('.item.sel').forEach((x) => x.classList.remove('sel'));
    if (c) c.classList.add('sel');
  };
  if (!visible.length) grade.append(el('div', 'vazia', 'Arraste ícones para cá'));
  for (const id of visible) {
    const it = items[id];
    const c = el('div', 'item');
    c.draggable = true;
    c.title = it.name;
    c.dataset.id = id;
    c.append(icon(it, id), el('div', 'rotulo', it.name));
    c.addEventListener('click', (e) => { e.stopPropagation(); select(c); });
    c.addEventListener('dblclick', () => api.openItem(id));
    c.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); select(c); api.itemMenu(id); });
    c.addEventListener('dragstart', (e) => {
      drag.set({ itemId: id });
      e.dataTransfer.setData(TIPO, id);
      e.dataTransfer.effectAllowed = 'move';
      c.classList.add('arrastando');
    });
    c.addEventListener('dragend', () => {
      drag.set(null);
      c.classList.remove('arrastando');
      doc.querySelectorAll('.caixa.alvo').forEach((x) => x.classList.remove('alvo'));
    });
    grade.append(c);
  }
  grade.addEventListener('click', () => select(null));

  // Posição de soltura: antes do primeiro ícone que fica depois do ponteiro (ordem de leitura),
  // contando sem o próprio ícone arrastado.
  const indexAt = (e) => {
    const d = drag.get();
    const cells = [...grade.querySelectorAll('.item')].filter((c) => c.dataset.id !== d?.itemId);
    const i = cells.findIndex((c) => {
      const r = c.getBoundingClientRect();
      return e.clientY < r.top || (e.clientY < r.bottom && e.clientX < r.left + r.width / 2);
    });
    return i < 0 ? cells.length : i;
  };
  aceitar(grade);
  grade.addEventListener('drop', (e) => {
    if (!drag.get()) return;
    e.preventDefault();
    root.classList.remove('alvo');
    soltar(indexAt(e));
  });
  root.append(grade);
}
