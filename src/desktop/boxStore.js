// Guarda as caixas num arquivo .json. Grava num temporário e renomeia, para um desligamento
// no meio da gravação não deixar o arquivo pela metade.
const fs = require('fs');
const path = require('path');
const { emptyState, NOVOS_ID } = require('./boxes');

const validBox = (b) => b && typeof b.id === 'string' && typeof b.name === 'string'
  && Array.isArray(b.items) && b.items.every((i) => typeof i === 'string');

function load(file) {
  let data;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return emptyState(); }
  if (!data || !Array.isArray(data.boxes) || !data.boxes.every(validBox)) return emptyState();
  const boxes = data.boxes.map((b) => ({ id: b.id, name: b.name, collapsed: !!b.collapsed, items: [...b.items] }));
  if (!boxes.some((b) => b.id === NOVOS_ID)) boxes.unshift(emptyState().boxes[0]);
  return { boxes };
}

function save(file, state) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

module.exports = { load, save };
