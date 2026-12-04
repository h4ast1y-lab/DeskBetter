// As 4 imagens mais recentes da pasta da galeria; clicar abre a pasta.
export function render(root, theme, ctx) {
  const doc = root.ownerDocument;
  root.classList.add('galeria');
  let last = '';
  const load = () => ctx.api.gallery().then((srcs) => {
    const key = srcs.join('|');
    if (key === last && root.childElementCount) return;
    last = key;
    if (!srcs.length) {
      const vazio = doc.createElement('div');
      vazio.className = 'vazio';
      vazio.textContent = 'Nenhuma imagem na pasta da galeria';
      root.replaceChildren(vazio);
      return;
    }
    root.replaceChildren(...srcs.slice(0, 4).map((src) => {
      const img = doc.createElement('img');
      img.alt = '';
      img.src = src;
      img.addEventListener('click', () => ctx.api.openGallery());
      return img;
    }));
  }, () => {});
  ctx.every(10 * 60000, load);
}
