// Lógica da aba Caixas e das caixas na prévia, sem DOM. Script comum no editor (window.boxesView)
// e módulo CommonJS nos testes.
(function (root) {
  const NOVOS = 'novos';
  // Mesmas medidas de BOX em src/desktop/layout.js, na tela de referência de 1920 px
  // (o teste compara com boxSlots).
  const BOX = { y: 10, width: 300, minWidth: 200, gap: 12, margin: 16, collapsedHeight: 36, radius: 18 };
  const REF_WIDTH = 1920;
  const ICON_SIZES = [['pequeno', 'Pequeno'], ['medio', 'Médio'], ['grande', 'Grande']];

  const boxRows = (state) =>
    (state?.boxes || []).map((b) => ({ id: b.id, name: b.name, count: b.items.length, canDelete: b.id !== NOVOS }));

  function deleteQuestion(row) {
    const items = row.count === 0 ? 'Ela está vazia.'
      : row.count === 1 ? 'O item dela volta para Novos.'
      : `Os ${row.count} itens dela voltam para Novos.`;
    return `Apagar a caixa "${row.name}"?\n\n${items} Nenhum arquivo é apagado.`;
  }

  function newBoxName(state) {
    const taken = new Set((state?.boxes || []).map((b) => b.name.trim().toLowerCase()));
    if (!taken.has('nova caixa')) return 'Nova caixa';
    let n = 2;
    while (taken.has(`nova caixa ${n}`)) n++;
    return `Nova caixa ${n}`;
  }

  // Caixas fechadas numa linha no topo, à direita (pixels da tela de referência). Com muitas
  // caixas, ficam mais estreitas e depois passam para outra linha, como boxSlots em layout.js.
  function previewBoxes(state) {
    const boxes = state?.boxes || [];
    const count = boxes.length;
    const room = REF_WIDTH - 2 * BOX.margin + BOX.gap;
    const fits = (w) => Math.max(1, Math.floor(room / (w + BOX.gap)));
    const width = count <= fits(BOX.width) ? BOX.width : Math.max(BOX.minWidth, Math.floor(room / count) - BOX.gap);
    const perRow = fits(width);
    return boxes.map((b, i) => {
      const row = Math.floor(i / perRow);
      const inRow = Math.min(perRow, count - row * perRow);
      const col = i - row * perRow;
      return {
        name: b.name,
        x: REF_WIDTH - BOX.margin - width - (inRow - 1 - col) * (width + BOX.gap),
        y: BOX.y + row * (BOX.collapsedHeight + BOX.gap),
        width,
        height: BOX.collapsedHeight,
        radius: BOX.radius,
      };
    });
  }

  const api = { boxRows, deleteQuestion, newBoxName, previewBoxes, ICON_SIZES };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.boxesView = api;
})(this);
